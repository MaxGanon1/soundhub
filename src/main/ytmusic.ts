import crypto from 'crypto'
import fs from 'fs'
import type { ArtistTopTracks, MatchCandidate, RemotePlaylistImport, RemotePlaylistSummary, Track } from '../shared/types'
import { isOtherVersion } from '../shared/songList'
import { toImageProxyUrl } from './protocol'

const UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36'
const CACHE_TTL = 5 * 60 * 1000

interface YtRun {
  text?: string
}

interface YtThumb {
  url?: string
  width?: number
  height?: number
}

interface MusicListItem {
  playlistItemData?: { videoId?: string }
  navigationEndpoint?: { browseEndpoint?: { browseId?: string } }
  badges?: { musicInlineBadgeRenderer?: { icon?: { iconType?: string } } }[]
  overlay?: {
    musicItemThumbnailOverlayRenderer?: {
      content?: {
        musicPlayButtonRenderer?: {
          playNavigationEndpoint?: { watchEndpoint?: { videoId?: string } }
        }
      }
    }
  }
  flexColumns?: { musicResponsiveListItemFlexColumnRenderer?: { text?: { runs?: YtRun[] } } }[]
  fixedColumns?: { musicResponsiveListItemFixedColumnRenderer?: { text?: { runs?: YtRun[] } } }[]
  thumbnail?: { musicThumbnailRenderer?: { thumbnail?: { thumbnails?: YtThumb[] } } }
}

interface MusicCardShelf {
  onTap?: { watchEndpoint?: { videoId?: string } }
  title?: { runs?: YtRun[] }
  subtitle?: { runs?: YtRun[] }
  thumbnail?: { musicThumbnailRenderer?: { thumbnail?: { thumbnails?: YtThumb[] } } }
  contents?: { musicResponsiveListItemRenderer?: MusicListItem }[]
}

interface MusicSearchSection {
  musicCardShelfRenderer?: MusicCardShelf
  musicShelfRenderer?: { contents?: { musicResponsiveListItemRenderer?: MusicListItem }[] }
  itemSectionRenderer?: { contents?: { musicResponsiveListItemRenderer?: MusicListItem }[] }
}

interface PlaylistPanelVideo {
  videoId?: string
  title?: { runs?: YtRun[] }
  longBylineText?: { runs?: YtRun[] }
  shortBylineText?: { runs?: YtRun[] }
  lengthText?: { runs?: YtRun[] }
  thumbnail?: { thumbnails?: YtThumb[] }
}

function parseDuration(text: string): number {
  const m = /^(?:(\d+):)?(\d{1,2}):(\d{2})$/.exec(text.trim())
  if (!m) return 0
  return (m[1] ? Number(m[1]) * 3600 : 0) + Number(m[2]) * 60 + Number(m[3])
}

function upgradeThumb(thumbs?: YtThumb[], videoId?: string): string | undefined {
  const valid = (thumbs ?? []).filter(
    (t): t is YtThumb & { url: string } => typeof t.url === 'string' && t.url.startsWith('https://')
  )
  let url = valid.length ? valid[valid.length - 1].url : undefined
  if (url && (url.includes('googleusercontent.com') || url.includes('ggpht.com'))) {
    url = url.replace(/=w\d+-h\d+[^&]*/, '=w544-h544-l90-rj')
  }
  if (!url && videoId) {
    url = `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`
  }
  return url ? toImageProxyUrl(url) : undefined
}

function isNoiseMeta(part: string): boolean {
  return (
    /^(Song|Video|Podcast|Episode|Album|Single|EP|Песня|Видео|Трек|Альбом|Сингл|Подкаст)$/i.test(part) ||
    /\b(?:views|plays)$/i.test(part) ||
    /просмотр/i.test(part)
  )
}

function cleanArtistSegment(seg: string): string {
  return seg
    .replace(/\s*,\s*/g, ', ')
    .replace(/\s+/g, ' ')
    .trim()
}

function parseMetaRuns(runs: YtRun[], extraDurationRuns: YtRun[] = []): { artist: string; album?: string; duration: number } {
  let duration = 0
  const metaParts: string[] = []
  const fullText = runs.map((r) => r.text ?? '').join('')
  const segments = fullText
    .split(/\s*[•·]\s*/)
    .map((s) => cleanArtistSegment(s))
    .filter(Boolean)

  for (const part of segments) {
    const d = parseDuration(part)
    if (d > 0) {
      duration = d
      continue
    }
    if (!isNoiseMeta(part)) metaParts.push(part)
  }

  if (duration === 0 && extraDurationRuns.length > 0) {
    for (const r of extraDurationRuns) {
      const d = parseDuration(r.text ?? '')
      if (d > 0) {
        duration = d
        break
      }
    }
  }

  return {
    artist: metaParts[0] || 'YouTube Music',
    album: metaParts[1],
    duration
  }
}

/** "20M plays", "1.05M monthly audience" -> 20000000, 1050000 */
function parseCount(text: string): number | undefined {
  const m = /^([\d.,]+)\s*([KMB])?\s+(?:plays?|views?|monthly)/i.exec(text.trim())
  if (!m) return undefined
  const unit = { K: 1e3, M: 1e6, B: 1e9 }[(m[2] ?? '').toUpperCase()] ?? 1
  const n = Number(m[1].replace(/,/g, ''))
  return Number.isFinite(n) ? Math.round(n * unit) : undefined
}

const runsText = (runs?: YtRun[]): string => (runs ?? []).map((r) => r.text ?? '').join('')

