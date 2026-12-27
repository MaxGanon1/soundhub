import { songKey } from './trackTools'
import { artistNames, mixLists, shuffle } from './tasteCore'
import type { Track } from '../types'

/** Tuning of the endless wave. Kept identical on desktop and mobile. */
export type WaveMode = 'all' | 'calm' | 'energy' | 'fresh' | 'known'
export const WAVE_MODES: { id: Exclude<WaveMode, 'all'>; ru: string; en: string }[] = [
  { id: 'calm', ru: 'Спокойнее', en: 'Calmer' },
  { id: 'energy', ru: 'Бодрее', en: 'More energy' },
  { id: 'fresh', ru: 'Только новое', en: 'Only new' },
  { id: 'known', ru: 'Только знакомое', en: 'Only familiar' }
]

/** YouTube's playlists around a song: calm, energetic and "discover". */
const CODES = { calm: 'RDATmXv', energy: 'RDATmYv', fresh: 'RDATiXv' }
export const waveRadioId = (mode: keyof typeof CODES, videoId: string): string => `${CODES[mode]}${videoId}`

const videoId = (t: Track): string | undefined => (t.id.startsWith('yt:') ? t.id.slice(3) : /[?&]v=([\w-]{11})/.exec(t.matchedSourceUrl ?? '')?.[1])

/** Only songs the user already has. When all of them have played, they start over. */
export function knownWave(own: Track[], queued: Track[]): Track[] {
  const list = mixLists([shuffle(own)], new Set(queued.map((t) => t.id)), 16)
  return list.length ? list : mixLists([shuffle(own)], new Set(queued.slice(-10).map((t) => t.id)), 16)
}

/** Drops songs and artists the user already has, and covers named after them. Their artists are allowed only when there is too little else. */
export function onlyNew(lists: Track[][], own: Track[]): Track[][] {
  const songs = new Set(own.map(songKey))
  const artists = new Set(own.flatMap((t) => artistNames(t.artist)))
  const named = [...artists].filter((a) => a.length > 3)
  const fresh = lists.map((l) => l.filter((t) => !songs.has(songKey(t))))
  const strangers = fresh.map((l) =>
    l.filter((t) => {
      const title = t.title.toLowerCase()
      return !artistNames(t.artist).some((a) => artists.has(a)) && !named.some((a) => title.includes(a))
    })
  )
  return strangers.flat().length >= 8 ? strangers : fresh
}

interface Sources {
  /** Mix of a mood with the user's artists */
  mix: (moodId: string) => Promise<Track[]>
  radio: (videoId: string, playlistId: string) => Promise<Track[]>
}

/**
 * Calm, energetic or new songs. A mood wave begins with the mood mix of the user's artists and then goes on from what has
 * been playing. New songs come from YouTube's "discover" lists; without songs from YouTube the mood mixes give the seeds.
 * Empty when nothing leads from the user's artists to new ones: the caller then looks around their songs the usual way.
 */
export async function tunedWave(mode: 'calm' | 'energy' | 'fresh', queued: Track[], seeds: string[], own: Track[], skip: Set<string>, from: Sources): Promise<Track[]> {
  const ids = (list: Track[]): string[] => list.map(videoId).filter((v): v is string => Boolean(v))
  const mix = (id: string): Promise<Track[]> => from.mix(id).catch(() => [])
  if (mode !== 'fresh' && !queued.length) return mix(mode === 'calm' ? 'chill' : 'energy')
  let around = [...shuffle(ids(queued.slice(-12))).slice(0, 3), ...shuffle(seeds).slice(0, 3)]
  if (around.length < 3) {
    const list = shuffle(await mix(mode === 'energy' ? 'energy' : 'chill'))
    const artists = new Set(own.flatMap((t) => artistNames(t.artist)))
    const isOwn = (t: Track): boolean => artistNames(t.artist).some((a) => artists.has(a))
    // songs by the user's own artists lead to better finds than whatever filled the mix up
    around = [...around, ...ids([...list.filter(isOwn), ...(mode === 'fresh' ? [] : list.filter((t) => !isOwn(t)))]).slice(0, 5)]
  }
  const lists = await Promise.all(around.map((v) => from.radio(v, waveRadioId(mode, v)).catch(() => [] as Track[])))
  return mixLists(mode === 'fresh' ? onlyNew(lists, own) : lists, skip, 14)
}
