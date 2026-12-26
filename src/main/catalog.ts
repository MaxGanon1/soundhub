import type { AlbumSummary, ArtistProfile, ArtistSummary, OnlineAlbum, Track } from '../shared/types'
import { toImageProxyUrl } from './protocol'

const CACHE_TTL = 5 * 60 * 1000
const UA = 'SoundHub/0.4.0'

export interface FreshReleaseItem {
  artist: string
  title: string
  album: string
  cover?: string
  releaseDate: string
  year?: number
  duration?: number
}

interface DzArtist {
  id: number
  name: string
  picture_medium?: string
  picture_big?: string
  picture_xl?: string
  nb_fan?: number
}

interface DzAlbum {
  id: number
  title: string
  cover_medium?: string
  cover_big?: string
  cover_xl?: string
  release_date?: string
  nb_tracks?: number
  record_type?: string
  fans?: number
  artist?: { id?: number; name?: string }
}

interface DzTrack {
  id: number
  title: string
  duration: number
  link?: string
  artist?: { id?: number; name?: string }
  contributors?: { id?: number; name?: string }[]
  album?: { id?: number; title?: string; cover_medium?: string; cover_big?: string }
}

interface ItunesTrack {
  trackId: number
  trackName?: string
  artistName?: string
  collectionName?: string
  trackTimeMillis?: number
  artworkUrl100?: string
  trackViewUrl?: string
}

function proxyImg(url?: string): string | undefined {
  if (!url || !url.startsWith('https://')) return undefined
  return toImageProxyUrl(url)
}

function parseYear(date?: string): number | undefined {
  if (!date) return undefined
  const m = /^(\d{4})/.exec(date)
  return m ? Number(m[1]) : undefined
}

function mapDzTrack(t: DzTrack, fallbackAlbum?: string, fallbackCover?: string, fallbackArtist?: string): Track {
  const coverUrl = t.album?.cover_big || t.album?.cover_medium
  let artistStr = t.artist?.name || fallbackArtist || 'Unknown Artist'
  if (t.contributors && t.contributors.length > 1) {
    const seen = new Set<string>()
    const names: string[] = []
    if (t.artist?.name) {
      seen.add(t.artist.name.toLowerCase())
      names.push(t.artist.name)
    }
    for (const c of t.contributors) {
      const n = c.name?.trim()
      if (!n || seen.has(n.toLowerCase())) continue
      seen.add(n.toLowerCase())
      names.push(n)
    }
    if (names.length > 1) artistStr = names.join(', ')
  }
  return {
    id: `sp:dz:${t.id}`,
    source: 'spotify',
    title: t.title,
    artist: artistStr,
    artistId: t.artist?.id ? String(t.artist.id) : undefined,
    album: t.album?.title || fallbackAlbum,
    albumId: t.album?.id ? String(t.album.id) : undefined,
    duration: Number(t.duration) || 0,
    cover: proxyImg(coverUrl) ?? fallbackCover,
    sourceUrl: t.link,
    addedAt: Date.now()
  }
}

export class CatalogService {
  private cache = new Map<string, { at: number; data: unknown }>()

  private async fetchJson<T>(url: string): Promise<T> {
    const hit = this.cache.get(url)
    if (hit && Date.now() - hit.at < CACHE_TTL) return hit.data as T
    const res = await fetch(url, { headers: { 'User-Agent': UA } })
    if (!res.ok) throw new Error(`Catalog HTTP ${res.status}`)
    const data = (await res.json()) as T
    this.cache.set(url, { at: Date.now(), data })
    return data
  }

  async searchTracks(query: string, limit = 15): Promise<Track[]> {
    const q = query.trim()
    if (!q) return []
    const capped = Math.min(Math.max(limit, 1), 25)
    try {
      const data = await this.fetchJson<{ data?: DzTrack[]; error?: { message?: string } }>(
        `https://api.deezer.com/search?q=${encodeURIComponent(q)}&limit=${capped}`
      )
      if (data.error) throw new Error(data.error.message || 'Deezer error')
      return (data.data ?? []).map((t) => mapDzTrack(t))
    } catch {
      // Fallback to iTunes Search API (also keyless)
      const data = await this.fetchJson<{ results?: ItunesTrack[] }>(
        `https://itunes.apple.com/search?term=${encodeURIComponent(q)}&entity=song&limit=${capped}`
      )
      const now = Date.now()
      return (data.results ?? [])
        .filter((t) => t.trackId && t.trackName)
        .map((t) => ({
          id: `sp:it:${t.trackId}`,
          source: 'spotify',
          title: t.trackName as string,
          artist: t.artistName || 'Unknown Artist',
          album: t.collectionName,
          duration: Math.round((t.trackTimeMillis || 0) / 1000),
          cover: proxyImg(t.artworkUrl100?.replace('100x100bb', '600x600bb')),
          sourceUrl: t.trackViewUrl,
          addedAt: now
        }))
    }
  }