/** Lengths (and artists) that search rows leave out, looked up in one request. */
async function fillMissingDetails(tracks: Track[]): Promise<Track[]> {
  const missing = tracks.filter((t) => t.duration === 0 || t.artist === 'YouTube Music').slice(0, 50)
  if (!missing.length) return tracks
  try {
    const res = await fetch('https://music.youtube.com/youtubei/v1/music/get_queue?prettyPrint=false', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'User-Agent': UA },
      signal: AbortSignal.timeout(5000),
      body: JSON.stringify({
        context: { client: { clientName: 'WEB_REMIX', clientVersion: '1.20241118.01.00', hl: 'en', gl: 'US' } },
        videoIds: missing.map((t) => t.id.slice(3))
      })
    })
    if (!res.ok) return tracks
    type Row = { playlistPanelVideoRenderer?: PlaylistPanelVideo }
    const data = (await res.json()) as {
      queueDatas?: {
        content?: Row & { playlistPanelVideoWrapperRenderer?: { primaryRenderer?: Row } }
      }[]
    }
    const found = new Map<string, PlaylistPanelVideo>()
    for (const q of data.queueDatas ?? []) {
      const v =
        q.content?.playlistPanelVideoRenderer ??
        q.content?.playlistPanelVideoWrapperRenderer?.primaryRenderer?.playlistPanelVideoRenderer
      if (v?.videoId) found.set(`yt:${v.videoId}`, v)
    }
    for (const t of missing) {
      const v = found.get(t.id)
      if (!v) continue
      if (t.duration === 0) t.duration = parseDuration(runsText(v.lengthText?.runs))
      if (t.artist === 'YouTube Music') t.artist = parseMetaRuns(v.longBylineText?.runs ?? []).artist
    }
  } catch {
    /* the rows are still usable without a length */
  }
  return tracks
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
  cand: Track
): number {
  const cleanedTarget = cleanTitle(targetTitle)
  const normTargetTitle = normalize(cleanedTarget)
  const normCandTitle = normalize(cand.title)
  const normCandArtist = normalize(cand.artist)
  const candTokens = new Set(tokenize(`${cand.artist} ${cand.title}`))
  const titleTokens = tokenize(cleanedTarget)

  let score = 0
  if (titleTokens.length > 0) {
    const matched = titleTokens.filter((t) => candTokens.has(t)).length
    score += Math.round((matched / titleTokens.length) * 38)
    if (normCandTitle === normTargetTitle || normCandTitle.includes(normTargetTitle)) score += 7
  }
  const primaryArtist = normalize(targetArtist.split(/[,&]/)[0] || targetArtist)
  if (primaryArtist && (normCandArtist.includes(primaryArtist) || normCandTitle.includes(primaryArtist))) {
    score += 25
  }
  if (targetDuration && targetDuration > 0 && cand.duration > 0) {
    const diff = Math.abs(cand.duration - targetDuration)
    if (diff <= 4) score += 30
    else if (diff <= 10) score += 22
    else if (diff <= 20) score += 10
    else if (diff > 45) score -= 25
  }
  if (isOtherVersion(targetTitle, cand.title)) score -= 30
  return Math.max(0, Math.min(100, score))
}

async function fetchMusicSearch(query: string, params?: string): Promise<Track[]> {
  const body: Record<string, unknown> = {
    context: { client: { clientName: 'WEB_REMIX', clientVersion: '1.20241118.01.00', hl: 'en', gl: 'US' } },
    query
  }
  if (params) body.params = params

  const res = await fetch('https://music.youtube.com/youtubei/v1/search?prettyPrint=false', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'User-Agent': UA },
    body: JSON.stringify(body)
  })
  if (!res.ok) throw new Error(`YouTube Music search HTTP ${res.status}`)

  const data = (await res.json()) as {
    contents?: {
      tabbedSearchResultsRenderer?: {
        tabs?: {
          tabRenderer?: {
            content?: {
              sectionListRenderer?: {
                contents?: MusicSearchSection[]
              }
            }
          }
        }[]
      }
    }
  }

  const sections =
    data.contents?.tabbedSearchResultsRenderer?.tabs?.[0]?.tabRenderer?.content?.sectionListRenderer?.contents ?? []
  const now = Date.now()
  const out: Track[] = []
  const seen = new Set<string>()

  const pushTrack = (
    videoId: string | undefined,
    title: string,
    metaRuns: YtRun[],
    thumbs?: YtThumb[],
    durationRuns?: YtRun[],
    fallbackArtist?: string
  ): void => {
    if (!videoId || !title || seen.has(videoId)) return
    seen.add(videoId)
    const { artist, album, duration } = parseMetaRuns(metaRuns, durationRuns)
    out.push({
      id: `yt:${videoId}`,
      source: 'youtube',
      title,
      artist: artist === 'YouTube Music' && fallbackArtist ? fallbackArtist : artist,
      album,
      duration,
      cover: upgradeThumb(thumbs, videoId),
      sourceUrl: `https://www.youtube.com/watch?v=${videoId}`,
      addedAt: now
    })
  }

  const visitListItem = (m?: MusicListItem, fallbackArtist?: string): void => {
    if (!m) return
    const videoId =
      m.playlistItemData?.videoId ||
      m.overlay?.musicItemThumbnailOverlayRenderer?.content?.musicPlayButtonRenderer?.playNavigationEndpoint
        ?.watchEndpoint?.videoId
    const title = (m.flexColumns?.[0]?.musicResponsiveListItemFlexColumnRenderer?.text?.runs ?? [])
      .map((r) => r.text ?? '')
      .join('')
      .trim()
    const metaRuns = m.flexColumns?.[1]?.musicResponsiveListItemFlexColumnRenderer?.text?.runs ?? []
    const durationRuns = m.fixedColumns?.[0]?.musicResponsiveListItemFixedColumnRenderer?.text?.runs ?? []
    const thumbs = m.thumbnail?.musicThumbnailRenderer?.thumbnail?.thumbnails
    pushTrack(videoId, title, metaRuns, thumbs, durationRuns, fallbackArtist)
  }

  for (const s of sections) {
    if (s.musicCardShelfRenderer) {
      const card = s.musicCardShelfRenderer
      const cardVid = card.onTap?.watchEndpoint?.videoId
      const cardTitle = (card.title?.runs ?? [])
        .map((r) => r.text ?? '')
        .join('')
        .trim()
      pushTrack(cardVid, cardTitle, card.subtitle?.runs ?? [], card.thumbnail?.musicThumbnailRenderer?.thumbnail?.thumbnails)
      // Songs listed under an artist card do not repeat the artist's name.
      const cardArtist = /^Artist\b/i.test(runsText(card.subtitle?.runs)) ? cardTitle : undefined
      for (const row of card.contents ?? []) visitListItem(row.musicResponsiveListItemRenderer, cardArtist)
    }
    for (const row of s.musicShelfRenderer?.contents ?? []) visitListItem(row.musicResponsiveListItemRenderer)
    for (const row of s.itemSectionRenderer?.contents ?? []) visitListItem(row.musicResponsiveListItemRenderer)
  }

  return out
}

