import AsyncStorage from '@react-native-async-storage/async-storage'
import { create } from 'zustand'
import { createJSONStorage, persist } from 'zustand/middleware'
import { artistNames, byBlocked } from '../lib/tasteCore'
import type { WaveMode } from '../lib/waveMode'
import type { Track } from '../types'

interface TasteState {
  /** Artists the user asked not to recommend. Search, likes and own playlists are not affected. */
  blocked: string[]
  block: (artist: string) => void
  unblock: (artist: string) => void
  waveMode: WaveMode
}

export const useTaste = create<TasteState>()(
  persist(
    (set) => ({
      blocked: [],
      waveMode: 'all',
      block: (artist) => set((s) => ({ blocked: [artist, ...s.blocked.filter((x) => x.toLowerCase() !== artist.toLowerCase())] })),
      unblock: (artist) => set((s) => ({ blocked: s.blocked.filter((x) => x !== artist) }))
    }),
    { name: 'soundhub-mobile-taste', storage: createJSONStorage(() => AsyncStorage) }
  )
)

export const isBlocked = (tr: Pick<Track, 'artist'>): boolean => byBlocked(tr.artist, useTaste.getState().blocked)
export const allowed = (list: Track[]): Track[] => list.filter((t) => !isBlocked(t))

/** The name to block for a song: its first artist, spelled as in the song. */
export function mainArtist(tr: Track): string {
  const first = artistNames(tr.artist)[0] ?? ''
  return tr.artist.slice(0, first.length).toLowerCase() === first ? tr.artist.slice(0, first.length) : first
}
