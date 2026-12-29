import { localeTag, tx } from './i18n'
// Monthly and yearly recap. The same file lives in mobile/src/lib/recap.ts and src/shared/recap.ts.
export interface RecapTrack {
  id: string
  source: 'youtube' | 'soundcloud' | 'spotify' | 'local'
  title: string
  artist: string
  cover?: string
  sourceUrl?: string
  duration: number
}

export interface MonthStats {
  seconds: number
  plays: number
  /** Day of the month ("07") -> seconds */
  days: Record<string, number>
  artists: Record<string, { name: string; cover?: string; seconds: number; plays: number }>
  tracks: Record<string, { track: RecapTrack; seconds: number; plays: number }>
}

/** "2026-12" -> stats. "2026-00" holds what was counted before months existed: it is part of the year only. */
export type Months = Record<string, MonthStats>

/** Less than this says nothing about taste. */
export const MIN_RECAP_SECONDS = 600
const KEEP = 100
const TRIM_AT = 600

export const emptyMonth = (): MonthStats => ({ seconds: 0, plays: 0, days: {}, artists: {}, tracks: {} })

const two = (n: number): string => String(n).padStart(2, '0')
export const monthKey = (d = new Date()): string => `${d.getFullYear()}-${two(d.getMonth() + 1)}`

const primary = (artist: string): string => (artist || '').split(/[,&]| feat\.? | ft\.? /i)[0]?.trim() || ''
const isPlaceholder = (name: string): boolean => !name || /^(youtube( music)?|soundcloud|unknown( artist)?)$/i.test(name)

/** The importers put the service name where they could not find an artist; such "artists" are not counted. */
export function addArtist(m: MonthStats, artist: string, cover: string | undefined, seconds: number, plays: number): void {
  const name = primary(artist)
  if (isPlaceholder(name)) return
  const key = name.toLowerCase()
  const a = Object.prototype.hasOwnProperty.call(m.artists, key) ? m.artists[key] : { name, seconds: 0, plays: 0 }
  m.artists[key] = { name: a.name, cover: a.cover ?? cover, seconds: a.seconds + seconds, plays: a.plays + plays }
}

export function addTrack(m: MonthStats, t: RecapTrack, seconds: number, plays: number): void {
  const old = m.tracks[t.id]
  const { id, source, title, artist, cover, sourceUrl, duration } = t
  m.tracks[id] = {
    track: { id, source, title, artist, cover: cover ?? old?.track.cover, sourceUrl, duration: duration || 0 },
    seconds: (old?.seconds ?? 0) + seconds,
    plays: (old?.plays ?? 0) + plays
  }
}

const bySeconds = (a: { seconds: number; plays: number }, b: { seconds: number; plays: number }): number =>
  b.seconds - a.seconds || b.plays - a.plays

const cut = <T extends { seconds: number; plays: number }>(map: Record<string, T>, n: number): Record<string, T> =>
  Object.fromEntries(Object.entries(map).sort((a, b) => bySeconds(a[1], b[1])).slice(0, n))

/** What goes to the server and stays for past months. ponytail: a year is summed from monthly top 100s, so ranks far down are approximate. */
export const trimMonth = (m: MonthStats, n = KEEP): MonthStats => ({ ...m, artists: cut(m.artists, n), tracks: cut(m.tracks, n) })

/** Returns new months with one more bit of listening in the current one. */
export function countListening(months: Months, t: RecapTrack, seconds: number, plays: number, now = new Date()): Months {
  const key = monthKey(now)
  const prev = months[key] ?? emptyMonth()
  const m: MonthStats = {
    seconds: prev.seconds + seconds,
    plays: prev.plays + plays,
    days: { ...prev.days },
    artists: { ...prev.artists },
    tracks: { ...prev.tracks }
  }
  if (seconds) m.days[two(now.getDate())] = (m.days[two(now.getDate())] ?? 0) + seconds
  addArtist(m, t.artist, t.cover, seconds, plays)
  addTrack(m, t, seconds, plays)
  const big = Object.keys(m.tracks).length > TRIM_AT || Object.keys(m.artists).length > TRIM_AT
  const next: Months = { ...months, [key]: big ? trimMonth(m, TRIM_AT - 200) : m }
  // a new month has started: the old ones only keep their top
  if (!months[key]) for (const k of Object.keys(next)) if (k !== key) next[k] = trimMonth(next[k])
  return next
}

export interface Recap {
  period: string
  seconds: number
  plays: number
  activeDays: number
  bestDay?: { date: string; seconds: number }
  artists: { name: string; cover?: string; seconds: number; plays: number }[]
  tracks: { track: RecapTrack; seconds: number; plays: number }[]
}

