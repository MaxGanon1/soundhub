import type { AlbumSummary, ArtistProfile, ArtistSummary, OnlineAlbum, Track } from '../types'
import { findSoundCloudMatches, getRecentSoundCloudUploads } from './soundcloud'
import { searchYouTubeMusic } from './ytmusic'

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
  contributors?: { id?: number; name?: string }[]
  album?: { id?: number; title?: string; cover_medium?: string; cover_big?: string }
}

function parseYear(date?: string): number | undefined {
  const m = /^(\d{4})/.exec(date ?? '')
  return m ? Number(m[1]) : undefined
}

function mapDzTrack(t: DzTrack, fallbackAlbum?: string, fallbackCover?: string, fallbackArtist?: string): Track {
  let artist = t.artist?.name || fallbackArtist || 'Artist'
  if (t.contributors && t.contributors.length > 1) {
    const seen = new Set<string>()
    const names: string[] = []
    if (t.artist?.name) {
      seen.add(t.artist.name.toLowerCase())
      names.push(t.artist.name)
    }
    for (const c of t.contributors) {
      if (c.name && !seen.has(c.name.toLowerCase())) {
        seen.add(c.name.toLowerCase())
        names.push(c.name)
      }
    }
    if (names.length > 1) artist = names.join(', ')
  }
  return {
    id: `sp:dz:${t.id}`,
    source: 'spotify',
    title: t.title,
    artist,
    artistId: t.artist?.id ? String(t.artist.id) : undefined,
    album: t.album?.title || fallbackAlbum,
    albumId: t.album?.id ? String(t.album.id) : undefined,
    duration: Number(t.duration) || 0,
    cover: t.album?.cover_big || t.album?.cover_medium || fallbackCover,
    sourceUrl: t.link,
    addedAt: Date.now()
  }
}

export async function getArtistProfile(name: string): Promise<ArtistProfile> {
  const search = await fetch(`https://api.deezer.com/search/artist?q=${encodeURIComponent(name)}&limit=3`).then((r) =>
    r.json()
  )
  const pick: DzArtist | undefined = search?.data?.[0]
  if (!pick?.id) return { name, topTracks: [], albums: [] }

  const [top, alb] = await Promise.all([
    fetch(`https://api.deezer.com/artist/${pick.id}/top?limit=20`).then((r) => r.json()).catch(() => ({ data: [] })),
    fetch(`https://api.deezer.com/artist/${pick.id}/albums?limit=12`).then((r) => r.json()).catch(() => ({ data: [] }))
  ])

  const albums: AlbumSummary[] = (alb?.data ?? []).map((a: DzAlbum) => ({
    id: String(a.id),
    name: a.title,
    artist: pick.name,
    cover: a.cover_big || a.cover_medium,
    year: parseYear(a.release_date),
    trackCount: a.nb_tracks
  }))

  return {
    id: String(pick.id),
    name: pick.name,
    cover: pick.picture_xl || pick.picture_big || pick.picture_medium,
    fans: pick.nb_fan,
    topTracks: (top?.data ?? []).map((t: DzTrack) => mapDzTrack(t, undefined, undefined, pick.name)),
    albums
  }
}

/**
 * Strict 14-day personalized Friday Release Radar (2-hop Deezer scene + fresh SoundCloud uploads).
 */
