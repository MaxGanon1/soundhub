/** Ready playlists by mood, as on YouTube Music. The same file is used on the phone (mobile/src/lib/moods.ts). */
export interface Mood {
  id: string
  ru: string
  en: string
  color: string
  params: string
  /** YouTube's code for a radio of this mood around any song; not every mood has one */
  radio?: string
}
export interface MoodPlaylist {
  id: string // YouTube playlist id
  name: string
  cover?: string
}
export interface MoodSection {
  title: string
  items: MoodPlaylist[]
}

// ponytail: the codes are YouTube's own and rarely change; if one stops working, read them from FEmusic_moods_and_genres
const ALL: Mood[] = [
  { id: 'xmas', ru: 'Рождество', en: 'Christmas', color: '#ff5a3c', params: 'ggMPOg1uX280STVTNVQwRGZ0' },
  { id: 'happy', ru: 'Хорошее настроение', en: 'Feel good', color: '#e8e337', params: 'ggMPOg1uXzZQbDB5eThLRTQ3', radio: 'b' },
  { id: 'energy', ru: 'Заряд энергии', en: 'Energize', color: '#f0a030', params: 'ggMPOg1uX2lRZUZiMnNrQnJW', radio: 'Y' },
  { id: 'chill', ru: 'Отдых', en: 'Chill', color: '#7fd6d0', params: 'ggMPOg1uX1JOQWZFeDByc2Jm', radio: 'X' },
  { id: 'sad', ru: 'Грусть', en: 'Sad', color: '#5aa9ff', params: 'ggMPOg1uX3NISTh4UmtWcFgz', radio: 'c' },
  { id: 'workout', ru: 'Тренировка', en: 'Workout', color: '#37c871', params: 'ggMPOg1uXzIxYkNac21YZ2Z0', radio: 'Z' },
  { id: 'party', ru: 'Вечеринка', en: 'Party', color: '#ff9ec4', params: 'ggMPOg1uX2w1aW1CRDFTSUNo', radio: 'e' },
  { id: 'road', ru: 'В дороге', en: 'Commute', color: '#c9b8ff', params: 'ggMPOg1uX044Z2o5WERLckpU' },
  { id: 'love', ru: 'Романтика', en: 'Romance', color: '#ff7d7d', params: 'ggMPOg1uX1JCQnB2QXVYVEIz', radio: 'd' },
  { id: 'focus', ru: 'Концентрация', en: 'Focus', color: '#b7dd5b', params: 'ggMPOg1uX0NvNGNhWThMYWRh', radio: 'a' },
  { id: 'games', ru: 'Игры', en: 'Gaming', color: '#5fe0a0', params: 'ggMPOg1uX3NmUVV4Vzl3WGQ0' },
  { id: 'sleep', ru: 'Сон', en: 'Sleep', color: '#9aa8ff', params: 'ggMPOg1uX1MxaFQ3Z0JMZkN4', radio: 'f' }
]

/** Christmas is shown only in season. */
export function moods(now = new Date()): Mood[] {
  const season = now.getMonth() === 11 || (now.getMonth() === 0 && now.getDate() <= 14)
  return ALL.filter((m) => m.id !== 'xmas' || season)
}
/** Moods that can have a mix of the user's own artists. */
export const mixMoods = (): Mood[] => ALL.filter((m) => m.radio)
export const moodRadioId = (code: string, videoId: string): string => `RDATm${code}v${videoId}`
export const moodById = (id: string): Mood | undefined => ALL.find((m) => m.id === id)

/* eslint-disable @typescript-eslint/no-explicit-any */
function collect(node: any, key: string, out: any[] = []): any[] {
  if (node && typeof node === 'object') {
    if (node[key]) out.push(node[key])
    for (const v of Object.values(node)) collect(v, key, out)
  }
  return out
}
const text = (t: any): string => (t?.runs ?? []).map((r: any) => r.text ?? '').join('').trim()

export function parseMood(page: unknown): MoodSection[] {
  const out: MoodSection[] = []
  const used = new Set<string>()
  for (const s of [...collect(page, 'gridRenderer'), ...collect(page, 'musicCarouselShelfRenderer')]) {
    const items: MoodPlaylist[] = []
    for (const m of collect(s.items ?? s.contents, 'musicTwoRowItemRenderer')) {
      const id = String(m.navigationEndpoint?.browseEndpoint?.browseId ?? '')
      const name = text(m.title)
      if (!id.startsWith('VL') || !name || used.has(id)) continue
      used.add(id)
      const thumbs: any[] = collect(m.thumbnailRenderer, 'thumbnails')[0] ?? []
      items.push({ id: id.slice(2), name, cover: thumbs[thumbs.length - 1]?.url?.replace(/=w\d+-h\d+/, '=w400-h400') })
    }
    const title = text(collect(s.header, 'title')[0])
    if (items.length) out.push({ title, items: items.slice(0, 30) })
  }
  // YouTube puts a lot of regional music in every mood; it goes last
  const regional = (s: MoodSection): number => Number(/болливуд|bollywood|хинди|hindi|тамил|tamil|телугу|telugu|пенджаб|punjab|деси|desi/i.test(s.title))
  return out.sort((a, b) => regional(a) - regional(b))
}

const cache = new Map<string, { at: number; sections: MoodSection[] }>()

export async function loadMood(id: string, lang: string): Promise<MoodSection[]> {
  const mood = moodById(id)
  if (!mood) return []
  const key = `${id}:${lang}`
  const hit = cache.get(key)
  if (hit && Date.now() - hit.at < 3600_000) return hit.sections
  const res = await fetch('https://music.youtube.com/youtubei/v1/browse?prettyPrint=false', {
    method: 'POST',
    credentials: 'omit',
    headers: {
      'Content-Type': 'application/json',
      'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36'
    },
    body: JSON.stringify({
      context: { client: { clientName: 'WEB_REMIX', clientVersion: '1.20241118.01.00', hl: lang === 'zh' ? 'zh-CN' : lang, gl: 'US' } },
      browseId: 'FEmusic_moods_and_genres_category',
      params: mood.params
    })
  })
  if (!res.ok) throw new Error(`YouTube Music HTTP ${res.status}`)
  const sections = parseMood(await res.json())
  if (!sections.length) throw new Error('No playlists')
  cache.set(key, { at: Date.now(), sections })
  return sections
}

/** A few playlists from every part of a mood: enough songs to find the user's own artists in. */
export async function samplePlaylists(id: string, max = 12): Promise<string[]> {
  const sections = await loadMood(id, 'en')
  const out: string[] = []
  for (let i = 0; out.length < max && sections.some((s) => s.items[i]); i++)
    for (const s of sections) if (s.items[i] && out.length < max) out.push(s.items[i].id)
  return out
}
