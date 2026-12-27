import type { Track } from '../types'

/** Kept identical on desktop and mobile. */
export type SortMode = 'default' | 'reverse' | 'title' | 'artist'

const fold = (s: string | undefined): string =>
  (s ?? '')
    .toLowerCase()
    .replace(/ё/g, 'е')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()

/** Every word of the query has to be in the title, the artist or the album. */
export function searchTracks<T extends Track>(tracks: T[], query: string): T[] {
  const words = fold(query).split(' ').filter(Boolean)
  if (!words.length) return tracks
  return tracks.filter((t) => {
    const text = fold(`${t.title} ${t.artist} ${t.album ?? ''}`)
    return words.every((w) => text.includes(w))
  })
}

export function sortTracks<T extends Track>(tracks: T[], mode: SortMode): T[] {
  if (mode === 'default') return tracks
  if (mode === 'reverse') return tracks.slice().reverse()
  const by = (a: string, b: string): number => fold(a).localeCompare(fold(b), 'ru', { numeric: true })
  return tracks
    .slice()
    .sort((a, b) => (mode === 'title' ? by(a.title, b.title) || by(a.artist, b.artist) : by(a.artist, b.artist) || by(a.title, b.title)))
}

const NOISE = /official|audio|video|lyric|клип|текст|премьера|visuali|\bhd\b|\bhq\b|\bprod\b|explicit|feat|\bft\b|remaster/i

/** The same song from different services gives the same key; remixes, covers and live versions do not. */
export function songKey(t: Pick<Track, 'title' | 'artist' | 'source'>): string {
  let title = t.title.replace(/[([][^)\]]*[)\]]/g, (m) => (NOISE.test(m) ? ' ' : m)).trim()
  let artist = t.artist
  const dash = /^(.+?)\s+[-–—]\s+(.+)$/.exec(title)
  if (dash) {
    const left = fold(dash[1])
    // "Artist - Song" as uploads are named; "Song - Remastered 2011" stays a title
    if (left === fold(artist) || (t.source !== 'spotify' && !NOISE.test(dash[2]))) {
      artist = dash[1]
      title = dash[2]
    }
  }
  title = title
    .replace(/\s[-–—]\s[^-–—]*remaster[^-–—]*$/i, ' ')
    .replace(/\s(?:feat|ft)\.?\s.*$/i, ' ')
  const main = fold(artist.split(/\s*(?:,|&|×|\bfeat\.?\s|\bft\.?\s)\s*/i)[0]).replace(/ topic$/, '')
  return `${main}|${fold(title)}`
}

/** Groups of the same song. In every group the copy worth keeping goes first. */
export function findRepeats<T extends Track>(tracks: T[]): T[][] {
  const groups = new Map<string, T[][]>()
  for (const t of tracks) {
    const key = songKey(t)
    if (key.endsWith('|')) continue
    const lists = groups.get(key) ?? []
    // the same name with another length is another version
    const same = lists.find((l) => !l[0].duration || !t.duration || Math.abs(l[0].duration - t.duration) <= 12)
    if (same) same.push(t)
    else lists.push([t])
    groups.set(key, lists)
  }
  const worth = (t: T): number => (t.cover ? 1 : 0) + (t.source === 'soundcloud' ? 0 : 2)
  return [...groups.values()]
    .flat()
    .filter((l) => l.length > 1)
    .map((l) => l.slice().sort((a, b) => worth(b) - worth(a)))
}

/** Puts removed ids back where they were; whatever was added meanwhile stays on top. */
export function putBack(before: string[], now: string[], removed: string[]): string[] {
  const keep = new Set([...now, ...removed])
  const old = new Set(before)
  return [...now.filter((id) => !old.has(id)), ...before.filter((id) => keep.has(id))]
}

export function moveItem<T>(list: T[], from: number, to: number): T[] {
  const next = list.slice()
  next.splice(to, 0, ...next.splice(from, 1))
  return next
}
