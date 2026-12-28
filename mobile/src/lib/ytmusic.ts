import { isOtherVersion, lookupSong } from './songList'
import type { MatchCandidate, ResolvedStream, Track } from '../types'
import { findSoundCloudMatches, resolveSoundCloudStream } from './soundcloud'

export const UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36'
const IOS_YT_UA = 'com.google.ios.youtube/20.10.4 (iPhone16,2; U; CPU iOS 18_3_2 like Mac OS X;)'
const AVR_YT_UA = 'com.google.android.apps.youtube.vr.oculus/1.60.19 (Linux; U; Android 12L; eureka-user Build/SQ3A.220605.009.A1) gzip'

const YT_CLIENTS = [
  {
    ua: IOS_YT_UA,
    client: {
      clientName: 'IOS',
      clientVersion: '20.10.4',
      deviceMake: 'Apple',
      deviceModel: 'iPhone16,2',
      osName: 'iPhone',
      osVersion: '18.3.2.22D82',
      hl: 'en',
      gl: 'US'
    }
  },
  {
    ua: AVR_YT_UA,
    client: {
      clientName: 'ANDROID_VR',
      clientVersion: '1.60.19',
      deviceMake: 'Oculus',
      deviceModel: 'Quest 3',
      androidSdkVersion: 32,
      osName: 'Android',
      osVersion: '12L',
      hl: 'en',
      gl: 'US'
    }
  }
] as const

export interface YtRun {
  text?: string
}
export interface YtThumb {
  url?: string
}

export function parseDuration(text: string): number {
  const m = /^(?:(\d+):)?(\d{1,2}):(\d{2})$/.exec(text.trim())
  if (!m) return 0
  return (m[1] ? Number(m[1]) * 3600 : 0) + Number(m[2]) * 60 + Number(m[3])
}

export function upgradeThumb(thumbs?: YtThumb[], videoId?: string): string | undefined {
  const valid = (thumbs ?? []).filter((t): t is { url: string } => typeof t.url === 'string' && t.url.startsWith('https://'))
  let url = valid.length ? valid[valid.length - 1].url : undefined
  if (url && (url.includes('googleusercontent.com') || url.includes('ggpht.com'))) {
    url = url.replace(/=w\d+-h\d+[^&]*/, '=w544-h544-l90-rj')
  }
  if (!url && videoId) url = `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`
  return url
}

export function isNoiseMeta(part: string): boolean {
  return (
    /^(Song|Video|Podcast|Episode|Album|Single|EP|Композиция|Клип|Песня|Видео|Трек|Альбом|Сингл|Подкаст)$/i.test(part) ||
    /\b(?:views|plays)$/i.test(part) ||
    /просмотр/i.test(part)
  )
}

function cleanArtistSegment(seg: string): string {
  return seg.replace(/\s*,\s*/g, ', ').replace(/\s+/g, ' ').trim()
}

export function parseMetaRuns(runs: YtRun[], extraDurationRuns: YtRun[] = []): { artist: string; album?: string; duration: number } {
  let duration = 0
  const metaParts: string[] = []
  const segments = runs
    .map((r) => r.text ?? '')
    .join('')
    .split(/\s*[•·]\s*/)
    .map(cleanArtistSegment)
    .filter(Boolean)

  for (const part of segments) {
    const d = parseDuration(part)
    if (d > 0) {
      duration = d
      continue
    }
    if (!isNoiseMeta(part)) metaParts.push(part)
  }
  if (duration === 0) {
    for (const r of extraDurationRuns) {
      const d = parseDuration(r.text ?? '')
      if (d > 0) {
        duration = d
        break
      }
    }
  }
  return { artist: metaParts[0] || 'YouTube Music', album: metaParts[1], duration }
}

