// Playlist by link. The same file lives in src/shared/sharedPlaylist.ts and mobile/src/lib/sharedPlaylist.ts.
// What comes back from the server was written by another user, so every field is checked before use.

export interface SharedPlaylistTrack {
  id: string
  source: 'youtube' | 'soundcloud' | 'spotify'
  title: string
  artist: string
  cover?: string
  sourceUrl?: string
  duration: number
}

export interface SharedPlaylist {
  id: string
  name: string
  cover?: string
  ownerName: string
  ownerUsername: string
  tracks: SharedPlaylistTrack[]
}

export const SHARED_PREFIX = 'shared:'
export const MAX_SHARED_TRACKS = 1000
export const shareLink = (id: string): string => `https://soundhubapp.com/p/?id=${id}`

const ID = /^[A-Za-z0-9_-]{12,32}$/

/** The link id from soundhub://playlist/<id>, https://soundhubapp.com/p/?id=<id> or the bare id; null for anything else. */
export function parseShareId(input: string): string | null {
  const s = input.trim()
  const m = /^soundhub:\/\/playlist\/([^/?#]+)/i.exec(s) ?? /^(?:https?:\/\/)?(?:www\.)?soundhubapp\.com\/p\/?\?(?:.*&)?id=([^&#]+)/i.exec(s)
  const id = m ? m[1] : s
  return ID.test(id) ? id : null
}

const https = (v: unknown): string | undefined => (typeof v === 'string' && /^https:\/\//i.test(v) ? v.slice(0, 500) : undefined)
const text = (v: unknown, max: number): string => (typeof v === 'string' ? v.slice(0, max) : '')

export function cleanSharedTracks(raw: unknown): SharedPlaylistTrack[] {
  if (!Array.isArray(raw)) return []
  const out: SharedPlaylistTrack[] = []
  const seen = new Set<string>()
  for (const x of raw.slice(0, MAX_SHARED_TRACKS)) {
    if (!x || typeof x !== 'object') continue
    const r = x as Record<string, unknown>
    const id = text(r.id, 120)
    const source = r.source
    if (!id || seen.has(id) || !text(r.title, 160)) continue
    if (source !== 'youtube' && source !== 'soundcloud' && source !== 'spotify') continue
    seen.add(id)
    out.push({
      id,
      source,
      title: text(r.title, 160),
      artist: text(r.artist, 160),
      cover: https(r.cover),
      sourceUrl: https(r.sourceUrl),
      duration: typeof r.duration === 'number' && Number.isFinite(r.duration) ? Math.max(0, Math.round(r.duration)) : 0
    })
  }
  return out
}

/** The answer of get_shared_playlist → a checked playlist, or null when the link does not exist. */
export function cleanSharedPlaylist(raw: unknown): SharedPlaylist | null {
  if (!raw || typeof raw !== 'object') return null
  const r = raw as Record<string, unknown>
  const id = text(r.id, 40)
  if (!ID.test(id)) return null
  return {
    id,
    name: text(r.name, 120) || 'Playlist',
    cover: https(r.cover),
    ownerName: text(r.ownerName, 60),
    ownerUsername: text(r.ownerUsername, 40),
    tracks: cleanSharedTracks(r.tracks)
  }
}

// Self-check lives with the desktop copy: npx tsx src/shared/sharedPlaylist.ts check
if (typeof process !== 'undefined' && process.argv?.[2] === 'check' && /sharedPlaylist/.test(process.argv[1] ?? '')) {
  const eq = (a: unknown, b: unknown, what: string): void => {
    if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error(`${what}: ${JSON.stringify(a)} != ${JSON.stringify(b)}`)
  }
  const id = 'AbC_-1234567890x'
  eq(parseShareId(`https://soundhubapp.com/p/?id=${id}`), id, 'https link')
  eq(parseShareId(`soundhubapp.com/p?lang=en&id=${id}#x`), id, 'link without scheme')
  eq(parseShareId(`soundhub://playlist/${id}`), id, 'deep link')
  eq(parseShareId(id), id, 'bare id')
  eq(parseShareId('https://evil.example/p/?id=' + id), null, 'foreign site')
  eq(parseShareId('daft punk around the world'), null, 'a search')
  eq(parseShareId('soundhub://playlist/../../x'), null, 'bad id')
  const pl = cleanSharedPlaylist({
    id,
    name: 'x'.repeat(500),
    cover: 'javascript:alert(1)',
    ownerName: 5,
    tracks: [
      { id: 'yt:1', source: 'youtube', title: 'A', artist: 'B', duration: 12.6, cover: 'https://i/x.jpg', path: 'C:/secret' },
      { id: 'yt:1', source: 'youtube', title: 'dup', artist: '', duration: 1 },
      { id: 'l:1', source: 'local', title: 'file', artist: '', duration: 1 },
      { id: 'sc:2', source: 'soundcloud', title: 'T', artist: 7, duration: 'NaN', sourceUrl: 'file:///etc/passwd' },
      null,
      'str'
    ]
  })
  eq(pl?.name.length, 120, 'name is cut')
  eq(pl?.cover, undefined, 'bad cover dropped')
  eq(pl?.ownerName, '', 'bad owner name')
  eq(pl?.tracks, [
    { id: 'yt:1', source: 'youtube', title: 'A', artist: 'B', cover: 'https://i/x.jpg', duration: 13 },
    { id: 'sc:2', source: 'soundcloud', title: 'T', artist: '', duration: 0 }
  ], 'tracks are cleaned')
  eq(cleanSharedPlaylist(null), null, 'no playlist')
  console.log('sharedPlaylist ok')
}