const searchCache = new Map<string, { at: number; tracks: Track[] }>()

export async function searchYouTubeMusic(query: string, limit = 20): Promise<Track[]> {
  const q = query.trim()
  if (!q) return []
  const capped = Math.min(Math.max(limit, 1), 30)
  const key = `${capped}:${q.toLowerCase()}`
  const hit = searchCache.get(key)
  if (hit && Date.now() - hit.at < CACHE_TTL) return hit.tracks

  const [unfilteredRes, songsRes] = await Promise.allSettled([
    fetchMusicSearch(q),
    fetchMusicSearch(q, 'EgWKAQIIAWoKEAkQBRAKEAMQBA%3D%3D') // Songs filter
  ])

  const unfiltered = unfilteredRes.status === 'fulfilled' ? unfilteredRes.value : []
  const songs = songsRes.status === 'fulfilled' ? songsRes.value : []

  if (!unfiltered.length && !songs.length) {
    if (unfilteredRes.status === 'rejected') throw unfilteredRes.reason
    if (songsRes.status === 'rejected') throw songsRes.reason
    return []
  }

  const byId = new Map<string, Track>()
  const out: Track[] = []

  const add = (tr: Track): void => {
    const existing = byId.get(tr.id)
    if (existing) {
      if (existing.duration === 0 && tr.duration > 0) existing.duration = tr.duration
      if (!existing.album && tr.album) existing.album = tr.album
      return
    }
    const copy = { ...tr }
    byId.set(copy.id, copy)
    out.push(copy)
  }

  // Keep top unfiltered hit first (captures remixes/speed-up/covers immediately),
  // then interleave songs (reliable durations) and remaining unfiltered results.
  if (unfiltered[0]) add(unfiltered[0])
  const restUnfiltered = unfiltered.slice(1)
  const maxLen = Math.max(songs.length, restUnfiltered.length)
  for (let i = 0; i < maxLen; i++) {
    if (songs[i]) add(songs[i])
    if (restUnfiltered[i]) add(restUnfiltered[i])
  }

  const result = await fillMissingDetails(out.slice(0, capped))
  searchCache.set(key, { at: Date.now(), tracks: result })
  return result
}

export async function getYouTubeMusicRadio(videoId: string, limit = 20, playlistId?: string): Promise<Track[]> {
  const id = videoId.trim()
  if (!id) return []
  const capped = Math.min(Math.max(limit, 1), 30)

  const res = await fetch('https://music.youtube.com/youtubei/v1/next?prettyPrint=false', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'User-Agent': UA },
    body: JSON.stringify({
      context: { client: { clientName: 'WEB_REMIX', clientVersion: '1.20241118.01.00', hl: 'en', gl: 'US' } },
      ...(playlistId ? {} : { videoId: id }), // with it the song itself comes first, whatever its mood
      playlistId: playlistId ?? `RDAMVM${id}`,
      isAudioOnly: true
    })
  })
  if (!res.ok) throw new Error(`YouTube Music radio HTTP ${res.status}`)

  const data = (await res.json()) as {
    contents?: {
      singleColumnMusicWatchNextResultsRenderer?: {
        tabbedRenderer?: {
          watchNextTabbedResultsRenderer?: {
            tabs?: {
              tabRenderer?: {
                content?: {
                  musicQueueRenderer?: {
                    content?: {
                      playlistPanelRenderer?: {
                        contents?: { playlistPanelVideoRenderer?: PlaylistPanelVideo }[]
                      }
                    }
                  }
                }
              }
            }[]
          }
        }
      }
    }
  }

  const items =
    data.contents?.singleColumnMusicWatchNextResultsRenderer?.tabbedRenderer?.watchNextTabbedResultsRenderer?.tabs?.[0]
      ?.tabRenderer?.content?.musicQueueRenderer?.content?.playlistPanelRenderer?.contents ?? []

  const now = Date.now()
  const seen = new Set<string>(playlistId ? [] : [id])
  const out: Track[] = []

  for (const row of items) {
    const m = row.playlistPanelVideoRenderer
    if (!m?.videoId || seen.has(m.videoId)) continue
    seen.add(m.videoId)
    const title = (m.title?.runs ?? [])
      .map((r) => r.text ?? '')
      .join('')
      .trim()
    if (!title) continue
    const artistRuns = m.longBylineText?.runs ?? m.shortBylineText?.runs ?? []
    const artist =
      artistRuns
        .map((r) => r.text ?? '')
        .join('')
        .split(/\s*[•·]\s*/)
        .map((s) => cleanArtistSegment(s))
        .find((t) => t && !isNoiseMeta(t)) || 'YouTube Music'
    const durText = (m.lengthText?.runs ?? []).map((r) => r.text ?? '').join('')
    out.push({
      id: `yt:${m.videoId}`,
      source: 'youtube',
      title,
      artist,
      duration: parseDuration(durText),
      cover: upgradeThumb(m.thumbnail?.thumbnails, m.videoId),
      sourceUrl: `https://www.youtube.com/watch?v=${m.videoId}`,
      addedAt: now
    })
    if (out.length >= capped) break
  }

  return out
}

