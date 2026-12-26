import type { Track } from '../types'
import { isNoiseMeta, parseDuration, parseMetaRuns, UA, upgradeThumb, type YtRun, type YtThumb } from './ytmusic'

/** What YouTube Music shows on an artist page. Ported from the desktop app. */
export interface ArtistTop {
  tracks: Track[]
  monthlyListeners?: number
  videos: Track[]
  related: { name: string; cover?: string }[]
  about?: string
  /** Wide photo for the header. */
  photo?: string
}

const ARTISTS_FILTER = 'EgWKAQIgAWoKEAkQBRAKEAMQBA=='
const CACHE_TTL = 10 * 60_000
const cache = new Map<string, { at: number; top: ArtistTop }>()

const runsText = (runs?: YtRun[]): string => (runs ?? []).map((r) => r.text ?? '').join('')

const normalize = (s: string): string =>
  s
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9а-яё]+/gi, ' ')
    .trim()

/** "20M plays", "1.05M monthly audience" -> 20000000, 1050000 */
function parseCount(text: string): number | undefined {
  const m = /^([\d.,]+)\s*([KMB])?\s+(?:plays?|views?|monthly)/i.exec(text.trim())
  if (!m) return undefined
  const unit = { K: 1e3, M: 1e6, B: 1e9 }[(m[2] ?? '').toUpperCase()] ?? 1
  const n = Number(m[1].replace(/,/g, ''))
  return Number.isFinite(n) ? Math.round(n * unit) : undefined
}

function collect(node: unknown, key: string, out: any[] = []): any[] {
  if (node && typeof node === 'object') {
    const hit = (node as Record<string, unknown>)[key]
    if (hit) out.push(hit)
    for (const v of Object.values(node)) collect(v, key, out)
  }
  return out
}

const lastThumb = (node: unknown): string | undefined => {
  const thumbs: YtThumb[] = collect(node, 'thumbnails')[0] ?? []
  const url = thumbs[thumbs.length - 1]?.url
  return url?.startsWith('https://') ? url : undefined
}

async function post(path: string, body: Record<string, unknown>, hl = 'en'): Promise<any> {
  const res = await fetch(`https://music.youtube.com/youtubei/v1/${path}?prettyPrint=false`, {
    method: 'POST',
    credentials: 'omit', // Android shares cookies with the sign-in page
    headers: { 'Content-Type': 'application/json', 'User-Agent': UA },
    body: JSON.stringify({
      context: { client: { clientName: 'WEB_REMIX', clientVersion: '1.20241118.01.00', hl, gl: 'US' } },
      ...body
    })
  })
  if (!res.ok) throw new Error(`YouTube Music HTTP ${res.status}`)
  return res.json()
}

const colText = (m: any, i: number): string =>
  runsText(m.flexColumns?.[i]?.musicResponsiveListItemFlexColumnRenderer?.text?.runs).trim()

function toTracks(node: unknown, limit = 100): Track[] {
  const now = Date.now()
  const out = new Map<string, Track>()
  for (const m of collect(node, 'musicResponsiveListItemRenderer')) {
    const videoId =
      m.playlistItemData?.videoId ||
      m.overlay?.musicItemThumbnailOverlayRenderer?.content?.musicPlayButtonRenderer?.playNavigationEndpoint?.watchEndpoint?.videoId
    const title = colText(m, 0)
    if (!videoId || !title || out.has(videoId)) continue
    const parsed = parseMetaRuns(
      m.flexColumns?.[1]?.musicResponsiveListItemFlexColumnRenderer?.text?.runs ?? [],
      m.fixedColumns?.[0]?.musicResponsiveListItemFixedColumnRenderer?.text?.runs ?? []
    )
    const extra: string[] = (m.flexColumns ?? []).slice(2).map((_: unknown, i: number) => colText(m, i + 2))
    out.set(videoId, {
      id: `yt:${videoId}`,
      source: 'youtube',
      title,
      artist: parsed.artist,
      album: extra.find((x) => x && parseCount(x) === undefined && !isNoiseMeta(x)),
      duration: parsed.duration,
      cover: upgradeThumb(m.thumbnail?.musicThumbnailRenderer?.thumbnail?.thumbnails, videoId),
      sourceUrl: `https://www.youtube.com/watch?v=${videoId}`,
      addedAt: now,
      playCount: extra.map(parseCount).find((n) => n !== undefined),
      explicit:
        m.badges?.some((b: any) => b.musicInlineBadgeRenderer?.icon?.iconType === 'MUSIC_EXPLICIT_BADGE') || undefined
    })
    if (out.size >= limit) break
  }
  return [...out.values()]
}

