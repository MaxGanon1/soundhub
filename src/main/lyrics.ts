import type { LyricLine, LyricsResult } from '../shared/types'

const UA = 'SoundHub/1.1.0 (https://github.com/soundhub)'

interface LrcLibItem {
  trackName?: string
  artistName?: string
  duration?: number
  instrumental?: boolean
  plainLyrics?: string | null
  syncedLyrics?: string | null
}

function normText(s: string): string {
  return s
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9а-яё\s]+/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

function tokens(s: string): string[] {
  return normText(s).split(' ').filter(Boolean)
}

function cleanNoise(s: string): string {
  return (
    s
      .replace(
        /\s*\((?:feat\.?|ft\.?|with|prod\.?|official|audio|video|lyric|lyrics|visualizer|remaster(?:ed)?|radio edit|slowed|speed\s*up|sped\s*up|reverb|nightcore|remix|edit|clean|explicit)[^)]*\)/gi,
        ''
      )
      .replace(
        /\s*\[(?:feat\.?|ft\.?|prod\.?|official|audio|video|lyric|lyrics|visualizer|remaster(?:ed)?|slowed|speed\s*up|sped\s*up|reverb|remix|edit)[^\]]*\]/gi,
        ''
      )
      .replace(/\s*-\s*(?:\d{4}\s*)?remaster(?:ed)?.*$/i, '')
      .replace(/\s+(?:official\s+(?:music\s+)?video|official\s+audio|lyrics?|visualizer)\s*$/i, '')
      .replace(/\s+/g, ' ')
      .trim() || s.trim()
  )
}

function cleanArtist(s: string): string {
  return (s.replace(/\s*-\s*topic$/i, '').split(/[,&]| feat\.? | ft\.? | x /i)[0] ?? s).trim()
}

function parseQueryParts(rawArtist: string, rawTitle: string): { artist: string; title: string }[] {
  const candidates: { artist: string; title: string }[] = []
  const cleanedArtist = cleanArtist(rawArtist || '')
  const cleanedTitle = cleanNoise(rawTitle || '')

  const splitMatch = /^(.+?)\s+[-—–]\s+(.+)$/.exec(cleanedTitle)
  const genericArtist = /^(youtube(\s+music)?|soundcloud|unknown(\s+artist)?)$/i.test(cleanedArtist)
  if (splitMatch) {
    const left = cleanArtist(splitMatch[1].trim())
    const right = cleanNoise(splitMatch[2].trim())
    const leftNorm = normText(left)
    const artistNorm = normText(cleanedArtist)
    if (left && right && (genericArtist || !artistNorm || !leftNorm.includes(artistNorm))) {
      candidates.push({ artist: left, title: right })
    } else if (left && right) {
      candidates.push({ artist: cleanedArtist, title: right })
    }
  }

  if (cleanedTitle) {
    candidates.push({ artist: genericArtist ? '' : cleanedArtist, title: cleanedTitle })
  }
  return candidates
}

function scoreCandidate(
  item: LrcLibItem,
  targetArtist: string,
  targetTitle: string,
  targetDur: number
): number {
  const tToks = tokens(targetTitle)
  const aToks = tokens(targetArtist)
  const itemTitle = normText(item.trackName || '')
  const itemArtist = normText(item.artistName || '')
  const itemTitleSet = new Set(tokens(itemTitle))
  const itemArtistSet = new Set(tokens(itemArtist))

  let score = 0
  if (tToks.length > 0) {
    const matched = tToks.filter((tok) => itemTitleSet.has(tok)).length
    score += Math.round((matched / tToks.length) * 40)
  }
  if (aToks.length > 0) {
    const matched = aToks.filter((tok) => itemArtistSet.has(tok) || itemTitleSet.has(tok)).length
    score += Math.round((matched / aToks.length) * 30)
  } else if (itemArtist) {
    score += 10
  }

  if (item.syncedLyrics) score += 35
  else if (item.plainLyrics) score += 12

  if (targetDur > 0 && item.duration && item.duration > 0) {
    const diff = Math.abs(item.duration - targetDur)
    if (diff <= 3) score += 35
    else if (diff <= 8) score += 20
    else if (diff <= 15) score += 8
    else if (diff > 25) score -= 30
  }

  return score
}