  /**
   * Popular songs released in the last `maxAgeDays` days, in chart order (Apple Music top 100 with release dates).
   * Western charts can hold nothing new around Christmas, so later countries fill the gap.
   */
  async getPopularNewReleases(lang: string, limit = 20, maxAgeDays = 14): Promise<FreshReleaseItem[]> {
    const cutoff = new Date(Date.now() - maxAgeDays * 86_400_000).toISOString().slice(0, 10)
    const today = new Date().toISOString().slice(0, 10)
    const out: FreshReleaseItem[] = []
    const seen = new Set<string>()
    const perArtist = new Map<string, number>()
    for (const country of lang === 'ru' ? ['ru', 'ua'] : ['us', 'gb', 'de', 'ru']) {
      if (out.length >= limit) break
      type Song = { artistName: string; name: string; releaseDate?: string; artworkUrl100?: string }
      const data = await this.fetchJson<{ feed?: { results?: Song[] } }>(
        `https://rss.marketingtools.apple.com/api/v2/${country}/music/most-played/100/songs.json`
      ).catch(() => null)
      for (const s of data?.feed?.results ?? []) {
        if (!s.releaseDate || s.releaseDate < cutoff || s.releaseDate > today) continue
        const key = `${s.artistName}|${s.name}`.toLowerCase()
        const lead = s.artistName.split(/[,&]/)[0].trim().toLowerCase()
        const count = perArtist.get(lead) ?? 0
        if (seen.has(key) || count >= 2 || out.length >= limit) continue // one big album must not fill the list
        seen.add(key)
        perArtist.set(lead, count + 1)
        out.push({
          artist: s.artistName,
          title: s.name,
          album: '',
          cover: proxyImg(s.artworkUrl100?.replace('100x100bb', '600x600bb')),
          releaseDate: s.releaseDate,
          year: parseYear(s.releaseDate)
        })
      }
    }
    return out
  }

  async searchArtists(query: string, limit = 8): Promise<ArtistSummary[]> {
    const q = query.trim()
    if (!q) return []
    try {
      const data = await this.fetchJson<{ data?: DzArtist[] }>(
        `https://api.deezer.com/search/artist?q=${encodeURIComponent(q)}&limit=${Math.min(Math.max(limit, 1), 15)}`
      )
      return (data.data ?? []).map((a) => ({
        id: String(a.id),
        name: a.name,
        cover: proxyImg(a.picture_big || a.picture_medium),
        fans: a.nb_fan
      }))
    } catch {
      return []
    }
  }

  async searchAlbums(query: string, limit = 10): Promise<AlbumSummary[]> {
    const q = query.trim()
    if (!q) return []
    try {
      const data = await this.fetchJson<{ data?: DzAlbum[] }>(
        `https://api.deezer.com/search/album?q=${encodeURIComponent(q)}&limit=${Math.min(Math.max(limit, 1), 15)}`
      )
      return (data.data ?? []).map((a) => ({
        id: String(a.id),
        name: a.title,
        artist: a.artist?.name || 'Unknown Artist',
        cover: proxyImg(a.cover_big || a.cover_medium),
        year: parseYear(a.release_date),
        trackCount: a.nb_tracks
      }))
    } catch {
      return []
    }
  }

