import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import type { LibraryFolder, LibrarySnapshot, Playlist, ScanProgress, Track } from '@shared/types'
import { moveItem, putBack } from '@shared/trackTools'
import { tr } from '@renderer/lib/i18n'
import { safeStorage } from '@renderer/lib/safeStorage'
import { useOffline } from './offline'
import { toast } from './ui'

interface LibraryState {
  tracks: Track[]
  remoteTracks: Record<string, Track>
  byId: Record<string, Track>
  folders: LibraryFolder[]
  loaded: boolean
  scan: ScanProgress | null
  playlists: Playlist[]
  pinned: string[]
  likedIds: string[]
  recentTracks: string[]
  recentCollections: string[]
  /** Account whose likes and playlists are kept here; null while nobody has signed in. */
  owner: string | null
  /** Playlists deleted here or on another device of the account: the sync never brings these back. */
  deletedPlaylists: string[]

  load: () => Promise<void>
  addFolder: () => Promise<void>
  removeFolder: (path: string) => Promise<void>
  rescan: () => Promise<void>
  applySnapshot: (s: LibrarySnapshot) => void
  rememberTrack: (t: Track) => void
  rememberTracks: (ts: Track[]) => void
  updateRemoteTrack: (id: string, patch: Partial<Track>) => void

  createPlaylist: (name?: string, trackIds?: string[], meta?: { cover?: string; sourceUrl?: string }) => string
  renamePlaylist: (id: string, name: string) => void
  /** Empty or missing name takes the playlist out of its folder */
  setPlaylistFolder: (id: string, folder?: string) => void
  deletePlaylist: (id: string) => void
  addToPlaylist: (id: string, trackIds: string[]) => void
  /** Removes the rows with these numbers; can be undone from the message */
  removeFromPlaylist: (id: string, rows: number[]) => void
  toggleTrackInPlaylist: (id: string, track: Track) => boolean
  reorderPlaylist: (id: string, fromIndex: number, toIndex: number) => void
  togglePin: (id: string) => void
  toggleLike: (track: Track) => boolean
  /** Removes likes; can be undone from the message */
  unlike: (ids: string[]) => void
  addLikedTracks: (tracks: Track[]) => number
  isLiked: (id: string) => boolean
  pushRecentTrack: (id: string) => void
  clearRecentTracks: () => void
  pushRecentCollection: (id: string) => void
  /** Forgets what came from the account; files from this computer and playlists of them stay. */
  clearAccountData: () => void
}

const uid = (): string => Math.random().toString(36).slice(2, 9) + Date.now().toString(36)
const MAX_REMOTE_TRACKS = 2500
/** Playlists put back with "undo": the account may still list them as deleted until the next upload. */
export const restoredPlaylists = new Set<string>()
/** Songs nothing refers to always get this much room, however big the likes and playlists are. */
const MIN_LOOSE_TRACKS = 300

function stripTransient(t: Track): Track {
  const { url: _u, ...rest } = t
  return rest
}

function mergeById(localTracks: Track[], remoteTracks: Record<string, Track>): Record<string, Track> {
  const map: Record<string, Track> = { ...remoteTracks }
  for (const t of localTracks) map[t.id] = t
  return map
}

/** Songs whose data is gone are not shown, so a row on screen is not always the same number in the playlist. */
function visibleRows(ids: string[], byId: Record<string, Track>): number[] {
  return ids.flatMap((id, i) => (byId[id] ? [i] : []))
}

function isValidSource(source: string): boolean {
  return source === 'local' || source === 'soundcloud' || source === 'spotify' || source === 'youtube'
}

function pruneRemoteTracks(
  remote: Record<string, Track>,
  playlists: Playlist[],
  recentIds: string[],
  likedIds: string[] = [],
  /** Just added: the playlist or like that refers to them is written right after */
  fresh: string[] = []
): Record<string, Track> {
  const keys = Object.keys(remote)
  if (keys.length <= MAX_REMOTE_TRACKS) return remote
  const keep = new Set<string>([...recentIds, ...likedIds, ...fresh])
  for (const p of playlists) for (const id of p.trackIds) keep.add(id)
  const out: Record<string, Track> = {}
  let kept = 0
  for (const id of keep) {
    if (!remote[id]) continue
    out[id] = remote[id]
    kept++
  }
  // of the songs nothing refers to, the oldest go first
  const rest = keys
    .filter((k) => !out[k])
    .sort((a, b) => (remote[b].addedAt ?? 0) - (remote[a].addedAt ?? 0))
    .slice(0, Math.max(MIN_LOOSE_TRACKS, MAX_REMOTE_TRACKS - kept))
  for (const k of rest) out[k] = remote[k]
  return out
}

