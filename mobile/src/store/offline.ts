import AsyncStorage from '@react-native-async-storage/async-storage'
import * as FileSystem from 'expo-file-system'
import { Platform } from 'react-native'
import { create } from 'zustand'
import { createJSONStorage, persist } from 'zustand/middleware'
import { bigStorage } from '../lib/bigStorage'
import { fetchLyrics } from '../lib/lyrics'
import { resolveMobileStream } from '../lib/ytmusic'
import type { LyricsResult, OfflineEntry, OfflineJob, OfflineSettings, ResolvedStream, Track } from '../types'
import { showSnack } from './snack'
import { useTheme } from './theme'

const MAX_QUEUE = 500
const CONCURRENCY = 2
const MAX_COVER_BYTES = 3 * 1024 * 1024

const ROOT_DIR = FileSystem.documentDirectory ? `${FileSystem.documentDirectory}offline/` : ''
const AUDIO_DIR = ROOT_DIR ? `${ROOT_DIR}audio/` : ''
const COVERS_DIR = ROOT_DIR ? `${ROOT_DIR}covers/` : ''
const LYRICS_DIR = ROOT_DIR ? `${ROOT_DIR}lyrics/` : ''

const DEFAULT_SETTINGS: OfflineSettings = {
  offlineMode: false,
  quality: 'economy',
  autoDownloadLikes: false
}

/** Deterministic synchronous 64-bit hex hash safe for iOS & Android filenames. */
function hashId(input: string): string {
  let h1 = 0xdeadbeef ^ input.length
  let h2 = 0x41c6ce57 ^ input.length
  for (let i = 0; i < input.length; i++) {
    const ch = input.charCodeAt(i)
    h1 = Math.imul(h1 ^ ch, 2654435761)
    h2 = Math.imul(h2 ^ ch, 1597334677)
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909)
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909)
  const hex1 = (h1 >>> 0).toString(16).padStart(8, '0')
  const hex2 = (h2 >>> 0).toString(16).padStart(8, '0')
  return `${hex2}${hex1}`
}

function normTextKey(artist: string, title: string): string {
  return `${(artist || '').toLowerCase().replace(/[^a-z0-9а-яё]+/gi, '')}|${(title || '').toLowerCase().replace(/[^a-z0-9а-яё]+/gi, '')}`
}

function pickAudioExt(url: string, fallbackSource: 'youtube' | 'soundcloud' | 'spotify'): string {
  if (/mime=audio(%2F|\/)mp4|\.m4a|\.mp4/i.test(url)) return '.m4a'
  if (/\.mp3|mpeg/i.test(url)) return '.mp3'
  return fallbackSource === 'soundcloud' ? '.mp3' : '.m4a'
}

function pickCoverExt(url: string): string {
  const lower = url.toLowerCase().split('?')[0]
  if (lower.endsWith('.png')) return '.png'
  if (lower.endsWith('.webp')) return '.webp'
  return '.jpg'
}

async function ensureDirs(): Promise<boolean> {
  if (!ROOT_DIR) return false
  await Promise.all([
    FileSystem.makeDirectoryAsync(AUDIO_DIR, { intermediates: true }).catch(() => undefined),
    FileSystem.makeDirectoryAsync(COVERS_DIR, { intermediates: true }).catch(() => undefined),
    FileSystem.makeDirectoryAsync(LYRICS_DIR, { intermediates: true }).catch(() => undefined)
  ])
  return true
}

function calcTotalBytes(entries: Record<string, OfflineEntry>): number {
  let sum = 0
  for (const e of Object.values(entries)) sum += e.sizeBytes || 0
  return sum
}

const activeDownloads = new Map<string, FileSystem.DownloadResumable>()
const pendingTracks = new Map<string, Track>()
const cancelledIds = new Set<string>()
let runningCount = 0

interface OfflineState {
  entries: Record<string, OfflineEntry>
  settings: OfflineSettings
  queue: OfflineJob[]
  totalBytes: number
  initialized: boolean