function parseLrc(lrc: string): LyricLine[] {
  const lines: LyricLine[] = []
  for (const raw of lrc.split(/\r?\n/)) {
    const matches = [...raw.matchAll(/\[(\d{1,2}):(\d{2})(?:\.(\d{1,3}))?\]/g)]
    if (!matches.length) continue
    const text = raw.replace(/\[(\d{1,2}):(\d{2})(?:\.(\d{1,3}))?\]/g, '').trim()
    for (const m of matches) {
      const min = Number(m[1])
      const sec = Number(m[2])
      const ms = m[3] ? Number(m[3].padEnd(3, '0')) : 0
      lines.push({ time: min * 60 + sec + ms / 1000, text })
    }
  }
  lines.sort((a, b) => a.time - b.time)
  return lines.filter((l) => l.text.length > 0)
}

function toResult(item: LrcLibItem): LyricsResult {
  if (item.instrumental) {
    return { synced: false, lines: [], plain: null, instrumental: true, source: 'lrclib' }
  }
  if (item.syncedLyrics) {
    const lines = parseLrc(item.syncedLyrics)
    if (lines.length > 0) {
      return { synced: true, lines, plain: item.plainLyrics ?? null, source: 'lrclib' }
    }
  }
  if (item.plainLyrics) {
    return { synced: false, lines: [], plain: item.plainLyrics, source: 'lrclib' }
  }
  return { synced: false, lines: [], plain: null, source: 'none' }
}

export class LyricsService {
  private cache = new Map<string, LyricsResult>()

  async get(req: { artist: string; title: string; album?: string; duration?: number }): Promise<LyricsResult> {
    const targetDur = req.duration && req.duration > 0 ? Math.round(req.duration) : 0
    const pairs = parseQueryParts(req.artist || '', req.title || '')
    if (!pairs.length) return { synced: false, lines: [], plain: null, source: 'none' }

    const cacheKey = `${pairs[0].artist.toLowerCase()}|${pairs[0].title.toLowerCase()}|${Math.round(targetDur / 5)}`
    const hit = this.cache.get(cacheKey)
    if (hit) return hit

    let bestItem: LrcLibItem | null = null
    let bestScore = -999

    // 1. Try direct /api/get first
    for (const pair of pairs) {
      if (!pair.artist || !pair.title) continue
      try {
        const params = new URLSearchParams({ artist_name: pair.artist, track_name: pair.title })
        if (req.album) params.set('album_name', req.album)
        if (targetDur > 0) params.set('duration', String(targetDur))

        const res = await fetch(`https://lrclib.net/api/get?${params.toString()}`, { headers: { 'User-Agent': UA } })
        if (res.ok) {
          const data = (await res.json()) as LrcLibItem
          if (data.syncedLyrics || data.plainLyrics || data.instrumental) {
            const durMismatch = targetDur > 30 && data.duration && Math.abs(data.duration - targetDur) > 14
            const sc = scoreCandidate(data, pair.artist, pair.title, targetDur)
            if (sc > bestScore) {
              bestScore = sc
              bestItem = data
            }
            if (!durMismatch && data.syncedLyrics) {
              const direct = toResult(data)
              this.cache.set(cacheKey, direct)
              return direct
            }
          }
        }
      } catch {
        /* continue to search */
      }
    }

    // 2. Search LRCLIB with strict duration/token scoring
    for (const pair of pairs) {
      try {
        const q = `${pair.artist} ${pair.title}`.trim()
        if (!q) continue
        const res = await fetch(`https://lrclib.net/api/search?q=${encodeURIComponent(q)}`, {
          headers: { 'User-Agent': UA }
        })
        if (!res.ok) continue
        const list = (await res.json()) as LrcLibItem[]
        for (const item of list) {
          if (!item.syncedLyrics && !item.plainLyrics && !item.instrumental) continue
          const sc = scoreCandidate(item, pair.artist, pair.title, targetDur)
          if (sc > bestScore) {
            bestScore = sc
            bestItem = item
          }
        }
      } catch {
        /* ignore */
      }
    }

    const result = bestItem && bestScore >= 45 ? toResult(bestItem) : { synced: false, lines: [], plain: null, source: 'none' as const }
    this.cache.set(cacheKey, result)
    return result
  }
}
