import { artistNames } from './tasteCore'
import type { Track } from '../types'

export const MOOD_MIX_SIZE = 30
const PER_ARTIST = 4
const ENOUGH = 15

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
  const rest = mine.length < ENOUGH ? take(ranked.filter((t) => !isOwn(t)), ENOUGH + 5 - mine.length, 1) : []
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
