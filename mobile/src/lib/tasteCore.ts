/** Artist names as listeners see them: "A, B feat. C" -> ["a", "b", "c"]. Kept identical on desktop and mobile. */
export function artistNames(artist: string | undefined): string[] {
  return (artist ?? '')
    .toLowerCase()
    .split(/\s*(?:,|&|×|\bfeat\.?\s|\bft\.?\s)\s*/i)
    .map((s) => s.replace(/\s+-\s+topic$/, '').trim())
    .filter(Boolean)
}

export function byBlocked(artist: string | undefined, blocked: string[]): boolean {
  if (!blocked.length) return false
  const set = new Set(blocked.map((b) => b.toLowerCase()))
  return artistNames(artist).some((n) => set.has(n)) || set.has((artist ?? '').trim().toLowerCase())
}

export function shuffle<T>(list: T[]): T[] {
  const a = list.slice()
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[a[i], a[j]] = [a[j], a[i]]
  }
  return a
}

/** Songs to build the next part of the wave from: mostly recent and liked, each by a different artist. */
export function pickSeeds<T extends { artist: string }>(recent: T[], liked: T[], count: number): T[] {
  const out: T[] = []
  const seen = new Set<string>()
  for (const t of shuffle([...recent.slice(0, 20), ...shuffle(liked).slice(0, 40)])) {
    const a = artistNames(t.artist)[0]
    if (!a || seen.has(a)) continue
    seen.add(a)
    out.push(t)
    if (out.length === count) break
  }
  return out
}

/** Takes the lists in turns, at most two songs per artist, no repeats. */
export function mixLists<T extends { id: string; artist: string; title: string }>(lists: T[][], skip: Set<string>, limit: number): T[] {
  const out: T[] = []
  const perArtist = new Map<string, number>()
  const seen = new Set(skip)
  const longest = Math.max(0, ...lists.map((l) => l.length))
  for (let i = 0; i < longest && out.length < limit; i++) {
    for (const l of lists) {
      const t = l[i]
      if (!t || out.length >= limit) continue
      const a = artistNames(t.artist)[0] ?? ''
      const key = `${a}|${t.title.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '')}`
      if (seen.has(t.id) || seen.has(key) || (perArtist.get(a) ?? 0) >= 2) continue
      seen.add(t.id)
      seen.add(key)
      perArtist.set(a, (perArtist.get(a) ?? 0) + 1)
      out.push(t)
    }
  }
  return out
}
