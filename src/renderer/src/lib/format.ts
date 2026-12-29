import { localeTag, tx, useLocale } from './i18n'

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
  return new Intl.NumberFormat(localeTag(), {
    notation: 'compact',
    maximumFractionDigits: n < 10_000_000 ? 1 : 0
  }).format(n)
}

export function fmtTotal(sec: number): string {
  const h = Math.floor(sec / 3600)
  const m = Math.round((sec % 3600) / 60)
  return h ? `${h} ${tx('ч', 'hr')} ${m} ${tx('мин', 'min')}` : `${m} ${tx('мин', 'min')}`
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

// one / few / many, as Slavic languages count; Chinese has one form
const FORMS: Partial<Record<string, Record<string, [string, string, string]>>> = {
  ru: { track: ['трек', 'трека', 'треков'], folder: ['папка', 'папки', 'папок'], play: ['раз', 'раза', 'раз'] },
  uk: { track: ['трек', 'треки', 'треків'], folder: ['папка', 'папки', 'папок'], play: ['раз', 'рази', 'разів'] },
  pl: { track: ['utwór', 'utwory', 'utworów'], folder: ['folder', 'foldery', 'folderów'], play: ['raz', 'razy', 'razy'] },
  zh: { track: ['首歌曲', '首歌曲', '首歌曲'], folder: ['个文件夹', '个文件夹', '个文件夹'], play: ['次', '次', '次'] }
}

export function plural(n: number, word: string): string {
  const lang = useLocale.getState().lang
  const forms = FORMS[lang]?.[word]
  if (!forms) return `${n} ${word}${n === 1 ? '' : 's'}`
  const d = n % 10
  const h = n % 100
  // Polish says "1 utwór" only for exactly one, 21 already takes the many form
  const one = lang === 'pl' ? n === 1 : d === 1 && h !== 11
  return `${n} ${forms[one ? 0 : d >= 2 && d <= 4 && (h < 12 || h > 14) ? 1 : 2]}`
}

