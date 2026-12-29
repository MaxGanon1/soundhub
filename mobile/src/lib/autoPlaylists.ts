// Auto-playlists: lists made from what is already known, never stored or synced.
// The same file lives in src/shared/autoPlaylists.ts and mobile/src/lib/autoPlaylists.ts.
export const AUTO_IDS = ['auto:top-month', 'auto:forgotten', 'auto:new'] as const
export type AutoId = (typeof AUTO_IDS)[number]
export const isAutoId = (id: string): id is AutoId => (AUTO_IDS as readonly string[]).includes(id)

export const AUTO_LIMIT = 50
const DAY = 86_400_000
/** A liked song counts as forgotten when it was not played for this long */
export const FORGOTTEN_AFTER_DAYS = 30

/** Most played this month: by plays, then by time listened */
export function topMonth<T>(rows: { track: T; plays: number; seconds: number }[]): T[] {
  return rows
    .filter((r) => r.plays > 0 || r.seconds >= 30)
    .sort((a, b) => b.plays - a.plays || b.seconds - a.seconds)
    .slice(0, AUTO_LIMIT)
    .map((r) => r.track)
}

/**
 * Liked songs not played for a month or more, the longest silence first.
 * Songs with no recorded play at all come after them: "never counted" is weaker evidence than "counted long ago".
 */
export function forgotten<T extends { id: string }>(liked: T[], lastPlayedAt: (id: string) => number, now = Date.now()): T[] {
  const old: { t: T; at: number }[] = []
  const never: T[] = []
  for (const t of liked) {
    const at = lastPlayedAt(t.id) || 0
    if (!at) never.push(t)
    else if (now - at >= FORGOTTEN_AFTER_DAYS * DAY) old.push({ t, at })
  }
  old.sort((a, b) => a.at - b.at)
  return [...old.map((x) => x.t), ...never].slice(0, AUTO_LIMIT)
}

/** Newest in the library first; each song once */
export function recentlyAdded<T extends { id: string; addedAt?: number }>(tracks: T[]): T[] {
  const seen = new Set<string>()
  return tracks
    .filter((t) => !seen.has(t.id) && Boolean(seen.add(t.id)))
    .sort((a, b) => (b.addedAt ?? 0) - (a.addedAt ?? 0))
    .slice(0, AUTO_LIMIT)
}

/** Self-check: `npx tsx src/shared/autoPlaylists.ts check` */
if (typeof process !== 'undefined' && process.argv?.[2] === 'check' && /autoPlaylists/.test(process.argv[1] ?? '')) {
  const eq = (a: unknown, b: unknown): void => {
    if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error(`${JSON.stringify(a)} != ${JSON.stringify(b)}`)
  }
  eq(topMonth([{ track: 'a', plays: 1, seconds: 500 }, { track: 'b', plays: 3, seconds: 10 }, { track: 'c', plays: 0, seconds: 5 }, { track: 'd', plays: 1, seconds: 900 }]), ['b', 'd', 'a'])
  const now = 100 * DAY
  const last: Record<string, number> = { fresh: now - DAY, old: now - 40 * DAY, older: now - 90 * DAY }
  eq(forgotten([{ id: 'fresh' }, { id: 'never' }, { id: 'old' }, { id: 'older' }], (id) => last[id], now).map((t) => t.id), ['older', 'old', 'never'])
  eq(recentlyAdded([{ id: 'x', addedAt: 1 }, { id: 'y', addedAt: 3 }, { id: 'x', addedAt: 9 }, { id: 'z' }]).map((t) => t.id), ['y', 'x', 'z'])
  eq(recentlyAdded(Array.from({ length: 80 }, (_, i) => ({ id: String(i), addedAt: i }))).length, AUTO_LIMIT)
  console.log('autoPlaylists ok')
}
