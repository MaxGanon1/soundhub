import { useTheme, type Lang } from '../store/theme'
import { SERVER_TEXTS } from './serverTexts'
import pl from './locales/pl'
import uk from './locales/uk'
import zh from './locales/zh'

export type { Lang }
/** Shown in the language picker, each in its own language */
export const LANGS: { code: Lang; name: string }[] = [
  { code: 'ru', name: 'Русский' },
  { code: 'en', name: 'English' },
  { code: 'uk', name: 'Українська' },
  { code: 'pl', name: 'Polski' },
  { code: 'zh', name: '中文' }
]

const TEXT: Partial<Record<Lang, Record<string, string>>> = { uk, pl, zh }
const TAGS: Record<Lang, string> = { ru: 'ru-RU', en: 'en-US', uk: 'uk-UA', pl: 'pl-PL', zh: 'zh-CN' }

/** For dates and numbers */
export const localeTag = (): string => TAGS[useTheme.getState().lang]

/**
 * Text written in place as a Russian / English pair. Other languages are looked up by the English text;
 * a missing translation shows English. {0}, {1} are filled from the extra arguments.
 */
export function tx(ruText: string, enText: string, ...args: unknown[]): string {
  const lang = useTheme.getState().lang
  const s = lang === 'ru' ? ruText : lang === 'en' ? enText : (TEXT[lang]?.[enText] ?? enText)
  return args.length ? s.replace(/\{(\d+)\}/g, (_: string, i: string) => String(args[Number(i)] ?? '')) : s
}

/** A Russian text from the server (shop item, rarity) in the chosen language; unknown texts stay as they came. */
export function fromRu(text: string): string {
  const lang = useTheme.getState().lang
  return lang === 'ru' ? text : (SERVER_TEXTS[text.trim()]?.[lang] ?? text)
}