  async getArtistProfile(req: { id?: string; name: string }): Promise<ArtistProfile> {
    let artistId = req.id && /^\d+$/.test(req.id) ? req.id : undefined
    if (!artistId && req.name.trim()) {
      const candidates = await this.searchArtists(req.name.trim(), 5)
      const target = req.name.trim().toLowerCase()
      const exact = candidates.find((c) => c.name.toLowerCase() === target)
      const prefix = candidates.find((c) => c.name.toLowerCase().includes(target) || target.includes(c.name.toLowerCase()))
      artistId = (exact ?? prefix ?? candidates[0])?.id
    }

    if (!artistId) {
      return { name: req.name, topTracks: [], albums: [] }
    }

    const [artist, top, albumsRes] = await Promise.all([
      this.fetchJson<DzArtist>(`https://api.deezer.com/artist/${artistId}`),
      this.fetchJson<{ data?: DzTrack[] }>(`https://api.deezer.com/artist/${artistId}/top?limit=25`),
      this.fetchJson<{ data?: DzAlbum[] }>(`https://api.deezer.com/artist/${artistId}/albums?limit=60`)
    ])

    const seenAlbums = new Set<string>()
    const albums: AlbumSummary[] = []
    for (const a of albumsRes.data ?? []) {
      const key = a.title.trim().toLowerCase()
      if (seenAlbums.has(key)) continue
      seenAlbums.add(key)
      albums.push({
        id: String(a.id),
        name: a.title,
        artist: artist.name,
        cover: proxyImg(a.cover_big || a.cover_medium),
        year: parseYear(a.release_date),
        trackCount: a.nb_tracks,
        releaseDate: a.release_date,
        kind: a.record_type === 'single' || a.record_type === 'ep' ? a.record_type : 'album',
        fans: a.fans
      })
    }

    return {
      id: String(artist.id),
      name: artist.name,
      cover: proxyImg(artist.picture_xl || artist.picture_big || artist.picture_medium),
      fans: artist.nb_fan,
      topTracks: (top.data ?? []).map((t) => mapDzTrack(t, undefined, undefined, artist.name)),
      albums
    }
  }

  async getArtistRadio(req: { artistId?: string; artistName: string; limit?: number }): Promise<Track[]> {
    let artistId = req.artistId && /^\d+$/.test(req.artistId) ? req.artistId : undefined
    if (!artistId && req.artistName.trim()) {
      const primary = req.artistName.split(/[,&]| feat\.? | ft\.? /i)[0]?.trim() || req.artistName.trim()
      const candidates = await this.searchArtists(primary, 5)
      const target = primary.toLowerCase()
      const exact = candidates.find((c) => c.name.toLowerCase() === target)
      const prefix = candidates.find((c) => c.name.toLowerCase().includes(target) || target.includes(c.name.toLowerCase()))
      artistId = (exact ?? prefix ?? candidates[0])?.id
    }
    if (!artistId) return []

    const capped = Math.min(Math.max(req.limit ?? 20, 10), 30)
    try {
      const data = await this.fetchJson<{ data?: DzTrack[] }>(
        `https://api.deezer.com/artist/${artistId}/radio?limit=${capped}`
      )
      const tracks = (data.data ?? []).map((t) => mapDzTrack(t))
      if (tracks.length > 0) return tracks
    } catch {
      /* fallback to top tracks */
    }
    try {
      const top = await this.fetchJson<{ data?: DzTrack[] }>(
        `https://api.deezer.com/artist/${artistId}/top?limit=${capped}`
      )
      return (top.data ?? []).map((t) => mapDzTrack(t))
    } catch {
      return []
    }
  }