/** The signed-in user's playlists, without the liked songs one. */
export async function listLibraryPlaylists(browse: (body: Record<string, unknown>) => Promise<any>): Promise<{ id: string; name: string; cover?: string }[]> {
  const out = new Map<string, { id: string; name: string; cover?: string }>()
  for (const m of collect(await browse({ browseId: 'FEmusic_liked_playlists' }), 'musicTwoRowItemRenderer')) {
    const id: string = m.navigationEndpoint?.browseEndpoint?.browseId ?? ''
    const name = runsText(m.title?.runs).trim()
    // VLSE is podcasts saved for later
    if (!id.startsWith('VL') || id === 'VLLM' || id === 'VLSE' || !name) continue
    out.set(id, { id, name, cover: upgradeThumb(collect(m.thumbnailRenderer, 'thumbnails')[0]) })
  }
  return [...out.values()]
}

/** Playlist or album by its browse id (VL… / MPRE…). Private ones need `browse` with a sign-in. */
export async function importYouTubePlaylist(
  browseId: string,
  limit: number,
  browse: (body: Record<string, unknown>) => Promise<any> = (body) => post('browse', body)
): Promise<{ name: string; cover?: string; tracks: Track[] }> {
  const page = await browse({ browseId })
  const shelf = collect(page, 'musicPlaylistShelfRenderer')[0] ?? collect(page, 'musicShelfRenderer')[0]
  const rows: any[] = [...(shelf?.contents ?? [])]
  const nextToken = (node: unknown): string | undefined => collect(node, 'continuationCommand')[0]?.token
  let token = nextToken(shelf?.contents)
  while (token && rows.length < limit) {
    const items = collect(await browse({ continuation: token }), 'continuationItems')[0]
    if (!items?.length) break
    rows.push(...items)
    token = nextToken(items)
  }
  let header = collect(page, 'musicResponsiveHeaderRenderer')[0]
  if (!header && browseId.startsWith('VLOLAK')) {
    // Shared album links open as a bare list; the title lives on the album page.
    const albumId = /"browseId":"(MPRE\w+)"/.exec(JSON.stringify(page))?.[1]
    if (albumId) header = collect(await post('browse', { browseId: albumId }).catch(() => null), 'musicResponsiveHeaderRenderer')[0]
  }
  const name = runsText(header?.title?.runs).trim() || 'YouTube Music'
  const cover = upgradeThumb(collect(header?.thumbnail, 'thumbnails')[0])
  const tracks = toTracks(rows, limit)
  // Album rows have no artist of their own; the header does.
  const artist = runsText(header?.straplineTextOne?.runs).trim()
  if (artist) for (const t of tracks) if (t.artist === 'YouTube Music') t.artist = artist
  return { name, cover, tracks }
}

/** Lengths (and artists) that the rows leave out, looked up in one request. */
async function fillMissingDetails(tracks: Track[]): Promise<void> {
  const missing = tracks.filter((t) => t.duration === 0 || t.artist === 'YouTube Music')
  if (!missing.length) return
  const ask = (part: Track[]): Promise<unknown> =>
    part.length ? post('music/get_queue', { videoIds: part.map((t) => t.id.slice(3)) }).catch(() => null) : Promise.resolve(null)
  const data = await Promise.all([ask(missing.slice(0, 50)), ask(missing.slice(50, 100))])
  const found = new Map<string, any>()
  for (const v of collect(data, 'playlistPanelVideoRenderer')) if (!found.has(`yt:${v.videoId}`)) found.set(`yt:${v.videoId}`, v)
  for (const t of missing) {
    const v = found.get(t.id)
    if (!v) continue
    if (t.duration === 0) t.duration = parseDuration(runsText(v.lengthText?.runs))
    if (t.artist === 'YouTube Music') t.artist = parseMetaRuns(v.longBylineText?.runs ?? []).artist
  }
}

