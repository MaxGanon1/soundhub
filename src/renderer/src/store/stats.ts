import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import type { Track } from '@shared/types'
import { safeStorage } from '@renderer/lib/safeStorage'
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
  sourcePlays: { youtube: number; soundcloud: number; local: number; spotify: number }
  dailySeconds: Record<string, number>
  history: RecentHistoryEntry[]
  recordPlay: (track: Track) => void
  addListeningSeconds: (track: Track, seconds: number) => void
  clearStats: () => void
  clearHistory: () => void
}

function getPrimaryArtist(artist: string): string {
  const clean = (artist || '').split(/[,&]| feat\.? | ft\.? /i)[0]?.trim()
  return clean || 'Unknown'
}

function artistKey(artist: string): string {
  return getPrimaryArtist(artist).toLowerCase()
}

function todayKey(d = new Date()): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

function pruneDaily(map: Record<string, number>): Record<string, number> {
  const keys = Object.keys(map).sort()
  if (keys.length <= 14) return map
  const out: Record<string, number> = {}
  for (const k of keys.slice(keys.length - 14)) out[k] = map[k]
  return out
}

// The counters are for the top lists: past these sizes the least played entries go, so the store cannot grow forever.
const MAX_TRACKS = 2000
const MAX_ARTISTS = 1500
const SLACK = 200

/** Most played tracks plus the last played ones. */
function capTracks(map: Record<string, TrackStat>): Record<string, TrackStat> {
  const all = Object.entries(map)
  if (all.length <= MAX_TRACKS + SLACK) return map
  const recent = all.slice().sort((a, b) => b[1].lastPlayedAt - a[1].lastPlayedAt).slice(0, 500)
  const top = all.sort((a, b) => b[1].plays - a[1].plays || b[1].seconds - a[1].seconds).slice(0, MAX_TRACKS - 500)
  return Object.fromEntries([...top, ...recent])
}

function capArtists(map: Record<string, ArtistStat>, keep: string): Record<string, ArtistStat> {
  const all = Object.entries(map)
  if (all.length <= MAX_ARTISTS + SLACK) return map
  const out = Object.fromEntries(all.sort((a, b) => b[1].seconds - a[1].seconds || b[1].plays - a[1].plays).slice(0, MAX_ARTISTS))
  out[keep] = map[keep]
  return out
}

export const useStats = create<StatsState>()(
  persist(
    (set) => ({
      totalSeconds: 0,
      totalPlays: 0,
      artistPlays: {},
      trackPlays: {},
      sourcePlays: { youtube: 0, soundcloud: 0, local: 0, spotify: 0 },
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
          const src = track.matchedSource ?? track.source
          const cleanTrack = { ...track, url: undefined }
          const nextHistory = [
            { trackId: track.id, playedAt: now },
            ...s.history.filter((h) => !(h.trackId === track.id && now - h.playedAt < 30_000))
          ].slice(0, 120)
          return {
            totalPlays: s.totalPlays + 1,
            sourcePlays: {
              ...s.sourcePlays,
              [src]: (s.sourcePlays[src] ?? 0) + 1
            },
            artistPlays: capArtists({
              ...s.artistPlays,
              [aKey]: {
                name: prevA?.name || aName,
                plays: (prevA?.plays ?? 0) + 1,
                seconds: prevA?.seconds ?? 0,
                cover: track.cover ?? prevA?.cover
              }
            }, aKey),
            trackPlays: capTracks({
              ...s.trackPlays,
              [track.id]: {
                track: { ...(prevT?.track ?? {}), ...cleanTrack, cover: cleanTrack.cover ?? prevT?.track?.cover },
                plays: (prevT?.plays ?? 0) + 1,
                seconds: prevT?.seconds ?? 0,
                lastPlayedAt: now
              }
            }),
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
          const cleanTrack = { ...track, url: undefined }
          return {
            totalSeconds: s.totalSeconds + seconds,
            dailySeconds: pruneDaily({
              ...s.dailySeconds,
              [tk]: (s.dailySeconds[tk] ?? 0) + seconds
            }),
            artistPlays: capArtists({
              ...s.artistPlays,
              [aKey]: {
                name: prevA?.name || aName,
                plays: prevA?.plays ?? 0,
                seconds: (prevA?.seconds ?? 0) + seconds,
                cover: track.cover ?? prevA?.cover
              }
            }, aKey),
            trackPlays: capTracks({
              ...s.trackPlays,
              [track.id]: {
                track: { ...(prevT?.track ?? {}), ...cleanTrack, cover: cleanTrack.cover ?? prevT?.track?.cover },
                plays: prevT?.plays ?? 0,
                seconds: (prevT?.seconds ?? 0) + seconds,
                lastPlayedAt: Date.now()
              }
            })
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
          sourcePlays: { youtube: 0, soundcloud: 0, local: 0, spotify: 0 },
          dailySeconds: {}
        })
      },

      clearHistory: () => set({ history: [] })
    }),
    // listening seconds arrive every 10 s: written once a minute, on pause and on quit
    { name: 'soundhub-stats', storage: safeStorage(60_000) }
  )
)