/** Sums all devices for a year ("2026") or a month ("2026-12"). */
export function buildRecap(all: Months[], period: string): Recap {
  const sum = emptyMonth()
  const days = new Map<string, number>()
  for (const months of all) {
    for (const [key, m] of Object.entries(months)) {
      if (key !== period && !key.startsWith(`${period}-`)) continue
      sum.seconds += m.seconds || 0
      sum.plays += m.plays || 0
      for (const [d, s] of Object.entries(m.days ?? {})) days.set(`${key}-${d}`, (days.get(`${key}-${d}`) ?? 0) + s)
      for (const a of Object.values(m.artists ?? {})) addArtist(sum, a.name, a.cover, a.seconds, a.plays)
      for (const t of Object.values(m.tracks ?? {})) addTrack(sum, t.track, t.seconds, t.plays)
    }
  }
  const best = [...days].sort((a, b) => b[1] - a[1])[0]
  return {
    period,
    seconds: sum.seconds,
    plays: sum.plays,
    activeDays: days.size,
    bestDay: best && { date: best[0], seconds: best[1] },
    artists: Object.values(sum.artists).sort(bySeconds).slice(0, 5),
    tracks: Object.values(sum.tracks).sort(bySeconds).slice(0, 5)
  }
}

/** Years and months with enough listening, newest first, the year before its months. */
export function recapPeriods(all: Months[]): string[] {
  const total = new Map<string, number>()
  for (const months of all)
    for (const [key, m] of Object.entries(months)) {
      const year = key.slice(0, 4)
      total.set(year, (total.get(year) ?? 0) + (m.seconds || 0))
      if (!key.endsWith('-00')) total.set(key, (total.get(key) ?? 0) + (m.seconds || 0))
    }
  return [...total]
    .filter(([, s]) => s >= MIN_RECAP_SECONDS)
    .map(([k]) => k)
    .sort((a, b) => b.slice(0, 4).localeCompare(a.slice(0, 4)) || a.length - b.length || b.localeCompare(a))
}

/** What to offer on the home page right now: the year around New Year, last month in the first week of the next one. */
export function currentRecapPeriod(periods: string[], now = new Date()): string | null {
  const m = now.getMonth()
  const d = now.getDate()
  const want =
    m === 11 && d >= 20
      ? String(now.getFullYear())
      : m === 0 && d <= 10
        ? String(now.getFullYear() - 1)
        : d <= 7
          ? monthKey(new Date(now.getFullYear(), m - 1, 1))
          : null
  return want && periods.includes(want) ? want : null
}

const MONTHS_RU = ['Январь', 'Февраль', 'Март', 'Апрель', 'Май', 'Июнь', 'Июль', 'Август', 'Сентябрь', 'Октябрь', 'Ноябрь', 'Декабрь']
const MONTHS_RU_OF = ['января', 'февраля', 'марта', 'апреля', 'мая', 'июня', 'июля', 'августа', 'сентября', 'октября', 'ноября', 'декабря']
const MONTHS_EN = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']

/** A month on its own: hand-written for Russian and English, the system's word for the rest */
function monthName(i: number): string {
  const tag = localeTag()
  if (tag.startsWith('ru')) return MONTHS_RU[i]
  if (tag.startsWith('en')) return MONTHS_EN[i]
  const s = new Date(2000, i, 1).toLocaleDateString(tag, { month: 'long' })
  return s.charAt(0).toUpperCase() + s.slice(1)
}

export function periodName(period: string, ru: boolean): string {
  const [y, m] = period.split('-')
  if (!m) return ru ? `${y} год` : y
  return monthName(Number(m) - 1)
}

export function recapTitle(period: string, ru: boolean): string {
  const [y, m] = period.split('-')
  if (!m) return tx('Итоги {0} года', 'Your {0} recap', y)
  return tx('Итоги {1}', 'Your {0} recap', monthName(Number(m) - 1), MONTHS_RU_OF[Number(m) - 1])
}

/** "2026-12-07" -> "7 декабря" */
export function dayName(date: string, ru: boolean): string {
  const [, m, d] = date.split('-').map(Number)
  if (ru) return `${d} ${MONTHS_RU_OF[m - 1]}`
  return new Date(2000, m - 1, d).toLocaleDateString(localeTag(), { day: 'numeric', month: 'long' })
}

/** The period is still running, so the numbers will grow. */
export const isRunning = (period: string, now = new Date()): boolean =>
  period === String(now.getFullYear()) || period === monthKey(now)

/** Russian word form: 1 минута, 2 минуты, 5 минут */
export function form(n: number, one: string, few: string, many: string): string {
  const a = n % 100
  const b = n % 10
  return a > 10 && a < 20 ? many : b === 1 ? one : b >= 2 && b <= 4 ? few : many
}

export function minutesText(seconds: number, ru: boolean): string {
  const n = Math.max(1, Math.round(seconds / 60))
  const tag = localeTag()
  if (!/^(ru|en)/.test(tag)) {
    try {
      return new Intl.NumberFormat(tag, { style: 'unit', unit: 'minute', unitDisplay: 'long' }).format(n)
    } catch {
      // ponytail: an engine without unit formatting falls back to the English words below
    }
  }
  const num = n.toLocaleString(tag)
  return tx('{0} {2}', '{0} {1}', num, n === 1 ? 'minute' : 'minutes', form(n, 'минута', 'минуты', 'минут'))
}
