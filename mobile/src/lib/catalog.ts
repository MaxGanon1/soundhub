import { allowed } from '../store/taste'
import type { AlbumSummary, ArtistProfile, ArtistSummary, OnlineAlbum, Track } from '../types'
import { artistNames, mixLists, shuffle } from './tasteCore'
import { pickArtists, rankSimilar, type SimilarArtist } from './similar'
import { findSoundCloudMatches, getRecentSoundCloudUploads } from './soundcloud'
import { searchYouTubeMusic } from './ytmusic'
import { useTheme } from '../store/theme'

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

/** Deezer answers "quota exceeded" when many requests go out at once; wait and ask again. */
async function dzJson(url: string): Promise<any> {
  const data = await fetch(url).then((r) => r.json())
  if (data?.error?.code !== 4) return data
  await new Promise((resolve) => setTimeout(resolve, 2000))
  return fetch(url).then((r) => r.json())
}

const relatedCache = new Map<string, SimilarArtist[]>()

async function relatedArtists(name: string): Promise<SimilarArtist[]> {
  const known = relatedCache.get(name)
  if (known) return known
  const found = await dzJson(`https://api.deezer.com/search/artist?q=${encodeURIComponent(name)}&limit=5`)
  // only the very same name: a similar one leads to another country's music
  const pick = (found?.data as DzArtist[] | undefined)?.find((a) => a.name.trim().toLowerCase() === name.trim().toLowerCase())
  const rel = pick ? await dzJson(`https://api.deezer.com/artist/${pick.id}/related?limit=20`) : null
  if (pick && !rel?.data) return []
  const list = ((rel?.data ?? []) as DzArtist[]).map((a) => ({ id: String(a.id), name: a.name }))
  relatedCache.set(name, list)
  return list
}

/** Songs of artists new to the user: the ones that listeners of the user's artists play too. */
export async function similarSongs(byPlays: string[], skip: Set<string>, limit = 14): Promise<Track[]> {
  const related = await Promise.all(pickArtists(byPlays).map((a) => relatedArtists(a).catch(() => [])))
  const own = new Set(byPlays.map((a) => a.toLowerCase()))
  const near = rankSimilar(related, own).slice(0, 24)
  const lists = await Promise.all(
    shuffle(near).slice(0, 10).map(async (a) => {
      const top = await dzJson(`https://api.deezer.com/artist/${a.id}/top?limit=10`).catch(() => null)
      return shuffle(allowed(((top?.data ?? []) as DzTrack[]).map((t) => mapDzTrack(t, undefined, undefined, a.name))).filter((t) => !skip.has(t.id) && !own.has(artistNames(t.artist)[0]))).slice(0, 2)
    })
  )
  return mixLists(lists, skip, limit)
}

export async function getArtistProfile(name: string): Promise<ArtistProfile> {
  const search = await dzJson(`https://api.deezer.com/search/artist?q=${encodeURIComponent(name)}&limit=3`)
  const pick: DzArtist | undefined = search?.data?.[0]
  if (!pick?.id) return { name, topTracks: [], albums: [], relatedArtists: [] }

  const [top, alb, rel] = await Promise.all([
    dzJson(`https://api.deezer.com/artist/${pick.id}/top?limit=20`).catch(() => ({ data: [] })),
    dzJson(`https://api.deezer.com/artist/${pick.id}/albums?limit=25`).catch(() => ({ data: [] })),
    dzJson(`https://api.deezer.com/artist/${pick.id}/related?limit=10`).catch(() => ({ data: [] }))
  ])

  const albums: AlbumSummary[] = (alb?.data ?? []).map((a: DzAlbum) => ({
    id: String(a.id),
    name: a.title,
    artist: pick.name,
    cover: a.cover_big || a.cover_medium,
    year: parseYear(a.release_date),
    trackCount: a.nb_tracks,
    recordType: a.record_type || 'album'
  }))

  // Sort newest first
  albums.sort((a, b) => (b.year ?? 0) - (a.year ?? 0))

  const relatedArtists: ArtistSummary[] = (rel?.data ?? []).slice(0, 10).map((r: DzArtist) => ({
    id: String(r.id),
    name: r.name,
    cover: r.picture_big || r.picture_medium,
    fans: r.nb_fan
  }))

  return {
    id: String(pick.id),
    name: pick.name,
    cover: pick.picture_xl || pick.picture_big || pick.picture_medium,
    fans: pick.nb_fan,
    topTracks: (top?.data ?? []).map((t: DzTrack) => mapDzTrack(t, undefined, undefined, pick.name)),
    albums,
    relatedArtists
  }
}

