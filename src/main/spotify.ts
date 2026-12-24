import crypto from 'crypto'
import { shell } from 'electron'
import http from 'http'
import type {
  SpotifyConfigStatus,
  SpotifyImportResult,
  SpotifyOAuthStatus,
  SpotifyUserPlaylist,
  Track
} from '../shared/types'
import { toImageProxyUrl } from './protocol'
import { dataPath, readJson, writeJson } from './store'

type SpotifyKind = 'playlist' | 'album' | 'artist' | 'track'

interface StoredSpotifyConfig {
  clientId: string
  clientSecret: string
}

interface StoredSpotifyOAuth {
  clientId: string
  accessToken?: string
  refreshToken?: string
  expiresAt?: number
  userName?: string
  userAvatar?: string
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

const OAUTH_PORT = 43821
const REDIRECT_URI = `http://127.0.0.1:${OAUTH_PORT}/callback`
const SCOPES = 'playlist-read-private playlist-read-collaborative user-library-read'

const cleanText = (s?: string): string => (s ?? '').replace(/\u00a0/g, ' ').replace(/\s+/g, ' ').trim()

function base64Url(buf: Buffer): string {
  return buf.toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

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

export class SpotifyService {
  private file = dataPath('spotify-config.json')
  private oauthFile = dataPath('spotify-oauth.json')
  private cfg: StoredSpotifyConfig
  private oauth: StoredSpotifyOAuth
  private token: { value: string; expiresAt: number } | null = null
  private coverCache = new Map<string, Promise<string | undefined>>()
  private pendingServer: http.Server | null = null

  constructor() {
    this.cfg = readJson<StoredSpotifyConfig>(this.file, { clientId: '', clientSecret: '' })
    this.oauth = readJson<StoredSpotifyOAuth>(this.oauthFile, { clientId: '' })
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

  getOAuthStatus(): SpotifyOAuthStatus {
    return {
      signedIn: Boolean(this.oauth.refreshToken || (this.oauth.accessToken && (this.oauth.expiresAt ?? 0) > Date.now())),
      clientId: this.oauth.clientId || this.cfg.clientId || '',
      userName: this.oauth.userName,
      userAvatar: this.oauth.userAvatar
    }
  }

  signOutOAuth(): SpotifyOAuthStatus {
    this.oauth = { clientId: this.oauth.clientId || '' }
    writeJson(this.oauthFile, this.oauth)
    return this.getOAuthStatus()
  }

  async startOAuth(rawClientId: string): Promise<SpotifyOAuthStatus> {
    const clientId = rawClientId.trim()
    if (!clientId) throw new Error('Enter your Spotify Client ID first')

    if (this.pendingServer) {
      try {
        this.pendingServer.close()
      } catch {
        /* ignore */
      }
      this.pendingServer = null
    }

    const codeVerifier = base64Url(crypto.randomBytes(64))
    const codeChallenge = base64Url(crypto.createHash('sha256').update(codeVerifier).digest())
    const state = base64Url(crypto.randomBytes(16))

    const authUrl =
      'https://accounts.spotify.com/authorize?' +
      new URLSearchParams({
        response_type: 'code',
        client_id: clientId,
        scope: SCOPES,
        redirect_uri: REDIRECT_URI,
        state,
        code_challenge_method: 'S256',
        code_challenge: codeChallenge
      }).toString()

    return new Promise<SpotifyOAuthStatus>((resolve, reject) => {
      let done = false
      const cleanup = (srv: http.Server): void => {
        clearTimeout(timer)
        if (this.pendingServer === srv) this.pendingServer = null
        try {
          srv.close()
        } catch {
          /* ignore */
        }
      }

      const server = http.createServer(async (req, res) => {
        const reqUrl = new URL(req.url ?? '/', `http://127.0.0.1:${OAUTH_PORT}`)
        if (reqUrl.pathname !== '/callback') {
          res.writeHead(404)
          res.end('Not found')
          return
        }
        const err = reqUrl.searchParams.get('error')
        const code = reqUrl.searchParams.get('code')
        const gotState = reqUrl.searchParams.get('state')

        if (err || !code || gotState !== state) {
          res.writeHead(400, { 'Content-Type': 'text/html; charset=utf-8' })
          res.end(callbackHtml('Authorization failed', err ?? 'Invalid state or missing code.', false))
          if (!done) {
            done = true
            cleanup(server)
            reject(new Error(err || 'Spotify authorization failed'))
          }
          return
        }

        try {
          const tokenRes = await fetch('https://accounts.spotify.com/api/token', {
            method: 'POST',
            headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
            body: new URLSearchParams({
              client_id: clientId,
              grant_type: 'authorization_code',
              code,
              redirect_uri: REDIRECT_URI,
              code_verifier: codeVerifier
            }).toString()
          })
          if (!tokenRes.ok) {
            const body = await tokenRes.text()
            throw new Error(`Token exchange failed (HTTP ${tokenRes.status}): ${body.slice(0, 120)}`)
          }
          const tokens = (await tokenRes.json()) as {
            access_token: string
            refresh_token?: string
            expires_in: number
          }

          let userName: string | undefined
          let userAvatar: string | undefined
          try {
            const meRes = await fetch('https://api.spotify.com/v1/me', {
              headers: { Authorization: `Bearer ${tokens.access_token}` }
            })
            if (meRes.ok) {
              const me = (await meRes.json()) as { display_name?: string; id?: string; images?: SpotifyImage[] }
              userName = me.display_name || me.id
              userAvatar = pickBestImage(me.images)
            }
          } catch {
            /* profile optional */
          }

          this.oauth = {
            clientId,
            accessToken: tokens.access_token,
            refreshToken: tokens.refresh_token,
            expiresAt: Date.now() + tokens.expires_in * 1000,
            userName,
            userAvatar
          }
          writeJson(this.oauthFile, this.oauth)

          res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' })
          res.end(callbackHtml('SoundHub connected!', 'You can close this tab and return to SoundHub.', true))
          if (!done) {
            done = true
            cleanup(server)
            resolve(this.getOAuthStatus())
          }
        } catch (e) {
          res.writeHead(500, { 'Content-Type': 'text/html; charset=utf-8' })
          res.end(callbackHtml('Error', (e as Error).message, false))
          if (!done) {
            done = true
            cleanup(server)
            reject(e)
          }
        }
      })

      this.pendingServer = server
      const timer = setTimeout(() => {
        if (!done) {
          done = true
          cleanup(server)
          reject(new Error('Spotify login timed out'))
        }
      }, 3 * 60 * 1000)

      server.on('error', (e) => {
        if (!done) {
          done = true
          cleanup(server)
          reject(e)
        }
      })

      server.listen(OAUTH_PORT, '127.0.0.1', () => {
        void shell.openExternal(authUrl)
      })
    })
  }

  private async getUserToken(): Promise<string> {
    if (this.oauth.accessToken && (this.oauth.expiresAt ?? 0) > Date.now() + 60_000) {
      return this.oauth.accessToken
    }
    if (!this.oauth.refreshToken || !this.oauth.clientId) {
      throw new Error('Not signed in to Spotify')
    }
    const res = await fetch('https://accounts.spotify.com/api/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        grant_type: 'refresh_token',
        refresh_token: this.oauth.refreshToken,
        client_id: this.oauth.clientId
      }).toString()
    })
    if (!res.ok) {
      this.signOutOAuth()
      throw new Error('Spotify session expired. Please sign in again.')
    }
    const data = (await res.json()) as { access_token: string; refresh_token?: string; expires_in: number }
    this.oauth = {
      ...this.oauth,
      accessToken: data.access_token,
      refreshToken: data.refresh_token || this.oauth.refreshToken,
      expiresAt: Date.now() + data.expires_in * 1000
    }
    writeJson(this.oauthFile, this.oauth)
    return data.access_token
  }

