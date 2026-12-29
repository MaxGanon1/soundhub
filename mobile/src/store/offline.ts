import AsyncStorage from '@react-native-async-storage/async-storage'
import * as FileSystem from 'expo-file-system'
import { File as NextFile } from 'expo-file-system/next'
import { Platform } from 'react-native'
import { create } from 'zustand'
import { createJSONStorage, persist } from 'zustand/middleware'
import { bigStorage } from '../lib/bigStorage'
import { fetchLyrics } from '../lib/lyrics'
import { resolveMobileStream } from '../lib/ytmusic'
import type { LyricsResult, OfflineEntry, OfflineJob, OfflineSettings, ResolvedStream, Track } from '../types'
import { useLibrary } from './library'
import { showSnack } from './snack'
import { useTheme } from './theme'

const MAX_QUEUE = 500
const CONCURRENCY = 2
const MAX_COVER_BYTES = 3 * 1024 * 1024
const CHUNK_SIZE = 256 * 1024
const XHR_TIMEOUT_MS = 25_000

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
const activeXhrs = new Map<string, XMLHttpRequest>()
const pendingTracks = new Map<string, Track>()
const cancelledIds = new Set<string>()
let runningCount = 0

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

function isCancelled(jobId: string): boolean {
  return cancelledIds.has(jobId)
}

interface XhrBytesResult {
  status: number
  bytes: Uint8Array
  contentRange?: string
  contentLength?: number
}

function xhrGetBytes(
  url: string,
  headers: Record<string, string> | undefined,
  jobId: string
): Promise<XhrBytesResult> {
  return new Promise((resolve, reject) => {
    if (isCancelled(jobId)) {
      reject(new Error('CANCELLED'))
      return
    }
    const xhr = new XMLHttpRequest()
    activeXhrs.set(jobId, xhr)
    xhr.open('GET', url, true)
    xhr.responseType = 'arraybuffer'
    xhr.timeout = XHR_TIMEOUT_MS
    if (headers) {
      for (const [k, v] of Object.entries(headers)) {
        if (v) xhr.setRequestHeader(k, v)
      }
    }
    const cleanup = (): void => {
      if (activeXhrs.get(jobId) === xhr) activeXhrs.delete(jobId)
    }
    xhr.onload = () => {
      cleanup()
      const buf = xhr.response as ArrayBuffer | null
      const bytes = buf ? new Uint8Array(buf) : new Uint8Array(0)
      const cr = xhr.getResponseHeader('Content-Range') ?? undefined
      const clRaw = xhr.getResponseHeader('Content-Length')
      const cl = clRaw ? Number(clRaw) : undefined
      resolve({ status: xhr.status, bytes, contentRange: cr, contentLength: Number.isFinite(cl) ? cl : undefined })
    }
    xhr.onerror = () => {
      cleanup()
      reject(new Error('Ошибка сети при загрузке'))
    }
    xhr.ontimeout = () => {
      cleanup()
      reject(new Error('Превышено время ожидания загрузки'))
    }
    xhr.onabort = () => {
      cleanup()
      reject(new Error('CANCELLED'))
    }
    xhr.send()
  })
}

async function xhrGetBytesWithRetry(
  url: string,
  headers: Record<string, string> | undefined,
  jobId: string
): Promise<XhrBytesResult> {
  let lastErr: Error | null = null
  for (let attempt = 0; attempt < 3; attempt++) {
    if (isCancelled(jobId)) throw new Error('CANCELLED')
    try {
      const res = await xhrGetBytes(url, headers, jobId)
      if (res.status === 200 || res.status === 206) return res
      lastErr = new Error(`Ошибка загрузки (HTTP ${res.status})`)
      if (res.status !== 403 && res.status !== 429 && res.status < 500) break
    } catch (e) {
      lastErr = e as Error
      if (lastErr.message === 'CANCELLED' || isCancelled(jobId)) throw new Error('CANCELLED')
    }
    if (attempt < 2) await sleep(attempt === 0 ? 400 : 900)
  }
  throw lastErr ?? new Error('Ошибка загрузки')
}

function parseTotalFromContentRange(cr?: string): number | undefined {
  if (!cr) return undefined
  const m = /bytes\s+\d+-\d+\/(\d+)/i.exec(cr)
  if (!m) return undefined
  const n = Number(m[1])
  return Number.isFinite(n) && n > 0 ? n : undefined
}

/**
 * Downloads a googlevideo / Range-gated file in 256 KB chunks into destUri.
 * YouTube IOS URLs reject single full-file GETs with HTTP 403, while chunked Range returns HTTP 206.
 */
