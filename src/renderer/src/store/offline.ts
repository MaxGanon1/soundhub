import { create } from 'zustand'
import type { OfflineEntry, OfflineJob, OfflineSettings, OfflineSnapshot, SharedTrackPayload, Track } from '@shared/types'
import { safeSetItem } from '@renderer/lib/safeStorage'
import { toast } from './ui'

const PENDING_LIKES_KEY = 'soundhub-offline-pending-likes'

interface PendingLikeOp {
  id: string
  liked: boolean
  track?: SharedTrackPayload
  at: number
}

function loadPendingLikes(): PendingLikeOp[] {
  try {
    const raw = localStorage.getItem(PENDING_LIKES_KEY)
    if (!raw) return []
    const parsed = JSON.parse(raw)
    return Array.isArray(parsed) ? parsed.filter((x) => x && typeof x.id === 'string' && typeof x.liked === 'boolean') : []
  } catch {
    return []
  }
}

function savePendingLikes(ops: PendingLikeOp[]): void {
  safeSetItem(PENDING_LIKES_KEY, JSON.stringify(ops.slice(-500)))
}

let unsubIpc: (() => void) | null = null
let netBound = false
let flushingLikes = false

interface OfflineState {
  entries: Record<string, OfflineEntry>
  entryList: OfflineEntry[]
  queue: OfflineJob[]
  settings: OfflineSettings
  totalBytes: number
  networkOnline: boolean
  loaded: boolean

  applySnapshot: (snap: OfflineSnapshot) => void
  init: () => () => void
  downloadTracks: (tracks: Track[]) => Promise<void>
  removeTrack: (id: string) => Promise<void>
  removeTracks: (ids: string[]) => Promise<void>
  retryFailed: () => Promise<void>
  cancelAll: () => Promise<void>
  clearAll: () => Promise<void>
  setSettings: (patch: Partial<OfflineSettings>) => Promise<void>
  toggleOfflineMode: () => Promise<void>
  isDownloaded: (id: string) => boolean
  getEntry: (id: string) => OfflineEntry | undefined
  getJob: (id: string) => OfflineJob | undefined
  isEffectiveOffline: () => boolean
  queuePendingLike: (id: string, liked: boolean, track?: SharedTrackPayload) => void
  flushPendingLikes: () => Promise<void>
}