/**
 * Builds a rich Spotify-style multi-artist Mix or Radio station tracklist.
 */
export async function getMixedArtistTracks(
  seedArtists: string[],
  limit = 24
): Promise<{ tracks: Track[]; artists: string[]; cover?: string }> {
  const cleanSeeds = [...new Set(seedArtists.map((s) => s.trim()).filter(Boolean))].slice(0, 4)
  if (!cleanSeeds.length) return { tracks: [], artists: [] }

  const resolvedArtists: DzArtist[] = []
  const seenArtistIds = new Set<string>()
  const artistBuckets: Track[][] = []

  // Fetch lead + up to 2 extra seeds
  const lead = await fetch(
    `https://api.deezer.com/search/artist?q=${encodeURIComponent(cleanSeeds[0])}&limit=1`
  )
    .then((r) => r.json())
    .then((d) => d?.data?.[0] as DzArtist | undefined)
    .catch(() => undefined)

  if (lead?.id) {
    resolvedArtists.push(lead)
    seenArtistIds.add(String(lead.id))
    const rel = await fetch(`https://api.deezer.com/artist/${lead.id}/related?limit=6`)
      .then((r) => r.json())
      .then((d) => (d?.data ?? []) as DzArtist[])
      .catch(() => [])
    for (const r of rel) {
      if (resolvedArtists.length >= 4) break
      if (r?.id && !seenArtistIds.has(String(r.id))) {
        seenArtistIds.add(String(r.id))
        resolvedArtists.push(r)
      }
    }
  }

  for (const extraName of cleanSeeds.slice(1)) {
    if (resolvedArtists.length >= 5) break
    const hit = await fetch(
      `https://api.deezer.com/search/artist?q=${encodeURIComponent(extraName)}&limit=1`
    )
      .then((r) => r.json())
      .then((d) => d?.data?.[0] as DzArtist | undefined)
      .catch(() => undefined)
    if (hit?.id && !seenArtistIds.has(String(hit.id))) {
      seenArtistIds.add(String(hit.id))
      resolvedArtists.push(hit)
    }
  }

  if (resolvedArtists.length > 0) {
    await Promise.all(
      resolvedArtists.map(async (ar) => {
        try {
          const td = await fetch(`https://api.deezer.com/artist/${ar.id}/top?limit=8`).then((r) => r.json())
          const mapped = ((td?.data ?? []) as DzTrack[]).map((t) => mapDzTrack(t, undefined, undefined, ar.name))
          if (mapped.length) artistBuckets.push(mapped)
        } catch {
          /* ignore */
        }
      })
    )
  }

  // Fallback to SoundCloud / YT search if Deezer had no results
  if (artistBuckets.length === 0) {
    const [sc, yt] = await Promise.all([
      findSoundCloudMatches(cleanSeeds[0], cleanSeeds[0], 0, 10).catch(() => []),
      searchYouTubeMusic(cleanSeeds[0], 10).catch(() => [])
    ])
    const fallbackTracks: Track[] = [
      ...sc.map((m) => ({
        id: m.id,
        source: 'soundcloud' as const,
        title: m.title,
        artist: m.artist,
        duration: m.duration,
        cover: m.cover,
        sourceUrl: m.sourceUrl,
        addedAt: Date.now()
      })),
      ...yt
    ]
    return { tracks: allowed(fallbackTracks).slice(0, limit), artists: cleanSeeds }
  }

  // Interleave tracks across all artists just like Spotify Daily Mix / Radio
  const out: Track[] = []
  const seenKeys = new Set<string>()
  const norm = (s: string): string => s.toLowerCase().replace(/[^a-z0-9а-яё]+/gi, '')
  const maxRound = Math.max(...artistBuckets.map((b) => b.length))
  for (let round = 0; round < maxRound && out.length < limit; round++) {
    for (const bucket of artistBuckets) {
      const tr = bucket[round]
      if (!tr) continue
      const k = `${norm(tr.artist)}|${norm(tr.title)}`
      if (seenKeys.has(k)) continue
      seenKeys.add(k)
      out.push(tr)
      if (out.length >= limit) break
    }
  }

  return {
    tracks: allowed(out),
    artists: resolvedArtists.map((a) => a.name),
    cover: resolvedArtists[0]?.picture_xl || resolvedArtists[0]?.picture_big || resolvedArtists[0]?.picture_medium
  }
}