  private async userApiGet<T>(endpoint: string): Promise<T> {
    const token = await this.getUserToken()
    const res = await fetch(`https://api.spotify.com/v1${endpoint}`, {
      headers: { Authorization: `Bearer ${token}` }
    })
    if (!res.ok) throw new Error(`Spotify API error (HTTP ${res.status})`)
    return (await res.json()) as T
  }

  async listMyPlaylists(): Promise<SpotifyUserPlaylist[]> {
    const out: SpotifyUserPlaylist[] = []
    let offset = 0
    while (out.length < 200) {
      const page = await this.userApiGet<{
        items: {
          id: string
          name: string
          public?: boolean
          images?: SpotifyImage[]
          owner?: { display_name?: string; id?: string }
          tracks?: { total?: number }
        }[]
        next: string | null
      }>(`/me/playlists?limit=50&offset=${offset}`)
      for (const p of page.items ?? []) {
        if (!p?.id) continue
        out.push({
          id: p.id,
          name: cleanText(p.name) || 'Playlist',
          trackCount: p.tracks?.total ?? 0,
          cover: pickBestImage(p.images),
          owner: p.owner?.display_name || p.owner?.id,
          isPublic: p.public
        })
      }
      if (!page.next) break
      offset += 50
    }
    return out
  }