export const useOffline = create<OfflineState>()((set, get) => ({
  entries: {},
  entryList: [],
  queue: [],
  settings: {
    offlineMode: false,
    quality: 'economy',
    autoDownloadLikes: false
  },
  totalBytes: 0,
  networkOnline: typeof navigator !== 'undefined' ? navigator.onLine : true,
  loaded: false,

  applySnapshot: (snap) => {
    const entries: Record<string, OfflineEntry> = {}
    for (const e of snap.entries) entries[e.id] = e
    set({
      entries,
      entryList: snap.entries,
      queue: snap.queue,
      settings: snap.settings,
      totalBytes: snap.totalBytes,
      loaded: true
    })
  },

  init: () => {
    void window.soundhub.offline
      .getSnapshot()
      .then((snap) => get().applySnapshot(snap))
      .catch(() => set({ loaded: true }))

    if (!unsubIpc) {
      unsubIpc = window.soundhub.offline.onUpdated((snap) => get().applySnapshot(snap))
    }

    const onOnline = (): void => {
      set({ networkOnline: true })
      if (!get().settings.offlineMode) {
        void get().flushPendingLikes()
      }
    }
    const onOffline = (): void => {
      set({ networkOnline: false })
    }
    if (!netBound) {
      netBound = true
      window.addEventListener('online', onOnline)
      window.addEventListener('offline', onOffline)
    }

    if (navigator.onLine && !get().settings.offlineMode) {
      void get().flushPendingLikes()
    }

    return () => {
      if (unsubIpc) {
        unsubIpc()
        unsubIpc = null
      }
      if (netBound) {
        window.removeEventListener('online', onOnline)
        window.removeEventListener('offline', onOffline)
        netBound = false
      }
    }
  },

  downloadTracks: async (tracks) => {
    const eligible = tracks.filter((tr) => tr && tr.source !== 'local' && !get().entries[tr.id])
    if (!eligible.length) {
      toast('Все выбранные треки уже скачаны', 'info')
      return
    }
    if (get().isEffectiveOffline()) {
      toast('Выключи офлайн-режим, чтобы скачать треки', 'error')
      return
    }
    try {
      const snap = await window.soundhub.offline.downloadTracks(eligible)
      get().applySnapshot(snap)
      toast(
        eligible.length === 1
          ? `Скачиваем «${eligible[0].title}»…`
          : `Добавлено в очередь загрузки: ${eligible.length}`,
        'info'
      )
    } catch (e) {
      toast((e as Error).message || 'Не удалось начать загрузку', 'error')
    }
  },

  removeTrack: async (id) => {
    try {
      const snap = await window.soundhub.offline.removeTrack(id)
      get().applySnapshot(snap)
      toast('Удалено из скачанного', 'info')
    } catch (e) {
      toast((e as Error).message || 'Не удалось удалить файл', 'error')
    }
  },

  removeTracks: async (ids) => {
    if (!ids.length) return
    try {
      const snap = await window.soundhub.offline.removeTracks(ids)
      get().applySnapshot(snap)
    } catch (e) {
      toast((e as Error).message || 'Не удалось удалить файлы', 'error')
    }
  },

  retryFailed: async () => {
    try {
      const snap = await window.soundhub.offline.retryFailed()
      get().applySnapshot(snap)
      toast('Повторяем загрузку неудавшихся треков…', 'info')
    } catch {
      /* ignore */
    }
  },

  cancelAll: async () => {
    try {
      const snap = await window.soundhub.offline.cancelAll()
      get().applySnapshot(snap)
      toast('Очередь загрузки отменена', 'info')
    } catch {
      /* ignore */
    }
  },

  clearAll: async () => {
    try {
      const snap = await window.soundhub.offline.clearAll()
      get().applySnapshot(snap)
      toast('Все скачанные треки удалены', 'success')
    } catch (e) {
      toast((e as Error).message || 'Не удалось очистить хранилище', 'error')
    }
  },

  setSettings: async (patch) => {
    try {
      const snap = await window.soundhub.offline.setSettings(patch)
      get().applySnapshot(snap)
      if (patch.offlineMode === false && get().networkOnline) {
        void get().flushPendingLikes()
      }
    } catch (e) {
      toast((e as Error).message || 'Не удалось сохранить настройки', 'error')
    }
  },

  toggleOfflineMode: async () => {
    const next = !get().settings.offlineMode
    await get().setSettings({ offlineMode: next })
    toast(next ? 'Офлайн-режим включён' : 'Офлайн-режим выключен', 'info')
  },

  isDownloaded: (id) => Boolean(get().entries[id]),
  getEntry: (id) => get().entries[id],
  getJob: (id) => get().queue.find((j) => j.id === id),
  isEffectiveOffline: () => get().settings.offlineMode || !get().networkOnline,

  queuePendingLike: (id, liked, track) => {
    const list = loadPendingLikes().filter((x) => x.id !== id)
    list.push({ id, liked, track, at: Date.now() })
    savePendingLikes(list)
  },

  flushPendingLikes: async () => {
    if (flushingLikes || get().isEffectiveOffline()) return
    const ops = loadPendingLikes()
    if (!ops.length) return
    flushingLikes = true
    const remaining: PendingLikeOp[] = []
    try {
      for (const op of ops) {
        try {
          if (op.liked && op.track) {
            await window.soundhub.social.setAccountLike(op.track, true)
          } else if (!op.liked) {
            await window.soundhub.social.removeAccountLikes([op.id])
          }
        } catch {
          remaining.push(op)
        }
      }
      savePendingLikes(remaining)
    } finally {
      flushingLikes = false
    }
  }
}))