  init: () => Promise<void>
  downloadTracks: (tracks: Track[]) => Promise<void>
  getLocalStream: (trackId: string) => Promise<ResolvedStream | null>
  getLocalLyrics: (track: Track) => Promise<LyricsResult | null>
  removeTrack: (id: string) => Promise<void>
  removeTracks: (ids: string[]) => Promise<void>
  cancelAll: () => Promise<void>
  clearAll: () => Promise<void>
  setSettings: (patch: Partial<OfflineSettings>) => void
  toggleOfflineMode: () => void
  isDownloaded: (id: string) => boolean
}

function pumpQueue(): void {
  while (runningCount < CONCURRENCY) {
    const state = useOffline.getState()
    const nextJob = state.queue.find((j) => j.status === 'queued')
    if (!nextJob) break
    const track = pendingTracks.get(nextJob.id)
    if (!track) {
      useOffline.setState((s) => ({ queue: s.queue.filter((j) => j.id !== nextJob.id) }))
      continue
    }
    runningCount++
    cancelledIds.delete(nextJob.id)
    useOffline.setState((s) => ({
      queue: s.queue.map((j) => (j.id === nextJob.id ? { ...j, status: 'downloading', error: undefined } : j))
    }))
    void runJob(nextJob.id, track).finally(() => {
      runningCount--
      activeDownloads.delete(nextJob.id)
      pumpQueue()
    })
  }
}

