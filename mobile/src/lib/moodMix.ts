import { moodById, moodRadioId, samplePlaylists } from './moods'
import { artistNames } from './tasteCore'
import type { Track } from '../types'

export const MOOD_MIX_SIZE = 30
const PER_ARTIST = 4
const ENOUGH = 25

const key = (t: Track): string =>
  `${artistNames(t.artist)[0] ?? ''}|${t.title.toLowerCase().replace(/\s*[([].*$/, '').replace(/[^a-z0-9а-яёіїєґ]+/gi, '')}`

/**
 * Songs of one mood from the artists the user already listens to. `lists` are radios of that mood around the user's songs;
 * a song that several radios agree on goes first. Similar artists only fill the mix up when there are too few of their own.
 */
export function pickMoodMix(lists: Track[][], ownArtists: string[]): Track[] {
  const own = new Set(ownArtists.flatMap((a) => artistNames(a)))
  const votes = new Map<string, { t: Track; n: number; at: number }>()
  for (const list of lists)
    list.forEach((t, i) => {
      if (t.duration && (t.duration < 60 || t.duration > 600)) return
      const k = key(t)
      const hit = votes.get(k)
      if (hit) hit.n++
      else votes.set(k, { t, n: 1, at: i })
    })
  const ranked = [...votes.values()].sort((a, b) => b.n - a.n || a.at - b.at).map((v) => v.t)
  const count = new Map<string, number>()
  const take = (from: Track[], max: number, cap: number): Track[] =>
    from
      .filter((t) => {
        const a = artistNames(t.artist)[0] ?? ''
        const n = count.get(a) ?? 0
        if (n >= cap) return false
        count.set(a, n + 1)
        return true
      })
      .slice(0, max)
  const isOwn = (t: Track): boolean => artistNames(t.artist).some((a) => own.has(a))
  const mine = take(ranked.filter(isOwn), MOOD_MIX_SIZE, PER_ARTIST)
  const rest = mine.length < ENOUGH ? take(ranked.filter((t) => !isOwn(t)), ENOUGH - mine.length, 2) : []
  // the same artist does not play twice in a row
  const out: Track[] = []
  const pool = [...mine, ...rest]
  while (pool.length) {
    const last = out.length ? artistNames(out[out.length - 1].artist)[0] : ''
    const i = pool.findIndex((t) => artistNames(t.artist)[0] !== last)
    out.push(...pool.splice(Math.max(0, i), 1))
  }
  return out
}

/** Songs of the user's artists found in ready playlists, a different artist each time first. */
export function ownSongs(lists: Track[][], ownArtists: string[]): Track[] {
  const own = new Set(ownArtists.flatMap((a) => artistNames(a)))
  const byArtist = new Map<string, Track[]>()
  const seen = new Set<string>()
  for (const t of lists.flat()) {
    const a = artistNames(t.artist).find((x) => own.has(x))
    if (!a || seen.has(key(t))) continue
    seen.add(key(t))
    byArtist.set(a, [...(byArtist.get(a) ?? []), t])
  }
  const rows = [...byArtist.values()]
  const out: Track[] = []
  for (let i = 0; rows.some((r) => r[i]); i++) for (const r of rows) if (r[i]) out.push(r[i])
  return out
}

interface MixSources {
  playlist: (id: string) => Promise<Track[]>
  radio: (videoId: string, playlistId: string) => Promise<Track[]>
  /** An artist's best known song; needs the search, so it is the last resort */
  top: (artist: string) => Promise<Track | undefined>
}

/**
 * Mix of one mood: the user's artists from ready playlists of that mood, then new artists from radios of that mood
 * around the user's artists. When the mood has none of them (sleep, say), their songs are looked up in other moods.
 */
export async function buildMoodMix(moodId: string, videoIds: string[], artists: string[], from: MixSources): Promise<Track[]> {
  const code = moodById(moodId)?.radio
  if (!code) return []
  const load = async (id: string, max: number): Promise<Track[][]> => {
    const ids = await samplePlaylists(id, max).catch(() => [] as string[])
    return Promise.all(ids.map((p) => from.playlist(p).catch(() => [] as Track[])))
  }
  const seeds = videoIds.slice(0, 8)
  const add = (songs: Track[]): void => {
    for (const t of songs) if (seeds.length < 12 && t.id.startsWith('yt:')) seeds.push(t.id.slice(3))
  }
  const ready = await load(moodId, 12)
  const mine = ownSongs(ready, artists)
  add(mine)
  if (seeds.length < 8) add(ownSongs((await Promise.all(['sad', 'chill', 'energy'].filter((m) => m !== moodId).map((m) => load(m, 6)))).flat(), artists))
  if (seeds.length < 4) {
    const wait = new Promise<undefined>((r) => setTimeout(() => r(undefined), 3000))
    const tops = await Promise.all(artists.slice(0, 6).map((a) => Promise.race([from.top(a).catch(() => undefined), wait])))
    add(tops.filter((t): t is Track => Boolean(t)))
  }
  const lists = await Promise.all([...new Set(seeds)].map((v) => from.radio(v, moodRadioId(code, v)).catch(() => [] as Track[])))
  return pickMoodMix([mine, ...(lists.some((l) => l.length) ? lists : ready)], artists)
}
