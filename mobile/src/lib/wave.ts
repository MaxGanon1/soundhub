import AsyncStorage from '@react-native-async-storage/async-storage'
import { useLibrary } from '../store/library'
import { allowed, mainArtist } from '../store/taste'
import type { Track } from '../types'
import { getFridayDropsMobile, getMixedArtistTracks } from './catalog'
import { getSoundCloudRelated } from './soundcloud'
import { ownSongs, pickMoodMix } from './moodMix'
import { moodById, moodRadioId, samplePlaylists } from './moods'
import { mixLists, pickSeeds, shuffle } from './tasteCore'
import { getArtistTop, importYouTubePlaylist } from './ytartist'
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
  const code = moodById(moodId)?.radio
  if (!code) return []
  const { artists, videoIds } = moodSeeds()
  videoIds.splice(8)
  const ready = await samplePlaylists(moodId)
    .then((ids) => Promise.all(ids.map((id) => importYouTubePlaylist(`VL${id}`, 100).then((p) => p.tracks).catch(() => [] as Track[]))))
    .catch(() => [] as Track[][])
  const mine = ownSongs(ready, artists)
  for (const t of mine) if (videoIds.length < 12) videoIds.push(t.id.slice(3))
  if (videoIds.length < 4) {
    const tops = await Promise.all(artists.slice(0, 6).map((a) => Promise.race([getArtistTop(a).catch(() => null), new Promise<null>((r) => setTimeout(() => r(null), 3000))])))
    for (const top of tops) if (top?.tracks[0]?.id.startsWith('yt:')) videoIds.push(top.tracks[0].id.slice(3))
  }
  const lists = await Promise.all([...new Set(videoIds)].map((id) => getYouTubeMusicRadio(id, 30, moodRadioId(code, id)).catch(() => [] as Track[])))
  return allowed(pickMoodMix([mine, ...(lists.some((l) => l.length) ? lists : ready)], artists))
}
