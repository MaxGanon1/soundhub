import { create } from 'zustand'
import type { AlbumSummary, ArtistSummary, MixCardData, SourceFilter, SpotifyImportResult, Track } from '@shared/types'
import { safeSetItem } from '@renderer/lib/safeStorage'

export type LibraryTab = 'playlists' | 'albums' | 'artists' | 'tracks'

export type View =
  | { name: 'home' }
  | { name: 'search' }
  | { name: 'library'; tab?: LibraryTab }
  | { name: 'collection'; id: string }
  | { name: 'remote-playlist'; source: 'youtube' | 'soundcloud'; playlistId: string; title?: string; cover?: string }
  | { name: 'mix'; mix: MixCardData }
  | { name: 'mood'; id: string }
  | { name: 'artist'; artistId?: string; artistName: string }
  | { name: 'online-album'; albumId: string; title?: string }
  | { name: 'social'; tab?: 'chat' | 'friends' | 'profile' | 'support'; peerId?: string }
  | { name: 'market'; tab?: 'shop' | 'contest' | 'leaderboard' | 'orders'; giftTo?: string }
  | { name: 'recent' }
  | { name: 'downloads' }
  | { name: 'stats' }
  | { name: 'settings'; tab?: 'general' | 'accounts' | 'library' | 'updates' | 'donate' }
  | { name: 'admin'; tab?: 'users' | 'support' | 'donators' | 'market' }

export interface Toast {
  id: number
  message: string
  kind: 'info' | 'error' | 'success'
  action?: { label: string; run: () => void }
}

export interface MenuState {
  x: number
  y: number
  track: Track
  playlistId?: string
  index?: number
}

export interface SavePopoverState {
  x: number
  y: number
  track: Track
}

export interface CachedOnlineSearch {
  key: string
  tracks: Track[]
  artists?: ArtistSummary[]
  albums?: AlbumSummary[]
  errors: Partial<Record<'soundcloud' | 'spotify' | 'youtube', string>>
  spotifyImport?: SpotifyImportResult
}

const RECENT_KEY = 'soundhub.recentSearches'
const MAX_RECENT = 8

function loadRecentSearches(): string[] {
  try {
    const raw = localStorage.getItem(RECENT_KEY)
    if (!raw) return []
    const arr = JSON.parse(raw)
    return Array.isArray(arr) ? arr.filter((x): x is string => typeof x === 'string' && x.trim().length > 0).slice(0, MAX_RECENT) : []
  } catch {
    return []
  }
}

function saveRecentSearches(items: string[]): void {
  try {
    localStorage.setItem(RECENT_KEY, JSON.stringify(items))
  } catch {
    /* ignore quota errors */
  }
}

/** Icons only. */
export const SIDEBAR_COLLAPSED = 68
export const SIDEBAR_DEFAULT = 224
export const PANEL_DEFAULT = 340

const clamp = (n: number, min: number, max: number): number => Math.min(max, Math.max(min, Math.round(n)))
const clampSidebar = (w: number): number => (w < 140 ? SIDEBAR_COLLAPSED : clamp(w, 190, 380))
const clampPanel = (w: number): number => clamp(w, 280, 520)

function loadWidth(key: string, fallback: number, fit: (w: number) => number): number {
  const n = Number(localStorage.getItem(key))
  return n > 0 ? fit(n) : fallback
}