  async getPersonalizedNewReleases(seedArtists: string[], limit = 20, maxAgeDays = 14): Promise<FreshReleaseItem[]> {
    const cleanSeeds = [...new Set(seedArtists.map((s) => s.trim()).filter(Boolean))].slice(0, 6)
    if (!cleanSeeds.length) return []

    const cutoff = new Date(Date.now() - maxAgeDays * 86_400_000).toISOString().slice(0, 10)
    const maxFuture = new Date(Date.now() + 2 * 86_400_000).toISOString().slice(0, 10)

    // 1. Resolve Deezer artist IDs in parallel
    const resolvedArtists = new Map<string, DzArtist>()
    await Promise.all(
      cleanSeeds.map(async (name) => {
        try {
          const candidates = await this.searchArtists(name, 3)
          const target = name.toLowerCase()
          const exact = candidates.find((c) => c.name.toLowerCase() === target)
          const prefix = candidates.find(
            (c) => c.name.toLowerCase().includes(target) || target.includes(c.name.toLowerCase())
          )
          const pick = exact ?? prefix ?? candidates[0]
          if (pick?.id) {
            resolvedArtists.set(pick.id, { id: Number(pick.id), name: pick.name })
          }
        } catch {
          /* ignore */
        }
      })
    )

    // 2. Pull related artists (same scene & language!) from top 5 seed artists (2-hop scene graph up to 30 artists)
    const seedList = [...resolvedArtists.values()]
    const relatedPool = new Map<string, DzArtist>()
    await Promise.all(
      seedList.slice(0, 5).map(async (a) => {
        try {
          const rel = await this.fetchJson<{ data?: DzArtist[] }>(
            `https://api.deezer.com/artist/${a.id}/related?limit=10`
          )
          for (const r of rel.data ?? []) {
            const key = String(r.id)
            if (!resolvedArtists.has(key) && !relatedPool.has(key)) {
              relatedPool.set(key, r)
            }
          }
        } catch {
          /* ignore */
        }
      })
    )

    const allArtists = [...seedList, ...[...relatedPool.values()].slice(0, 24)].slice(0, 30)
    if (!allArtists.length) return []

    // 3. Collect newest albums & singles strictly within maxAgeDays
    const rawReleases: { artist: DzArtist; alb: DzAlbum }[] = []
    await Promise.all(
      allArtists.map(async (artist) => {
        try {
          const data = await this.fetchJson<{ data?: DzAlbum[] }>(
            `https://api.deezer.com/artist/${artist.id}/albums?limit=6`
          )
          for (const alb of data.data ?? []) {
            if (
              alb?.id &&
              alb.title &&
              alb.release_date &&
              alb.release_date >= cutoff &&
              alb.release_date <= maxFuture
            ) {
              rawReleases.push({ artist, alb })
            }
          }
        } catch {
          /* ignore */
        }
      })
    )

    rawReleases.sort((a, b) => (b.alb.release_date ?? '').localeCompare(a.alb.release_date ?? ''))

    // 4. Pick up to 14 freshest unique releases (max 2 per artist for variety)
    const perArtist = new Map<number, number>()
    const seenAlb = new Set<number>()
    const picked: { artist: DzArtist; alb: DzAlbum }[] = []
    for (const r of rawReleases) {
      if (seenAlb.has(r.alb.id)) continue
      const c = perArtist.get(r.artist.id) ?? 0
      if (c >= 2) continue
      seenAlb.add(r.alb.id)
      perArtist.set(r.artist.id, c + 1)
      picked.push(r)
      if (picked.length >= 14) break
    }

    // 5. Fetch lead tracks (up to 2 for albums, 1 for singles)
    const items: FreshReleaseItem[] = []
    const seenTrackKey = new Set<string>()
    const norm = (s: string): string => s.toLowerCase().replace(/[^a-z0-9а-яё]+/gi, '')

    await Promise.all(
      picked.map(async ({ artist, alb }) => {
        const cover = proxyImg(alb.cover_xl || alb.cover_big || alb.cover_medium)
        const year = parseYear(alb.release_date)
        const releaseDate = alb.release_date ?? ''
        try {
          const trData = await this.fetchJson<{ data?: DzTrack[] }>(
            `https://api.deezer.com/album/${alb.id}/tracks?limit=3`
          )
          const trList = (trData.data ?? []).filter((t) => t?.title)
          const take = alb.nb_tracks && alb.nb_tracks >= 4 ? 2 : 1
          for (const t of trList.slice(0, take)) {
            const key = `${norm(artist.name)}|${norm(t.title)}`
            if (seenTrackKey.has(key)) continue
            seenTrackKey.add(key)
            items.push({
              artist: t.artist?.name || artist.name,
              title: t.title,
              album: alb.title,
              cover,
              releaseDate,
              year,
              duration: Number(t.duration) || undefined
            })
          }
        } catch {
          const key = `${norm(artist.name)}|${norm(alb.title)}`
          if (!seenTrackKey.has(key)) {
            seenTrackKey.add(key)
            items.push({
              artist: artist.name,
              title: alb.title,
              album: alb.title,
              cover,
              releaseDate,
              year
            })
          }
        }
      })
    )

    items.sort((a, b) => b.releaseDate.localeCompare(a.releaseDate))
    return items.slice(0, limit)
  }

  async getAlbum(albumId: string): Promise<OnlineAlbum> {
    if (!/^\d+$/.test(albumId)) throw new Error('Invalid album ID')
    const data = await this.fetchJson<DzAlbum & { tracks?: { data?: DzTrack[] } }>(
      `https://api.deezer.com/album/${albumId}`
    )
    const cover = proxyImg(data.cover_xl || data.cover_big || data.cover_medium)
    const artistName = data.artist?.name || 'Unknown Artist'
    return {
      id: String(data.id),
      name: data.title,
      artist: artistName,
      cover,
      year: parseYear(data.release_date),
      tracks: (data.tracks?.data ?? []).map((t) => ({
        ...mapDzTrack(t, data.title, cover, artistName),
        albumId: String(data.id),
        artistId: t.artist?.id ? String(t.artist.id) : data.artist?.id ? String(data.artist.id) : undefined
      }))
    }
  }
}