export async function getFridayDropsMobile(seedArtists: string[], limit = 16): Promise<Track[]> {
  const seeds = (seedArtists.length ? seedArtists : ['CMH', 'Kai Angel', '9mice', 'OG Buda']).slice(0, 6)
  const cutoff = new Date(Date.now() - 14 * 86_400_000).toISOString().slice(0, 10)
  const maxFuture = new Date(Date.now() + 2 * 86_400_000).toISOString().slice(0, 10)

  const resolved = new Map<string, DzArtist>()
  await Promise.all(
    seeds.map(async (name) => {
      try {
        const res = await fetch(`https://api.deezer.com/search/artist?q=${encodeURIComponent(name)}&limit=1`).then((r) =>
          r.json()
        )
        const a: DzArtist | undefined = res?.data?.[0]
        if (a?.id) resolved.set(String(a.id), a)
      } catch {
        /* ignore */
      }
    })
  )

  const seedList = [...resolved.values()]
  const related = new Map<string, DzArtist>()
  await Promise.all(
    seedList.slice(0, 4).map(async (a) => {
      try {
        const rel = await fetch(`https://api.deezer.com/artist/${a.id}/related?limit=8`).then((r) => r.json())
        for (const r of (rel?.data ?? []) as DzArtist[]) {
          if (!resolved.has(String(r.id))) related.set(String(r.id), r)
        }
      } catch {
        /* ignore */
      }
    })
  )

  const pool = [...seedList, ...[...related.values()].slice(0, 18)]
  const freshAlbs: { artist: DzArtist; alb: DzAlbum }[] = []
  await Promise.all(
    pool.map(async (artist) => {
      try {
        const data = await fetch(`https://api.deezer.com/artist/${artist.id}/albums?limit=5`).then((r) => r.json())
        for (const alb of (data?.data ?? []) as DzAlbum[]) {
          if (alb.release_date && alb.release_date >= cutoff && alb.release_date <= maxFuture) {
            freshAlbs.push({ artist, alb })
          }
        }
      } catch {
        /* ignore */
      }
    })
  )

  freshAlbs.sort((a, b) => (b.alb.release_date ?? '').localeCompare(a.alb.release_date ?? ''))

  const tracks: Track[] = []
  const seen = new Set<string>()
  const norm = (s: string): string => s.toLowerCase().replace(/[^a-z0-9а-яё]+/gi, '')

  await Promise.all(
    freshAlbs.slice(0, 10).map(async ({ artist, alb }) => {
      try {
        const td = await fetch(`https://api.deezer.com/album/${alb.id}/tracks?limit=2`).then((r) => r.json())
        const first: DzTrack | undefined = td?.data?.[0]
        if (!first?.title) return
        const key = `${norm(artist.name)}|${norm(first.title)}`
        if (seen.has(key)) return
        seen.add(key)

        const q = `${artist.name} ${first.title}`
        const sc = await findSoundCloudMatches(first.title, artist.name, first.duration, 1).catch(() => [])
        const yt = !sc.length ? await searchYouTubeMusic(q, 1).catch(() => []) : []
        const cover = alb.cover_big || alb.cover_medium || sc[0]?.cover || yt[0]?.cover

        tracks.push({
          id: sc[0]?.id ?? yt[0]?.id ?? `sp:dz:${first.id}`,
          source: sc[0] ? 'soundcloud' : yt[0] ? 'youtube' : 'spotify',
          title: first.title,
          artist: first.artist?.name || artist.name,
          album: alb.title,
          duration: first.duration || sc[0]?.duration || yt[0]?.duration || 0,
          cover,
          sourceUrl: sc[0]?.sourceUrl ?? yt[0]?.sourceUrl,
          releaseDate: alb.release_date,
          year: parseYear(alb.release_date),
          addedAt: Date.now()
        })
      } catch {
        /* ignore */
      }
    })
  )

  const scFresh = await getRecentSoundCloudUploads(seeds, 6, 14).catch(() => [])
  for (const t of scFresh) {
    const key = `${norm(t.artist)}|${norm(t.title)}`
    if (!seen.has(key)) {
      seen.add(key)
      tracks.push(t)
    }
  }

  tracks.sort((a, b) => (b.releaseDate ?? '').localeCompare(a.releaseDate ?? ''))
  return tracks.slice(0, limit)
}

export async function searchArtists(query: string, limit = 8): Promise<ArtistSummary[]> {
  const q = query.trim()
  if (!q) return []
  try {
    const res = await fetch(
      `https://api.deezer.com/search/artist?q=${encodeURIComponent(q)}&limit=${Math.min(Math.max(limit, 1), 15)}`
    ).then((r) => r.json())
    return (res?.data ?? []).map((a: DzArtist) => ({
      id: String(a.id),
      name: a.name,
      cover: a.picture_big || a.picture_medium,
      fans: a.nb_fan
    }))
  } catch {
    return []
  }
}

export async function searchAlbums(query: string, limit = 10): Promise<AlbumSummary[]> {
  const q = query.trim()
  if (!q) return []
  try {
    const res = await fetch(
      `https://api.deezer.com/search/album?q=${encodeURIComponent(q)}&limit=${Math.min(Math.max(limit, 1), 15)}`
    ).then((r) => r.json())
    return (res?.data ?? []).map((a: DzAlbum) => ({
      id: String(a.id),
      name: a.title,
      artist: a.artist?.name || 'Artist',
      cover: a.cover_big || a.cover_medium,
      year: parseYear(a.release_date),
      trackCount: a.nb_tracks
    }))
  } catch {
    return []
  }
}

export async function getOnlineAlbum(albumId: string): Promise<OnlineAlbum> {
  const data = await fetch(`https://api.deezer.com/album/${encodeURIComponent(albumId)}`).then((r) => r.json())
  const cover = data?.cover_xl || data?.cover_big || data?.cover_medium
  const artistName = data?.artist?.name || 'Artist'
  const tracks: Track[] = (data?.tracks?.data ?? []).map((t: DzTrack) =>
    mapDzTrack(t, data?.title, cover, artistName)
  )
  return {
    id: String(data?.id || albumId),
    name: String(data?.title || 'Album'),
    artist: artistName,
    cover,
    year: parseYear(data?.release_date),
    tracks
  }
}
