import { isOtherVersion } from '../shared/songList'
import type {
  MatchCandidate,
  RemotePlaylistImport,
  RemotePlaylistSummary,
  ResolvedStream,
  SoundCloudUserProfile,
  Track
} from '../shared/types'
import { registerProxyStream, toHlsProxyUrl, toImageProxyUrl } from './protocol'

const UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36'

const SEARCH_TTL = 5 * 60 * 1000
const TRANSCODING_TTL = 30 * 60 * 1000
const STREAM_TTL = 4 * 60 * 1000 // SoundCloud links stop working after about 6 minutes

interface ScTranscoding {
  url: string
  quality?: string
  format?: { protocol?: string; mime_type?: string }
}

interface ScTrackRaw {
  id: number
  title: string
  duration: number
  playback_count?: number
  policy?: string
  created_at?: string
  artwork_url?: string | null
  permalink_url: string
  user?: { username?: string; verified?: boolean; avatar_url?: string | null }
  media?: { transcodings?: ScTranscoding[] }
}

interface ScUserRaw {
  id: number
  kind?: string
  username?: string
  avatar_url?: string | null
  permalink_url?: string
  likes_count?: number
  playlist_count?: number
}

interface ScPlaylistRaw {
  id: number
  kind?: string
  title?: string
  artwork_url?: string | null
  permalink_url?: string
  track_count?: number
  user?: { username?: string }
  tracks?: Partial<ScTrackRaw>[]
}

function isPlayableProtocol(protocol?: string): boolean {
  return protocol === 'progressive' || protocol === 'hls'
}

function hasPlayableTranscoding(t: ScTrackRaw): boolean {
  return (t.media?.transcodings ?? []).some((x) => isPlayableProtocol(x.format?.protocol))
}

function normalize(s: string): string {
  return s
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[\u00a0]/g, ' ')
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
      .replace(/\s*-\s*(?:\d{4}\s*)?remaster(?:ed)?.*$/i, '')
      .replace(/\s+/g, ' ')
      .trim() || title
  )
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

  // Title overlap (+40 max)
  if (titleTokens.length > 0) {
    const matched = titleTokens.filter((t) => candTokens.has(t)).length
    score += Math.round((matched / titleTokens.length) * 35)
    if (normCandTitle === normTargetTitle || normCandTitle.includes(normTargetTitle)) score += 5
  }

  // Artist match (+25 max +5 verified/exact uploader bonus)
  const primaryArtist = normalize(targetArtist.split(/[,&]/)[0] || targetArtist)
  const artistTokens = tokenize(primaryArtist)
  if (primaryArtist && (normCandArtist.includes(primaryArtist) || normCandTitle.includes(primaryArtist))) {
    score += 25
    if (cand.user?.verified || normCandArtist === primaryArtist || normCandArtist.startsWith(primaryArtist)) {
      score += 5
    }
  } else if (artistTokens.length > 0) {
    const matched = artistTokens.filter((t) => candTokens.has(t)).length
    score += Math.round((matched / artistTokens.length) * 18)
  }

  // Duration accuracy (+30 max / -25 far off)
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

function mapRawTrack(t: ScTrackRaw): Track {
  const rawCover = (t.artwork_url || t.user?.avatar_url)?.replace('-large.', '-t500x500.')
  const cover = rawCover && rawCover.startsWith('https://') ? toImageProxyUrl(rawCover) : undefined
  return {
    id: `sc:${t.id}`,
    source: 'soundcloud',
    title: t.title,
    artist: t.user?.username || 'SoundCloud',
    duration: Math.round((t.duration || 0) / 1000),
    playCount: t.playback_count || undefined,
    sourceUrl: t.permalink_url,
    cover,
    addedAt: Date.now()
  }
}

export class SoundCloudService {
  private clientId: string | null = null
  private clientIdPromise: Promise<string> | null = null
  private searchCache = new Map<string, { at: number; tracks: ScTrackRaw[] }>()
  private transcodingCache = new Map<string, { at: number; raw: ScTrackRaw }>()
  private streamCache = new Map<string, { at: number; stream: ResolvedStream }>()
  private inflight = new Map<string, Promise<ResolvedStream>>()