export async function findYouTubeMusicMatches(
  title: string,
  artist: string,
  targetDuration?: number,
  limit = 6
): Promise<MatchCandidate[]> {
  const primaryArtist = artist.split(/[,&]/)[0]?.trim() || artist.trim()
  const q = `${primaryArtist} ${cleanTitle(title)}`.trim()
  const tracks = await searchYouTubeMusic(q, 10)
  const scored: MatchCandidate[] = tracks
    .filter((t) => t.sourceUrl)
    .map((t) => ({
      id: t.id,
      source: 'youtube',
      title: t.title,
      artist: t.artist,
      duration: t.duration,
      cover: t.cover,
      sourceUrl: t.sourceUrl as string,
      score: scoreTrack(title, artist, targetDuration, t)
    }))
  scored.sort(
    (a, b) =>
      b.score - a.score ||
      Math.abs((a.duration || 0) - (targetDuration || 0)) - Math.abs((b.duration || 0) - (targetDuration || 0))
  )
  return scored.slice(0, limit)
}

function buildYtAuthHeaders(cookiesFilePath?: string): Record<string, string> | null {
  if (!cookiesFilePath || !fs.existsSync(cookiesFilePath)) return null
  try {
    const lines = fs
      .readFileSync(cookiesFilePath, 'utf8')
      .split(/\r?\n/)
      .filter((l) => l && !l.startsWith('#'))
    const map = new Map<string, string>()
    for (const l of lines) {
      const p = l.split('\t')
      if (p.length >= 7 && /youtube\.com$/i.test(p[0])) map.set(p[5], p[6])
    }
    const sapisid = map.get('SAPISID') || map.get('__Secure-3PAPISID') || map.get('__Secure-1PAPISID')
    if (!sapisid) return null
    const origin = 'https://music.youtube.com'
    const ts = Math.floor(Date.now() / 1000)
    const hash = crypto.createHash('sha1').update(`${ts} ${sapisid} ${origin}`).digest('hex')
    const cookieHeader = [...map.entries()].map(([k, v]) => `${k}=${v}`).join('; ')
    return {
      Origin: origin,
      Referer: `${origin}/`,
      Authorization: `SAPISIDHASH ${ts}_${hash}`,
      'X-Origin': origin,
      Cookie: cookieHeader
    }
  } catch {
    return null
  }
}

async function ytBrowse(payload: Record<string, unknown>, authHeaders?: Record<string, string> | null): Promise<any> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    'User-Agent': UA,
    ...(authHeaders ?? {})
  }
  const res = await fetch('https://music.youtube.com/youtubei/v1/browse?prettyPrint=false', {
    method: 'POST',
    headers,
    body: JSON.stringify({
      context: { client: { clientName: 'WEB_REMIX', clientVersion: '1.20241118.01.00', hl: 'en', gl: 'US' } },
      ...payload
    })
  })
  if (!res.ok) throw new Error(`YouTube Music browse HTTP ${res.status}`)
  return res.json()
}

const ARTISTS_FILTER = 'EgWKAQIgAWoKEAkQBRAKEAMQBA=='
const artistTopCache = new Map<string, { at: number; top: ArtistTopTracks }>()

function collect<T>(node: unknown, key: string, out: T[] = []): T[] {
  if (node && typeof node === 'object') {
    const hit = (node as Record<string, unknown>)[key]
    if (hit) out.push(hit as T)
    for (const v of Object.values(node)) collect(v, key, out)
  }
  return out
}

interface TwoRowItem {
  title?: { runs?: YtRun[] }
  subtitle?: { runs?: YtRun[] }
  thumbnailRenderer?: unknown
  navigationEndpoint?: { watchEndpoint?: { videoId?: string }; browseEndpoint?: { browseId?: string } }
}

const lastThumb = (node: unknown): string | undefined => {
  const url = collect<YtThumb[]>(node, 'thumbnails')[0]?.at(-1)?.url
  return url?.startsWith('https://') ? url : undefined
}