/**
 * Strict 14-day personalized Friday Release Radar (2-hop Deezer scene + fresh SoundCloud uploads).
 */
export async function getFridayDropsMobile(seedArtists: string[], limit = 16): Promise<Track[]> {
  const seeds = seedArtists.slice(0, 6)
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

  // Unknown taste, or the user's artists released next to nothing: popular releases instead
  if (tracks.length < 5) {
    for (const t of await getPopularNewReleases(limit - tracks.length)) {
      const key = `${norm(t.artist)}|${norm(t.title)}`
      if (!seen.has(key)) {
        seen.add(key)
        tracks.push(t)
      }
    }
  }

  tracks.sort((a, b) => (b.releaseDate ?? '').localeCompare(a.releaseDate ?? ''))
  return allowed(tracks).slice(0, limit)
}

/**
 * Popular songs released in the last 14 days, in chart order (Apple Music top 100 with release dates).
 * Western charts can hold nothing new around Christmas, so later countries fill the gap.
 */
async function getPopularNewReleases(limit: number): Promise<Track[]> {
  const cutoff = new Date(Date.now() - 14 * 86_400_000).toISOString().slice(0, 10)
  const today = new Date().toISOString().slice(0, 10)
  type Song = { artistName: string; name: string; releaseDate?: string; artworkUrl100?: string }
  const songs: Song[] = []
  const seen = new Set<string>()
  const perArtist = new Map<string, number>()
  for (const country of useTheme.getState().lang === 'ru' ? ['ru', 'ua'] : ['us', 'gb', 'de', 'ru']) {
    if (songs.length >= limit) break
    const data = await fetch(`https://rss.marketingtools.apple.com/api/v2/${country}/music/most-played/100/songs.json`)
      .then((r) => r.json())
      .catch(() => null)
    for (const s of (data?.feed?.results ?? []) as Song[]) {
      if (!s.releaseDate || s.releaseDate < cutoff || s.releaseDate > today) continue
      const key = `${s.artistName}|${s.name}`.toLowerCase()
      const lead = s.artistName.split(/[,&]/)[0].trim().toLowerCase()
      const count = perArtist.get(lead) ?? 0
      if (seen.has(key) || count >= 2 || songs.length >= limit) continue // one big album must not fill the list
      seen.add(key)
      perArtist.set(lead, count + 1)
      songs.push(s)
    }
  }
  const found = await Promise.all(
    songs.map(async (s): Promise<Track | null> => {
      const yt = (await searchYouTubeMusic(`${s.artistName} ${s.name}`, 1).catch(() => []))[0]
      const hit = yt ?? (await findSoundCloudMatches(s.name, s.artistName, undefined, 1).catch(() => []))[0]
      if (!hit) return null
      return {
        id: hit.id,
        source: yt ? 'youtube' : 'soundcloud',
        title: s.name,
        artist: s.artistName,
        duration: hit.duration || 0,
        cover: s.artworkUrl100?.replace('100x100bb', '600x600bb') ?? hit.cover,
        sourceUrl: hit.sourceUrl,
        releaseDate: s.releaseDate,
        year: parseYear(s.releaseDate),
        addedAt: Date.now()
      }
    })
  )
  return found.filter((t): t is Track => Boolean(t))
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
