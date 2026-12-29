import AsyncStorage from '@react-native-async-storage/async-storage'
import { Platform } from 'react-native'
import { create } from 'zustand'
import { createJSONStorage, persist } from 'zustand/middleware'
import { bigStorage } from '../lib/bigStorage'
import { mobileSocial } from '../lib/social'
import { moveItem, putBack } from '../lib/trackTools'
import type { Playlist, Track } from '../types'
import { useOffline } from './offline'
import { showSnack } from './snack'
import { useTheme } from './theme'

const ru = (): boolean => useTheme.getState().lang === 'ru'
const undo = (run: () => void): { label: string; run: () => void } => ({ label: ru() ? 'Вернуть' : 'Undo', run })
const removedText = (n: number, one: string, oneEn: string): string => (n > 1 ? (ru() ? `Удалено песен: ${n}` : `Songs removed: ${n}`) : ru() ? one : oneEn)

interface LibraryState {
  tracksById: Record<string, Track>
  likedIds: string[]
  recentIds: string[]
  recentSearches: string[]
  playlists: Playlist[]
  /** Account the likes and playlists belong to; null until the first sign-in. */
  owner: string | null
  /** Likes and removals the server has not confirmed yet; the sync sends them again and does not undo them. */
  likeOps: Record<string, 'add' | 'remove'>
  /** Playlists deleted here or on another device: the sync does not bring them back. */
  deletedPlaylists: string[]
  rememberTracks: (tracks: Track[]) => void
  toggleLike: (track: Track) => boolean
  pushRecent: (track: Track) => void
  clearRecent: () => void
  addRecentSearch: (q: string) => void
  removeRecentSearch: (q: string) => void
  clearRecentSearches: () => void
  createPlaylist: (name: string, trackIds?: string[], cover?: string) => string
  addToPlaylist: (playlistId: string, track: Track) => void
  toggleTrackInPlaylist: (playlistId: string, track: Track) => boolean
  deletePlaylist: (playlistId: string) => void
  /** Removes likes; can be undone from the message */
  unlike: (ids: string[]) => void
  addManyToPlaylist: (playlistId: string, tracks: Track[]) => number
  removeFromPlaylist: (playlistId: string, ids: string[]) => void
  /** Puts the song `from` in the place of the song `to` */
  reorderPlaylist: (playlistId: string, from: string, to: string) => void
  renamePlaylist: (playlistId: string, name: string) => void
  /** Empty or missing name takes the playlist out of its folder */
  setPlaylistFolder: (playlistId: string, folder?: string) => void
}

