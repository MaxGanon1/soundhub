import AsyncStorage from '@react-native-async-storage/async-storage'
import { create } from 'zustand'
import { createJSONStorage, persist } from 'zustand/middleware'
import type { Playlist, Track } from '../types'

interface LibraryState {
  tracksById: Record<string, Track>
  likedIds: string[]
  recentIds: string[]
  playlists: Playlist[]
  rememberTracks: (tracks: Track[]) => void
  toggleLike: (track: Track) => boolean
  pushRecent: (track: Track) => void
  createPlaylist: (name: string, trackIds?: string[]) => string
  addToPlaylist: (playlistId: string, track: Track) => void
  deletePlaylist: (playlistId: string) => void
}

export const useLibrary = create<LibraryState>()(
  persist(
    (set, get) => ({
      tracksById: {},
      likedIds: [],
      recentIds: [],
      playlists: [],

      rememberTracks: (tracks) =>
        set((s) => {
          const next = { ...s.tracksById }
          for (const tr of tracks) next[tr.id] = { ...(next[tr.id] ?? {}), ...tr }
          return { tracksById: next }
        }),

      toggleLike: (track) => {
        const has = get().likedIds.includes(track.id)
        set((s) => ({
          tracksById: { ...s.tracksById, [track.id]: track },
          likedIds: has ? s.likedIds.filter((id) => id !== track.id) : [track.id, ...s.likedIds]
        }))
        return !has
      },

      pushRecent: (track) =>
        set((s) => ({
          tracksById: { ...s.tracksById, [track.id]: track },
          recentIds: [track.id, ...s.recentIds.filter((id) => id !== track.id)].slice(0, 60)
        })),

      createPlaylist: (name, trackIds = []) => {
        const id = `pl-${Date.now()}`
        const now = Date.now()
        set((s) => ({
          playlists: [
            { id, name: name.trim() || 'Новый плейлист', createdAt: now, updatedAt: now, trackIds },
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

      deletePlaylist: (playlistId) =>
        set((s) => ({ playlists: s.playlists.filter((p) => p.id !== playlistId) }))
    }),
    { name: 'soundhub-mobile-library', storage: createJSONStorage(() => AsyncStorage) }
  )
)
