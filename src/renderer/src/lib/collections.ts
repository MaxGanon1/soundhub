import type { Playlist, SourceFilter, SourceId, Track } from '@shared/types'
import { plural } from './format'

export type CollectionKind = 'album' | 'playlist' | 'artist'

export interface Collection {
  id: string
  kind: CollectionKind
  name: string
  subtitle: string
  cover?: string
  source: SourceId | 'mixed'
  tracks: Track[]
  updatedAt: number
  /** Folder label of a playlist */
  folder?: string
  /** Made by the app (top of the month and so on): cannot be renamed, deleted, pinned or edited */
  auto?: boolean
}

export interface CollectionIndex {
  albums: Collection[]
  artists: Collection[]
  playlists: Collection[]
  get: (id: string) => Collection | undefined
}

const dirOf = (p?: string): string => (p ? p.replace(/[\\/][^\\/]*$/, '') : '')

export function albumKey(t: Track): string {
  const owner = t.albumArtist ?? (t.source === 'local' ? dirOf(t.path) : t.artist)
  return `album:${(t.album ?? '').toLowerCase()}|${owner.toLowerCase()}`
}

export function artistKey(name: string): string {
  return `artist:${name.toLowerCase()}`
}

function sourceOf(tracks: Track[]): SourceId | 'mixed' {
  const s = new Set(tracks.map((t) => t.source))
  if (s.size === 0) return 'local'
  return s.size === 1 ? [...s][0] : 'mixed'
}

const byTrackOrder = (a: Track, b: Track): number =>
  (a.discNo ?? 1) - (b.discNo ?? 1) || (a.trackNo ?? 9999) - (b.trackNo ?? 9999) || a.title.localeCompare(b.title)

export function matchesFilter(c: Collection, f: SourceFilter): boolean {
  return f === 'all' || c.tracks.some((t) => t.source === f)
}

export function buildCollections(
  tracks: Track[],
  playlists: Playlist[],
  byId: Record<string, Track>,
  likedIds: string[] = []
): CollectionIndex {
  const albumMap = new Map<string, Track[]>()
  const artistMap = new Map<string, { name: string; tracks: Track[] }>()

  for (const t of tracks) {
    if (t.album) {
      const k = albumKey(t)
      const list = albumMap.get(k)
      if (list) list.push(t)
      else albumMap.set(k, [t])
    }
    const name = t.artist || 'Unknown Artist'
    const ak = artistKey(name)
    const a = artistMap.get(ak)
    if (a) a.tracks.push(t)
    else artistMap.set(ak, { name, tracks: [t] })
  }

  const albums: Collection[] = [...albumMap].map(([id, ts]) => {
    ts.sort(byTrackOrder)
    const artists = new Set(ts.map((t) => t.artist))
    const artist = ts[0].albumArtist ?? (artists.size > 1 ? 'Various Artists' : ts[0].artist)
    const year = ts.find((t) => t.year)?.year
    return {
      id,
      kind: 'album',
      name: ts[0].album ?? 'Unknown Album',
      subtitle: year ? `${artist} • ${year}` : artist,
      cover: ts.find((t) => t.cover)?.cover,
      source: sourceOf(ts),
      tracks: ts,
      updatedAt: ts.reduce((m, t) => Math.max(m, t.addedAt), 0)
    }
  })
  albums.sort((a, b) => b.updatedAt - a.updatedAt || a.name.localeCompare(b.name))

  const artists: Collection[] = [...artistMap].map(([id, { name, tracks: ts }]) => {
    ts.sort((a, b) => (a.album ?? '').localeCompare(b.album ?? '') || byTrackOrder(a, b))
    return {
      id,
      kind: 'artist',
      name,
      subtitle: plural(ts.length, 'track'),
      cover: ts.find((t) => t.cover)?.cover,
      source: sourceOf(ts),
      tracks: ts,
      updatedAt: ts.reduce((m, t) => Math.max(m, t.addedAt), 0)
    }
  })
  artists.sort((a, b) => a.name.localeCompare(b.name))

  const pls: Collection[] = playlists.map((p) => {
    const ts = p.trackIds.map((id) => byId[id]).filter((t): t is Track => Boolean(t))
    return {
      id: p.id,
      kind: 'playlist',
      name: p.name,
      subtitle: plural(ts.length, 'track'),
      cover: p.cover ?? ts.find((t) => t.cover)?.cover,
      source: sourceOf(ts),
      tracks: ts,
      updatedAt: p.updatedAt,
      folder: p.folder
    }
  })

  const likedTracks = likedIds.map((id) => byId[id]).filter((t): t is Track => Boolean(t))
  const likedCol: Collection = {
    id: 'liked',
    kind: 'playlist',
    name: 'Liked Songs',
    subtitle: plural(likedTracks.length, 'track'),
    source: sourceOf(likedTracks),
    tracks: likedTracks,
    updatedAt: Date.now()
  }

  const map = new Map<string, Collection>()
  map.set('liked', likedCol)
  for (const c of [...albums, ...artists, ...pls]) map.set(c.id, c)

  return { albums, artists, playlists: pls, get: (id) => map.get(id) }
}
