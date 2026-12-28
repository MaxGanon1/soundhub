import type { Track } from '@shared/types'
import { artistNames, byBlocked, mixLists, pickSeeds, shuffle } from '@shared/taste'
import { knownWave, onlyNew, tunedWave, type WaveMode } from '@shared/waveMode'
import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import { safeSetItem, safeStorage } from '@renderer/lib/safeStorage'
import { useLibrary } from './library'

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
    { name: 'soundhub-taste', storage: safeStorage() }
  )
)

export const isBlocked = (tr: Pick<Track, 'artist'>): boolean => byBlocked(tr.artist, useTaste.getState().blocked)
export const allowed = (list: Track[]): Track[] => list.filter((t) => !isBlocked(t))

/** The name to block for a song: its first artist, spelled as in the song. */
export function mainArtist(tr: Track): string {
  const first = artistNames(tr.artist)[0] ?? ''
  return tr.artist.slice(0, first.length).toLowerCase() === first ? tr.artist.slice(0, first.length) : first
}

/** Next part of the endless wave: new songs around what the user plays and likes, plus a few liked ones. */
export async function nextWave(queued: Track[], start = false): Promise<Track[]> {
  const lib = useLibrary.getState()
  const known = (ids: string[]): Track[] => allowed(ids.map((id) => lib.byId[id]).filter((t): t is Track => Boolean(t)))
  const recent = known(lib.recentTracks)
  const liked = known(lib.likedIds)
  const mode = useTaste.getState().waveMode
  if (mode === 'known' && liked.length + recent.length > 5) return knownWave([...liked, ...recent], queued)
  const seeds = pickSeeds(recent, liked, 4)
  const skip = new Set([...queued.map((t) => t.id), ...lib.recentTracks.slice(0, 40)])
  if (mode === 'calm' || mode === 'energy' || mode === 'fresh') {
    const { artists, videoIds } = moodSeeds()
    const tuned = await tunedWave(mode, queued, videoIds, [...liked, ...recent], skip, {
      radio: (id, list) => window.soundhub.discover.getMixTracks({ kind: 'radio', seedArtists: [], seedTrackIds: [id], list }),
      mix: (mood) => window.soundhub.discover.getMixTracks({ kind: 'mood', mood, seedArtists: artists, seedTrackIds: videoIds })
    })
    if (tuned.length > 4) return allowed(tuned)
  }
  const lists = await Promise.all(
    seeds.map((s) => {
      // a Spotify song that already plays from YouTube has a proper radio there
      const vid = s.source === 'spotify' ? /[?&]v=([\w-]{11})/.exec(s.matchedSourceUrl ?? '')?.[1] : undefined
      const t: Track = vid ? { ...s, id: `yt:${vid}`, source: 'youtube' } : s
      return (t.source === 'youtube' || t.source === 'soundcloud'
        ? window.soundhub.catalog.getRadio({ track: t, excludeIds: [...skip], limit: 12 })
        : window.soundhub.discover.getMixTracks({ kind: 'discover', seedArtists: [mainArtist(t)], limit: 12 })
      ).catch(() => [] as Track[])
    })
  )
  if (!seeds.length) lists.push(await window.soundhub.discover.getMixTracks({ kind: 'friday', seedArtists: [], limit: 20 }).catch(() => []))
  const fresh = mixLists((mode === 'fresh' ? onlyNew(lists, [...liked, ...recent]) : lists).map((l) => allowed(l).filter((t) => !t.duration || (t.duration > 45 && t.duration < 720))), skip, 14)
  // every sixth song is one the user already loves
  const loved = mode === 'fresh' ? [] : shuffle(liked.filter((t) => !skip.has(t.id)))
  // SoundCloud starts in half a second, YouTube takes several: begin with the fast one while the rest gets ready
  const quick = !start ? -1 : fresh.findIndex((t) => t.source === 'soundcloud')
  if (quick > 0) fresh.unshift(...fresh.splice(quick, 1))
  return fresh.flatMap((t, i) => (i % 5 === 4 && loved.length ? [t, loved.pop() as Track] : [t]))
}

// The next wave is put together ahead of time and kept between launches, so the button starts it at once.
const READY_KEY = 'soundhub-next-wave'
const READY_TTL = 24 * 3600_000
let ready: Track[] = []
let job: Promise<Track[]> | null = null
let jobMode: WaveMode = 'all'

/** The wave that will play on the next press; made now if there is none yet. */
export function prepareWave(playing: Track[] = []): Promise<Track[]> {
  const mode = useTaste.getState().waveMode
  if (job && jobMode === mode) return job
  jobMode = mode
  const mine = (async () => {
    if (!ready.length) {
      const saved = JSON.parse((localStorage.getItem(READY_KEY)) ?? 'null') as { at: number; mode?: WaveMode; list: Track[] } | null
      if (saved && (saved.mode ?? 'all') === mode && Date.now() - saved.at < READY_TTL) ready = saved.list
    }
    ready = allowed(ready)
    if (ready.length < 5) {
      const made = await nextWave(playing, true)
      if (useTaste.getState().waveMode !== mode) return made // tuned to something else meanwhile
      ready = made
      const { likedIds, recentTracks } = useLibrary.getState()
      // without a taste to go by it is only a stopgap: not worth keeping
      if (likedIds.length || recentTracks.length) safeSetItem(READY_KEY, JSON.stringify({ at: Date.now(), mode, list: ready }))
    }
    return ready
  })()
    .catch(() => [] as Track[])
    .finally(() => {
      if (job === mine) job = null
    })
  job = mine
  return mine
}

/** The wave got another tuning: what was prepared does not fit any more. */
export function forgetWave(): void {
  ready = []
  localStorage.removeItem(READY_KEY)
}

/** Hands the prepared wave over and forgets it. */
export async function takeWave(): Promise<Track[]> {
  const list = await prepareWave()
  ready = []
  localStorage.removeItem(READY_KEY)
  return list
}

/** What a mood mix is built around: songs with a YouTube copy, one per artist, and every artist the user listens to. */
export function moodSeeds(): { artists: string[]; videoIds: string[] } {
  const lib = useLibrary.getState()
  const known = (ids: string[]): Track[] => allowed(ids.map((id) => lib.byId[id]).filter((t): t is Track => Boolean(t)))
  const recent = known(lib.recentTracks)
  const liked = known(lib.likedIds)
  const videoIds = pickSeeds(recent, liked, 60)
    .map((t) => (t.id.startsWith('yt:') ? t.id.slice(3) : /[?&]v=([\w-]{11})/.exec(t.matchedSourceUrl ?? '')?.[1]))
    .filter((v): v is string => Boolean(v))
  // a single name each, the most played first
  const count = new Map<string, number>()
  for (const t of [...recent, ...liked]) count.set(mainArtist(t), (count.get(mainArtist(t)) ?? 0) + 1)
  return { artists: [...count].sort((a, b) => b[1] - a[1]).map(([a]) => a).filter(Boolean), videoIds: videoIds.slice(0, 12) }
}
