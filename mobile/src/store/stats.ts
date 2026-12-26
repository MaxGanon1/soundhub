import AsyncStorage from '@react-native-async-storage/async-storage'
import { create } from 'zustand'
import { createJSONStorage, persist } from 'zustand/middleware'
import type { Track } from '../types'
import { clearRecap, countRecap } from './recap'

export interface ArtistStat {
  name: string
  plays: number
  seconds: number
  cover?: string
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
            artistPlays: {
              ...s.artistPlays,
              [aKey]: {
                name: prevA?.name || aName,
                plays: (prevA?.plays ?? 0) + 1,
                seconds: prevA?.seconds ?? 0,
                cover: track.cover ?? prevA?.cover
              }
            },
            trackPlays: {
              ...s.trackPlays,
              [track.id]: {
                track: { ...(prevT?.track ?? {}), ...track, cover: track.cover || prevT?.track?.cover },
                plays: (prevT?.plays ?? 0) + 1,
                seconds: prevT?.seconds ?? 0,
                lastPlayedAt: now
              }
            },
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
                cover: track.cover ?? prevA?.cover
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
    { name: 'soundhub-mobile-stats', storage: createJSONStorage(() => AsyncStorage) }
  )
)