/** Clips, similar artists, photo and biography from the same artist page. */
function parseArtistExtras(page: unknown, ruPage: unknown, now: number): Omit<ArtistTopTracks, 'tracks'> {
  const items = (title: string): TwoRowItem[] =>
    collect<{ header?: unknown; contents?: { musicTwoRowItemRenderer?: TwoRowItem }[] }>(page, 'musicCarouselShelfRenderer')
      .filter((c) => runsText(collect<{ runs?: YtRun[] }>(c.header, 'title')[0]?.runs) === title)
      .flatMap((c) => c.contents ?? [])
      .flatMap((c) => c.musicTwoRowItemRenderer ?? [])

  const videos = items('Videos').flatMap((v): Track[] => {
    const videoId = v.navigationEndpoint?.watchEndpoint?.videoId
    const title = runsText(v.title?.runs).trim()
    if (!videoId || !title) return []
    const [artist, views] = runsText(v.subtitle?.runs).split(' • ')
    const cover = lastThumb(v.thumbnailRenderer)
    return [
      {
        id: `yt:${videoId}`,
        source: 'youtube',
        title,
        artist: artist?.trim() || 'YouTube Music',
        duration: 0,
        cover: cover && toImageProxyUrl(cover),
        sourceUrl: `https://www.youtube.com/watch?v=${videoId}`,
        addedAt: now,
        playCount: parseCount(views ?? '')
      }
    ]
  })
  const related = items('Fans might also like').flatMap((a) => {
    const name = runsText(a.title?.runs).trim()
    const cover = lastThumb(a.thumbnailRenderer)
    return name ? [{ name, cover: cover && toImageProxyUrl(cover) }] : []
  })
  const about = [ruPage, page]
    .map((p) => runsText(collect<{ description?: { runs?: YtRun[] } }>(p, 'musicDescriptionShelfRenderer')[0]?.description?.runs).trim())
    .find(Boolean)
  const photo = lastThumb(collect(page, 'musicImmersiveHeaderRenderer')[0])
  return {
    videos,
    related,
    // Keep the credit, drop the raw (and cut off) links.
    about: about?.replace(/(Источник|From|Source):?\s*Wikipedia\s*\([\s\S]*$/, (_m, w) =>
      w === 'Источник' ? 'Источник: Википедия, CC BY-SA 3.0' : 'Source: Wikipedia, CC BY-SA 3.0'
    ),
    photo: photo && toImageProxyUrl(photo.replace(/=w\d+-h\d+/, '=w1440-h600'))
  }
}

/**
 * The artist's most played songs with play counts. Returns an empty list when
 * no artist with exactly this name exists, so the caller can fall back to search.
 */
export async function getYouTubeMusicArtistTop(name: string): Promise<ArtistTopTracks> {
  const target = normalize(name)
  if (!target) return { tracks: [] }
  const hit = artistTopCache.get(target)
  if (hit && Date.now() - hit.at < CACHE_TTL) return hit.top

  const res = await fetch('https://music.youtube.com/youtubei/v1/search?prettyPrint=false', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'User-Agent': UA },
    body: JSON.stringify({
      context: { client: { clientName: 'WEB_REMIX', clientVersion: '1.20241118.01.00', hl: 'en', gl: 'US' } },
      query: name,
      params: ARTISTS_FILTER
    })
  })
  if (!res.ok) throw new Error(`YouTube Music artist search HTTP ${res.status}`)
  const artistId = collect<MusicListItem>(await res.json(), 'musicResponsiveListItemRenderer').find(
    (m) => normalize(runsText(m.flexColumns?.[0]?.musicResponsiveListItemFlexColumnRenderer?.text?.runs)) === target
  )?.navigationEndpoint?.browseEndpoint?.browseId
  if (!artistId) return { tracks: [] }

  const [page, ruPage] = await Promise.all([
    ytBrowse({ browseId: artistId }),
    // Same page in Russian, only for the biography.
    ytBrowse({
      browseId: artistId,
      context: { client: { clientName: 'WEB_REMIX', clientVersion: '1.20241118.01.00', hl: 'ru', gl: 'US' } }
    }).catch(() => null)
  ])
  const header = collect<{ monthlyListenerCount?: { runs?: YtRun[] } }>(page, 'musicImmersiveHeaderRenderer')[0]
  // The songs shelf is the only plain list on the page; albums and videos are carousels.
  const shelf = collect<{ bottomEndpoint?: { browseEndpoint?: { browseId?: string } } }>(page, 'musicShelfRenderer')[0]
  const allSongsId = shelf?.bottomEndpoint?.browseEndpoint?.browseId
  const full = allSongsId ? await ytBrowse({ browseId: allSongsId }).catch(() => null) : null

  const now = Date.now()
  const toTracks = (node: unknown): Track[] => {
    const seen = new Set<string>()
    const out: Track[] = []
    for (const m of collect<MusicListItem>(node, 'musicResponsiveListItemRenderer')) {
      const base = parseYtPlaylistRow(m, now)
      if (!base || seen.has(base.id)) continue
      seen.add(base.id)
      const extra = (m.flexColumns ?? [])
        .slice(2)
        .map((c) => runsText(c.musicResponsiveListItemFlexColumnRenderer?.text?.runs).trim())
      const plays = extra.map(parseCount).find((n) => n !== undefined)
      out.push({
        ...base,
        album: extra.find((x) => x && parseCount(x) === undefined && !isNoiseMeta(x)),
        playCount: plays,
        explicit: m.badges?.some((b) => b.musicInlineBadgeRenderer?.icon?.iconType === 'MUSIC_EXPLICIT_BADGE') || undefined
      })
      if (out.length >= 50) break
    }
    return out
  }
  let tracks = toTracks(full)
  if (!tracks.length) tracks = toTracks(shelf)
  const extras = parseArtistExtras(page, ruPage, now)
  await Promise.all([fillMissingDetails(tracks), fillMissingDetails(extras.videos ?? [])])
  const top = {
    ...extras,
    tracks,
    monthlyListeners: parseCount(runsText(header?.monthlyListenerCount?.runs))
  }
  if (tracks.length) artistTopCache.set(target, { at: Date.now(), top })
  return top
}

function normalizeYtPlaylistBrowseId(idOrUrl: string): { browseId: string; listId: string } {
  const raw = idOrUrl.trim()
  let listId = raw
  if (/^https?:\/\//i.test(raw)) {
    try {
      const u = new URL(raw)
      const q = u.searchParams.get('list')
      if (q) listId = q
    } catch {
      /* keep raw */
    }
  }
  if (listId === 'LM' || listId === 'VLLM') {
    return { browseId: 'VLLM', listId: 'LM' }
  }
  if (listId.startsWith('VL')) {
    return { browseId: listId, listId: listId.slice(2) }
  }
  return { browseId: `VL${listId}`, listId }
}

