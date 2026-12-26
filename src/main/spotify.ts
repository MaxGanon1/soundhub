import type { BrowserWindow } from 'electron'
import type {
  SpotifyConfigStatus,
  SpotifyImportResult,
  SpotifyOAuthStatus,
  SpotifyUserPlaylist,
  Track
} from '../shared/types'
import { toImageProxyUrl } from './protocol'
import type { PageTrack } from './spotifyPage'
import { isSpotifySignedIn, loadSpotifyList, openSpotifySignIn, signOutSpotify } from './spotifyWeb'
import { dataPath, readJson, writeJson } from './store'

type SpotifyKind = 'playlist' | 'album' | 'artist' | 'track'

interface StoredSpotifyConfig {
  clientId: string
  clientSecret: string
}

interface ParsedSpotifyUrl {
  kind: SpotifyKind
  id: string
  canonicalUrl: string
}

interface SpotifyImage {
  url?: string
  width?: number | null
  maxWidth?: number | null
  height?: number | null
}

interface EmbedTrackItem {
  uri?: string
  title?: string
  subtitle?: string
  duration?: number
}

interface EmbedEntity {
  type?: string
  name?: string
  title?: string
  subtitle?: string
  duration?: number
  artists?: { name?: string }[]
  coverArt?: { sources?: SpotifyImage[] }
  visualIdentity?: { image?: SpotifyImage[] }
  trackList?: EmbedTrackItem[]
}

const UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36'

const cleanText = (s?: string): string => (s ?? '').replace(/\u00a0/g, ' ').replace(/\s+/g, ' ').trim()

function pickBestImage(images?: SpotifyImage[]): string | undefined {
  const valid = (images ?? []).filter(
    (i): i is SpotifyImage & { url: string } => typeof i.url === 'string' && i.url.startsWith('https://')
  )
  if (!valid.length) return undefined
  valid.sort((a, b) => (b.width ?? b.maxWidth ?? 0) - (a.width ?? a.maxWidth ?? 0))
  return toImageProxyUrl(valid[0].url)
}

function trackIdFromUri(uri?: string): string | null {
  if (!uri) return null
  const m = /spotify:track:([A-Za-z0-9]+)/.exec(uri)
  return m ? m[1] : null
}