export async function searchYouTubeMusic(query: string, limit = 20): Promise<Track[]> {
  const q = query.trim()
  if (!q) return []
  const res = await fetch('https://music.youtube.com/youtubei/v1/search?prettyPrint=false', {
    method: 'POST',
    credentials: 'omit',
    headers: { 'Content-Type': 'application/json', 'User-Agent': UA },
    body: JSON.stringify({
      context: { client: { clientName: 'WEB_REMIX', clientVersion: '1.20241118.01.00', hl: 'ru', gl: 'RU' } },
      query: q
    })
  })
  if (!res.ok) throw new Error(`YouTube Music HTTP ${res.status}`)
  const data = (await res.json()) as any
  const sections: any[] =
    data?.contents?.tabbedSearchResultsRenderer?.tabs?.[0]?.tabRenderer?.content?.sectionListRenderer?.contents ?? []

  const out: Track[] = []
  const seen = new Set<string>()
  const now = Date.now()

  const push = (vid: string | undefined, title: string, metaRuns: YtRun[], thumbs?: YtThumb[], durRuns?: YtRun[], fallbackArtist?: string): void => {
    if (!vid || !title || seen.has(vid)) return
    seen.add(vid)
    const { artist, album, duration } = parseMetaRuns(metaRuns, durRuns)
    out.push({
      id: `yt:${vid}`,
      source: 'youtube',
      title,
      artist: artist === 'YouTube Music' && fallbackArtist ? fallbackArtist : artist,
      album,
      duration,
      cover: upgradeThumb(thumbs, vid),
      sourceUrl: `https://www.youtube.com/watch?v=${vid}`,
      addedAt: now
    })
  }

  for (const s of sections) {
    const card = s?.musicCardShelfRenderer
    if (card) {
      const cardTitle = (card.title?.runs ?? []).map((r: YtRun) => r.text ?? '').join('').trim()
      // Songs listed under an artist card do not repeat the artist's name.
      const cardArtist = /^(?:Исполнитель|Artist)/i.test(card.subtitle?.runs?.[0]?.text ?? '') ? cardTitle : undefined
      push(
        card.onTap?.watchEndpoint?.videoId,
        cardTitle,
        card.subtitle?.runs ?? [],
        card.thumbnail?.musicThumbnailRenderer?.thumbnail?.thumbnails
      )
      for (const row of card.contents ?? []) {
        const m = row?.musicResponsiveListItemRenderer
        if (!m) continue
        push(
          m.playlistItemData?.videoId,
          (m.flexColumns?.[0]?.musicResponsiveListItemFlexColumnRenderer?.text?.runs ?? []).map((r: YtRun) => r.text ?? '').join('').trim(),
          m.flexColumns?.[1]?.musicResponsiveListItemFlexColumnRenderer?.text?.runs ?? [],
          m.thumbnail?.musicThumbnailRenderer?.thumbnail?.thumbnails,
          m.fixedColumns?.[0]?.musicResponsiveListItemFixedColumnRenderer?.text?.runs,
          cardArtist
        )
      }
    }
    for (const row of s?.musicShelfRenderer?.contents ?? []) {
      const m = row?.musicResponsiveListItemRenderer
      if (!m) continue
      push(
        m.playlistItemData?.videoId ||
          m.overlay?.musicItemThumbnailOverlayRenderer?.content?.musicPlayButtonRenderer?.playNavigationEndpoint?.watchEndpoint?.videoId,
        (m.flexColumns?.[0]?.musicResponsiveListItemFlexColumnRenderer?.text?.runs ?? []).map((r: YtRun) => r.text ?? '').join('').trim(),
        m.flexColumns?.[1]?.musicResponsiveListItemFlexColumnRenderer?.text?.runs ?? [],
        m.thumbnail?.musicThumbnailRenderer?.thumbnail?.thumbnails,
        m.fixedColumns?.[0]?.musicResponsiveListItemFixedColumnRenderer?.text?.runs
      )
    }
  }

  return out.slice(0, limit)
}

export async function getYouTubeMusicRadio(videoId: string, limit = 15, playlistId?: string): Promise<Track[]> {
  const res = await fetch('https://music.youtube.com/youtubei/v1/next?prettyPrint=false', {
    method: 'POST',
    credentials: 'omit',
    headers: { 'Content-Type': 'application/json', 'User-Agent': UA },
    body: JSON.stringify({
      context: { client: { clientName: 'WEB_REMIX', clientVersion: '1.20241118.01.00', hl: 'ru', gl: 'RU' } },
      ...(playlistId ? {} : { videoId }), // with it the song itself comes first, whatever its mood
      playlistId: playlistId ?? `RDAMVM${videoId}`,
      isAudioOnly: true
    })
  })
  if (!res.ok) return []
  const data = (await res.json()) as any
  const items: any[] =
    data?.contents?.singleColumnMusicWatchNextResultsRenderer?.tabbedRenderer?.watchNextTabbedResultsRenderer?.tabs?.[0]
      ?.tabRenderer?.content?.musicQueueRenderer?.content?.playlistPanelRenderer?.contents ?? []

  const seen = new Set<string>(playlistId ? [] : [videoId])
  const out: Track[] = []
  const now = Date.now()
  for (const row of items) {
    const m = row?.playlistPanelVideoRenderer
    if (!m?.videoId || seen.has(m.videoId)) continue
    seen.add(m.videoId)
    const title = (m.title?.runs ?? []).map((r: YtRun) => r.text ?? '').join('').trim()
    if (!title) continue
    const artist =
      (m.longBylineText?.runs ?? m.shortBylineText?.runs ?? [])
        .map((r: YtRun) => r.text ?? '')
        .join('')
        .split(/\s*[•·]\s*/)
        .map(cleanArtistSegment)
        .find((t: string) => t && !isNoiseMeta(t)) || 'YouTube Music'
    const durText = (m.lengthText?.runs ?? []).map((r: YtRun) => r.text ?? '').join('')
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
    if (out.length >= limit) break
  }
  return out
}