function parseYtPlaylistRow(m: MusicListItem | undefined, now: number): Track | null {
  if (!m) return null
  const videoId =
    m.playlistItemData?.videoId ||
    m.overlay?.musicItemThumbnailOverlayRenderer?.content?.musicPlayButtonRenderer?.playNavigationEndpoint
      ?.watchEndpoint?.videoId
  if (!videoId) return null

  const title = (m.flexColumns?.[0]?.musicResponsiveListItemFlexColumnRenderer?.text?.runs ?? [])
    .map((r) => r.text ?? '')
    .join('')
    .trim()
  if (!title) return null

  const col1Runs = m.flexColumns?.[1]?.musicResponsiveListItemFlexColumnRenderer?.text?.runs ?? []
  const col2Runs = m.flexColumns?.[2]?.musicResponsiveListItemFlexColumnRenderer?.text?.runs ?? []
  const durationRuns = m.fixedColumns?.[0]?.musicResponsiveListItemFixedColumnRenderer?.text?.runs ?? []

  const parsed = parseMetaRuns(col1Runs, durationRuns)
  const col2Text = col2Runs
    .map((r) => (r.text ?? '').trim())
    .filter((t) => t && t !== '•' && t !== '·' && !isNoiseMeta(t))
    .join(' ')
    .trim()

  const thumbs = m.thumbnail?.musicThumbnailRenderer?.thumbnail?.thumbnails
  return {
    id: `yt:${videoId}`,
    source: 'youtube',
    title,
    artist: parsed.artist,
    album: col2Text || parsed.album,
    duration: parsed.duration,
    cover: upgradeThumb(thumbs, videoId),
    sourceUrl: `https://www.youtube.com/watch?v=${videoId}`,
    addedAt: now
  }
}

export async function listYouTubeMusicPlaylists(cookiesFilePath?: string): Promise<RemotePlaylistSummary[]> {
  const auth = buildYtAuthHeaders(cookiesFilePath)
  if (!auth) throw new Error('Sign in to YouTube Music first')

  const data = await ytBrowse({ browseId: 'FEmusic_liked_playlists' }, auth)
  const sections =
    data?.contents?.singleColumnBrowseResultsRenderer?.tabs?.[0]?.tabRenderer?.content?.sectionListRenderer
      ?.contents ?? []

  const out: RemotePlaylistSummary[] = []
  const seen = new Set<string>()

  for (const s of sections) {
    const gridItems = s?.gridRenderer?.items ?? []
    for (const item of gridItems) {
      const m = item?.musicTwoRowItemRenderer
      const browseId: string | undefined = m?.navigationEndpoint?.browseEndpoint?.browseId
      if (!browseId || seen.has(browseId)) continue
      seen.add(browseId)
      const name = (m?.title?.runs ?? [])
        .map((r: YtRun) => r.text ?? '')
        .join('')
        .trim()
      if (!name) continue
      const subtitle = (m?.subtitle?.runs ?? [])
        .map((r: YtRun) => r.text ?? '')
        .join('')
        .trim()
      const countMatch = /(\d[\d,\s]*)\s*(?:track|song|video)/i.exec(subtitle)
      const trackCount = countMatch ? Number(countMatch[1].replace(/[,\s]/g, '')) || undefined : undefined
      const thumbs = m?.thumbnailRenderer?.musicThumbnailRenderer?.thumbnail?.thumbnails
      const listId = browseId === 'VLLM' ? 'LM' : browseId.replace(/^VL/, '')
      out.push({
        id: browseId,
        source: 'youtube',
        name,
        subtitle: subtitle || undefined,
        trackCount,
        cover: upgradeThumb(thumbs),
        sourceUrl: `https://music.youtube.com/playlist?list=${listId}`,
        isLiked: browseId === 'VLLM'
      })
    }
  }

  return out
}

export async function importYouTubeMusicPlaylist(
  idOrUrl: string,
  cookiesFilePath?: string,
  maxTracks = 1000
): Promise<RemotePlaylistImport> {
  const auth = buildYtAuthHeaders(cookiesFilePath)
  const { browseId, listId } = normalizeYtPlaylistBrowseId(idOrUrl)
  const data = await ytBrowse({ browseId }, auth)

  const twoCol = data?.contents?.twoColumnBrowseResultsRenderer
  const singleCol = data?.contents?.singleColumnBrowseResultsRenderer

  const headerObj =
    twoCol?.tabs?.[0]?.tabRenderer?.content?.sectionListRenderer?.contents?.[0]?.musicResponsiveHeaderRenderer ??
    data?.header?.musicDetailHeaderRenderer ??
    data?.header?.musicEditablePlaylistDetailHeaderRenderer?.header?.musicDetailHeaderRenderer

  const name =
    (headerObj?.title?.runs ?? [])
      .map((r: YtRun) => r.text ?? '')
      .join('')
      .trim() || (browseId === 'VLLM' ? 'YouTube Music Liked' : 'YouTube Music Playlist')

  const headerThumbs =
    headerObj?.thumbnail?.musicThumbnailRenderer?.thumbnail?.thumbnails ??
    headerObj?.thumbnail?.croppedSquareThumbnailRenderer?.thumbnail?.thumbnails
  const cover = upgradeThumb(headerThumbs)

  const secContents = twoCol
    ? (twoCol?.secondaryContents?.sectionListRenderer?.contents ?? [])
    : (singleCol?.tabs?.[0]?.tabRenderer?.content?.sectionListRenderer?.contents ?? [])
  const shelf =
    secContents.find((c: any) => c?.musicPlaylistShelfRenderer || c?.musicShelfRenderer) ?? secContents[0]
  const shelfObj = shelf?.musicPlaylistShelfRenderer ?? shelf?.musicShelfRenderer
  const initialRows: any[] = shelfObj?.contents ?? []

  const now = Date.now()
  const tracks: Track[] = []
  const seen = new Set<string>()

  const pushRows = (rows: any[]): string | null => {
    let nextToken: string | null = null
    for (const row of rows) {
      if (row?.continuationItemRenderer) {
        const tok = row.continuationItemRenderer?.continuationEndpoint?.continuationCommand?.token
        if (typeof tok === 'string' && tok) nextToken = tok
        continue
      }
      const tr = parseYtPlaylistRow(row?.musicResponsiveListItemRenderer, now)
      if (!tr || seen.has(tr.id)) continue
      seen.add(tr.id)
      tracks.push(tr)
      if (tracks.length >= maxTracks) return null
    }
    return nextToken
  }

  let contToken = pushRows(initialRows)
  let pages = 0
  while (contToken && tracks.length < maxTracks && pages < 10) {
    pages++
    const nextData = await ytBrowse({ continuation: contToken }, auth)
    const contItems = nextData?.onResponseReceivedActions?.[0]?.appendContinuationItemsAction?.continuationItems ?? []
    if (!contItems.length) break
    contToken = pushRows(contItems)
  }

  return {
    id: browseId,
    source: 'youtube',
    name,
    cover: cover ?? tracks[0]?.cover,
    sourceUrl: `https://music.youtube.com/playlist?list=${listId}`,
    tracks
  }
}