/** Returns null when there is no artist with exactly this name, so the caller can fall back. */
export async function getArtistTop(name: string): Promise<ArtistTop | null> {
  const target = normalize(name)
  if (!target) return null
  const hit = cache.get(target)
  if (hit && Date.now() - hit.at < CACHE_TTL) return hit.top

  const search = await post('search', { query: name, params: ARTISTS_FILTER })
  const artistId = collect(search, 'musicResponsiveListItemRenderer').find((m) => normalize(colText(m, 0)) === target)
    ?.navigationEndpoint?.browseEndpoint?.browseId
  if (!artistId) return null

  const [page, ruPage] = await Promise.all([
    post('browse', { browseId: artistId }),
    // Same page in Russian, only for the biography.
    post('browse', { browseId: artistId }, 'ru').catch(() => null)
  ])
  const header = collect(page, 'musicImmersiveHeaderRenderer')[0]
  // The songs shelf is the only plain list on the page; albums and videos are carousels.
  const shelf = collect(page, 'musicShelfRenderer')[0]
  const allSongsId = shelf?.bottomEndpoint?.browseEndpoint?.browseId
  const full = allSongsId ? await post('browse', { browseId: allSongsId }).catch(() => null) : null
  let tracks = toTracks(full)
  if (!tracks.length) tracks = toTracks(shelf)

  const carousel = (title: string): any[] =>
    collect(page, 'musicCarouselShelfRenderer')
      .filter((c) => runsText(collect(c.header, 'title')[0]?.runs) === title)
      .flatMap((c) => c.contents ?? [])
      .flatMap((c: any) => c.musicTwoRowItemRenderer ?? [])

  const videos = carousel('Videos').flatMap((v): Track[] => {
    const videoId = v.navigationEndpoint?.watchEndpoint?.videoId
    const title = runsText(v.title?.runs).trim()
    if (!videoId || !title) return []
    const [artist, views] = runsText(v.subtitle?.runs).split(' • ')
    return [
      {
        id: `yt:${videoId}`,
        source: 'youtube',
        title,
        artist: artist?.trim() || 'YouTube Music',
        duration: 0,
        cover: lastThumb(v.thumbnailRenderer),
        sourceUrl: `https://www.youtube.com/watch?v=${videoId}`,
        addedAt: Date.now(),
        playCount: parseCount(views ?? '')
      }
    ]
  })
  await Promise.all([fillMissingDetails(tracks), fillMissingDetails(videos)])

  const about = [ruPage, page]
    .map((p) => runsText(collect(p, 'musicDescriptionShelfRenderer')[0]?.description?.runs).trim())
    .find(Boolean)
  const top: ArtistTop = {
    tracks,
    videos,
    monthlyListeners: parseCount(runsText(header?.monthlyListenerCount?.runs)),
    related: carousel('Fans might also like')
      .map((a) => ({ name: runsText(a.title?.runs).trim(), cover: lastThumb(a.thumbnailRenderer) }))
      .filter((a) => a.name),
    // Keep the credit, drop the raw (and cut off) links.
    about: about?.replace(/(Источник|From|Source):?\s*Wikipedia\s*\([\s\S]*$/, (_m, w) =>
      w === 'Источник' ? 'Источник: Википедия, CC BY-SA 3.0' : 'Source: Wikipedia, CC BY-SA 3.0'
    ),
    photo: lastThumb(header)?.replace(/=w\d+-h\d+/, '=w1080-h1080')
  }
  if (tracks.length) cache.set(target, { at: Date.now(), top })
  return top
}
