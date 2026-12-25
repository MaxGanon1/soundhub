import { create } from 'zustand'
import type { ArtistSummary, MixCardData, SourceFilter, SpotifyImportResult, Track } from '@shared/types'

export type LibraryTab = 'playlists' | 'albums' | 'artists' | 'tracks'

export type View =
  | { name: 'home' }
  | { name: 'search' }
  | { name: 'library'; tab?: LibraryTab }
  | { name: 'collection'; id: string }
  | { name: 'remote-playlist'; source: 'youtube' | 'soundcloud'; playlistId: string; title?: string; cover?: string }
  | { name: 'mix'; mix: MixCardData }
  | { name: 'artist'; artistId?: string; artistName: string }
  | { name: 'online-album'; albumId: string; title?: string }
  | { name: 'social'; tab?: 'chat' | 'friends' | 'profile' | 'support'; peerId?: string }
  | { name: 'settings'; tab?: 'general' | 'accounts' | 'library' | 'updates' | 'donate' }
  | { name: 'admin'; tab?: 'users' | 'support' | 'donators' }

export interface Toast {
  id: number
  message: string
  kind: 'info' | 'error' | 'success'
}

export interface MenuState {
  x: number
  y: number
  track: Track
  playlistId?: string
  index?: number
}

export interface CachedOnlineSearch {
  key: string
  tracks: Track[]
  artists?: ArtistSummary[]
  errors: Partial<Record<'soundcloud' | 'spotify' | 'youtube', string>>
  spotifyImport?: SpotifyImportResult
}

interface UIState {
  history: View[]
  cursor: number
  searchQuery: string
  searchTrigger: number
  onlineCache: CachedOnlineSearch | null
  filter: SourceFilter
  queueOpen: boolean
  nowPlayingOpen: boolean
  friendsOpen: boolean
  fullscreenOpen: boolean
  toasts: Toast[]
  menu: MenuState | null
  navigate: (v: View) => void
  back: () => void
  forward: () => void
  setSearch: (q: string) => void
  triggerSearch: () => void
  setOnlineCache: (c: CachedOnlineSearch | null) => void
  setFilter: (f: SourceFilter) => void
  toggleQueue: (open?: boolean) => void
  toggleNowPlaying: (open?: boolean) => void
  toggleFriends: (open?: boolean) => void
  toggleFullscreen: (open?: boolean) => void
  openMenu: (m: MenuState) => void
  closeMenu: () => void
  pushToast: (message: string, kind?: Toast['kind']) => void
  dismissToast: (id: number) => void
}

let toastSeq = 0
const MAX_HISTORY = 60

export const useUI = create<UIState>()((set, get) => ({
  history: [{ name: 'home' }],
  cursor: 0,
  searchQuery: '',
  searchTrigger: 0,
  onlineCache: null,
  filter: 'all',
  queueOpen: false,
  nowPlayingOpen: false,
  friendsOpen: false,
  fullscreenOpen: false,
  toasts: [],
  menu: null,
  navigate: (v) => {
    const { history, cursor } = get()
    if (JSON.stringify(history[cursor]) === JSON.stringify(v)) return
    const h = [...history.slice(0, cursor + 1), v].slice(-MAX_HISTORY)
    set({ history: h, cursor: h.length - 1, menu: null })
  },
  back: () => set((s) => ({ cursor: Math.max(0, s.cursor - 1) })),
  forward: () => set((s) => ({ cursor: Math.min(s.history.length - 1, s.cursor + 1) })),
  setSearch: (q) => set({ searchQuery: q }),
  triggerSearch: () => set((s) => ({ searchTrigger: s.searchTrigger + 1 })),
  setOnlineCache: (onlineCache) => set({ onlineCache }),
  setFilter: (f) => set({ filter: f }),
  toggleQueue: (open) =>
    set((s) => {
      const next = open ?? !s.queueOpen
      return { queueOpen: next, nowPlayingOpen: next ? false : s.nowPlayingOpen, friendsOpen: next ? false : s.friendsOpen }
    }),
  toggleNowPlaying: (open) =>
    set((s) => {
      const next = open ?? !s.nowPlayingOpen
      return { nowPlayingOpen: next, queueOpen: next ? false : s.queueOpen, friendsOpen: next ? false : s.friendsOpen }
    }),
  toggleFriends: (open) =>
    set((s) => {
      const next = open ?? !s.friendsOpen
      return { friendsOpen: next, queueOpen: next ? false : s.queueOpen, nowPlayingOpen: next ? false : s.nowPlayingOpen }
    }),
  toggleFullscreen: (open) => set((s) => ({ fullscreenOpen: open ?? !s.fullscreenOpen })),
  openMenu: (m) => set({ menu: m }),
  closeMenu: () => set({ menu: null }),
  pushToast: (message, kind = 'info') => {
    const id = ++toastSeq
    set((s) => ({ toasts: [...s.toasts, { id, message, kind }].slice(-4) }))
    setTimeout(() => get().dismissToast(id), 3800)
  },
  dismissToast: (id) => set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) }))
}))

export const useView = (): View => useUI((s) => s.history[s.cursor])

export function toast(message: string, kind?: Toast['kind']): void {
  useUI.getState().pushToast(message, kind)
}
