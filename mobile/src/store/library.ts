import AsyncStorage from '@react-native-async-storage/async-storage'
import { Platform } from 'react-native'
import { create } from 'zustand'
import { createJSONStorage, persist } from 'zustand/middleware'
import { bigStorage } from '../lib/bigStorage'
import { mobileSocial } from '../lib/social'
import type { Playlist, Track } from '../types'

interface LibraryState {
  tracksById: Record<string, Track>
  likedIds: string[]
  recentIds: string[]
  recentSearches: string[]
  playlists: Playlist[]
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
}

export const useLibrary = create<LibraryState>()(
  persist(
    (set, get) => ({
      tracksById: {},
      likedIds: [],
      recentIds: [],
      recentSearches: [],
      playlists: [],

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
        const has = get().likedIds.includes(track.id)
        const nowLiked = !has
        set((s) => {
          const prev = s.tracksById[track.id]
          const merged = prev
            ? { ...prev, ...track, cover: track.cover || prev.cover, album: track.album || prev.album, duration: track.duration || prev.duration }
            : track
          return {
            tracksById: { ...s.tracksById, [track.id]: merged },
            likedIds: has ? s.likedIds.filter((id) => id !== track.id) : [track.id, ...s.likedIds]
          }
        })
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
            nowLiked
          )
          .catch(() => undefined)
        return nowLiked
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

      deletePlaylist: (playlistId) =>
        set((s) => ({ playlists: s.playlists.filter((p) => p.id !== playlistId) }))
    }),
    { name: 'soundhub-mobile-library', storage: createJSONStorage(() => (Platform.OS === 'android' ? bigStorage : AsyncStorage)) }
  )
)