export function extractYouTubeVideoId(idOrUrl: string): string | null {
  if (idOrUrl.startsWith('yt:')) return idOrUrl.slice(3)
  if (/^[a-zA-Z0-9_-]{11}$/.test(idOrUrl)) return idOrUrl
  const m = /(?:[?&]v=|youtu\.be\/)([a-zA-Z0-9_-]{11})/.exec(idOrUrl)
  return m?.[1] ?? null
}

/**
 * Resolves YouTube audio directly on mobile via Innertube (IOS -> ANDROID_VR fallback, no yt-dlp needed).
 * Verifies Range GET returns 200/206 and also preserves hlsManifestUrl for resilient offline download.
 */
export async function resolveYouTubeDirect(
  videoId: string,
  quality: 'economy' | 'high' = 'high'
): Promise<ResolvedStream | null> {
  for (const profile of YT_CLIENTS) {
    try {
      const res = await fetch('https://www.youtube.com/youtubei/v1/player?prettyPrint=false', {
        method: 'POST',
        credentials: 'omit',
        headers: { 'Content-Type': 'application/json', 'User-Agent': profile.ua },
        body: JSON.stringify({
          context: { client: profile.client },
          videoId,
          contentCheckOk: true,
          racyCheckOk: true
        })
      })
      if (!res.ok) continue
      const data = (await res.json()) as any
      const hlsUrl =
        typeof data?.streamingData?.hlsManifestUrl === 'string' && /^https:\/\//i.test(data.streamingData.hlsManifestUrl)
          ? (data.streamingData.hlsManifestUrl as string)
          : undefined
      const louder = Number(data?.playerConfig?.audioConfig?.loudnessDb) || 0 // compared with YouTube's own target
      const gainDb = Math.max(-14, Math.min(0, -louder))
      const duration = Number(data?.videoDetails?.lengthSeconds) || 0
      const cover = `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`

      const fmts: any[] = (data?.streamingData?.adaptiveFormats ?? []).filter(
        (f: any) => typeof f.mimeType === 'string' && f.mimeType.startsWith('audio/') && typeof f.url === 'string'
      )
      const byQuality = [...fmts].sort((a: any, b: any) => (b.bitrate ?? 0) - (a.bitrate ?? 0))
      const mp4Fmts = byQuality.filter((f: any) => f.mimeType.includes('mp4'))
      const orderedMp4 =
        quality === 'economy'
          ? [
              ...mp4Fmts.filter((f: any) => (f.bitrate ?? 0) > 0 && (f.bitrate ?? 0) <= 140_000),
              ...mp4Fmts.filter((f: any) => !((f.bitrate ?? 0) > 0 && (f.bitrate ?? 0) <= 140_000)).reverse()
            ]
          : mp4Fmts
      const candidates = orderedMp4.length ? orderedMp4 : byQuality

      for (const fmt of candidates) {
        if (!fmt?.url) continue
        const probe = await fetch(fmt.url, { headers: { 'User-Agent': profile.ua, Range: 'bytes=0-1023' } }).catch(() => null)
        if (probe && (probe.status === 200 || probe.status === 206)) {
          return {
            url: fmt.url,
            gainDb,
            duration,
            cover,
            contentLength: Number(fmt.contentLength) || undefined,
            hlsUrl,
            headers: { 'User-Agent': profile.ua }
          }
        }
      }

      if (hlsUrl) {
        const hlsProbe = await fetch(hlsUrl, { headers: { 'User-Agent': profile.ua } }).catch(() => null)
        if (hlsProbe && hlsProbe.ok) {
          return {
            url: hlsUrl,
            isHls: true,
            hlsUrl,
            gainDb,
            duration,
            cover,
            headers: { 'User-Agent': profile.ua }
          }
        }
      }
    } catch {
      /* try next Innertube client */
    }
  }
  return null
}

export async function findYouTubeMatches(title: string, artist: string, targetDuration?: number, limit = 6): Promise<MatchCandidate[]> {
  const tracks = await searchYouTubeMusic(`${artist.split(/[,&]/)[0] || artist} ${title}`, 8)
  return tracks
    .filter((t) => t.sourceUrl)
    .map((t) => {
      const diff = targetDuration && t.duration ? Math.abs(t.duration - targetDuration) : 10
      const score = Math.max(20, Math.min(98, 95 - diff))
      return {
        id: t.id,
        source: 'youtube' as const,
        title: t.title,
        artist: t.artist,
        duration: t.duration,
        cover: t.cover,
        sourceUrl: t.sourceUrl!,
        score
      }
    })
    .sort((a, b) => Number(isOtherVersion(title, a.title)) - Number(isOtherVersion(title, b.title)))
    .slice(0, limit)
}