interface UIState {
  sidebarWidth: number
  /** Shared by the queue, now playing and friends panels. */
  panelWidth: number
  setSidebarWidth: (w: number) => void
  setPanelWidth: (w: number) => void
  history: View[]
  cursor: number
  searchQuery: string
  searchTrigger: number
  recentSearches: string[]
  onlineCache: CachedOnlineSearch | null
  filter: SourceFilter
  queueOpen: boolean
  nowPlayingOpen: boolean
  friendsOpen: boolean
  fullscreenOpen: boolean
  toasts: Toast[]
  menu: MenuState | null
  /** Song whose story card is open */
  storyTrack: Track | null
  savePopover: SavePopoverState | null
  navigate: (v: View) => void
  back: () => void
  forward: () => void
  setSearch: (q: string) => void
  triggerSearch: () => void
  addRecentSearch: (q: string) => void
  removeRecentSearch: (q: string) => void
  clearRecentSearches: () => void
  setOnlineCache: (c: CachedOnlineSearch | null) => void
  setFilter: (f: SourceFilter) => void
  toggleQueue: (open?: boolean) => void
  toggleNowPlaying: (open?: boolean) => void
  toggleFriends: (open?: boolean) => void
  toggleFullscreen: (open?: boolean) => void
  openMenu: (m: MenuState) => void
  closeMenu: () => void
  openSavePopover: (p: SavePopoverState) => void
  closeSavePopover: () => void
  pushToast: (message: string, kind?: Toast['kind'], action?: Toast['action']) => void
  dismissToast: (id: number) => void
}

let toastSeq = 0
const MAX_HISTORY = 60

export const useUI = create<UIState>()((set, get) => ({
  sidebarWidth: loadWidth('soundhub.sidebarWidth', SIDEBAR_DEFAULT, clampSidebar),
  panelWidth: loadWidth('soundhub.panelWidth', PANEL_DEFAULT, clampPanel),
  setSidebarWidth: (w) => {
    const sidebarWidth = clampSidebar(w)
    if (sidebarWidth === get().sidebarWidth) return
    safeSetItem('soundhub.sidebarWidth', String(sidebarWidth))
    set({ sidebarWidth })
  },
  setPanelWidth: (w) => {
    const panelWidth = clampPanel(w)
    if (panelWidth === get().panelWidth) return
    safeSetItem('soundhub.panelWidth', String(panelWidth))
    set({ panelWidth })
  },
  history: [{ name: 'home' }],
  cursor: 0,
  searchQuery: '',
  searchTrigger: 0,
  recentSearches: loadRecentSearches(),
  onlineCache: null,
  filter: 'all',
  queueOpen: false,
  nowPlayingOpen: false,
  friendsOpen: false,
  fullscreenOpen: false,
  toasts: [],
  menu: null,
  storyTrack: null,
  savePopover: null,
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
  addRecentSearch: (q) => {
    const clean = q.trim()
    if (clean.length < 2 || /^(https?:\/\/|spotify:)/i.test(clean)) return
    const next = [clean, ...get().recentSearches.filter((x) => x.toLowerCase() !== clean.toLowerCase())].slice(0, MAX_RECENT)
    saveRecentSearches(next)
    set({ recentSearches: next })
  },
  removeRecentSearch: (q) => {
    const next = get().recentSearches.filter((x) => x.toLowerCase() !== q.toLowerCase())
    saveRecentSearches(next)
    set({ recentSearches: next })
  },
  clearRecentSearches: () => {
    saveRecentSearches([])
    set({ recentSearches: [] })
  },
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
  openMenu: (m) => set({ menu: m, savePopover: null }),
  closeMenu: () => set({ menu: null }),
  openSavePopover: (p) => set({ savePopover: p, menu: null }),
  closeSavePopover: () => set({ savePopover: null }),
  pushToast: (message, kind = 'info', action) => {
    const id = ++toastSeq
    set((s) => ({ toasts: [...s.toasts, { id, message, kind, action }].slice(-4) }))
    setTimeout(() => get().dismissToast(id), action ? 7000 : 3800)
  },
  dismissToast: (id) => set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) }))
}))

export const useView = (): View => useUI((s) => s.history[s.cursor])

export function toast(message: string, kind?: Toast['kind'], action?: Toast['action']): void {
  // an error from the main process arrives as "Error invoking remote method 'x': Error: text"; people should see only the text
  useUI.getState().pushToast(String(message ?? '').replace(/^Error invoking remote method '[^']+': (Error: )?/, ''), kind, action)
}