export async function importYouTubeMusicLiked(cookiesFilePath?: string, maxTracks = 1000): Promise<Track[]> {
  const auth = buildYtAuthHeaders(cookiesFilePath)
  if (!auth) throw new Error('Sign in to YouTube Music first')
  const res = await importYouTubeMusicPlaylist('VLLM', cookiesFilePath, maxTracks)
  return res.tracks
}

const releaseDateCache = new Map<string, string | null>()
const CLICKBAIT_RE = /bass\s*boosted|1\s*hour|10\s*hours|reaction|type\s*beat|karaoke/i

function getCutoffDateStr(maxAgeDays = 14): string {
  return new Date(Date.now() - maxAgeDays * 86_400_000).toISOString().slice(0, 10)
}

export function isFreshReleaseDate(iso?: string, maxAgeDays = 14): boolean {
  if (!iso || !/^\d{4}-\d{2}-\d{2}$/.test(iso)) return false
  const cutoff = getCutoffDateStr(maxAgeDays)
  const maxFuture = new Date(Date.now() + 2 * 86_400_000).toISOString().slice(0, 10)
  return iso >= cutoff && iso <= maxFuture
}

function parseYtDateText(raw: string): string | undefined {
  const cleaned = raw
    .replace(/^(?:Premiered|Streamed live on|Published on|Started streaming on)\s+/i, '')
    .trim()
  if (!cleaned) return undefined
  if (/(?:\d+\s*(?:minute|hour)s?\s*ago|just now|today)/i.test(cleaned)) {
    return new Date().toISOString().slice(0, 10)
  }
  const daysMatch = /(\d+)\s*days?\s*ago/i.exec(cleaned)
  if (daysMatch) {
    const n = Number(daysMatch[1])
    if (Number.isFinite(n)) return new Date(Date.now() - n * 86_400_000).toISOString().slice(0, 10)
  }
  const ms = Date.parse(`${cleaned} UTC`)
  if (Number.isFinite(ms)) return new Date(ms).toISOString().slice(0, 10)
  return undefined
}

export async function getYouTubeVideoReleaseDate(videoId: string): Promise<string | undefined> {
  const id = videoId.trim()
  if (!id) return undefined
  if (releaseDateCache.has(id)) return releaseDateCache.get(id) ?? undefined

  try {
    const res = await fetch('https://www.youtube.com/youtubei/v1/next?prettyPrint=false', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'User-Agent': UA },
      body: JSON.stringify({
        context: { client: { clientName: 'WEB', clientVersion: '2.20241118.01.00', hl: 'en', gl: 'US' } },
        videoId: id
      })
    })
    if (!res.ok) {
      releaseDateCache.set(id, null)
      return undefined
    }
    const text = JSON.stringify(await res.json())
    const relMatch = /Released on:\s*(\d{4}-\d{2}-\d{2})/.exec(text)
    if (relMatch?.[1]) {
      releaseDateCache.set(id, relMatch[1])
      return relMatch[1]
    }
    const dateMatch = /"dateText":\{"simpleText":"([^"]+)"\}/.exec(text)
    const parsed = dateMatch?.[1] ? parseYtDateText(dateMatch[1]) : undefined
    releaseDateCache.set(id, parsed ?? null)
    return parsed
  } catch {
    releaseDateCache.set(id, null)
    return undefined
  }
}

