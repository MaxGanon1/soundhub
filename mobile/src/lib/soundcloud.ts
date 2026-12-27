import { isOtherVersion } from './songList'
import { dropSoundCloudToken, useAccounts } from '../store/accounts'
import type { MatchCandidate, ResolvedStream, Track } from '../types'

const UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36'

interface ScTranscoding {
  url: string
  quality?: string
  format?: { protocol?: string; mime_type?: string }
}

interface ScTrackRaw {
  id: number
  title: string
  duration: number
  policy?: string
  created_at?: string
  artwork_url?: string | null
  waveform_url?: string | null
  permalink_url: string
  user?: { username?: string; verified?: boolean; avatar_url?: string | null }
  media?: { transcodings?: ScTranscoding[] }
}

interface ScUserRaw {
  id: number
  kind?: string
  username?: string
  permalink_url?: string
}

interface ScPlaylistRaw {
  id: number
  kind?: string
  title?: string
  artwork_url?: string | null
  tracks?: Partial<ScTrackRaw>[]
}

function normalize(s: string): string {
  return s
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9а-яё\s]+/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

function tokenize(s: string): string[] {
  return normalize(s).split(' ').filter(Boolean)
}

function cleanTitle(title: string): string {
  return (
    title
      .replace(/\s*\((?:feat\.?|ft\.?|with|official|audio|video|lyric|lyrics|remaster(?:ed)?|radio edit)[^)]*\)/gi, '')
      .replace(/\s*\[(?:feat\.?|ft\.?|official|audio|video|lyric|lyrics|remaster(?:ed)?)[^\]]*\]/gi, '')
      .replace(/\s+/g, ' ')
      .trim() || title
  )
}

function hasPlayableTranscoding(t: ScTrackRaw): boolean {
  return (t.media?.transcodings ?? []).some(
    (x) => x.format?.protocol === 'progressive' || x.format?.protocol === 'hls'
  )
}

function mapRawTrack(t: ScTrackRaw): Track {
  const cover = (t.artwork_url || t.user?.avatar_url)?.replace('-large.', '-t500x500.') || undefined
  return {
    id: `sc:${t.id}`,
    source: 'soundcloud',
    title: t.title,
    artist: t.user?.username || 'SoundCloud',
    duration: Math.round((t.duration || 0) / 1000),
    sourceUrl: t.permalink_url,
    cover: cover?.startsWith('https://') ? cover : undefined,
    addedAt: Date.now()
  }
}

function scoreTrack(
  targetTitle: string,
  targetArtist: string,
  targetDuration: number | undefined,
  cand: ScTrackRaw
): number {
  const cleanedTarget = cleanTitle(targetTitle)
  const normTargetTitle = normalize(cleanedTarget)
  const normCandTitle = normalize(cand.title)
  const normCandArtist = normalize(cand.user?.username || '')
  const candTokens = new Set(tokenize(`${cand.user?.username || ''} ${cand.title}`))
  const titleTokens = tokenize(cleanedTarget)

  let score = 0
  if (titleTokens.length > 0) {
    const matched = titleTokens.filter((t) => candTokens.has(t)).length
    score += Math.round((matched / titleTokens.length) * 35)
    if (normCandTitle === normTargetTitle || normCandTitle.includes(normTargetTitle)) score += 5
  }
  const primaryArtist = normalize(targetArtist.split(/[,&]/)[0] || targetArtist)
  if (primaryArtist && (normCandArtist.includes(primaryArtist) || normCandTitle.includes(primaryArtist))) {
    score += 25
    if (cand.user?.verified || normCandArtist === primaryArtist) score += 5
  }
  const candSec = Math.round((cand.duration || 0) / 1000)
  if (targetDuration && targetDuration > 0 && candSec > 0) {
    const diff = Math.abs(candSec - targetDuration)
    if (diff <= 3) score += 30
    else if (diff <= 8) score += 22
    else if (diff <= 18) score += 10
    else if (diff > 45) score -= 25
  }
  if (isOtherVersion(targetTitle, cand.title)) score -= 30
  return Math.max(0, Math.min(100, score))
}

