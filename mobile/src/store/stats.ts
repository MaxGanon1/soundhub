import AsyncStorage from '@react-native-async-storage/async-storage'
import { AppState, Platform } from 'react-native'
import { create } from 'zustand'
import { createJSONStorage, persist } from 'zustand/middleware'
import { bigStorage } from '../lib/bigStorage'
import type { Track } from '../types'
import { clearRecap, countRecap } from './recap'

export interface ArtistStat {
  name: string
  plays: number
  seconds: number
  cover?: string
  lastPlayedAt?: number
}

export interface TrackStat {
  track: Track
  plays: number
  seconds: number
  lastPlayedAt: number
}

export interface RecentHistoryEntry {
  trackId: string
  playedAt: number
}

interface StatsState {
  totalSeconds: number
  totalPlays: number
  artistPlays: Record<string, ArtistStat>
  trackPlays: Record<string, TrackStat>
  sourcePlays: { youtube: number; soundcloud: number }
  dailySeconds: Record<string, number>
  history: RecentHistoryEntry[]
  recordPlay: (track: Track) => void
  addListeningSeconds: (track: Track, seconds: number) => void
  clearStats: () => void
  clearHistory: () => void
}

function getPrimaryArtist(artist: string): string {
  const clean = (artist || '').split(/[,&]| feat\.? /i)[0]?.trim()
  return clean || 'Unknown'
}

function artistKey(artist: string): string {
  return getPrimaryArtist(artist).toLowerCase()
}

function todayKey(d = new Date()): string {
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${y}-${m}-${day}`
}

function pruneDaily(map: Record<string, number>): Record<string, number> {
  const keys = Object.keys(map).sort()
  if (keys.length <= 14) return map
  const keep = keys.slice(keys.length - 14)
  const out: Record<string, number> = {}
  for (const k of keep) out[k] = map[k]
  return out
}

/** Keeps the `top` most listened and the `recent` latest; does nothing until the list has outgrown that by a quarter. */
export function capStats<T extends { plays: number; seconds: number; lastPlayedAt?: number }>(map: Record<string, T>, top: number, recent: number): Record<string, T> {
  const keys = Object.keys(map)
  if (keys.length <= (top + recent) * 1.25) return map
  const keep = new Set([
    ...keys.slice().sort((a, b) => map[b].seconds - map[a].seconds || map[b].plays - map[a].plays).slice(0, top),
    ...keys.slice().sort((a, b) => (map[b].lastPlayedAt ?? 0) - (map[a].lastPlayedAt ?? 0)).slice(0, recent)
  ])
  return Object.fromEntries(keys.filter((k) => keep.has(k)).map((k) => [k, map[k]]))
}

// The whole store is one long text: it is written once a minute at most, and when playing stops or the app is left.
const disk = Platform.OS === 'android' ? bigStorage : AsyncStorage
let waiting: [string, string] | null = null
let wroteAt = 0

export function flushStats(): void {
  if (!waiting) return
  const [key, value] = waiting
  waiting = null
  wroteAt = Date.now()
  void disk.setItem(key, value).catch(() => undefined)
}

const slowStorage = {
  getItem: (key: string) => disk.getItem(key),
  setItem: (key: string, value: string): void => {
    waiting = [key, value]
    if (Date.now() - wroteAt > 60_000) flushStats()
  },
  removeItem: (key: string) => disk.removeItem(key)
}

AppState.addEventListener('change', (st) => {
  if (st !== 'active') flushStats()
})

export const useStats = create<StatsState>()(
  persist(
    (set) => ({
      totalSeconds: 0,
      totalPlays: 0,
      artistPlays: {},
      trackPlays: {},
      sourcePlays: { youtube: 0, soundcloud: 0 },
      dailySeconds: {},
      history: [],

      recordPlay: (track) => {
        countRecap(track, 0, 1)
        set((s) => {
          const now = Date.now()
          const aName = getPrimaryArtist(track.artist)
          const aKey = artistKey(track.artist)
          const prevA = s.artistPlays[aKey]
          const prevT = s.trackPlays[track.id]
          const src =
            track.matchedSource === 'youtube' || track.source === 'youtube'
              ? 'youtube'
              : 'soundcloud'
          const nextHistory = [
            { trackId: track.id, playedAt: now },
            ...(s.history ?? []).filter((h) => !(h.trackId === track.id && now - h.playedAt < 30_000))
          ].slice(0, 120)
          return {
            totalPlays: s.totalPlays + 1,
            sourcePlays: {
              ...s.sourcePlays,
              [src]: (s.sourcePlays[src] ?? 0) + 1
            },
            artistPlays: capStats({
              ...s.artistPlays,
              [aKey]: {
                name: prevA?.name || aName,
                plays: (prevA?.plays ?? 0) + 1,
                seconds: prevA?.seconds ?? 0,
                cover: track.cover ?? prevA?.cover,
                lastPlayedAt: now
              }
            }, 500, 100),
            trackPlays: capStats({
              ...s.trackPlays,
              [track.id]: {
                track: { ...(prevT?.track ?? {}), ...track, cover: track.cover || prevT?.track?.cover },
                plays: (prevT?.plays ?? 0) + 1,
                seconds: prevT?.seconds ?? 0,
                lastPlayedAt: now
              }
            }, 1000, 300),
            history: nextHistory
          }
        })
      },

      addListeningSeconds: (track, seconds) => {
        if (seconds <= 0) return
        countRecap(track, seconds, 0)
        set((s) => {
          const aName = getPrimaryArtist(track.artist)
          const aKey = artistKey(track.artist)
          const prevA = s.artistPlays[aKey]
          const prevT = s.trackPlays[track.id]
          const tk = todayKey()
          const nextDaily = pruneDaily({
            ...s.dailySeconds,
            [tk]: (s.dailySeconds[tk] ?? 0) + seconds
          })
          return {
            totalSeconds: s.totalSeconds + seconds,
            dailySeconds: nextDaily,
            artistPlays: {
              ...s.artistPlays,
              [aKey]: {
                name: prevA?.name || aName,
                plays: prevA?.plays ?? 0,
                seconds: (prevA?.seconds ?? 0) + seconds,
                cover: track.cover ?? prevA?.cover,
                lastPlayedAt: Date.now()
              }
            },
            trackPlays: {
              ...s.trackPlays,
              [track.id]: {
                track: { ...(prevT?.track ?? {}), ...track },
                plays: prevT?.plays ?? 0,
                seconds: (prevT?.seconds ?? 0) + seconds,
                lastPlayedAt: Date.now()
              }
            }
          }
        })
      },

      clearStats: () => {
        clearRecap()
        set({
          totalSeconds: 0,
          totalPlays: 0,
          artistPlays: {},
          trackPlays: {},
          sourcePlays: { youtube: 0, soundcloud: 0 },
          dailySeconds: {}
        })
      },

      clearHistory: () => set({ history: [] })
    }),
    { name: 'soundhub-mobile-stats', storage: createJSONStorage(() => slowStorage) }
  )
)
