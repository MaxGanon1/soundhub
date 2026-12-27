import { artistNames, shuffle } from './tasteCore'

export interface SimilarArtist {
  id: string
  name: string
}

/**
 * Artists the listeners of the user's artists also play. One that comes up for several of them goes first.
 * `related` holds one list per artist of the user, the closest first.
 */
export function rankSimilar(related: SimilarArtist[][], own: Set<string>): SimilarArtist[] {
  const found = new Map<string, { a: SimilarArtist; score: number }>()
  for (const list of related)
    list.forEach((a, i) => {
      const key = a.name.trim().toLowerCase()
      if (!key || own.has(key) || artistNames(a.name).some((n) => own.has(n))) return
      const hit = found.get(key) ?? { a, score: 0 }
      hit.score += 2 - i / list.length
      found.set(key, hit)
    })
  return [...found.values()].sort((x, y) => y.score - x.score).map((x) => x.a)
}

/** Mostly the favourites, and a few of the others, so that every time brings someone else. */
export function pickArtists(byPlays: string[]): string[] {
  return [...shuffle(byPlays.slice(0, 8)).slice(0, 4), ...shuffle(byPlays.slice(8, 60)).slice(0, 3)]
}