async function downloadChunkedToFile(
  url: string,
  headers: Record<string, string> | undefined,
  destUri: string,
  knownLength: number | undefined,
  jobId: string
): Promise<number> {
  await FileSystem.deleteAsync(destUri, { idempotent: true }).catch(() => undefined)
  const file = new NextFile(destUri)
  file.create()
  const handle = file.open()
  let totalWritten = 0

  try {
    let totalSize = knownLength && knownLength > 0 ? knownLength : 0
    let offset = 0

    while (true) {
      if (isCancelled(jobId)) throw new Error('CANCELLED')
      const end = totalSize > 0 ? Math.min(offset + CHUNK_SIZE - 1, totalSize - 1) : offset + CHUNK_SIZE - 1
      const reqHeaders: Record<string, string> = {
        ...(headers ?? {}),
        Range: `bytes=${offset}-${end}`
      }
      const res = await xhrGetBytesWithRetry(url, reqHeaders, jobId)
      if (!res.bytes.byteLength) break
      handle.writeBytes(res.bytes)
      totalWritten += res.bytes.byteLength

      const parsedTotal = parseTotalFromContentRange(res.contentRange)
      if (parsedTotal) totalSize = parsedTotal

      if (res.status === 200) {
        // Server ignored Range and returned the full body
        break
      }
      offset += res.bytes.byteLength
      if (totalSize > 0 && offset >= totalSize) break
      if (res.bytes.byteLength < end - (offset - res.bytes.byteLength) + 1) break
    }
  } catch (e) {
    handle.close()
    await FileSystem.deleteAsync(destUri, { idempotent: true }).catch(() => undefined)
    throw e
  }

  handle.close()
  if (totalWritten <= 1024) {
    await FileSystem.deleteAsync(destUri, { idempotent: true }).catch(() => undefined)
    throw new Error('Скачан пустой или повреждённый файл')
  }
  return totalWritten
}

function resolvePlaylistUrl(ref: string, base: string): string {
  try {
    return new URL(ref, base).toString()
  } catch {
    return ref
  }
}

/**
 * Downloads an unencrypted HLS audio stream (SoundCloud fMP4 init+m4s or MP3/TS segments, or YouTube audio HLS)
 * into a single local audio file. Throws ENCRYPTED_HLS if DRM/AES encryption is detected so caller can fall back.
 */
async function downloadHlsToFile(
  m3u8Url: string,
  headers: Record<string, string> | undefined,
  destUriBase: string,
  jobId: string
): Promise<{ tmpPath: string; ext: string; sizeBytes: number }> {
  const fetchText = async (url: string): Promise<string> => {
    const r = await fetch(url, headers ? { headers } : undefined)
    if (!r.ok) throw new Error(`Ошибка плейлиста HLS (HTTP ${r.status})`)
    return r.text()
  }

  let playlistUrl = m3u8Url
  let playlistText = await fetchText(playlistUrl)
  if (isCancelled(jobId)) throw new Error('CANCELLED')

  // If master playlist, pick best audio variant URI
  if (/#EXT-X-MEDIA:.*TYPE=AUDIO/i.test(playlistText) || /#EXT-X-STREAM-INF/i.test(playlistText)) {
    const lines = playlistText.split(/\r?\n/)
    const audioLine =
      lines.find((l) => /#EXT-X-MEDIA:/i.test(l) && /TYPE=AUDIO/i.test(l) && /URI="([^"]+)"/i.test(l)) ??
      lines.find((l, i) => i > 0 && /#EXT-X-STREAM-INF/i.test(lines[i - 1]) && l.trim() && !l.startsWith('#'))
    if (audioLine) {
      const m = /URI="([^"]+)"/i.exec(audioLine)
      const nextRef = m ? m[1] : audioLine.trim()
      if (nextRef) {
        playlistUrl = resolvePlaylistUrl(nextRef, playlistUrl)
        playlistText = await fetchText(playlistUrl)
      }
    }
  }

  if (/#EXT-X-KEY:/i.test(playlistText) && !/#EXT-X-KEY:[^\r\n]*METHOD=NONE/i.test(playlistText)) {
    throw new Error('ENCRYPTED_HLS')
  }

  const lines = playlistText.split(/\r?\n/).map((l) => l.trim()).filter(Boolean)
  const mapLine = lines.find((l) => /^#EXT-X-MAP:/i.test(l))
  const mapUriMatch = mapLine ? /URI="([^"]+)"/i.exec(mapLine) : null
  const mapUri = mapUriMatch ? resolvePlaylistUrl(mapUriMatch[1], playlistUrl) : null
  const segments = lines
    .filter((l) => !l.startsWith('#'))
    .map((l) => resolvePlaylistUrl(l, playlistUrl))

  if (!segments.length) throw new Error('HLS плейлист пуст')

  const isMp4 = Boolean(mapUri) || segments.some((s) => /\.(?:m4s|mp4|aac)(?:$|\?)/i.test(s))
  const ext = isMp4 ? '.m4a' : '.mp3'
  const tmpPath = `${destUriBase}.tmp${ext}`
  await FileSystem.deleteAsync(tmpPath, { idempotent: true }).catch(() => undefined)

  const file = new NextFile(tmpPath)
  file.create()
  const handle = file.open()
  let totalWritten = 0

  try {
    const parts = mapUri ? [mapUri, ...segments] : segments
    for (const partUrl of parts) {
      if (isCancelled(jobId)) throw new Error('CANCELLED')
      const res = await xhrGetBytesWithRetry(partUrl, headers, jobId)
      if (!res.bytes.byteLength) continue
      handle.writeBytes(res.bytes)
      totalWritten += res.bytes.byteLength
    }
  } catch (e) {
    handle.close()
    await FileSystem.deleteAsync(tmpPath, { idempotent: true }).catch(() => undefined)
    throw e
  }

  handle.close()
  if (totalWritten <= 1024) {
    await FileSystem.deleteAsync(tmpPath, { idempotent: true }).catch(() => undefined)
    throw new Error('Скачан пустой или повреждённый HLS файл')
  }
  return { tmpPath, ext, sizeBytes: totalWritten }
}