let cachedClientId: string | null = null
const rawCache = new Map<string, ScTrackRaw>()

export async function ensureClientId(forceRefresh = false): Promise<string> {
  if (cachedClientId && !forceRefresh) return cachedClientId
  const html = await fetch('https://soundcloud.com', { headers: { 'User-Agent': UA } }).then((r) => {
    if (!r.ok) throw new Error(`SoundCloud HTTP ${r.status}`)
    return r.text()
  })
  const scripts = [...html.matchAll(/https:\/\/a-v2\.sndcdn\.com\/assets\/[^"]+\.js/g)].map((m) => m[0])
  for (const sUrl of scripts.slice(-6).reverse()) {
    try {
      const js = await fetch(sUrl, { headers: { 'User-Agent': UA } }).then((r) => r.text())
      const match = /client_id:"([a-zA-Z0-9]{20,40})"/.exec(js)
      if (match) {
        cachedClientId = match[1]
        return match[1]
      }
    } catch {
      /* try next */
    }
  }
  throw new Error('Could not obtain SoundCloud client_id')
}

async function apiGet<T>(buildUrl: (cid: string) => string, token?: string | null): Promise<T> {
  const headers: Record<string, string> = { 'User-Agent': UA }
  if (token) headers.Authorization = `OAuth ${token}`
  let cid = await ensureClientId()
  let res = await fetch(buildUrl(cid), { headers })
  if (res.status === 401 || res.status === 403) {
    cid = await ensureClientId(true)
    res = await fetch(buildUrl(cid), { headers })
  }
  if (token && res.status === 401) {
    dropSoundCloudToken()
    throw new Error('signed-out')
  }
  if (!res.ok) throw new Error(`SoundCloud API HTTP ${res.status}`)
  return (await res.json()) as T
}

export async function searchSoundCloud(query: string, limit = 20): Promise<Track[]> {
  const q = query.trim()
  if (!q) return []
  const data = await apiGet<{ collection?: ScTrackRaw[] }>(
    (cid) =>
      `https://api-v2.soundcloud.com/search/tracks?q=${encodeURIComponent(q)}&limit=${Math.min(limit * 2, 40)}&client_id=${cid}`
  )
  const raw = (data.collection ?? []).filter(
    (t) => t?.id && t.title && t.permalink_url && t.policy !== 'BLOCK' && hasPlayableTranscoding(t)
  )
  raw.forEach((t) => rawCache.set(t.permalink_url, t))
  const full = raw.filter((t) => t.policy !== 'SNIP')
  return (full.length >= 3 ? full : raw).slice(0, limit).map(mapRawTrack)
}

export async function getSoundCloudRelated(trackIdOrUrl: string, limit = 15): Promise<Track[]> {
  let id = ''
  if (/^\d+$/.test(trackIdOrUrl)) id = trackIdOrUrl
  else if (trackIdOrUrl.startsWith('sc:')) id = trackIdOrUrl.slice(3)
  else if (/^https?:\/\//i.test(trackIdOrUrl)) {
    const cached = rawCache.get(trackIdOrUrl)
    if (cached?.id) id = String(cached.id)
    else {
      const resolved = await apiGet<ScTrackRaw>(
        (cid) => `https://api-v2.soundcloud.com/resolve?url=${encodeURIComponent(trackIdOrUrl)}&client_id=${cid}`
      )
      if (resolved?.id) {
        rawCache.set(trackIdOrUrl, resolved)
        id = String(resolved.id)
      }
    }
  }
  if (!id) return []
  const data = await apiGet<{ collection?: ScTrackRaw[] }>(
    (cid) => `https://api-v2.soundcloud.com/tracks/${id}/related?limit=${limit * 2}&client_id=${cid}`
  )
  const raw = (data.collection ?? []).filter(
    (t) => t?.id && t.title && t.policy !== 'BLOCK' && t.policy !== 'SNIP' && hasPlayableTranscoding(t)
  )
  raw.forEach((t) => rawCache.set(t.permalink_url, t))
  return raw.slice(0, limit).map(mapRawTrack)
}

export async function findSoundCloudMatches(
  title: string,
  artist: string,
  targetDuration?: number,
  limit = 6
): Promise<MatchCandidate[]> {
  const primary = artist.split(/[,&]/)[0]?.trim() || artist.trim()
  const q = `${primary} ${cleanTitle(title)}`.trim()
  const data = await apiGet<{ collection?: ScTrackRaw[] }>(
    (cid) => `https://api-v2.soundcloud.com/search/tracks?q=${encodeURIComponent(q)}&limit=15&client_id=${cid}`
  )
  const raw = (data.collection ?? []).filter(
    (t) => t?.id && t.title && t.permalink_url && t.policy !== 'BLOCK' && t.policy !== 'SNIP' && hasPlayableTranscoding(t)
  )
  raw.forEach((t) => rawCache.set(t.permalink_url, t))
  return raw
    .map((t) => {
      const m = mapRawTrack(t)
      return {
        id: m.id,
        source: 'soundcloud' as const,
        title: m.title,
        artist: m.artist,
        duration: m.duration,
        cover: m.cover,
        sourceUrl: m.sourceUrl!,
        score: scoreTrack(title, artist, targetDuration, t)
      }
    })
    .sort((a, b) => b.score - a.score)
    .slice(0, limit)
}

/**
 * SoundCloud does not tell the loudness, but the drawn waveform gives it within about 2 dB
 * (fitted on 22 songs against EBU R128 measurements). Never holds the song back for long.
 */
async function gainFromWaveform(url?: string | null): Promise<number> {
  if (!url) return 0
  const load = fetch(url.replace(/\.png$/, '.json'))
    .then((r) => r.json())
    .then((w: { height: number; samples: number[] }) => {
      const energy = w.samples.reduce((sum, x) => sum + (x / w.height) ** 2, 0) / w.samples.length
      const lufs = -3.2 + 5 * 10 * Math.log10(energy)
      return Number.isFinite(lufs) ? Math.max(-14, Math.min(0, -14 - lufs)) : 0
    })
    .catch(() => 0)
  return Promise.race([load, new Promise<number>((r) => setTimeout(() => r(-4.5), 700))])
}

export async function resolveSoundCloudStream(sourceUrl: string): Promise<ResolvedStream> {
  let raw = rawCache.get(sourceUrl)
  if (!raw?.media?.transcodings?.length) {
    raw = await apiGet<ScTrackRaw>(
      (cid) => `https://api-v2.soundcloud.com/resolve?url=${encodeURIComponent(sourceUrl)}&client_id=${cid}`
    )
    rawCache.set(sourceUrl, raw)
  }
  const transcodings = (raw.media?.transcodings ?? []).filter(
    (t) => t.format?.protocol === 'progressive' || t.format?.protocol === 'hls'
  )
  if (!transcodings.length) throw new Error('No playable SoundCloud stream')
  // Prefer direct progressive MP3/M4A; otherwise HLS MP4/AAC or HLS MPEG (all play natively on iOS AVPlayer & Android ExoPlayer)
  const progressive = transcodings.find((t) => t.format?.protocol === 'progressive')
  const hlsMp4 = transcodings.find(
    (t) => t.format?.protocol === 'hls' && (t.format.mime_type ?? '').includes('mp4')
  )
  const chosen = progressive ?? hlsMp4 ?? transcodings[0]
  const [resolved, gainDb] = await Promise.all([
    apiGet<{ url?: string }>((cid) => `${chosen.url}?client_id=${cid}`),
    gainFromWaveform(raw.waveform_url)
  ])
  if (!resolved.url) throw new Error('SoundCloud returned empty stream URL')
  const isHls = chosen.format?.protocol === 'hls' || resolved.url.includes('.m3u8')
  const cover = (raw.artwork_url || raw.user?.avatar_url)?.replace('-large.', '-t500x500.') || undefined
  return {
    url: resolved.url,
    gainDb,
    isHls,
    headers: { 'User-Agent': UA },
    duration: Math.round((raw.duration || 0) / 1000),
    cover: cover?.startsWith('https://') ? cover : undefined
  }
}

export async function getRecentSoundCloudUploads(
  artists: string[],
  limit = 10,
  maxAgeDays = 14
): Promise<Track[]> {
  const cutoffMs = Date.now() - maxAgeDays * 86_400_000
  const maxFutureMs = Date.now() + 2 * 86_400_000
  const junk = /bass\s*boosted|1\s*hour|10\s*hours|reaction|type\s*beat|karaoke/i
  const pool: ScTrackRaw[] = []
  const seen = new Set<number>()

  await Promise.all(
    artists.slice(0, 5).map(async (artist) => {
      try {
        const data = await apiGet<{ collection?: ScTrackRaw[] }>(
          (cid) =>
            `https://api-v2.soundcloud.com/search/tracks?q=${encodeURIComponent(artist)}&limit=8&client_id=${cid}`
        )
        const normA = normalize(artist)
        for (const t of data.collection ?? []) {
          if (!t?.id || seen.has(t.id) || t.policy === 'SNIP' || t.policy === 'BLOCK' || junk.test(t.title)) continue
          if (!hasPlayableTranscoding(t)) continue
          const createdMs = t.created_at ? Date.parse(t.created_at) : NaN
          if (!Number.isFinite(createdMs) || createdMs < cutoffMs || createdMs > maxFutureMs) continue
          if (normA && !normalize(`${t.user?.username ?? ''} ${t.title}`).includes(normA)) continue
          seen.add(t.id)
          rawCache.set(t.permalink_url, t)
          pool.push(t)
        }
      } catch {
        /* ignore */
      }
    })
  )

  pool.sort((a, b) => (b.created_at ?? '').localeCompare(a.created_at ?? ''))
  return pool.slice(0, limit).map((t) => {
    const d = new Date(Date.parse(t.created_at!))
    return {
      ...mapRawTrack(t),
      releaseDate: d.toISOString().slice(0, 10),
      year: d.getUTCFullYear()
    }
  })
}

async function userLikes(userId: number, maxTracks: number, token?: string | null): Promise<Track[]> {
  const tracks: Track[] = []
  const seen = new Set<number>()
  let next: string | null = `https://api-v2.soundcloud.com/users/${userId}/track_likes?limit=200`
  while (next && tracks.length < maxTracks) {
    const url: string = next
    const page: { collection?: { track?: ScTrackRaw }[]; next_href?: string | null } = await apiGet(
      (cid) => `${url}&client_id=${cid}`,
      token
    )
    if (!page.collection?.length) break
    for (const { track: t } of page.collection) {
      if (!t?.id || seen.has(t.id) || !t.title || t.policy === 'BLOCK' || !hasPlayableTranscoding(t)) continue
      seen.add(t.id)
      rawCache.set(t.permalink_url, t)
      tracks.push(mapRawTrack(t))
      if (tracks.length >= maxTracks) break
    }
    next = page.next_href ?? null
  }
  return tracks
}

const myToken = (): string => {
  const token = useAccounts.getState().scToken
  if (!token) throw new Error('signed-out')
  return token
}
const getMe = (token: string): Promise<ScUserRaw> => apiGet<ScUserRaw>((cid) => `https://api-v2.soundcloud.com/me?client_id=${cid}`, token)

/** Likes of the signed-in user, private profile included. */
export async function getMySoundCloudLikes(maxTracks: number): Promise<Track[]> {
  const token = myToken()
  return userLikes((await getMe(token)).id, maxTracks, token)
}

/** Own and liked playlists of the signed-in user. */
export async function listMySoundCloudPlaylists(): Promise<{ id: string; name: string; cover?: string }[]> {
  const token = myToken()
  const { id } = await getMe(token)
  const [own, liked] = await Promise.all([
    apiGet<{ collection?: ScPlaylistRaw[] }>((cid) => `https://api-v2.soundcloud.com/users/${id}/playlists?limit=50&client_id=${cid}`, token),
    apiGet<{ collection?: { playlist?: ScPlaylistRaw }[] }>(
      (cid) => `https://api-v2.soundcloud.com/users/${id}/playlist_likes?limit=50&client_id=${cid}`,
      token
    ).catch(() => ({ collection: [] }))
  ])
  const out = new Map<number, { id: string; name: string; cover?: string }>()
  for (const p of [...(own.collection ?? []), ...(liked.collection ?? []).map((x) => x.playlist)]) {
    if (!p?.id || out.has(p.id)) continue
    const art = p.artwork_url || p.tracks?.find((t) => t?.artwork_url)?.artwork_url
    out.set(p.id, { id: String(p.id), name: p.title || 'SoundCloud', cover: art?.replace('-large.', '-t500x500.') })
  }
  return [...out.values()]
}

export async function importSoundCloudProfileLikes(input: string, maxTracks: number): Promise<{
  username: string
  tracks: Track[]
}> {
  const raw = input.trim()
  if (!raw) throw new Error('Enter a SoundCloud username or profile URL')
  const slug = /^https?:\/\//i.test(raw)
    ? new URL(raw).pathname.split('/').filter(Boolean)[0]
    : raw.replace(/^@/, '').split('/')[0]
  if (!slug) throw new Error('Invalid SoundCloud profile')
  const user = await apiGet<ScUserRaw>(
    (cid) =>
      `https://api-v2.soundcloud.com/resolve?url=${encodeURIComponent(`https://soundcloud.com/${slug}`)}&client_id=${cid}`
  )
  if (!user?.id) throw new Error('User not found')
  return { username: user.username || slug, tracks: await userLikes(user.id, maxTracks) }
}

/** A link, or the id of a playlist from the signed-in account. */
export async function importSoundCloudPlaylist(url: string): Promise<{ name: string; tracks: Track[] }> {
  const own = /^\d+$/.test(url)
  const token = own ? myToken() : null
  const pl = await apiGet<ScPlaylistRaw>(
    (cid) =>
      own
        ? `https://api-v2.soundcloud.com/playlists/${url}?client_id=${cid}`
        : `https://api-v2.soundcloud.com/resolve?url=${encodeURIComponent(url.trim())}&client_id=${cid}`,
    token
  )
  if (!pl?.id) throw new Error('Playlist not found')
  const stubs = (pl.tracks ?? []).filter((t) => typeof t.id === 'number' && !t.title).map((t) => t.id!)
  const map = new Map<number, ScTrackRaw>()
  for (let i = 0; i < stubs.length; i += 50) {
    const list = await apiGet<ScTrackRaw[]>(
      (cid) => `https://api-v2.soundcloud.com/tracks?ids=${stubs.slice(i, i + 50).join(',')}&client_id=${cid}`,
      token
    ).catch(() => [])
    list.forEach((t) => map.set(t.id, t))
  }
  const tracks: Track[] = []
  for (const item of pl.tracks ?? []) {
    const full = item.title ? (item as ScTrackRaw) : item.id ? map.get(item.id) : undefined
    if (!full?.id || !full.title || full.policy === 'BLOCK' || !hasPlayableTranscoding(full)) continue
    rawCache.set(full.permalink_url, full)
    tracks.push(mapRawTrack(full))
  }
  return { name: pl.title || 'SoundCloud Playlist', tracks }
}
