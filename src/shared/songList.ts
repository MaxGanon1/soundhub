import type { Track } from './types'

/** Songs from a pasted text list or a public Telegram channel page. Kept identical on desktop and mobile. */
export interface Song {
  artist: string
  title: string
}

const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' }

function decode(s: string): string {
  return s
    .replace(/<[^>]+>/g, '')
    .replace(/&#(\d+);/g, (_m, n: string) => String.fromCodePoint(Number(n)))
    .replace(/&(\w+);/g, (m, n: string) => ENTITIES[n] ?? m)
}

/** Drops channel ads that people put into song tags: "~ Music-Fa.Com", "(@channel)", ".mp3". */
function clean(s: string): string {
  return decode(s)
    .replace(/\.(mp3|m4a|flac|wav|ogg)$/i, '')
    .replace(/[([|~\s-]*(?:https?:\/\/\S+|@\w{4,}|(?:www\.)?[\w-]+\.(?:com|net|org|ru|me|fm|cc|info|top|ir|uz|kz|ua|by)\b)\s*[)\]|]*/gi, ' ')
    .replace(/^0\d\s+(?=\S)/, '') // album track number
    .replace(/\s+/g, ' ')
    .replace(/^[\s|~–—-]+|[\s|~–—-]+$/g, '')
}

/** One song per line: "Artist - Title". Numbering and trailing durations are ignored. */
export function parseSongLines(text: string): Song[] {
  const out: Song[] = []
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.replace(/^\s*\d{1,4}[.)]\s+/, '').replace(/\s+\d{1,2}:\d{2}(?::\d{2})?\s*$/, '')
    const m = /^(.+?)\s+[-–—]\s+(.+)$/.exec(line.trim())
    if (!m) continue
    const artist = clean(m[1])
    const title = clean(m[2])
    if (artist && title) out.push({ artist, title })
  }
  return out
}

/** Accepts t.me/name, t.me/s/name and @name; null for private invites and anything else. */
export function telegramChannel(input: string): string | null {
  const m = /^(?:https?:\/\/)?(?:t|telegram)\.me\/(?:s\/)?([A-Za-z]\w{3,31})(?:[/?].*)?$/i.exec(input.trim()) ?? /^@([A-Za-z]\w{3,31})$/.exec(input.trim())
  return m && m[1].toLowerCase() !== 'joinchat' ? m[1] : null
}

export function parseTelegramPage(html: string): { songs: Song[]; before: string | null; name: string } {
  const songs: Song[] = []
  const re = /document_icon[^"]*\baudio\b[^"]*"[\s\S]*?document_title[^>]*>([\s\S]*?)<\/div>\s*<div class="tgme_widget_message_document_extra[^>]*>([\s\S]*?)<\/div>/g
  for (let m = re.exec(html); m; m = re.exec(html)) {
    const title = clean(m[1])
    const artist = clean(m[2])
    // Files without tags show "Artist - Title.mp3" and the file size
    if (/^[\d.,]+\s*[KMG]?B$/i.test(artist)) songs.push(...parseSongLines(title))
    else if (title && artist) songs.push({ artist, title })
  }
  return {
    songs: songs.reverse(), // the page lists old messages first
    before: /tme_messages_more[^>]*data-before="(\d+)"/.exec(html)?.[1] ?? null,
    name: decode(/<meta property="og:title" content="([^"]*)"/.exec(html)?.[1] ?? '')
  }
}

/** Real length and cover of a song from a list: with the length known, covers and tributes lose to the original. */
export async function lookupSong(artist: string, title: string): Promise<{ duration?: number; cover?: string }> {
  try {
    const res = await fetch(`https://api.deezer.com/search?q=${encodeURIComponent(`${artist} ${title}`)}&limit=5`, { signal: AbortSignal.timeout(2500) })
    const list = ((await res.json()) as { data?: { duration?: number; artist?: { name?: string }; album?: { cover_big?: string } }[] }).data ?? []
    const want = artist.toLowerCase()
    const hit = list.find((d) => d.artist?.name && (want.includes(d.artist.name.toLowerCase()) || d.artist.name.toLowerCase().includes(want)))
    return { duration: hit?.duration, cover: hit?.album?.cover_big }
  } catch {
    return {}
  }
}

const ALTERED = /(?:\b(?:remix|mash-?up|cover|tribute|karaoke|instrumental|slowed|sped[\s-]?up|speed[\s-]?up|nightcore|bootleg|flip|8d|reverb|edit)\b|ремикс|кавер|минус|караоке|мэшап|\s[x×]\s)/i

/** A remix or a cover must not win over the song itself, unless it is what was asked for. */
export function isOtherVersion(wanted: string, found: string): boolean {
  return ALTERED.test(found) && !ALTERED.test(wanted)
}

const TG_PAGES = 60

/** `text` is a channel link or the list itself. Newest songs of a channel come first. */
export async function loadSongList(text: string, limit: number): Promise<{ name: string; tracks: Track[] }> {
  const channel = telegramChannel(text)
  if (!channel) return { name: '', tracks: toTracks(parseSongLines(text), limit) }
  const songs: Song[] = []
  let name = ''
  let before: string | null = ''
  for (let i = 0; i < TG_PAGES && before !== null && songs.length < limit; i++) {
    const res = await fetch(`https://t.me/s/${channel}${before ? `?before=${before}` : ''}`).catch(() => null)
    if (!res?.ok) break
    const page = parseTelegramPage(await res.text())
    songs.push(...page.songs)
    name ||= page.name
    before = page.before === before ? null : page.before
  }
  return { name: name || channel, tracks: toTracks(songs, limit) }
}

/** The audio is found by artist and title when the song is played, like for Spotify imports. */
function toTracks(songs: Song[], limit: number): Track[] {
  const seen = new Map<string, Track>()
  for (const s of songs) {
    const key = `${s.artist}|${s.title}`.toLowerCase()
    if (seen.has(key)) continue
    let h = 5381
    let g = 52711
    for (let i = 0; i < key.length; i++) {
      h = (h * 33) ^ key.charCodeAt(i)
      g = (g * 31) ^ key.charCodeAt(i)
    }
    const id = `sp:txt:${(h >>> 0).toString(36)}${(g >>> 0).toString(36)}`
    seen.set(key, { id, source: 'spotify', title: s.title, artist: s.artist, duration: 0, addedAt: Date.now() } as Track)
    if (seen.size >= limit) break
  }
  return [...seen.values()]
}