export async function resolveMobileStream(
  track: Track,
  forceAlternate = false,
  preferredSource: 'auto' | 'soundcloud' | 'youtube' = 'auto',
  quality: 'economy' | 'high' = 'high'
): Promise<ResolvedStream> {
  if (!track.id.startsWith('sp:txt:') || track.duration || track.matchedSourceUrl) {
    return resolveTrack(track, forceAlternate, preferredSource, quality)
  }
  const info = await lookupSong(track.artist, track.title)
  const stream = await resolveTrack({ ...track, duration: info.duration ?? 0 }, forceAlternate, preferredSource, quality)
  return { ...stream, cover: info.cover ?? stream.cover }
}

async function resolveTrack(
  track: Track,
  forceAlternate = false,
  preferredSource: 'auto' | 'soundcloud' | 'youtube' = 'auto',
  quality: 'economy' | 'high' = 'high'
): Promise<ResolvedStream> {
  const activeSrc =
    track.matchedSource ??
    (track.source === 'youtube' ? 'youtube' : track.source === 'soundcloud' ? 'soundcloud' : 'soundcloud')
  const altSrc = activeSrc === 'youtube' ? 'soundcloud' : 'youtube'

  const tryYt = async (urlOrId: string, asMatch?: MatchCandidate): Promise<ResolvedStream | null> => {
    const vid = extractYouTubeVideoId(urlOrId)
    if (!vid) return null
    const st = await resolveYouTubeDirect(vid, quality)
    if (!st) return null
    const hdrs = st.headers ?? { 'User-Agent': IOS_YT_UA }
    return asMatch
      ? {
          ...st,
          headers: hdrs,
          matchedTrack: {
            source: 'youtube',
            sourceUrl: asMatch.sourceUrl,
            title: asMatch.title,
            artist: asMatch.artist,
            duration: asMatch.duration,
            cover: asMatch.cover
          }
        }
      : { ...st, headers: hdrs }
  }

  const trySc = async (url: string, asMatch?: MatchCandidate): Promise<ResolvedStream | null> => {
    try {
      const st = await resolveSoundCloudStream(url)
      return asMatch
        ? {
            ...st,
            matchedTrack: {
              source: 'soundcloud',
              sourceUrl: asMatch.sourceUrl,
              title: asMatch.title,
              artist: asMatch.artist,
              duration: asMatch.duration,
              cover: asMatch.cover
            }
          }
        : st
    } catch {
      return null
    }
  }

  const resolveAlt = async (target: 'youtube' | 'soundcloud', minScore = 0): Promise<ResolvedStream> => {
    if (target === 'soundcloud') {
      const cands = (await findSoundCloudMatches(track.title, track.artist, track.duration, 5).catch(() => [])).filter((c) => c.score >= minScore)
      for (const c of cands) {
        const hit = await trySc(c.sourceUrl, c)
        if (hit) return hit
      }
      throw new Error('SoundCloud fallback not found')
    }
    const cands = await findYouTubeMatches(track.title, track.artist, track.duration, 3).catch(() => [])
    for (const c of cands) {
      const hit = await tryYt(c.sourceUrl, c)
      if (hit) return hit
    }
    throw new Error('YouTube fallback not found')
  }

  // The user wants one service only. A song it does not have is skipped, a wrong song is worse than none.
  if (preferredSource !== 'auto') {
    const open = preferredSource === 'youtube' ? tryYt : trySc
    const links = [track.matchedSource === preferredSource && track.matchedSourceUrl, track.source === preferredSource && (track.sourceUrl || track.id)]
    for (const link of links) {
      const hit = link ? await open(link) : null
      if (hit) return hit
    }
    return resolveAlt(preferredSource, 60)
  }

  if (forceAlternate) {
    return resolveAlt(altSrc)
  }

  if (track.matchedSourceUrl && track.matchedSource) {
    const hit =
      track.matchedSource === 'youtube'
        ? await tryYt(track.matchedSourceUrl)
        : await trySc(track.matchedSourceUrl)
    if (hit) return hit
  }

  if (track.source === 'soundcloud' && track.sourceUrl) {
    const hit = await trySc(track.sourceUrl)
    if (hit) return hit
    return resolveAlt('youtube')
  }

  if (track.source === 'youtube') {
    const hit = await tryYt(track.sourceUrl || track.id)
    if (hit) return hit
    return resolveAlt('soundcloud')
  }

  // from a plain list: YouTube Music has the originals, SoundCloud search by name alone often finds re-uploads
  if (track.id.startsWith('sp:txt:')) return resolveAlt('youtube').catch(() => resolveAlt('soundcloud'))

  // spotify / catalog track
  const scHit = await resolveAlt('soundcloud').catch(() => null)
  if (scHit) return scHit
  return resolveAlt('youtube')
}