async function runJob(jobId: string, track: Track): Promise<void> {
  const ready = await ensureDirs()
  if (!ready) {
    useOffline.setState((s) => ({
      queue: s.queue.map((j) => (j.id === jobId ? { ...j, status: 'error', error: 'Хранилище недоступно' } : j))
    }))
    return
  }

  const stem = hashId(track.id)
  const quality = useOffline.getState().settings.quality
  const preferredSource = useTheme.getState().preferredSource
  let tmpPath = ''

  try {
    let stream = await resolveMobileStream(track, false, preferredSource, quality)
    if (cancelledIds.has(jobId)) {
      pendingTracks.delete(jobId)
      useOffline.setState((s) => ({ queue: s.queue.filter((j) => j.id !== jobId) }))
      return
    }

    // Never persist broken .m3u8 manifests as offline audio files
    if (stream.isHls) {
      if (preferredSource !== 'soundcloud') {
        const fallback = await resolveMobileStream(track, true, 'youtube', quality).catch(() => null)
        if (fallback && !fallback.isHls) {
          stream = fallback
        } else {
          throw new Error('Трек доступен только в HLS — выбери другую версию')
        }
      } else {
        throw new Error('Трек доступен только в HLS — выбери другую версию')
      }
    }

    if (cancelledIds.has(jobId)) {
      pendingTracks.delete(jobId)
      useOffline.setState((s) => ({ queue: s.queue.filter((j) => j.id !== jobId) }))
      return
    }

    const srcForExt = stream.matchedTrack?.source ?? track.source
    const ext = pickAudioExt(stream.url, srcForExt)
    tmpPath = `${AUDIO_DIR}${stem}.tmp${ext}`
    const finalPath = `${AUDIO_DIR}${stem}${ext}`

    await FileSystem.deleteAsync(tmpPath, { idempotent: true }).catch(() => undefined)
    const dl = FileSystem.createDownloadResumable(
      stream.url,
      tmpPath,
      stream.headers ? { headers: stream.headers } : {}
    )
    activeDownloads.set(jobId, dl)
    const res = await dl.downloadAsync()
    activeDownloads.delete(jobId)

    if (cancelledIds.has(jobId) || !res) {
      await FileSystem.deleteAsync(tmpPath, { idempotent: true }).catch(() => undefined)
      pendingTracks.delete(jobId)
      useOffline.setState((s) => ({ queue: s.queue.filter((j) => j.id !== jobId) }))
      return
    }

    if (res.status !== 200 && res.status !== 206) {
      await FileSystem.deleteAsync(tmpPath, { idempotent: true }).catch(() => undefined)
      throw new Error(`Ошибка загрузки (HTTP ${res.status})`)
    }

    const tmpInfo = await FileSystem.getInfoAsync(tmpPath)
    if (!tmpInfo.exists || !('size' in tmpInfo) || (tmpInfo.size ?? 0) <= 1024) {
      await FileSystem.deleteAsync(tmpPath, { idempotent: true }).catch(() => undefined)
      throw new Error('Скачан пустой или повреждённый файл')
    }

    await FileSystem.deleteAsync(finalPath, { idempotent: true }).catch(() => undefined)
    await FileSystem.moveAsync({ from: tmpPath, to: finalPath })
    tmpPath = ''

    const audioSize = tmpInfo.size ?? 0

    // Best-effort cover download (non-fatal, max 3MB)
    let coverUri: string | undefined
    let coverBytes = 0
    const remoteCover = track.cover ?? stream.cover
    if (remoteCover && /^https:\/\//i.test(remoteCover) && !cancelledIds.has(jobId)) {
      try {
        const cPath = `${COVERS_DIR}${stem}${pickCoverExt(remoteCover)}`
        const cRes = await FileSystem.downloadAsync(remoteCover, cPath)
        if (cRes.status === 200) {
          const cInfo = await FileSystem.getInfoAsync(cPath)
          if (cInfo.exists && 'size' in cInfo && (cInfo.size ?? 0) > 0 && (cInfo.size ?? 0) <= MAX_COVER_BYTES) {
            coverUri = cPath
            coverBytes = cInfo.size ?? 0
          } else {
            await FileSystem.deleteAsync(cPath, { idempotent: true }).catch(() => undefined)
          }
        } else {
          await FileSystem.deleteAsync(cPath, { idempotent: true }).catch(() => undefined)
        }
      } catch {
        /* non-fatal */
      }
    }

    // Best-effort lyrics cache (non-fatal)
    let lyricsUri: string | undefined
    let lyricsBytes = 0
    const duration = track.duration || stream.duration || 0
    if (!cancelledIds.has(jobId)) {
      try {
        const lyr = await fetchLyrics(track.artist, track.title, duration || undefined)
        if (lyr.source === 'lrclib' && (lyr.synced || lyr.plain || lyr.instrumental)) {
          const lPath = `${LYRICS_DIR}${stem}.json`
          const payload = JSON.stringify(lyr)
          await FileSystem.writeAsStringAsync(lPath, payload)
          lyricsUri = lPath
          lyricsBytes = payload.length
        }
      } catch {
        /* non-fatal */
      }
    }

    if (cancelledIds.has(jobId)) {
      await Promise.all([
        FileSystem.deleteAsync(finalPath, { idempotent: true }).catch(() => undefined),
        coverUri ? FileSystem.deleteAsync(coverUri, { idempotent: true }).catch(() => undefined) : Promise.resolve(),
        lyricsUri ? FileSystem.deleteAsync(lyricsUri, { idempotent: true }).catch(() => undefined) : Promise.resolve()
      ])
      pendingTracks.delete(jobId)
      useOffline.setState((s) => ({ queue: s.queue.filter((j) => j.id !== jobId) }))
      return
    }

    const entry: OfflineEntry = {
      id: track.id,
      track: {
        ...track,
        duration,
        matchedSource: stream.matchedTrack?.source ?? track.matchedSource,
        matchedSourceUrl: stream.matchedTrack?.sourceUrl ?? track.matchedSourceUrl
      },
      audioUri: finalPath,
      coverUri,
      lyricsUri,
      sizeBytes: audioSize + coverBytes + lyricsBytes,
      quality,
      gainDb: stream.gainDb,
      duration: duration || undefined,
      downloadedAt: Date.now()
    }

    pendingTracks.delete(jobId)
    useOffline.setState((s) => {
      const entries = { ...s.entries, [track.id]: entry }
      return {
        entries,
        queue: s.queue.filter((j) => j.id !== jobId),
        totalBytes: calcTotalBytes(entries)
      }
    })
  } catch (err) {
    if (tmpPath) await FileSystem.deleteAsync(tmpPath, { idempotent: true }).catch(() => undefined)
    if (cancelledIds.has(jobId)) {
      pendingTracks.delete(jobId)
      useOffline.setState((s) => ({ queue: s.queue.filter((j) => j.id !== jobId) }))
      return
    }
    const msg = (err as Error)?.message?.slice(0, 140) || 'Ошибка загрузки'
    useOffline.setState((s) => ({
      queue: s.queue.map((j) => (j.id === jobId ? { ...j, status: 'error', error: msg } : j))
    }))
  }
}