function callbackHtml(title: string, msg: string, ok: boolean): string {
  const color = ok ? '#1ed760' : '#f87171'
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>${title}</title>
<style>body{margin:0;height:100vh;display:grid;place-items:center;background:#0c0c0c;color:#fff;font-family:system-ui,sans-serif}
.card{background:#181818;border:1px solid #2a2a2a;border-radius:20px;padding:36px 44px;text-align:center;max-width:420px}
h1{margin:0 0 10px;color:${color};font-size:24px}p{margin:0;color:#b3b3b3;line-height:1.5}</style></head>
<body><div class="card"><h1>${title}</h1><p>${msg}</p></div></body></html>`
}

function pageTrackToTrack(t: PageTrack): Track {
  return {
    ...t,
    id: `sp:${t.id}`,
    source: 'spotify',
    cover: t.cover ? toImageProxyUrl(t.cover) : undefined,
    sourceUrl: `https://open.spotify.com/track/${t.id}`,
    addedAt: Date.now()
  }
}

export class SpotifyService {
  private file = dataPath('spotify-config.json')
  private cfg: StoredSpotifyConfig
  private token: { value: string; expiresAt: number } | null = null
  private coverCache = new Map<string, Promise<string | undefined>>()

  constructor() {
    this.cfg = readJson<StoredSpotifyConfig>(this.file, { clientId: '', clientSecret: '' })
  }

  getConfig(): SpotifyConfigStatus {
    const clientId = this.cfg.clientId.trim()
    const hasSecret = Boolean(this.cfg.clientSecret.trim())
    return { clientId, hasSecret, configured: Boolean(clientId && hasSecret) }
  }

  setConfig(input: { clientId: string; clientSecret: string }): SpotifyConfigStatus {
    const clientId = (input.clientId ?? '').trim()
    const clientSecret = (input.clientSecret ?? '').trim() || (clientId === this.cfg.clientId ? this.cfg.clientSecret : '')
    this.cfg = { clientId, clientSecret }
    this.token = null
    writeJson(this.file, this.cfg)
    return this.getConfig()
  }

  clearConfig(): SpotifyConfigStatus {
    this.cfg = { clientId: '', clientSecret: '' }
    this.token = null
    writeJson(this.file, this.cfg)
    return this.getConfig()
  }

  async getOAuthStatus(): Promise<SpotifyOAuthStatus> {
    return { signedIn: await isSpotifySignedIn() }
  }

  async signOutOAuth(): Promise<SpotifyOAuthStatus> {
    await signOutSpotify()
    return this.getOAuthStatus()
  }

  async startOAuth(parent?: BrowserWindow): Promise<SpotifyOAuthStatus> {
    return { signedIn: await openSpotifySignIn(parent) }
  }

  async listMyPlaylists(): Promise<SpotifyUserPlaylist[]> {
    const res = await loadSpotifyList({ kind: 'playlists' })
    return res.playlists.map((p) => ({ ...p, cover: p.cover ? toImageProxyUrl(p.cover) : undefined }))
  }

  async importMyPlaylist(playlistId: string): Promise<SpotifyImportResult> {
    if (!/^\w+$/.test(playlistId)) throw new Error('Bad playlist id')
    const res = await loadSpotifyList({ kind: 'playlist', id: playlistId })
    const tracks = res.tracks.map(pageTrackToTrack)
    if (!tracks.length) throw new Error('This playlist contains no tracks')
    return {
      kind: 'playlist',
      id: playlistId,
      name: res.name || 'Playlist',
      cover: res.cover ? toImageProxyUrl(res.cover) : tracks[0].cover,
      sourceUrl: `https://open.spotify.com/playlist/${playlistId}`,
      tracks
    }
  }

  async importMyLiked(): Promise<Track[]> {
    return (await loadSpotifyList({ kind: 'liked' })).tracks.map(pageTrackToTrack)
  }

  parseUrl(input: string): ParsedSpotifyUrl | null {
    const s = input.trim()
    const uriMatch = /^spotify:(playlist|album|artist|track):([A-Za-z0-9]+)$/i.exec(s)
    if (uriMatch) {
      const kind = uriMatch[1].toLowerCase() as SpotifyKind
      const id = uriMatch[2]
      return { kind, id, canonicalUrl: `https://open.spotify.com/${kind}/${id}` }
    }
    const urlMatch = /^https?:\/\/open\.spotify\.com\/(?:intl-[a-z-]+\/)?(playlist|album|artist|track)\/([A-Za-z0-9]+)/i.exec(s)
    if (urlMatch) {
      const kind = urlMatch[1].toLowerCase() as SpotifyKind
      const id = urlMatch[2]
      return { kind, id, canonicalUrl: `https://open.spotify.com/${kind}/${id}` }
    }
    return null
  }

  fetchTrackCover(trackId: string): Promise<string | undefined> {
    const hit = this.coverCache.get(trackId)
    if (hit) return hit
    const p = (async (): Promise<string | undefined> => {
      try {
        const res = await fetch(
          `https://open.spotify.com/oembed?url=${encodeURIComponent(`https://open.spotify.com/track/${trackId}`)}`,
          { headers: { 'User-Agent': UA } }
        )
        if (!res.ok) return undefined
        const data = (await res.json()) as { thumbnail_url?: string }
        if (data.thumbnail_url && data.thumbnail_url.startsWith('https://')) {
          return toImageProxyUrl(data.thumbnail_url)
        }
        return undefined
      } catch {
        return undefined
      }
    })()
    this.coverCache.set(trackId, p)
    return p
  }

  private async getAccessToken(): Promise<string> {
    if (this.token && this.token.expiresAt > Date.now() + 60_000) return this.token.value
    const { clientId, clientSecret } = this.cfg
    if (!clientId || !clientSecret) throw new Error('Spotify API credentials not configured')
    const basic = Buffer.from(`${clientId}:${clientSecret}`).toString('base64')
    const res = await fetch('https://accounts.spotify.com/api/token', {
      method: 'POST',
      headers: { Authorization: `Basic ${basic}`, 'Content-Type': 'application/x-www-form-urlencoded' },
      body: 'grant_type=client_credentials'
    })
    if (!res.ok) throw new Error(`Spotify auth failed (HTTP ${res.status})`)
    const data = (await res.json()) as { access_token: string; expires_in: number }
    this.token = { value: data.access_token, expiresAt: Date.now() + data.expires_in * 1000 }
    return data.access_token
  }

  private async apiGet<T>(endpoint: string): Promise<T> {
    const token = await this.getAccessToken()
    const res = await fetch(`https://api.spotify.com/v1${endpoint}`, { headers: { Authorization: `Bearer ${token}` } })
    if (!res.ok) throw new Error(`Spotify API error (HTTP ${res.status})`)
    return (await res.json()) as T
  }

  async searchCatalog(query: string, limit = 12): Promise<Track[]> {
    if (!this.getConfig().configured || !query.trim()) return []
    interface ApiSearch {
      tracks?: {
        items?: {
          id: string
          name: string
          duration_ms: number
          artists: { name: string }[]
          album?: { name?: string; images?: SpotifyImage[] }
          external_urls?: { spotify?: string }
        }[]
      }
    }
    const data = await this.apiGet<ApiSearch>(
      `/search?q=${encodeURIComponent(query.trim())}&type=track&limit=${Math.min(Math.max(limit, 1), 25)}`
    )
    const now = Date.now()
    return (data.tracks?.items ?? []).map((t) => ({
      id: `sp:${t.id}`,
      source: 'spotify',
      title: cleanText(t.name),
      artist: t.artists.map((a) => cleanText(a.name)).filter(Boolean).join(', ') || 'Spotify',
      album: t.album?.name ? cleanText(t.album.name) : undefined,
      duration: Math.round((t.duration_ms || 0) / 1000),
      cover: pickBestImage(t.album?.images),
      sourceUrl: t.external_urls?.spotify ?? `https://open.spotify.com/track/${t.id}`,
      addedAt: now
    }))
  }

  async importUrl(rawUrl: string): Promise<SpotifyImportResult> {
    const parsed = this.parseUrl(rawUrl)
    if (!parsed) throw new Error('Paste a valid Spotify playlist, album, artist, or track link')
    // Spotify's own page gives long playlists in full; the embed below stops at 100 tracks
    if (parsed.kind === 'playlist') {
      try {
        return await this.importMyPlaylist(parsed.id)
      } catch {
        /* fallback */
      }
    }
    if (this.getConfig().configured) {
      try {
        return await this.importViaApi(parsed)
      } catch {
        /* fallback */
      }
    }
    return this.importViaEmbed(parsed)
  }

  private async importViaApi(parsed: ParsedSpotifyUrl): Promise<SpotifyImportResult> {
    interface ApiTrack {
      id?: string
      name?: string
      duration_ms?: number
      artists?: { name: string }[]
      album?: { name?: string; images?: SpotifyImage[] }
      external_urls?: { spotify?: string }
    }
    const mapTrack = (t: ApiTrack, fallbackCover?: string, fallbackAlbum?: string): Track | null => {
      if (!t?.id || !t.name) return null
      return {
        id: `sp:${t.id}`,
        source: 'spotify',
        title: cleanText(t.name),
        artist: (t.artists ?? []).map((a) => cleanText(a.name)).filter(Boolean).join(', ') || 'Spotify',
        album: t.album?.name ? cleanText(t.album.name) : fallbackAlbum,
        duration: Math.round((t.duration_ms || 0) / 1000),
        cover: pickBestImage(t.album?.images) ?? fallbackCover,
        sourceUrl: t.external_urls?.spotify ?? `https://open.spotify.com/track/${t.id}`,
        addedAt: Date.now()
      }
    }

    if (parsed.kind === 'track') {
      const t = await this.apiGet<ApiTrack>(`/tracks/${parsed.id}`)
      const mapped = mapTrack(t)
      if (!mapped) throw new Error('Spotify track not found')
      return { kind: 'track', id: parsed.id, name: mapped.title, subtitle: mapped.artist, cover: mapped.cover, sourceUrl: parsed.canonicalUrl, tracks: [mapped] }
    }
    if (parsed.kind === 'album') {
      const a = await this.apiGet<{ name: string; images?: SpotifyImage[]; artists?: { name: string }[]; tracks?: { items?: ApiTrack[] } }>(`/albums/${parsed.id}`)
      const cover = pickBestImage(a.images)
      const tracks = (a.tracks?.items ?? []).map((t) => mapTrack(t, cover, cleanText(a.name))).filter((t): t is Track => Boolean(t))
      return { kind: 'album', id: parsed.id, name: cleanText(a.name), subtitle: (a.artists ?? []).map((x) => cleanText(x.name)).join(', '), cover, sourceUrl: parsed.canonicalUrl, tracks }
    }
    if (parsed.kind === 'artist') {
      const [artist, top] = await Promise.all([
        this.apiGet<{ name: string; images?: SpotifyImage[] }>(`/artists/${parsed.id}`),
        this.apiGet<{ tracks?: ApiTrack[] }>(`/artists/${parsed.id}/top-tracks?market=US`)
      ])
      const cover = pickBestImage(artist.images)
      const tracks = (top.tracks ?? []).map((t) => mapTrack(t, cover)).filter((t): t is Track => Boolean(t))
      return { kind: 'artist', id: parsed.id, name: cleanText(artist.name), subtitle: 'Top tracks', cover, sourceUrl: parsed.canonicalUrl, tracks }
    }

    const meta = await this.apiGet<{ name: string; description?: string; images?: SpotifyImage[]; tracks: { items: { track: ApiTrack | null }[]; next: string | null } }>(`/playlists/${parsed.id}?limit=100`)
    const cover = pickBestImage(meta.images)
    const tracks: Track[] = []
    for (const item of meta.tracks.items ?? []) {
      const t = item.track ? mapTrack(item.track, cover) : null
      if (t) tracks.push(t)
    }
    let nextOffset = 100
    let nextUrl = meta.tracks.next
    while (nextUrl && tracks.length < 500) {
      const page = await this.apiGet<{ items: { track: ApiTrack | null }[]; next: string | null }>(`/playlists/${parsed.id}/tracks?limit=100&offset=${nextOffset}`)
      for (const item of page.items ?? []) {
        const t = item.track ? mapTrack(item.track, cover) : null
        if (t) tracks.push(t)
      }
      nextOffset += 100
      nextUrl = page.next
    }
    return { kind: 'playlist', id: parsed.id, name: cleanText(meta.name), subtitle: meta.description ? cleanText(meta.description) : undefined, cover, sourceUrl: parsed.canonicalUrl, tracks }
  }

  private async importViaEmbed(parsed: ParsedSpotifyUrl): Promise<SpotifyImportResult> {
    const res = await fetch(`https://open.spotify.com/embed/${parsed.kind}/${parsed.id}`, { headers: { 'User-Agent': UA } })
    if (!res.ok) throw new Error(`Spotify link unavailable (HTTP ${res.status}). Make sure it is public.`)
    const html = await res.text()
    const match = html.match(/<script id="__NEXT_DATA__" type="application\/json">([\s\S]*?)<\/script>/)
    if (!match) throw new Error('Could not read Spotify page data')
    const nextData = JSON.parse(match[1]) as { props?: { pageProps?: { state?: { data?: { entity?: EmbedEntity } } } } }
    const entity = nextData.props?.pageProps?.state?.data?.entity
    if (!entity) throw new Error('Spotify item not found or private')

    const cover = pickBestImage(entity.visualIdentity?.image) ?? pickBestImage(entity.coverArt?.sources)
    const name = cleanText(entity.name || entity.title) || 'Spotify Import'
    const now = Date.now()

    if (parsed.kind === 'track') {
      const artist = (entity.artists ?? []).map((a) => cleanText(a.name)).filter(Boolean).join(', ') || cleanText(entity.subtitle) || 'Spotify'
      const track: Track = { id: `sp:${parsed.id}`, source: 'spotify', title: name, artist, duration: Math.round((entity.duration || 0) / 1000), cover, sourceUrl: parsed.canonicalUrl, addedAt: now }
      return { kind: 'track', id: parsed.id, name, subtitle: artist, cover, sourceUrl: parsed.canonicalUrl, tracks: [track] }
    }

    const tracks: Track[] = []
    for (const item of entity.trackList ?? []) {
      const tid = trackIdFromUri(item.uri)
      const title = cleanText(item.title)
      if (!tid || !title) continue
      const artist = cleanText(item.subtitle) || name
      tracks.push({ id: `sp:${tid}`, source: 'spotify', title, artist, album: parsed.kind === 'album' ? name : undefined, duration: Math.round((item.duration || 0) / 1000), cover, sourceUrl: `https://open.spotify.com/track/${tid}`, addedAt: now })
    }
    if (tracks.length === 0) throw new Error('This Spotify link contains no tracks')
    return { kind: parsed.kind, id: parsed.id, name, subtitle: cleanText(entity.subtitle) || undefined, cover, sourceUrl: parsed.canonicalUrl, tracks }
  }
}
