import AsyncStorage from '@react-native-async-storage/async-storage'
import { useLibrary } from '../store/library'
import { allowed, mainArtist } from '../store/taste'
import type { Track } from '../types'
import { getFridayDropsMobile, getMixedArtistTracks } from './catalog'
import { getSoundCloudRelated } from './soundcloud'
import { mixLists, pickSeeds, shuffle } from './tasteCore'
import { extractYouTubeVideoId, getYouTubeMusicRadio } from './ytmusic'

/** Songs similar to this one. */
export function relatedTo(t: Track, limit: number): Promise<Track[]> {
  const vid = t.source === 'youtube' ? extractYouTubeVideoId(t.id) : t.matchedSource === 'youtube' ? extractYouTubeVideoId(t.matchedSourceUrl ?? '') : null
  if (vid) return getYouTubeMusicRadio(vid, limit)
  if (t.source === 'soundcloud') return getSoundCloudRelated(t.sourceUrl || t.id, limit)
  return getMixedArtistTracks([mainArtist(t)], limit).then((r) => r.tracks)
}

/** Next part of the endless wave: new songs around what the user plays and likes, plus a few liked ones. */
export async function nextWave(queued: Track[], start = false): Promise<Track[]> {
  const lib = useLibrary.getState()
  const known = (ids: string[]): Track[] => allowed(ids.map((id) => lib.tracksById[id]).filter((t): t is Track => Boolean(t)))
  const liked = known(lib.likedIds)
  const seeds = pickSeeds(known(lib.recentIds), liked, 4)
  const skip = new Set([...queued.map((t) => t.id), ...lib.recentIds.slice(0, 40)])
  const lists = await Promise.all(seeds.map((t) => relatedTo(t, 12).catch(() => [] as Track[])))
  if (!seeds.length) lists.push(await getFridayDropsMobile([], 20).catch(() => []))
  const fresh = mixLists(lists.map((l) => allowed(l).filter((t) => !t.duration || (t.duration > 45 && t.duration < 720))), skip, 14)
  // every sixth song is one the user already loves
  const loved = shuffle(liked.filter((t) => !skip.has(t.id)))
  return fresh.flatMap((t, i) => (i % 5 === 4 && loved.length ? [t, loved.pop() as Track] : [t]))
}

// The next wave is put together ahead of time and kept between launches, so the button starts it at once.
const READY_KEY = 'soundhub-next-wave'
const READY_TTL = 24 * 3600_000
let ready: Track[] = []
let job: Promise<Track[]> | null = null

/** The wave that will play on the next press; made now if there is none yet. */
export function prepareWave(playing: Track[] = []): Promise<Track[]> {
  job ??= (async () => {
    if (!ready.length) {
      const saved = JSON.parse((await AsyncStorage.getItem(READY_KEY)) ?? 'null') as { at: number; list: Track[] } | null
      if (saved && Date.now() - saved.at < READY_TTL) ready = saved.list
    }
    ready = allowed(ready)
    if (ready.length < 5) {
      ready = await nextWave(playing, true)
      const { likedIds, recentIds } = useLibrary.getState()
      // without a taste to go by it is only a stopgap: not worth keeping
      if (likedIds.length || recentIds.length) void AsyncStorage.setItem(READY_KEY, JSON.stringify({ at: Date.now(), list: ready }))
    }
    return ready
  })()
    .catch(() => [] as Track[])
    .finally(() => {
      job = null
    })
  return job
}

/** Hands the prepared wave over and forgets it. */
export async function takeWave(): Promise<Track[]> {
  const list = await prepareWave()
  ready = []
  await AsyncStorage.removeItem(READY_KEY).catch(() => undefined)
  return list
}