  async importMyPlaylist(playlistId: string): Promise<SpotifyImportResult> {
    interface ApiTrack {
      id?: string
      name?: string
      duration_ms?: number
      artists?: { name: string }[]
      album?: { name?: string; images?: SpotifyImage[] }
      external_urls?: { spotify?: string }
    }
    const meta = await this.userApiGet<{
      name: string
      description?: string
      images?: SpotifyImage[]
      external_urls?: { spotify?: string }
      tracks: { items: { track: ApiTrack | null }[]; next: string | null }
    }>(`/playlists/${playlistId}?limit=100`)

    const cover = pickBestImage(meta.images)
    const now = Date.now()
    const mapT = (t: ApiTrack | null): Track | null => {
      if (!t?.id || !t.name) return null
      return {
        id: `sp:${t.id}`,
        source: 'spotify',
        title: cleanText(t.name),
        artist: (t.artists ?? []).map((a) => cleanText(a.name)).filter(Boolean).join(', ') || 'Spotify',
        album: t.album?.name ? cleanText(t.album.name) : undefined,
        duration: Math.round((t.duration_ms || 0) / 1000),
        cover: pickBestImage(t.album?.images) ?? cover,
        sourceUrl: t.external_urls?.spotify ?? `https://open.spotify.com/track/${t.id}`,
        addedAt: now
      }
    }

    const tracks: Track[] = []
    for (const item of meta.tracks.items ?? []) {
      const t = mapT(item.track)
      if (t) tracks.push(t)
    }
    let nextOffset = 100
    let hasNext = Boolean(meta.tracks.next)
    while (hasNext && tracks.length < 500) {
      const page = await this.userApiGet<{ items: { track: ApiTrack | null }[]; next: string | null }>(
        `/playlists/${playlistId}/tracks?limit=100&offset=${nextOffset}`
      )
      for (const item of page.items ?? []) {
        const t = mapT(item.track)
        if (t) tracks.push(t)
      }
      hasNext = Boolean(page.next)
      nextOffset += 100
    }

    return {
      kind: 'playlist',
      id: playlistId,
      name: cleanText(meta.name) || 'Spotify Playlist',
      subtitle: meta.description ? cleanText(meta.description) : undefined,
      cover,
      sourceUrl: meta.external_urls?.spotify ?? `https://open.spotify.com/playlist/${playlistId}`,
      tracks
    }
  }

  async importMyLiked(): Promise<Track[]> {
    interface ApiTrack {
      id?: string
      name?: string
      duration_ms?: number
      artists?: { name: string }[]
      album?: { name?: string; images?: SpotifyImage[] }
      external_urls?: { spotify?: string }
    }
    const tracks: Track[] = []
    let offset = 0
    const now = Date.now()
    while (tracks.length < 300) {
      const page = await this.userApiGet<{ items: { track: ApiTrack | null }[]; next: string | null }>(
        `/me/tracks?limit=50&offset=${offset}`
      )
      for (const item of page.items ?? []) {
        const t = item.track
        if (!t?.id || !t.name) continue
        tracks.push({
          id: `sp:${t.id}`,
          source: 'spotify',
          title: cleanText(t.name),
          artist: (t.artists ?? []).map((a) => cleanText(a.name)).filter(Boolean).join(', ') || 'Spotify',
          album: t.album?.name ? cleanText(t.album.name) : undefined,
          duration: Math.round((t.duration_ms || 0) / 1000),
          cover: pickBestImage(t.album?.images),
          sourceUrl: t.external_urls?.spotify ?? `https://open.spotify.com/track/${t.id}`,
          addedAt: now
        })
      }
      if (!page.next) break
      offset += 50
    }
    return tracks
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
    if (this.getOAuthStatus().signedIn && parsed.kind === 'playlist') {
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