export async function getYouTubeMusicNewReleases(
  cookiesFilePath?: string,
  limit = 20,
  maxAgeDays = 14
): Promise<Track[]> {
  const capped = Math.min(Math.max(limit, 1), 30)
  const auth = buildYtAuthHeaders(cookiesFilePath)
  const now = Date.now()

  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    'User-Agent': UA,
    ...(auth ?? {})
  }

  let data: any
  try {
    const res = await fetch('https://music.youtube.com/youtubei/v1/browse?prettyPrint=false', {
      method: 'POST',
      headers,
      body: JSON.stringify({
        context: { client: { clientName: 'WEB_REMIX', clientVersion: '1.20241118.01.00', hl: 'ru', gl: 'RU' } },
        browseId: 'FEmusic_new_releases'
      })
    })
    if (!res.ok) return []
    data = await res.json()
  } catch {
    return []
  }

  const sections =
    data?.contents?.singleColumnBrowseResultsRenderer?.tabs?.[0]?.tabRenderer?.content?.sectionListRenderer
      ?.contents ?? []

  interface AlbumCard {
    browseId: string
    albumTitle: string
    cardArtist: string
    cover?: string
  }
  interface VideoCard {
    videoId: string
    title: string
    artist: string
    cover?: string
  }

  const albumCards: AlbumCard[] = []
  const videoCards: VideoCard[] = []
  const seenAlb = new Set<string>()
  const seenVid = new Set<string>()

  const isTypeMeta = (s: string): boolean => /^(Альбом|Сингл|EP|Album|Single)$/i.test(s)

  for (const s of sections) {
    const items = s?.musicCarouselShelfRenderer?.contents ?? []
    for (const item of items) {
      const m = item?.musicTwoRowItemRenderer
      if (!m) continue
      const title = (m?.title?.runs ?? [])
        .map((r: YtRun) => r.text ?? '')
        .join('')
        .trim()
      if (!title) continue
      const subRuns = (m?.subtitle?.runs ?? []) as YtRun[]
      const thumbs = m?.thumbnailRenderer?.musicThumbnailRenderer?.thumbnail?.thumbnails as YtThumb[] | undefined

      const browseId: string | undefined = m?.navigationEndpoint?.browseEndpoint?.browseId
      if (browseId && browseId.startsWith('MPREb_') && !seenAlb.has(browseId) && albumCards.length < 12) {
        seenAlb.add(browseId)
        const cardArtist =
          subRuns
            .map((r) => r.text ?? '')
            .join('')
            .split(/\s*[•·]\s*/)
            .map((s) => cleanArtistSegment(s))
            .find((t) => t && !isTypeMeta(t)) || 'YouTube Music'
        albumCards.push({
          browseId,
          albumTitle: title,
          cardArtist,
          cover: upgradeThumb(thumbs)
        })
        continue
      }

      // Video shelf is ONLY included when authenticated (unauthenticated contains generic clickbait spam)
      const videoId: string | undefined = m?.navigationEndpoint?.watchEndpoint?.videoId
      if (auth && videoId && !seenVid.has(videoId) && videoCards.length < 12 && !CLICKBAIT_RE.test(title)) {
        seenVid.add(videoId)
        const artist =
          subRuns
            .map((r) => r.text ?? '')
            .join('')
            .split(/\s*[•·]\s*/)
            .map((s) => cleanArtistSegment(s))
            .find((t) => t && !/просмотр|views|plays|альбом|сингл|album|single|видео|video/i.test(t)) ||
          'YouTube Music'
        videoCards.push({
          videoId,
          title,
          artist,
          cover: upgradeThumb(thumbs, videoId)
        })
      }
    }
  }

  const albumTracksPromise = Promise.all(
    albumCards.map(async (card): Promise<Track[]> => {
      try {
        const albData = await ytBrowse({ browseId: card.browseId }, auth)
        const twoColRows: any[] =
          albData?.contents?.twoColumnBrowseResultsRenderer?.secondaryContents?.sectionListRenderer?.contents?.[0]
            ?.musicShelfRenderer?.contents ?? []
        const singleColRows: any[] =
          albData?.contents?.singleColumnBrowseResultsRenderer?.tabs?.[0]?.tabRenderer?.content?.sectionListRenderer
            ?.contents?.[0]?.musicShelfRenderer?.contents ?? []
        const rows = twoColRows.length > 0 ? twoColRows : singleColRows

        const validTracks: Track[] = []
        for (const row of rows) {
          const parsed = parseYtPlaylistRow(row?.musicResponsiveListItemRenderer, now)
          if (!parsed || CLICKBAIT_RE.test(parsed.title)) continue
          const artist =
            !parsed.artist || parsed.artist === 'YouTube Music' ? card.cardArtist : parsed.artist
          validTracks.push({
            ...parsed,
            artist,
            album: card.albumTitle,
            cover: card.cover ?? parsed.cover
          })
        }
        if (!validTracks.length) return []

        const leadVid = validTracks[0].id.startsWith('yt:') ? validTracks[0].id.slice(3) : ''
        const releaseDate = leadVid ? await getYouTubeVideoReleaseDate(leadVid) : undefined
        if (!isFreshReleaseDate(releaseDate, maxAgeDays)) return []

        const take = validTracks.length >= 4 ? 2 : 1
        const year = Number(releaseDate!.slice(0, 4))
        return validTracks.slice(0, take).map((tr) => ({
          ...tr,
          releaseDate,
          year: Number.isFinite(year) ? year : undefined
        }))
      } catch {
        return []
      }
    })
  )

  const videoTracksPromise = Promise.all(
    videoCards.map(async (card): Promise<Track | null> => {
      const releaseDate = await getYouTubeVideoReleaseDate(card.videoId)
      if (!isFreshReleaseDate(releaseDate, maxAgeDays)) return null
      const year = Number(releaseDate!.slice(0, 4))
      return {
        id: `yt:${card.videoId}`,
        source: 'youtube',
        title: card.title,
        artist: card.artist,
        duration: 0,
        cover: card.cover,
        sourceUrl: `https://www.youtube.com/watch?v=${card.videoId}`,
        releaseDate,
        year: Number.isFinite(year) ? year : undefined,
        addedAt: now
      }
    })
  )

  const [albumGroups, videoResults] = await Promise.all([albumTracksPromise, videoTracksPromise])

  const out: Track[] = []
  const seen = new Set<string>()
  const push = (tr: Track): void => {
    if (!tr.id || seen.has(tr.id)) return
    seen.add(tr.id)
    out.push(tr)
  }

  for (const grp of albumGroups) {
    for (const tr of grp) push(tr)
  }
  for (const tr of videoResults) {
    if (tr) push(tr)
  }

  out.sort((a, b) => (b.releaseDate ?? '').localeCompare(a.releaseDate ?? ''))
  return fillMissingDetails(out.slice(0, capped))
}
