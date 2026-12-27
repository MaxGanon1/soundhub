import { ytBrowse } from '../store/accounts'
import { loadSpotifyList } from '../store/spotifyWeb'
import { useTheme } from '../store/theme'
import type { Track } from '../types'
import { getMySoundCloudLikes, importSoundCloudPlaylist, importSoundCloudProfileLikes } from './soundcloud'
import type { PageTrack } from './spotifyPage'
import { loadSongList, telegramChannel } from './songList'
import { importYouTubePlaylist, listLibraryPlaylists } from './ytartist'
import { UA } from './ytmusic'

/** Must match the per-playlist limit in the library sync, or the other device gets a cut-off copy. */
export const MAX_IMPORT_TRACKS = 1000

export interface ImportResult {
  name: string
  cover?: string
  tracks: Track[]
  /** The service only shows the first part of the playlist without sign-in. */
  truncated?: boolean
  /** How many tracks the list has in the service, when it says so. */
  total?: number
}

const https = (url?: string): string | undefined => (url?.startsWith('https://') ? url : undefined)

async function spotifyTrackCover(id: string): Promise<string | undefined> {
  const res = await fetch(`https://open.spotify.com/oembed?url=https://open.spotify.com/track/${id}`)
  return res.ok ? https((await res.json())?.thumbnail_url) : undefined
}

/** Playlists come without per-track covers. One request per track, so run it after the playlist is saved. */
export async function fetchSpotifyCovers(tracks: Track[]): Promise<Track[]> {
  const queue = tracks.filter((t) => t.source === 'spotify' && !t.album && !t.id.startsWith('sp:txt:'))
  const out: Track[] = []
  const worker = async (): Promise<void> => {
    for (let t = queue.shift(); t; t = queue.shift()) {
      const cover = await spotifyTrackCover(t.id.slice(3)).catch(() => undefined)
      if (cover) out.push({ ...t, cover })
    }
  }
  await Promise.all(Array.from({ length: 8 }, worker))
  return out
}

const fromPage = (t: PageTrack): Track => ({
  ...t,
  id: `sp:${t.id}`,
  source: 'spotify',
  sourceUrl: `https://open.spotify.com/track/${t.id}`,
  addedAt: Date.now()
})

export async function importSpotifyPlaylist(id: string): Promise<ImportResult> {
  const res = await loadSpotifyList({ kind: 'playlist', id })
  return { name: res.name || 'Spotify', cover: res.cover ?? res.tracks[0]?.cover, tracks: res.tracks.map(fromPage), total: res.total }
}

export async function importSpotifyLiked(name: string): Promise<ImportResult> {
  const res = await loadSpotifyList({ kind: 'liked' })
  return { name, cover: res.tracks[0]?.cover, tracks: res.tracks.map(fromPage) }
}

export async function importYouTubeLiked(name: string): Promise<ImportResult> {
  const res = await importYouTubePlaylist('VLLM', MAX_IMPORT_TRACKS, ytBrowse)
  return { name, cover: res.tracks[0]?.cover, tracks: res.tracks }
}

export const listYouTubePlaylists = (): ReturnType<typeof listLibraryPlaylists> => listLibraryPlaylists(ytBrowse)

export async function importSoundCloudLiked(name: string): Promise<ImportResult> {
  const tracks = await getMySoundCloudLikes(MAX_IMPORT_TRACKS)
  return { name, cover: tracks[0]?.cover, tracks }
}

async function importSpotify(kind: string, id: string): Promise<ImportResult> {
  // Spotify's own page gives long playlists in full; the embed below stops at 100 tracks
  if (kind === 'playlist') {
    const full = await importSpotifyPlaylist(id).catch(() => null)
    if (full?.tracks.length) return full
  }
  const res = await fetch(`https://open.spotify.com/embed/${kind}/${id}`, { headers: { 'User-Agent': UA } })
  const json = /<script id="__NEXT_DATA__" type="application\/json">([\s\S]*?)<\/script>/.exec(await res.text())?.[1]
  const entity = json ? JSON.parse(json)?.props?.pageProps?.state?.data?.entity : null
  if (!entity) throw new Error('private')
  const images: { url?: string; maxHeight?: number }[] = entity.visualIdentity?.image ?? []
  const biggest = [...images].sort((a, b) => (b.maxHeight ?? 0) - (a.maxHeight ?? 0))[0]?.url
  const cover = https(biggest) ?? https(entity.coverArt?.sources?.[0]?.url)
  const name: string = entity.name || entity.title || 'Spotify'
  const rows: any[] =
    kind === 'track'
      ? [{ uri: `spotify:track:${id}`, title: name, subtitle: (entity.artists ?? []).map((a: any) => a.name).join(', '), duration: entity.duration }]
      : entity.trackList ?? []
  const tracks: Track[] = []
  for (const r of rows) {
    const tid = /^spotify:track:(\w+)$/.exec(r.uri ?? '')?.[1]
    if (!tid || !r.title) continue
    tracks.push({
      id: `sp:${tid}`,
      source: 'spotify',
      title: r.title,
      artist: (r.subtitle || name).replace(/\u00a0/g, ' '),
      album: kind === 'album' ? name : undefined,
      duration: Math.round((r.duration || 0) / 1000),
      cover,
      sourceUrl: `https://open.spotify.com/track/${tid}`,
      addedAt: Date.now()
    })
  }
  return { name, cover, tracks, truncated: kind === 'playlist' && rows.length >= 100 }
}

/** Accepts a Spotify / YouTube Music / SoundCloud / Telegram channel link, a song list, or a plain SoundCloud username. */
export async function importFromLink(input: string): Promise<ImportResult> {
  if (telegramChannel(input) || /\n/.test(input.trim()) || (/\s[-–—]\s/.test(input) && !/https?:/i.test(input))) {
    const res = await loadSongList(input, MAX_IMPORT_TRACKS)
    return { name: res.name || (useTheme.getState().lang === 'ru' ? 'Мой список' : 'My list'), tracks: res.tracks }
  }
  // "Share" on a phone may put text before the link.
  let val = /https?:\/\/\S+/i.exec(input)?.[0] ?? input.trim()
  if (/^(?:www\.|m\.|on\.|open\.|music\.)?(?:soundcloud|spotify|youtube)\.com\//i.test(val)) val = `https://${val}`
  // Short share links redirect to the real page.
  if (/^https?:\/\/on\.soundcloud\.com\//i.test(val)) val = (await fetch(val)).url || val

  const sp = /(?:open\.spotify\.com\/(?:intl-[\w-]+\/)?|^spotify:)(playlist|album|artist|track)[/:](\w+)/i.exec(val)
  if (sp) return importSpotify(sp[1].toLowerCase(), sp[2])

  if (/^https?:\/\/(?:[\w-]+\.)?(?:youtube\.com|youtu\.be)\//i.test(val)) {
    const list = /[?&]list=([\w-]+)/.exec(val)?.[1]
    const album = /\/browse\/(MPRE\w+|VL[\w-]+)/.exec(val)?.[1]
    if (!list && !album) throw new Error('unsupported')
    return importYouTubePlaylist(album ?? `VL${list!.replace(/^VL/, '')}`, MAX_IMPORT_TRACKS)
  }

  if (/^https?:\/\//i.test(val) && !/^https?:\/\/(?:[\w-]+\.)?soundcloud\.com\//i.test(val)) throw new Error('unsupported')
  if (val.includes('/sets/')) return importSoundCloudPlaylist(val)
  const res = await importSoundCloudProfileLikes(val, MAX_IMPORT_TRACKS)
  return { name: `SC • ${res.username}`, tracks: res.tracks }
}
