import type { LyricLine, LyricsResult } from '../types'

interface LrcLibItem {
  trackName?: string
  artistName?: string
  duration?: number
  instrumental?: boolean
  plainLyrics?: string | null
  syncedLyrics?: string | null
}

function cleanTitle(raw: string): string {
  return raw
    .replace(/\s*\([^)]*(?:feat|ft\.|official|audio|video|lyrics|slowed|reverb|sped|remix|edit)[^)]*\)/gi, '')
    .replace(/\s*\[[^\]]*\]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
}

function parseLrc(lrc: string): LyricLine[] {
  const out: LyricLine[] = []
  for (const line of lrc.split(/\r?\n/)) {
    const m = /^\[(\d{1,2}):(\d{2})(?:\.(\d{1,3}))?\]\s*(.*)$/.exec(line.trim())
    if (!m) continue
    const min = Number(m[1])
    const sec = Number(m[2])
    const ms = m[3] ? Number(m[3].padEnd(3, '0')) : 0
    const text = m[4].trim()
    if (!text) continue
    out.push({ time: min * 60 + sec + ms / 1000, text })
  }
  return out.sort((a, b) => a.time - b.time)
}

export async function fetchLyrics(artist: string, title: string, duration?: number): Promise<LyricsResult> {
  const cleanA = artist.split(/[,&]/)[0]?.trim() || artist.trim()
  const cleanT = cleanTitle(title)
  if (!cleanT) return { synced: false, lines: [], plain: null, source: 'none' }

  try {
    const q = encodeURIComponent(`${cleanA} ${cleanT}`.trim())
    const res = await fetch(`https://lrclib.net/api/search?q=${q}`, {
      headers: { 'User-Agent': 'SoundHubMobile/1.0.0' }
    })
    if (!res.ok) return { synced: false, lines: [], plain: null, source: 'none' }
    const list = (await res.json()) as LrcLibItem[]
    if (!Array.isArray(list) || !list.length) return { synced: false, lines: [], plain: null, source: 'none' }

    const scored = list
      .map((item) => {
        let score = 0
        if (item.syncedLyrics) score += 20
        if (item.plainLyrics) score += 5
        if (item.artistName && item.artistName.toLowerCase().includes(cleanA.toLowerCase())) score += 25
        if (item.trackName && item.trackName.toLowerCase().includes(cleanT.toLowerCase())) score += 25
        if (duration && item.duration) {
          const diff = Math.abs(item.duration - duration)
          if (diff <= 4) score += 30
          else if (diff <= 10) score += 18
          else if (diff > 30) score -= 25
        }
        return { item, score }
      })
      .sort((a, b) => b.score - a.score)

    const best = scored[0]
    if (!best || best.score < 35) return { synced: false, lines: [], plain: null, source: 'none' }

    if (best.item.instrumental) {
      return { synced: false, lines: [], plain: null, instrumental: true, source: 'lrclib' }
    }
    const lines = best.item.syncedLyrics ? parseLrc(best.item.syncedLyrics) : []
    return {
      synced: lines.length > 0,
      lines,
      plain: best.item.plainLyrics ?? null,
      source: 'lrclib'
    }
  } catch {
    return { synced: false, lines: [], plain: null, source: 'none' }
  }
}
