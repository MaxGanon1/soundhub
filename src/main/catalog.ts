import type { AlbumSummary, ArtistProfile, ArtistSummary, OnlineAlbum, Track } from '../shared/types'
import { toImageProxyUrl } from './protocol'

const CACHE_TTL = 5 * 60 * 1000
const UA = 'SoundHub/0.4.0'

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
  artist?: { id?: number; name?: string }
}

interface DzTrack {
  id: number
  title: string
  duration: number
  link?: string
  artist?: { id?: number; name?: string }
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
  return {
    id: `sp:dz:${t.id}`,
    source: 'spotify',
    title: t.title,
    artist: t.artist?.name || fallbackArtist || 'Unknown Artist',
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
      this.fetchJson<{ data?: DzAlbum[] }>(`https://api.deezer.com/artist/${artistId}/albums?limit=16`)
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
        trackCount: a.nb_tracks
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