export const useLibrary = create<LibraryState>()(
  persist(
    (set, get) => ({
      tracksById: {},
      likedIds: [],
      recentIds: [],
      recentSearches: [],
      playlists: [],
      owner: null,
      likeOps: {},
      deletedPlaylists: [],

      rememberTracks: (tracks) =>
        set((s) => {
          const next = { ...s.tracksById }
          for (const tr of tracks) {
            const prev = next[tr.id]
            next[tr.id] = prev
              ? {
                  ...prev,
                  ...tr,
                  cover: tr.cover || prev.cover,
                  album: tr.album || prev.album,
                  duration: tr.duration || prev.duration
                }
              : tr
          }
          return { tracksById: next }
        }),

      toggleLike: (track) => {
        if (get().likedIds.includes(track.id)) {
          get().unlike([track.id])
          return false
        }
        set((s) => {
          const prev = s.tracksById[track.id]
          const merged = prev
            ? { ...prev, ...track, cover: track.cover || prev.cover, album: track.album || prev.album, duration: track.duration || prev.duration }
            : track
          return {
            tracksById: { ...s.tracksById, [track.id]: merged },
            likedIds: [track.id, ...s.likedIds],
            likeOps: { ...s.likeOps, [track.id]: 'add' }
          }
        })
        const off = useOffline.getState()
        if (!off.settings.offlineMode) {
          void mobileSocial
            .setAccountLike(
              {
                id: track.id,
                source: track.source,
                title: track.title,
                artist: track.artist,
                cover: track.cover,
                sourceUrl: track.sourceUrl,
                duration: Math.round(track.duration || 0)
              },
              true
            )
            .then(() => settleLikes([track.id], 'add'), () => undefined)
          if (off.settings.autoDownloadLikes && !off.isDownloaded(track.id)) {
            void off.downloadTracks([track])
          }
        }
        return true
      },

      unlike: (ids) => {
        const before = get().likedIds
        const gone = ids.filter((id) => before.includes(id))
        if (!gone.length) return
        const mark = (op: 'add' | 'remove'): Record<string, 'add' | 'remove'> => ({ ...get().likeOps, ...Object.fromEntries(gone.map((id) => [id, op])) })
        set({ likedIds: before.filter((id) => !gone.includes(id)), likeOps: mark('remove') })
        const offlineMode = useOffline.getState().settings.offlineMode
        const remote = offlineMode ? Promise.resolve([]) : mobileSocial.removeAccountLikes(gone)
        if (!offlineMode) void remote.then(() => settleLikes(gone, 'remove'), () => undefined)
        showSnack(
          removedText(gone.length, 'Убрано из любимых', 'Removed from Liked'),
          undo(() => {
            set((s) => ({ likedIds: putBack(before, s.likedIds, gone), likeOps: mark('add') }))
            if (!useOffline.getState().settings.offlineMode) {
              // the removal did not get through: the sync sends these likes again
              void remote.then((rows) => mobileSocial.restoreAccountLikes(rows)).then(() => settleLikes(gone, 'add'), () => undefined)
            }
          })
        )
      },

      pushRecent: (track) =>
        set((s) => {
          const prev = s.tracksById[track.id]
          const merged = prev
            ? { ...prev, ...track, cover: track.cover || prev.cover, album: track.album || prev.album, duration: track.duration || prev.duration }
            : track
          return {
            tracksById: { ...s.tracksById, [track.id]: merged },
            recentIds: [track.id, ...s.recentIds.filter((id) => id !== track.id)].slice(0, 60)
          }
        }),

      clearRecent: () => set({ recentIds: [] }),

      addRecentSearch: (q) => {
        const clean = q.trim()
        if (clean.length < 2) return
        set((s) => ({
          recentSearches: [
            clean,
            ...s.recentSearches.filter((x) => x.toLowerCase() !== clean.toLowerCase())
          ].slice(0, 8)
        }))
      },

      removeRecentSearch: (q) =>
        set((s) => ({ recentSearches: s.recentSearches.filter((x) => x.toLowerCase() !== q.toLowerCase()) })),

      clearRecentSearches: () => set({ recentSearches: [] }),

      createPlaylist: (name, trackIds = [], cover) => {
        const id = `pl-${Date.now()}${Math.random().toString(36).slice(2, 6)}`
        const now = Date.now()
        set((s) => ({
          playlists: [
            { id, name: name.trim() || 'Новый плейлист', cover, createdAt: now, updatedAt: now, trackIds },
            ...s.playlists
          ]
        }))
        return id
      },

      addToPlaylist: (playlistId, track) =>
        set((s) => ({
          tracksById: { ...s.tracksById, [track.id]: track },
          playlists: s.playlists.map((p) =>
            p.id === playlistId && !p.trackIds.includes(track.id)
              ? { ...p, trackIds: [...p.trackIds, track.id], cover: p.cover ?? track.cover, updatedAt: Date.now() }
              : p
          )
        })),

      toggleTrackInPlaylist: (playlistId, track) => {
        const pl = get().playlists.find((p) => p.id === playlistId)
        if (!pl) return false
        const has = pl.trackIds.includes(track.id)
        set((s) => ({
          tracksById: { ...s.tracksById, [track.id]: track },
          playlists: s.playlists.map((p) =>
            p.id === playlistId
              ? {
                  ...p,
                  trackIds: has ? p.trackIds.filter((id) => id !== track.id) : [...p.trackIds, track.id],
                  cover: has ? p.cover : p.cover ?? track.cover,
                  updatedAt: Date.now()
                }
              : p
          )
        }))
        return !has
      },

      addManyToPlaylist: (playlistId, tracks) => {
        const has = new Set(get().playlists.find((p) => p.id === playlistId)?.trackIds)
        const fresh = tracks.filter((t, i) => !has.has(t.id) && tracks.findIndex((x) => x.id === t.id) === i)
        get().rememberTracks(fresh)
        set((s) => ({
          playlists: s.playlists.map((p) =>
            p.id === playlistId ? { ...p, trackIds: [...p.trackIds, ...fresh.map((t) => t.id)], cover: p.cover ?? fresh[0]?.cover, updatedAt: Date.now() } : p
          )
        }))
        return fresh.length
      },

      removeFromPlaylist: (playlistId, ids) => {
        const before = get().playlists.find((p) => p.id === playlistId)?.trackIds
        if (!before || !ids.length) return
        const put = (trackIds: string[]): void => {
          set((s) => ({ playlists: s.playlists.map((p) => (p.id === playlistId ? { ...p, trackIds, updatedAt: Date.now() } : p)) }))
        }
        put(before.filter((id) => !ids.includes(id)))
        showSnack(removedText(ids.length, 'Убрано из плейлиста', 'Removed from the playlist'), undo(() => put(before)))
      },

      reorderPlaylist: (playlistId, from, to) =>
        set((s) => ({
          playlists: s.playlists.map((p) => {
            const a = p.trackIds.indexOf(from)
            const b = p.trackIds.indexOf(to)
            return p.id === playlistId && a >= 0 && b >= 0 && a !== b ? { ...p, trackIds: moveItem(p.trackIds, a, b), updatedAt: Date.now() } : p
          })
        })),

      renamePlaylist: (playlistId, name) =>
        set((s) => ({
          playlists: s.playlists.map((p) => (p.id === playlistId && name.trim() ? { ...p, name: name.trim(), updatedAt: Date.now() } : p))
        })),

      setPlaylistFolder: (playlistId, folder) =>
        set((s) => ({
          playlists: s.playlists.map((p) => (p.id === playlistId ? { ...p, folder: folder?.trim().slice(0, 60) || undefined, updatedAt: Date.now() } : p))
        })),

      deletePlaylist: (playlistId) => {
        const at = get().playlists.findIndex((p) => p.id === playlistId)
        const gone = get().playlists[at]
        if (!gone) return
        set((s) => ({ playlists: s.playlists.filter((p) => p.id !== playlistId), deletedPlaylists: [...s.deletedPlaylists.filter((id) => id !== playlistId), playlistId].slice(-300) }))
        showSnack(
          ru() ? `Плейлист «${gone.name}» удалён` : `Playlist ${gone.name} deleted`,
          undo(() =>
            set((s) => {
              if (s.playlists.some((p) => p.id === playlistId)) return {}
              const next = s.playlists.slice()
              next.splice(at, 0, gone)
              return { playlists: next, deletedPlaylists: s.deletedPlaylists.filter((id) => id !== playlistId) }
            })
          )
        )
      }
    }),
    { name: 'soundhub-mobile-library', storage: createJSONStorage(() => (Platform.OS === 'android' ? bigStorage : AsyncStorage)) }
  )
)

/** The server has it: the change no longer needs to be sent again. */
export function settleLikes(ids: string[], op: 'add' | 'remove'): void {
  useLibrary.setState((s) => {
    const likeOps = { ...s.likeOps }
    for (const id of ids) if (likeOps[id] === op) delete likeOps[id]
    return { likeOps }
  })
}
