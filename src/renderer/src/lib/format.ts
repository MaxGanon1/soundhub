import { useLocale } from './i18n'

export const isMac = navigator.userAgent.includes('Macintosh')

export function cx(...classes: (string | false | null | undefined)[]): string {
  return classes.filter(Boolean).join(' ')
}

export function fmtTime(sec: number): string {
  if (!Number.isFinite(sec) || sec < 0) sec = 0
  const s = Math.floor(sec % 60)
  const m = Math.floor(sec / 60) % 60
  const h = Math.floor(sec / 3600)
  const ss = String(s).padStart(2, '0')
  return h ? `${h}:${String(m).padStart(2, '0')}:${ss}` : `${m}:${ss}`
}

/** The importers put the service name here when they could not find an artist. */
export function isPlaceholderArtist(name?: string): boolean {
  return !name || /^(youtube( music)?|soundcloud|unknown( artist)?)$/i.test(name.trim())
}

/** 20000000 -> "20 млн" */
export function fmtCount(n: number): string {
  return new Intl.NumberFormat(useLocale.getState().lang === 'ru' ? 'ru-RU' : 'en-US', {
    notation: 'compact',
    maximumFractionDigits: n < 10_000_000 ? 1 : 0
  }).format(n)
}

export function fmtTotal(sec: number): string {
  const h = Math.floor(sec / 3600)
  const m = Math.round((sec % 3600) / 60)
  const ru = useLocale.getState().lang === 'ru'
  return h ? `${h} ${ru ? 'ч' : 'hr'} ${m} ${ru ? 'мин' : 'min'}` : `${m} ${ru ? 'мин' : 'min'}`
}

export function hashString(s: string): number {
  let h = 2166136261
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i)
    h = Math.imul(h, 16777619)
  }
  return h >>> 0
}

export function greeting(): string {
  const h = new Date().getHours()
  if (h < 5) return 'Good night'
  if (h < 12) return 'Good morning'
  if (h < 18) return 'Good afternoon'
  return 'Good evening'
}

const RU_FORMS: Record<string, [string, string, string]> = {
  track: ['трек', 'трека', 'треков'],
  folder: ['папка', 'папки', 'папок'],
  play: ['раз', 'раза', 'раз']
}

export function plural(n: number, word: string): string {
  const forms = useLocale.getState().lang === 'ru' ? RU_FORMS[word] : undefined
  if (!forms) return `${n} ${word}${n === 1 ? '' : 's'}`
  const d = n % 10
  const h = n % 100
  return `${n} ${forms[d === 1 && h !== 11 ? 0 : d >= 2 && d <= 4 && (h < 12 || h > 14) ? 1 : 2]}`
}