  async ensureClientId(forceRefresh = false): Promise<string> {
    if (this.clientId && !forceRefresh) return this.clientId
    if (this.clientIdPromise && !forceRefresh) return this.clientIdPromise

    this.clientIdPromise = (async () => {
      const html = await fetch('https://soundcloud.com', { headers: { 'User-Agent': UA } }).then((r) => {
        if (!r.ok) throw new Error(`SoundCloud homepage HTTP ${r.status}`)
        return r.text()
      })
      const scripts = [...html.matchAll(/https:\/\/a-v2\.sndcdn\.com\/assets\/[^"]+\.js/g)].map((m) => m[0])
      for (const sUrl of scripts.slice(-6).reverse()) {
        try {
          const js = await fetch(sUrl, { headers: { 'User-Agent': UA } }).then((r) => r.text())
          const match = /client_id:"([a-zA-Z0-9]{20,40})"/.exec(js)
          if (match) {
            this.clientId = match[1]
            return match[1]
          }
        } catch {
          /* try next script */
        }
      }
      throw new Error('Could not extract SoundCloud web client_id')
    })().finally(() => {
      this.clientIdPromise = null
    })

    return this.clientIdPromise
  }

  private async apiGet<T>(urlBuilder: (cid: string) => string, oauthToken?: string): Promise<T> {
    const buildHeaders = (): Record<string, string> => {
      const h: Record<string, string> = { 'User-Agent': UA }
      if (oauthToken) h.Authorization = `OAuth ${oauthToken}`
      return h
    }
    let cid = await this.ensureClientId()
    let res = await fetch(urlBuilder(cid), { headers: buildHeaders() })
    if (res.status === 401 || res.status === 403) {
      if (oauthToken) {
        throw new Error('SoundCloud authorization expired. Please sign in again.')
      }
      cid = await this.ensureClientId(true)
      res = await fetch(urlBuilder(cid), { headers: buildHeaders() })
    }
    if (!res.ok) throw new Error(`SoundCloud API HTTP ${res.status}`)
    return (await res.json()) as T
  }

  private mapUser(u: ScUserRaw): SoundCloudUserProfile {
    const rawAvatar = u.avatar_url?.replace('-large.', '-t500x500.')
    return {
      id: u.id,
      username: u.username || 'SoundCloud User',
      avatar: rawAvatar && rawAvatar.startsWith('https://') ? toImageProxyUrl(rawAvatar) : undefined,
      permalinkUrl: u.permalink_url,
      likesCount: u.likes_count,
      playlistsCount: u.playlist_count
    }
  }

  private async hydrateTracks(items: Partial<ScTrackRaw>[], oauthToken?: string): Promise<Track[]> {
    const stubIds: number[] = []
    for (const t of items) {
      if (typeof t?.id === 'number' && !t.title) stubIds.push(t.id)
    }
    const hydratedMap = new Map<number, ScTrackRaw>()
    for (let i = 0; i < stubIds.length; i += 50) {
      const chunk = stubIds.slice(i, i + 50)
      try {
        const list = await this.apiGet<ScTrackRaw[]>(
          (cid) => `https://api-v2.soundcloud.com/tracks?ids=${chunk.join(',')}&client_id=${cid}`,
          oauthToken
        )
        for (const t of list) {
          if (t?.id) hydratedMap.set(t.id, t)
        }
      } catch {
        /* continue with remaining chunks */
      }
    }

    const out: Track[] = []
    const seen = new Set<number>()
    for (const item of items) {
      const id = item?.id
      if (typeof id !== 'number' || seen.has(id)) continue
      seen.add(id)
      const full = (item.title ? (item as ScTrackRaw) : hydratedMap.get(id))
      if (!full?.id || !full.title || !full.permalink_url) continue
      if (full.policy === 'BLOCK' || !hasPlayableTranscoding(full)) continue
      this.cacheRaw(full)
      out.push(mapRawTrack(full))
    }
    return out
  }

  async getMe(oauthToken: string): Promise<SoundCloudUserProfile> {
    const me = await this.apiGet<ScUserRaw>((cid) => `https://api-v2.soundcloud.com/me?client_id=${cid}`, oauthToken)
    if (!me?.id) throw new Error('Could not load SoundCloud profile')
    return this.mapUser(me)
  }

  async resolveUser(input: string, oauthToken?: string): Promise<SoundCloudUserProfile> {
    const raw = input.trim()
    if (!raw) throw new Error('Enter a SoundCloud username or profile URL')
    let profileUrl = raw
    if (/^https?:\/\//i.test(raw)) {
      try {
        const u = new URL(raw)
        const slug = u.pathname.split('/').filter(Boolean)[0]
        if (!slug) throw new Error('Invalid SoundCloud profile URL')
        profileUrl = `https://soundcloud.com/${slug}`
      } catch {
        throw new Error('Invalid SoundCloud profile URL')
      }
    } else {
      const slug = raw.replace(/^@/, '').split('/')[0]
      profileUrl = `https://soundcloud.com/${encodeURIComponent(slug)}`
    }
    const resolved = await this.apiGet<ScUserRaw>(
      (cid) => `https://api-v2.soundcloud.com/resolve?url=${encodeURIComponent(profileUrl)}&client_id=${cid}`,
      oauthToken
    )
    if (!resolved?.id || (resolved.kind && resolved.kind !== 'user')) {
      throw new Error('SoundCloud user not found')
    }
    return this.mapUser(resolved)
  }

  async listUserPlaylists(userId: number, oauthToken?: string): Promise<RemotePlaylistSummary[]> {
    const [ownedRes, likedRes] = await Promise.allSettled([
      this.apiGet<{ collection?: ScPlaylistRaw[] }>(
        (cid) => `https://api-v2.soundcloud.com/users/${userId}/playlists?limit=50&client_id=${cid}`,
        oauthToken
      ),
      this.apiGet<{ collection?: { playlist?: ScPlaylistRaw }[] }>(
        (cid) => `https://api-v2.soundcloud.com/users/${userId}/playlist_likes?limit=50&client_id=${cid}`,
        oauthToken
      )
    ])

    const rawList: ScPlaylistRaw[] = []
    if (ownedRes.status === 'fulfilled') {
      for (const p of ownedRes.value.collection ?? []) {
        if (p?.id) rawList.push(p)
      }
    }
    if (likedRes.status === 'fulfilled') {
      for (const item of likedRes.value.collection ?? []) {
        if (item?.playlist?.id) rawList.push(item.playlist)
      }
    }

    const out: RemotePlaylistSummary[] = []
    const seen = new Set<number>()
    for (const p of rawList) {
      if (!p.id || seen.has(p.id)) continue
      seen.add(p.id)
      const rawArt = (
        p.artwork_url || p.tracks?.find((t) => t?.artwork_url)?.artwork_url
      )?.replace('-large.', '-t500x500.')
      const cover = rawArt && rawArt.startsWith('https://') ? toImageProxyUrl(rawArt) : undefined
      out.push({
        id: String(p.id),
        source: 'soundcloud',
        name: p.title || 'SoundCloud Playlist',
        subtitle: p.user?.username,
        trackCount: p.track_count ?? p.tracks?.length,
        cover,
        sourceUrl: p.permalink_url
      })
    }
    return out
  }

  async getUserLikedTracks(userId: number, oauthToken?: string, maxTracks = 1000): Promise<Track[]> {
    const out: Track[] = []
    const seen = new Set<number>()
    let nextUrl: string | null = `https://api-v2.soundcloud.com/users/${userId}/track_likes?limit=200`
    let pages = 0

    while (nextUrl && out.length < maxTracks && pages < 10) {
      pages++
      const targetUrl: string = nextUrl
      const data: { collection?: { track?: ScTrackRaw }[]; next_href?: string | null } = await this.apiGet<{
        collection?: { track?: ScTrackRaw }[]
        next_href?: string | null
      }>(
        (cid) => (targetUrl.includes('client_id=') ? targetUrl : `${targetUrl}${targetUrl.includes('?') ? '&' : '?'}client_id=${cid}`),
        oauthToken
      )
      for (const row of data.collection ?? []) {
        const t = row?.track
        if (!t?.id || seen.has(t.id)) continue
        seen.add(t.id)
        if (!t.title || !t.permalink_url || t.policy === 'BLOCK' || !hasPlayableTranscoding(t)) continue
        this.cacheRaw(t)
        out.push(mapRawTrack(t))
        if (out.length >= maxTracks) break
      }
      nextUrl = data.next_href ?? null
    }
    return out
  }

  async importPlaylist(idOrUrl: string, oauthToken?: string): Promise<RemotePlaylistImport> {
    const raw = idOrUrl.trim()
    if (!raw) throw new Error('Missing SoundCloud playlist ID or URL')
    const pl = /^\d+$/.test(raw)
      ? await this.apiGet<ScPlaylistRaw>(
          (cid) => `https://api-v2.soundcloud.com/playlists/${raw}?client_id=${cid}`,
          oauthToken
        )
      : await this.apiGet<ScPlaylistRaw>(
          (cid) => `https://api-v2.soundcloud.com/resolve?url=${encodeURIComponent(raw)}&client_id=${cid}`,
          oauthToken
        )
    if (!pl?.id || (pl.kind && pl.kind !== 'playlist')) {
      throw new Error('SoundCloud playlist not found')
    }
    const tracks = await this.hydrateTracks(pl.tracks ?? [], oauthToken)
    const rawArt = pl.artwork_url?.replace('-large.', '-t500x500.')
    const cover = (rawArt && rawArt.startsWith('https://') ? toImageProxyUrl(rawArt) : undefined) ?? tracks[0]?.cover
    return {
      id: `scpl:${pl.id}`,
      source: 'soundcloud',
      name: pl.title || 'SoundCloud Playlist',
      cover,
      sourceUrl: pl.permalink_url,
      tracks
    }
  }

  private cacheRaw(raw: ScTrackRaw): void {
    if (raw.permalink_url && raw.media?.transcodings?.length) {
      this.transcodingCache.set(raw.permalink_url, { at: Date.now(), raw })
    }
  }

  private async searchRaw(query: string, limit: number): Promise<ScTrackRaw[]> {
    const q = query.trim()
    if (!q) return []

    if (/^https?:\/\/(?:www\.)?soundcloud\.com\//i.test(q)) {
      const cacheKey = `url:${q}`
      const hit = this.searchCache.get(cacheKey)
      if (hit && Date.now() - hit.at < SEARCH_TTL) return hit.tracks
      const raw = await this.apiGet<ScTrackRaw>(
        (cid) => `https://api-v2.soundcloud.com/resolve?url=${encodeURIComponent(q)}&client_id=${cid}`
      )
      const list = raw?.id && raw.permalink_url ? [raw] : []
      list.forEach((t) => this.cacheRaw(t))
      this.searchCache.set(cacheKey, { at: Date.now(), tracks: list })
      return list
    }

    const fetchLimit = Math.min(Math.max(limit, 1), 40)
    const cacheKey = `q:${fetchLimit}:${q.toLowerCase()}`
    const hit = this.searchCache.get(cacheKey)
    if (hit && Date.now() - hit.at < SEARCH_TTL) return hit.tracks

    const data = await this.apiGet<{ collection?: ScTrackRaw[] }>(
      (cid) =>
        `https://api-v2.soundcloud.com/search/tracks?q=${encodeURIComponent(q)}&limit=${fetchLimit}&client_id=${cid}`
    )
    const list = (data.collection ?? []).filter(
      (t) => t?.id && t.title && t.permalink_url && t.policy !== 'BLOCK' && hasPlayableTranscoding(t)
    )
    list.forEach((t) => this.cacheRaw(t))
    this.searchCache.set(cacheKey, { at: Date.now(), tracks: list })
    return list
  }

  async searchTracks(query: string, limit = 20): Promise<Track[]> {
    const raw = await this.searchRaw(query, Math.min(limit * 2, 40))
    const full = raw.filter((t) => t.policy !== 'SNIP')
    const picked = (full.length >= Math.min(limit, 3) ? full : raw).slice(0, limit)
    return picked.map(mapRawTrack)
  }

  async getRecentUploadsByArtists(artists: string[], limit = 10, maxAgeDays = 14): Promise<Track[]> {
    const junk = /bass\s*boosted|1\s*hour|10\s*hours|reaction|type\s*beat|karaoke/i
    const pool: ScTrackRaw[] = []
    const seen = new Set<number>()
    const targets = artists.map((a) => a.trim()).filter(Boolean).slice(0, 6)
    const cutoffMs = Date.now() - maxAgeDays * 86_400_000
    const maxFutureMs = Date.now() + 2 * 86_400_000

    await Promise.all(
      targets.map(async (artist) => {
        try {
          const rows = await this.searchRaw(artist, 8)
          const normArtist = normalize(artist)
          for (const t of rows) {
            if (!t?.id || seen.has(t.id) || t.policy === 'SNIP' || junk.test(t.title)) continue
            const createdMs = t.created_at ? Date.parse(t.created_at) : NaN
            if (!Number.isFinite(createdMs) || createdMs < cutoffMs || createdMs > maxFutureMs) continue
            const hay = normalize(`${t.user?.username ?? ''} ${t.title}`)
            if (normArtist && !hay.includes(normArtist)) continue
            seen.add(t.id)
            pool.push(t)
          }
        } catch {
          /* ignore */
        }
      })
    )

    pool.sort((a, b) => (b.created_at ?? '').localeCompare(a.created_at ?? ''))
    return pool.slice(0, limit).map((t) => {
      const createdDate = new Date(Date.parse(t.created_at!))
      return {
        ...mapRawTrack(t),
        releaseDate: createdDate.toISOString().slice(0, 10),
        year: createdDate.getUTCFullYear()
      }
    })
  }

  async getRelatedTracks(trackIdOrUrl: string, limit = 15): Promise<Track[]> {
    const input = trackIdOrUrl.trim()
    if (!input) return []
    let id = ''
    if (/^\d+$/.test(input)) {
      id = input
    } else if (/^sc:\d+$/.test(input)) {
      id = input.slice(3)
    } else if (/^https?:\/\//i.test(input)) {
      const cached = this.transcodingCache.get(input)
      if (cached?.raw.id) {
        id = String(cached.raw.id)
      } else {
        const resolved = await this.apiGet<ScTrackRaw>(
          (cid) => `https://api-v2.soundcloud.com/resolve?url=${encodeURIComponent(input)}&client_id=${cid}`
        )
        if (resolved?.id) {
          this.cacheRaw(resolved)
          id = String(resolved.id)
        }
      }
    }
    if (!id) return []

    const data = await this.apiGet<{ collection?: ScTrackRaw[] }>(
      (cid) =>
        `https://api-v2.soundcloud.com/tracks/${id}/related?limit=${Math.min(Math.max(limit * 2, 10), 30)}&client_id=${cid}`
    )
    const list = (data.collection ?? []).filter(
      (t) => t?.id && t.title && t.permalink_url && t.policy !== 'BLOCK' && t.policy !== 'SNIP' && hasPlayableTranscoding(t)
    )
    list.forEach((t) => this.cacheRaw(t))
    return list.slice(0, limit).map(mapRawTrack)
  }

  async findMatches(
    title: string,
    artist: string,
    targetDuration?: number,
    limit = 8
  ): Promise<MatchCandidate[]> {
    const cleaned = cleanTitle(title)
    const primaryArtist = artist.split(/[,&]/)[0]?.trim() || artist.trim()
    const query = `${primaryArtist} ${cleaned}`.trim()
    let raw = await this.searchRaw(query, 15)
    if (raw.length === 0 && query.toLowerCase() !== `${artist} ${title}`.trim().toLowerCase()) {
      raw = await this.searchRaw(`${artist} ${title}`.trim(), 15)
    }

    const fullOnly = raw.filter((t) => {
      if (t.policy === 'SNIP' || t.policy === 'BLOCK') return false
      const sec = Math.round((t.duration || 0) / 1000)
      if (targetDuration && targetDuration > 60 && sec > 0 && sec <= 35) return false
      return true
    })
    const pool = fullOnly.length > 0 ? fullOnly : raw.filter((t) => t.policy !== 'BLOCK')

    const seen = new Set<string>()
    const candidates: MatchCandidate[] = []
    for (const t of pool) {
      if (seen.has(t.permalink_url)) continue
      seen.add(t.permalink_url)
      const mapped = mapRawTrack(t)
      candidates.push({
        id: mapped.id,
        source: 'soundcloud',
        title: mapped.title,
        artist: mapped.artist,
        duration: mapped.duration,
        cover: mapped.cover,
        sourceUrl: mapped.sourceUrl as string,
        score: scoreTrack(title, artist, targetDuration, t)
      })
    }

    candidates.sort(
      (a, b) =>
        b.score - a.score ||
        Math.abs((a.duration || 0) - (targetDuration || 0)) - Math.abs((b.duration || 0) - (targetDuration || 0))
    )
    return candidates.slice(0, limit)
  }

  /** Forgets a link that failed to play. */
  dropStream(sourceUrl: string): void {
    this.streamCache.delete(sourceUrl)
    this.transcodingCache.delete(sourceUrl)
  }

  resolveStream(sourceUrl: string): Promise<ResolvedStream> {
    const hit = this.streamCache.get(sourceUrl)
    if (hit && Date.now() - hit.at < STREAM_TTL) return Promise.resolve(hit.stream)
    const pending = this.inflight.get(sourceUrl)
    if (pending) return pending

    const p = this.doResolve(sourceUrl)
      .then((stream) => {
        this.streamCache.set(sourceUrl, { at: Date.now(), stream })
        return stream
      })
      .finally(() => {
        this.inflight.delete(sourceUrl)
      })
    this.inflight.set(sourceUrl, p)
    return p
  }

  private async doResolve(sourceUrl: string): Promise<ResolvedStream> {
    let raw: ScTrackRaw | undefined
    const cached = this.transcodingCache.get(sourceUrl)
    if (cached && Date.now() - cached.at < TRANSCODING_TTL) {
      raw = cached.raw
    } else {
      raw = await this.apiGet<ScTrackRaw>(
        (cid) => `https://api-v2.soundcloud.com/resolve?url=${encodeURIComponent(sourceUrl)}&client_id=${cid}`
      )
      this.cacheRaw(raw)
    }

    const transcodings = (raw.media?.transcodings ?? []).filter((t) => isPlayableProtocol(t.format?.protocol))
    if (!transcodings.length) throw new Error('Track only has DRM-encrypted SoundCloud streams')

    const progressive = transcodings.find((t) => t.format?.protocol === 'progressive')
    const hlsSqMp4 = transcodings.find(
      (t) => t.format?.protocol === 'hls' && t.quality === 'sq' && (t.format.mime_type ?? '').includes('mp4')
    )
    const hlsSqMpeg = transcodings.find(
      (t) => t.format?.protocol === 'hls' && t.quality === 'sq' && (t.format.mime_type ?? '').includes('mpeg')
    )
    const chosen = progressive ?? hlsSqMp4 ?? hlsSqMpeg ?? transcodings[0]

    const resolvedJson = await this.apiGet<{ url?: string }>((cid) => `${chosen.url}?client_id=${cid}`)
    if (!resolvedJson.url || !/^https?:\/\//.test(resolvedJson.url)) {
      throw new Error('SoundCloud returned empty stream URL')
    }

    const rawCover = (raw.artwork_url || raw.user?.avatar_url)?.replace('-large.', '-t500x500.')
    const cover = rawCover && rawCover.startsWith('https://') ? toImageProxyUrl(rawCover) : undefined
    const mime = (chosen.format?.mime_type ?? '').toLowerCase()
    const isMp4 = mime.includes('mp4')
    const isHls = chosen.format?.protocol === 'hls' || resolvedJson.url.includes('.m3u8')

    if (!isHls) {
      const proxyUrl = registerProxyStream({
        url: resolvedJson.url,
        headers: { 'User-Agent': UA },
        contentType: isMp4 ? 'audio/mp4' : 'audio/mpeg'
      })
      return {
        url: proxyUrl,
        isHls: false,
        duration: Math.round((raw.duration || 0) / 1000),
        format: isMp4 ? 'M4A' : 'MP3',
        bitrate: isMp4 ? 160 : 128,
        codec: isMp4 ? 'mp4a.40.2' : 'mp3',
        cover
      }
    }

    return {
      url: toHlsProxyUrl(resolvedJson.url),
      isHls: true,
      duration: Math.round((raw.duration || 0) / 1000),
      format: isMp4 ? 'AAC' : 'MP3',
      bitrate: isMp4 ? 160 : 128,
      codec: isMp4 ? 'mp4a.40.2' : 'mp3',
      cover
    }
  }
}