export const useLibrary = create<LibraryState>()(
  persist(
    (set, get) => ({
      tracks: [],
      remoteTracks: {},
      byId: {},
      folders: [],
      loaded: false,
      scan: null,
      playlists: [],
      pinned: [],
      likedIds: [],
      recentTracks: [],
      recentCollections: [],
      owner: null,
      deletedPlaylists: [],

      applySnapshot: (s) =>
        set((st) => ({
          tracks: s.tracks,
          folders: s.folders,
          byId: mergeById(s.tracks, st.remoteTracks),
          loaded: true
        })),
      rememberTrack: (t) => {
        if (t.source === 'local') return
        const clean = stripTransient(t)
        set((st) => {
          const prev = st.remoteTracks[clean.id]
          const merged: Track = {
            ...prev,
            ...clean,
            cover: clean.cover ?? prev?.cover,
            album: clean.album ?? prev?.album,
            duration: clean.duration || prev?.duration || 0
          }
          const remoteTracks = pruneRemoteTracks(
            { ...st.remoteTracks, [clean.id]: merged },
            st.playlists,
            st.recentTracks,
            st.likedIds,
            [clean.id]
          )
          return { remoteTracks, byId: mergeById(st.tracks, remoteTracks) }
        })
      },
      rememberTracks: (ts) => {
        const remotes = ts.filter((t) => t.source !== 'local')
        if (!remotes.length) return
        set((st) => {
          const next = { ...st.remoteTracks }
          for (const t of remotes) {
            const clean = stripTransient(t)
            const prev = next[clean.id]
            next[clean.id] = {
              ...prev,
              ...clean,
              cover: clean.cover ?? prev?.cover,
              album: clean.album ?? prev?.album,
              duration: clean.duration || prev?.duration || 0
            }
          }
          const remoteTracks = pruneRemoteTracks(next, st.playlists, st.recentTracks, st.likedIds, remotes.map((t) => t.id))
          return { remoteTracks, byId: mergeById(st.tracks, remoteTracks) }
        })
      },
      updateRemoteTrack: (id, patch) => {
        set((st) => {
          const existing = st.remoteTracks[id]
          if (!existing) return {}
          const remoteTracks = { ...st.remoteTracks, [id]: { ...existing, ...patch } }
          return { remoteTracks, byId: mergeById(st.tracks, remoteTracks) }
        })
      },
      load: async () => {
        get().applySnapshot(await window.soundhub.library.get())
      },
      addFolder: async () => {
        const before = get().tracks.length
        try {
          get().applySnapshot(await window.soundhub.library.addFolder())
          const added = get().tracks.length - before
          if (added > 0) toast(`Added ${added} tracks to your library`, 'success')
        } catch (e) {
          toast(`Scan failed: ${(e as Error).message}`, 'error')
        } finally {
          set({ scan: null })
        }
      },
      removeFolder: async (path) => {
        get().applySnapshot(await window.soundhub.library.removeFolder(path))
      },
      rescan: async () => {
        try {
          get().applySnapshot(await window.soundhub.library.rescan())
          toast('Library is up to date', 'success')
        } catch (e) {
          toast(`Scan failed: ${(e as Error).message}`, 'error')
        } finally {
          set({ scan: null })
        }
      },

      createPlaylist: (name, trackIds = [], meta) => {
        const now = Date.now()
        // importing the same link again refreshes the playlist made from it instead of adding a copy
        const same = meta?.sourceUrl ? get().playlists.find((p) => p.sourceUrl === meta.sourceUrl) : undefined
        if (same) {
          set((s) => ({
            playlists: s.playlists.map((p) => (p.id === same.id ? { ...p, cover: meta?.cover ?? p.cover, trackIds, updatedAt: now } : p))
          }))
          return same.id
        }
        const id = 'pl:' + uid()
        set((s) => ({
          playlists: [
            ...s.playlists,
            {
              id,
              name: name ?? `My Playlist #${s.playlists.length + 1}`,
              cover: meta?.cover,
              sourceUrl: meta?.sourceUrl,
              createdAt: now,
              updatedAt: now,
              trackIds
            }
          ],
          pinned: [...s.pinned, id]
        }))
        return id
      },
      renamePlaylist: (id, name) =>
        set((s) => ({
          playlists: s.playlists.map((p) => (p.id === id ? { ...p, name: name.trim() || p.name, updatedAt: Date.now() } : p))
        })),
      setPlaylistFolder: (id, folder) =>
        set((s) => ({
          playlists: s.playlists.map((p) => (p.id === id ? { ...p, folder: folder?.trim().slice(0, 60) || undefined, updatedAt: Date.now() } : p))
        })),
      deletePlaylist: (id) => {
        const { playlists, pinned } = get()
        const at = playlists.findIndex((p) => p.id === id)
        if (at < 0) return
        const gone = playlists[at]
        set((s) => ({
          playlists: s.playlists.filter((p) => p.id !== id),
          pinned: s.pinned.filter((x) => x !== id),
          recentCollections: s.recentCollections.filter((x) => x !== id),
          deletedPlaylists: [...s.deletedPlaylists.filter((x) => x !== id), id].slice(-300)
        }))
        toast(tr('toast.playlistDeleted'), 'info', {
          label: tr('toast.undo'),
          run: () =>
            set((s) => {
              if (s.playlists.some((p) => p.id === id)) return {}
              restoredPlaylists.add(id)
              const next = s.playlists.slice()
              next.splice(at, 0, gone)
              return {
                playlists: next,
                pinned: pinned.includes(id) ? putBack(pinned, s.pinned, [id]) : s.pinned,
                deletedPlaylists: s.deletedPlaylists.filter((x) => x !== id)
              }
            })
        })
      },
      addToPlaylist: (id, trackIds) =>
        set((s) => ({
          playlists: s.playlists.map((p) =>
            p.id === id ? { ...p, trackIds: [...p.trackIds, ...trackIds], updatedAt: Date.now() } : p
          )
        })),
      removeFromPlaylist: (id, rows) => {
        const before = get().playlists.find((p) => p.id === id)?.trackIds
        if (!before || !rows.length) return
        const put = (trackIds: string[]): void => {
          set((s) => ({ playlists: s.playlists.map((p) => (p.id === id ? { ...p, trackIds, updatedAt: Date.now() } : p)) }))
        }
        const shown = visibleRows(before, get().byId)
        const drop = new Set(rows.map((r) => shown[r]))
        put(before.filter((_, i) => !drop.has(i)))
        toast(rows.length > 1 ? tr('toast.removedMany', { n: rows.length }) : tr('toast.removedFromPlaylist'), 'info', { label: tr('toast.undo'), run: () => put(before) })
      },
      toggleTrackInPlaylist: (id, track) => {
        if (track.source !== 'local') get().rememberTrack(track)
        let added = false
        set((s) => ({
          playlists: s.playlists.map((p) => {
            if (p.id !== id) return p
            const exists = p.trackIds.includes(track.id)
            if (exists) {
              added = false
              return { ...p, trackIds: p.trackIds.filter((tid) => tid !== track.id), updatedAt: Date.now() }
            }
            added = true
            return { ...p, trackIds: [...p.trackIds, track.id], updatedAt: Date.now() }
          })
        }))
        return added
      },
      reorderPlaylist: (id, fromIndex, toIndex) =>
        set((s) => ({
          playlists: s.playlists.map((p) => {
            if (p.id !== id) return p
            const shown = visibleRows(p.trackIds, s.byId)
            const from = shown[fromIndex]
            const to = shown[toIndex]
            if (from === to || from === undefined || to === undefined) return p
            return { ...p, trackIds: moveItem(p.trackIds, from, to), updatedAt: Date.now() }
          })
        })),
      togglePin: (id) =>
        set((s) => ({ pinned: s.pinned.includes(id) ? s.pinned.filter((x) => x !== id) : [...s.pinned, id] })),
      unlike: (ids) => {
        const before = get().likedIds
        const gone = ids.filter((id) => before.includes(id))
        if (!gone.length) return
        set({ likedIds: before.filter((id) => !gone.includes(id)) })
        // songs from the computer are not in the account; without an account nothing is there
        const remoteIds = gone.filter((id) => get().byId[id]?.source !== 'local')
        const off = useOffline.getState()
        const remote = off.isEffectiveOffline()
          ? (remoteIds.forEach((id) => off.queuePendingLike(id, false)), Promise.resolve([]))
          : window.soundhub.social.removeAccountLikes(remoteIds).catch(() => {
              remoteIds.forEach((id) => off.queuePendingLike(id, false))
              return []
            })
        toast(gone.length > 1 ? tr('toast.removedMany', { n: gone.length }) : tr('toast.unliked'), 'info', {
          label: tr('toast.undo'),
          run: () => {
            set((s) => ({ likedIds: putBack(before, s.likedIds, gone) }))
            void remote.then((rows) => window.soundhub.social.restoreAccountLikes(rows)).catch(() => undefined)
          }
        })
      },
      toggleLike: (track) => {
        if (track.source !== 'local') get().rememberTrack(track)
        if (get().likedIds.includes(track.id)) {
          get().unlike([track.id])
          return false
        }
        set((s) => ({ likedIds: [track.id, ...s.likedIds] }))
        const off = useOffline.getState()
        if (track.source === 'youtube' || track.source === 'soundcloud' || track.source === 'spotify') {
          const payload = {
            id: track.id,
            source: track.source,
            title: track.title,
            artist: track.artist,
            cover: track.cover,
            sourceUrl: track.sourceUrl,
            duration: Math.max(0, Math.round(track.duration || 0))
          }
          if (off.isEffectiveOffline()) {
            off.queuePendingLike(track.id, true, payload)
          } else {
            void window.soundhub.social.setAccountLike(payload, true).catch(() => {
              off.queuePendingLike(track.id, true, payload)
            })
          }
          if (off.settings.autoDownloadLikes && !off.isEffectiveOffline() && !off.isDownloaded(track.id)) {
            void off.downloadTracks([track])
          }
        }
        return true
      },
      addLikedTracks: (tracks) => {
        if (!tracks.length) return 0
        get().rememberTracks(tracks)
        let added = 0
        const addedTracks: Track[] = []
        set((s) => {
          const existing = new Set(s.likedIds)
          const fresh: string[] = []
          for (const tr of tracks) {
            if (!tr?.id || existing.has(tr.id)) continue
            existing.add(tr.id)
            fresh.push(tr.id)
            addedTracks.push(tr)
          }
          added = fresh.length
          if (added === 0) return {}
          return { likedIds: [...fresh, ...s.likedIds] }
        })
        const remote = addedTracks
          .filter((tr) => tr.source === 'youtube' || tr.source === 'soundcloud' || tr.source === 'spotify')
          .map((tr) => ({
            id: tr.id,
            source: tr.source as 'youtube' | 'soundcloud' | 'spotify',
            title: tr.title,
            artist: tr.artist,
            cover: tr.cover,
            sourceUrl: tr.sourceUrl,
            duration: Math.max(0, Math.round(tr.duration || 0))
          }))
        if (remote.length > 0) {
          void window.soundhub.social.bulkUpsertAccountLikes(remote).catch(() => undefined)
        }
        return added
      },
      isLiked: (id) => get().likedIds.includes(id),
      pushRecentTrack: (id) => set((s) => ({ recentTracks: [id, ...s.recentTracks.filter((x) => x !== id)].slice(0, 50) })),
      clearRecentTracks: () => set({ recentTracks: [] }),
      pushRecentCollection: (id) =>
        set((s) => ({ recentCollections: [id, ...s.recentCollections.filter((x) => x !== id)].slice(0, 20) })),
      clearAccountData: () =>
        set((s) => {
          // songs from this computer are never in remoteTracks
          const own = (id: string): boolean => !s.remoteTracks[id]
          const playlists = s.playlists
            .map((p) => ({ ...p, trackIds: p.trackIds.filter(own) }))
            .filter((p) => p.trackIds.length > 0)
          const gone = new Set(s.playlists.filter((p) => !playlists.some((x) => x.id === p.id)).map((p) => p.id))
          return {
            owner: null,
            deletedPlaylists: [],
            remoteTracks: {},
            byId: mergeById(s.tracks, {}),
            playlists,
            likedIds: s.likedIds.filter(own),
            pinned: s.pinned.filter((x) => !gone.has(x)),
            recentTracks: s.recentTracks.filter(own),
            recentCollections: s.recentCollections.filter((x) => !gone.has(x))
          }
        })
    }),
    {
      name: 'soundhub-library',
      storage: safeStorage(),
      partialize: (s) => ({
        owner: s.owner,
        deletedPlaylists: s.deletedPlaylists,
        remoteTracks: s.remoteTracks,
        playlists: s.playlists,
        pinned: s.pinned,
        likedIds: s.likedIds,
        recentTracks: s.recentTracks,
        recentCollections: s.recentCollections
      }),
      onRehydrateStorage: () => (state) => {
        if (!state) return
        const cleaned: Record<string, Track> = {}
        for (const [id, t] of Object.entries(state.remoteTracks)) {
          if (t && isValidSource(t.source)) cleaned[id] = t
        }
        state.remoteTracks = cleaned
        state.byId = mergeById(state.tracks, state.remoteTracks)
        if (!Array.isArray(state.deletedPlaylists)) state.deletedPlaylists = []
      }
    }
  )
)
