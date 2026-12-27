import AsyncStorage from '@react-native-async-storage/async-storage'
import { loadFriendTaste } from '../store/friendMix'
import { useLibrary } from '../store/library'
import { allowed, mainArtist, useTaste } from '../store/taste'
import type { Track } from '../types'
import { getFridayDropsMobile, getMixedArtistTracks, similarSongs } from './catalog'
import { blend } from './friendMix'
import { getSoundCloudRelated } from './soundcloud'
import { buildMoodMix } from './moodMix'
import { mixLists, pickSeeds, shuffle } from './tasteCore'
import { getArtistTop, importYouTubePlaylist } from './ytartist'
import { knownWave, onlyNew, tunedWave, type WaveMode } from './waveMode'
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
  const own = [...liked, ...known(lib.recentIds)]
  const mode = useTaste.getState().waveMode
  if (mode === 'known' && own.length > 5) return knownWave(own, queued)
  const seeds = pickSeeds(known(lib.recentIds), liked, 4)
  const skip = new Set([...queued.map((t) => t.id), ...lib.recentIds.slice(0, 40)])
  if (mode === 'fresh') {
    const similar = await similarSongs(moodSeeds().artists, skip).catch(() => [] as Track[])
    if (similar.length > 4) return similar
  }
  if (mode === 'calm' || mode === 'energy' || mode === 'fresh') {
    const tuned = await tunedWave(mode, queued, moodSeeds().videoIds, own, skip, { radio: (id, list) => getYouTubeMusicRadio(id, 25, list), mix: moodMix })
    if (tuned.length > 4) return allowed(tuned)
  }
  const lists = await Promise.all(seeds.map((t) => relatedTo(t, 12).catch(() => [] as Track[])))
  if (!seeds.length) lists.push(await getFridayDropsMobile([], 20).catch(() => []))
  const fresh = mixLists((mode === 'fresh' ? onlyNew(lists, own) : lists).map((l) => allowed(l).filter((t) => !t.duration || (t.duration > 45 && t.duration < 720))), skip, 14)
  // every sixth song is one the user already loves
  const loved = mode === 'fresh' ? [] : shuffle(liked.filter((t) => !skip.has(t.id)))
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
      const saved = JSON.parse((await AsyncStorage.getItem(READY_KEY)) ?? 'null') as { at: number; mode?: WaveMode; list: Track[] } | null
      if (saved && (saved.mode ?? 'all') === mode && Date.now() - saved.at < READY_TTL) ready = saved.list
    }
    ready = allowed(ready)
    if (ready.length < 5) {
      const made = await nextWave(playing, true)
      if (useTaste.getState().waveMode !== mode) return made // tuned to something else meanwhile
      ready = made
      const { likedIds, recentIds } = useLibrary.getState()
      // without a taste to go by it is only a stopgap: not worth keeping
      if (likedIds.length || recentIds.length) void AsyncStorage.setItem(READY_KEY, JSON.stringify({ at: Date.now(), mode, list: ready }))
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
  void AsyncStorage.removeItem(READY_KEY).catch(() => undefined)
}

/** Hands the prepared wave over and forgets it. */
export async function takeWave(): Promise<Track[]> {
  const list = await prepareWave()
  ready = []
  await AsyncStorage.removeItem(READY_KEY).catch(() => undefined)
  return list
}

/** What a mood mix is built around: songs with a YouTube copy, one per artist, and every artist the user listens to. */
export function moodSeeds(): { artists: string[]; videoIds: string[] } {
  const lib = useLibrary.getState()
  const known = (ids: string[]): Track[] => allowed(ids.map((id) => lib.tracksById[id]).filter((t): t is Track => Boolean(t)))
  const recent = known(lib.recentIds)
  const liked = known(lib.likedIds)
  const videoIds = pickSeeds(recent, liked, 60)
    .map((t) => (t.id.startsWith('yt:') ? t.id.slice(3) : /[?&]v=([\w-]{11})/.exec(t.matchedSourceUrl ?? '')?.[1]))
    .filter((v): v is string => Boolean(v))
  // a single name each, the most played first
  const count = new Map<string, number>()
  for (const t of [...recent, ...liked]) count.set(mainArtist(t), (count.get(mainArtist(t)) ?? 0) + 1)
  return { artists: [...count].sort((a, b) => b[1] - a[1]).map(([a]) => a).filter(Boolean), videoIds: videoIds.slice(0, 12) }
}

/** Songs of one mood from the artists the user listens to. */
export async function moodMix(moodId: string): Promise<Track[]> {
  const { artists, videoIds } = moodSeeds()
  const mix = await buildMoodMix(moodId, videoIds, artists, {
    playlist: (id) => importYouTubePlaylist(`VL${id}`, 100).then((p) => p.tracks),
    radio: (id, list) => getYouTubeMusicRadio(id, 30, list),
    top: (a) => getArtistTop(a).then((r) => r?.tracks[0])
  })
  return allowed(mix)
}

/** Songs the user and one friend both would like; every friend has their own. */
export async function friendMix(friendId: string): Promise<Track[]> {
  const taste = await loadFriendTaste(friendId)
  const { likedIds, tracksById } = useLibrary.getState()
  return taste?.tracks ? allowed(blend(likedIds.map((id) => tracksById[id]).filter((t): t is Track => Boolean(t)), taste)) : []
}

/** Songs for the feed: none the user has, plays often or has already swiped through. */
export async function newSongs(shown: Track[], seen: string[]): Promise<Track[]> {
  const lib = useLibrary.getState()
  const own = [...lib.likedIds, ...lib.recentIds].map((id) => lib.tracksById[id]).filter((t): t is Track => Boolean(t))
  const skip = new Set([...seen, ...shown.map((t) => t.id)])
  const similar = await similarSongs(moodSeeds().artists, skip).catch(() => [] as Track[])
  if (similar.length > 4) return similar
  const tuned = await tunedWave('fresh', shown, moodSeeds().videoIds, own, skip, { radio: (id, list) => getYouTubeMusicRadio(id, 25, list), mix: moodMix }).catch(() => [] as Track[])
  if (tuned.length > 4) return allowed(tuned)
  const lists = await Promise.all(pickSeeds(own, own, 5).map((t) => relatedTo(t, 15).catch(() => [] as Track[])))
  const found = allowed(mixLists(onlyNew(lists, own), skip, 14))
  if (found.length > 4) return found
  return allowed(mixLists(onlyNew([found, await getFridayDropsMobile([], 30).catch(() => [])], own), skip, 14))
}