async function tryDownloadStream(
  stream: ResolvedStream,
  trackSource: 'youtube' | 'soundcloud' | 'spotify',
  stemBase: string,
  jobId: string
): Promise<{ tmpPath: string; ext: string; sizeBytes: number }> {
  if (stream.isHls) {
    return downloadHlsToFile(stream.url, stream.headers, stemBase, jobId)
  }

  if (/googlevideo\.com/i.test(stream.url)) {
    const ext = pickAudioExt(stream.url, stream.matchedTrack?.source ?? trackSource)
    const tmpPath = `${stemBase}.tmp${ext}`
    try {
      const sizeBytes = await downloadChunkedToFile(stream.url, stream.headers, tmpPath, stream.contentLength, jobId)
      return { tmpPath, ext, sizeBytes }
    } catch (err) {
      if (isCancelled(jobId) || (err as Error).message === 'CANCELLED') throw new Error('CANCELLED')
      if (stream.hlsUrl) {
        return downloadHlsToFile(stream.hlsUrl, stream.headers, stemBase, jobId)
      }
      throw err
    }
  }

  // Standard progressive HTTP download (e.g. SoundCloud MP3/M4A), falling back to chunked Range on 403/206
  const ext = pickAudioExt(stream.url, stream.matchedTrack?.source ?? trackSource)
  const tmpPath = `${stemBase}.tmp${ext}`
  await FileSystem.deleteAsync(tmpPath, { idempotent: true }).catch(() => undefined)

  const dl = FileSystem.createDownloadResumable(
    stream.url,
    tmpPath,
    stream.headers ? { headers: stream.headers } : {}
  )
  activeDownloads.set(jobId, dl)
  const res = await dl.downloadAsync()
  activeDownloads.delete(jobId)

  if (isCancelled(jobId) || !res) {
    await FileSystem.deleteAsync(tmpPath, { idempotent: true }).catch(() => undefined)
    throw new Error('CANCELLED')
  }

  if (res.status === 403) {
    await FileSystem.deleteAsync(tmpPath, { idempotent: true }).catch(() => undefined)
    const sizeBytes = await downloadChunkedToFile(stream.url, stream.headers, tmpPath, stream.contentLength, jobId)
    return { tmpPath, ext, sizeBytes }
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
  return { tmpPath, ext, sizeBytes: tmpInfo.size ?? 0 }
}

interface OfflineState {
  entries: Record<string, OfflineEntry>
  settings: OfflineSettings
  queue: OfflineJob[]
  totalBytes: number
  initialized: boolean

  init: () => Promise<void>
  downloadTracks: (tracks: Track[]) => Promise<void>
  retryFailed: () => Promise<void>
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
      activeXhrs.delete(nextJob.id)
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
  const stemBase = `${AUDIO_DIR}${stem}`
  const quality = useOffline.getState().settings.quality
  const preferredSource = useTheme.getState().preferredSource
  let tmpPath = ''

  try {
    let usedStream: ResolvedStream | null = null
    let dlResult: { tmpPath: string; ext: string; sizeBytes: number } | null = null
    let lastError: Error | null = null

    // 1. Primary source (keeps YouTube itself working via chunked Range + ANDROID_VR + HLS fallback)
    try {
      const primary = await resolveMobileStream(track, false, preferredSource, quality)
      if (isCancelled(jobId)) throw new Error('CANCELLED')
      dlResult = await tryDownloadStream(primary, track.source, stemBase, jobId)
      usedStream = primary
    } catch (err) {
      lastError = err as Error
      if (isCancelled(jobId) || lastError.message === 'CANCELLED') throw new Error('CANCELLED')
    }

    // 2. Automatic cross-platform fallback (YouTube <-> SoundCloud) when mode is 'auto'
    if (!dlResult && preferredSource === 'auto' && !isCancelled(jobId)) {
      try {
        const alt = await resolveMobileStream(track, true, 'auto', quality)
        if (isCancelled(jobId)) throw new Error('CANCELLED')
        dlResult = await tryDownloadStream(alt, track.source, stemBase, jobId)
        usedStream = alt
      } catch (err) {
        const altErr = err as Error
        if (isCancelled(jobId) || altErr.message === 'CANCELLED') throw new Error('CANCELLED')
        if (!lastError || lastError.message === 'ENCRYPTED_HLS') lastError = altErr
      }
    }

    if (!dlResult || !usedStream) {
      throw lastError ?? new Error('Не удалось скачать трек')
    }

    tmpPath = dlResult.tmpPath
    const finalPath = `${stemBase}${dlResult.ext}`
    await FileSystem.deleteAsync(finalPath, { idempotent: true }).catch(() => undefined)
    await FileSystem.moveAsync({ from: tmpPath, to: finalPath })
    tmpPath = ''

    const audioSize = dlResult.sizeBytes

    // Best-effort cover download (non-fatal, max 3MB)
    let coverUri: string | undefined
    let coverBytes = 0
    const remoteCover = track.cover ?? usedStream.cover
    if (remoteCover && /^https:\/\//i.test(remoteCover) && !isCancelled(jobId)) {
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
    const duration = track.duration || usedStream.duration || 0
    if (!isCancelled(jobId)) {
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

    if (isCancelled(jobId)) {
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
        matchedSource: usedStream.matchedTrack?.source ?? track.matchedSource,
        matchedSourceUrl: usedStream.matchedTrack?.sourceUrl ?? track.matchedSourceUrl
      },
      audioUri: finalPath,
      coverUri,
      lyricsUri,
      sizeBytes: audioSize + coverBytes + lyricsBytes,
      quality,
      gainDb: usedStream.gainDb,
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
    if (isCancelled(jobId) || (err as Error)?.message === 'CANCELLED') {
      pendingTracks.delete(jobId)
      useOffline.setState((s) => ({ queue: s.queue.filter((j) => j.id !== jobId) }))
      return
    }
    const rawMsg = (err as Error)?.message || 'Ошибка загрузки'
    const msg =
      rawMsg === 'ENCRYPTED_HLS'
        ? 'Трек защищён DRM и недоступен для скачивания'
        : rawMsg.slice(0, 140)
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

      retryFailed: async () => {
        if (get().settings.offlineMode) {
          showSnack('Выключи офлайн-режим, чтобы повторить загрузку')
          return
        }
        const byId = useLibrary.getState().tracksById
        let retried = 0
        const nextQueue = get().queue.map((j) => {
          if (j.status !== 'error') return j
          const tr = pendingTracks.get(j.id) ?? byId[j.id]
          if (!tr) return j
          pendingTracks.set(j.id, tr)
          cancelledIds.delete(j.id)
          retried++
          return { ...j, status: 'queued' as const, error: undefined, queuedAt: Date.now() }
        })
        if (!retried) return
        set({ queue: nextQueue })
        showSnack(`Повторяем загрузку: ${retried}`)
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
        const xhr = activeXhrs.get(id)
        if (xhr) {
          activeXhrs.delete(id)
          try {
            xhr.abort()
          } catch {
            /* ignore */
          }
        }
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
        const xhrs = [...activeXhrs.values()]
        activeXhrs.clear()
        for (const xhr of xhrs) {
          try {
            xhr.abort()
          } catch {
            /* ignore */
          }
        }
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