export const useOffline = create<OfflineState>()(
  persist(
    (set, get) => ({
      entries: {},
      settings: { ...DEFAULT_SETTINGS },
      queue: [],
      totalBytes: 0,
      initialized: false,

      init: async () => {
        const ready = await ensureDirs()
        if (!ready) {
          set({ initialized: true, totalBytes: calcTotalBytes(get().entries) })
          return
        }

        // Remove leftover temporary files from interrupted downloads
        const files = await FileSystem.readDirectoryAsync(AUDIO_DIR).catch(() => [] as string[])
        await Promise.all(
          files
            .filter((name) => name.includes('.tmp.'))
            .map((name) => FileSystem.deleteAsync(`${AUDIO_DIR}${name}`, { idempotent: true }).catch(() => undefined))
        )

        const current = get().entries
        const cleaned: Record<string, OfflineEntry> = {}
        for (const [id, entry] of Object.entries(current)) {
          if (!entry?.audioUri) continue
          const info = await FileSystem.getInfoAsync(entry.audioUri).catch(() => null)
          if (!info || !info.exists || !('size' in info) || (info.size ?? 0) <= 0) continue

          let coverUri = entry.coverUri
          let coverSize = 0
          if (coverUri) {
            const cInfo = await FileSystem.getInfoAsync(coverUri).catch(() => null)
            if (cInfo && cInfo.exists && 'size' in cInfo) coverSize = cInfo.size ?? 0
            else coverUri = undefined
          }

          let lyricsUri = entry.lyricsUri
          let lyricsSize = 0
          if (lyricsUri) {
            const lInfo = await FileSystem.getInfoAsync(lyricsUri).catch(() => null)
            if (lInfo && lInfo.exists && 'size' in lInfo) lyricsSize = lInfo.size ?? 0
            else lyricsUri = undefined
          }

          cleaned[id] = {
            ...entry,
            coverUri,
            lyricsUri,
            sizeBytes: (info.size ?? 0) + coverSize + lyricsSize
          }
        }

        set({
          entries: cleaned,
          totalBytes: calcTotalBytes(cleaned),
          initialized: true
        })
      },

      downloadTracks: async (tracks) => {
        if (get().settings.offlineMode) {
          showSnack('Выключи офлайн-режим, чтобы скачать треки')
          return
        }
        const entries = get().entries
        const queue = get().queue.slice()
        let addedCount = 0

        for (const tr of tracks) {
          if (!tr?.id || entries[tr.id]) continue
          const existingIdx = queue.findIndex((j) => j.id === tr.id)
          if (existingIdx >= 0) {
            if (queue[existingIdx].status === 'error') {
              queue[existingIdx] = {
                ...queue[existingIdx],
                status: 'queued',
                error: undefined,
                queuedAt: Date.now()
              }
              pendingTracks.set(tr.id, tr)
              addedCount++
            }
            continue
          }
          if (queue.length >= MAX_QUEUE) break
          pendingTracks.set(tr.id, tr)
          queue.push({
            id: tr.id,
            title: tr.title,
            artist: tr.artist,
            cover: tr.cover,
            status: 'queued',
            queuedAt: Date.now()
          })
          addedCount++
        }

        if (addedCount === 0) {
          showSnack('Треки уже скачаны или в очереди')
          return
        }
        set({ queue })
        showSnack(
          addedCount === 1
            ? `Скачиваем «${tracks[0]?.title ?? 'трек'}»…`
            : `Добавлено в очередь загрузки: ${addedCount}`
        )
        pumpQueue()
      },

      getLocalStream: async (trackId) => {
        const entry = get().entries[trackId]
        if (!entry?.audioUri) return null
        const info = await FileSystem.getInfoAsync(entry.audioUri).catch(() => null)
        if (!info || !info.exists || !('size' in info) || (info.size ?? 0) <= 0) {
          set((s) => {
            const entries = { ...s.entries }
            delete entries[trackId]
            return { entries, totalBytes: calcTotalBytes(entries) }
          })
          return null
        }
        return {
          url: entry.audioUri,
          isHls: false,
          gainDb: entry.gainDb,
          duration: entry.duration ?? (entry.track.duration || undefined),
          cover: entry.coverUri
        }
      },

      getLocalLyrics: async (track) => {
        const entries = get().entries
        let entry = entries[track.id]
        if (!entry?.lyricsUri) {
          const key = normTextKey(track.artist, track.title)
          if (key && key !== '|') {
            entry = Object.values(entries).find(
              (e) =>
                Boolean(e.lyricsUri) &&
                normTextKey(e.track.artist, e.track.title) === key &&
                (!track.duration || !e.track.duration || Math.abs(e.track.duration - track.duration) <= 15)
            ) as OfflineEntry
          }
        }
        if (!entry?.lyricsUri) return null
        try {
          const raw = await FileSystem.readAsStringAsync(entry.lyricsUri)
          return JSON.parse(raw) as LyricsResult
        } catch {
          return null
        }
      },

      removeTrack: async (id) => {
        cancelledIds.add(id)
        const active = activeDownloads.get(id)
        if (active) {
          activeDownloads.delete(id)
          await active.pauseAsync().catch(() => undefined)
        }
        pendingTracks.delete(id)
        const entry = get().entries[id]
        if (entry) {
          await Promise.all([
            FileSystem.deleteAsync(entry.audioUri, { idempotent: true }).catch(() => undefined),
            entry.coverUri ? FileSystem.deleteAsync(entry.coverUri, { idempotent: true }).catch(() => undefined) : Promise.resolve(),
            entry.lyricsUri ? FileSystem.deleteAsync(entry.lyricsUri, { idempotent: true }).catch(() => undefined) : Promise.resolve()
          ])
        }
        set((s) => {
          const entries = { ...s.entries }
          delete entries[id]
          return {
            entries,
            queue: s.queue.filter((j) => j.id !== id),
            totalBytes: calcTotalBytes(entries)
          }
        })
      },

      removeTracks: async (ids) => {
        for (const id of ids) {
          await get().removeTrack(id)
        }
      },

      cancelAll: async () => {
        for (const job of get().queue) cancelledIds.add(job.id)
        const list = [...activeDownloads.values()]
        activeDownloads.clear()
        await Promise.all(list.map((dl) => dl.pauseAsync().catch(() => undefined)))
        pendingTracks.clear()
        set({ queue: [] })
        showSnack('Очередь загрузки отменена')
      },

      clearAll: async () => {
        await get().cancelAll()
        if (ROOT_DIR) {
          await Promise.all([
            FileSystem.deleteAsync(AUDIO_DIR, { idempotent: true }).catch(() => undefined),
            FileSystem.deleteAsync(COVERS_DIR, { idempotent: true }).catch(() => undefined),
            FileSystem.deleteAsync(LYRICS_DIR, { idempotent: true }).catch(() => undefined)
          ])
          await ensureDirs()
        }
        set({ entries: {}, queue: [], totalBytes: 0 })
        showSnack('Все скачанные треки удалены')
      },

      setSettings: (patch) => {
        set((s) => ({
          settings: {
            offlineMode: typeof patch.offlineMode === 'boolean' ? patch.offlineMode : s.settings.offlineMode,
            quality: patch.quality === 'high' ? 'high' : patch.quality === 'economy' ? 'economy' : s.settings.quality,
            autoDownloadLikes:
              typeof patch.autoDownloadLikes === 'boolean' ? patch.autoDownloadLikes : s.settings.autoDownloadLikes
          }
        }))
      },

      toggleOfflineMode: () => {
        const next = !get().settings.offlineMode
        get().setSettings({ offlineMode: next })
        showSnack(next ? 'Офлайн-режим включён' : 'Офлайн-режим выключен')
      },

      isDownloaded: (id) => Boolean(get().entries[id])
    }),
    {
      name: 'soundhub-mobile-offline',
      storage: createJSONStorage(() => (Platform.OS === 'android' ? bigStorage : AsyncStorage)),
      partialize: (s) => ({ entries: s.entries, settings: s.settings })
    }
  )
)
