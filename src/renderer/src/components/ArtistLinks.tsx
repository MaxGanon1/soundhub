import { tx } from '@renderer/lib/i18n'
import { isPlaceholderArtist } from '@renderer/lib/format'
import { useT } from '@renderer/lib/i18n'
import { useUI } from '@renderer/store/ui'

const KEEP_AMP_DUOS = new Set([
  'miyagi & andy panda',
  'above & beyond',
  'simon & garfunkel',
  'chase & status',
  'hall & oates',
  'mumford & sons',
  'angus & julia stone',
  'brooks & dunn',
  'bell & sebastian',
  'belle & sebastian',
  'iron & wine',
  'she & him',
  'nick cave & the bad seeds',
  'tom petty & the heartbreakers',
  'bob marley & the wailers',
  'huey lewis & the news'
])

/**
 * Splits collaboration strings into individual artist names while preserving
 * well-known duo names containing "&" (e.g. "Miyagi & Andy Panda").
 */
export function splitArtists(artistStr: string): string[] {
  const raw = (artistStr || '').trim()
  if (!raw) return []
  if (KEEP_AMP_DUOS.has(raw.toLowerCase())) return [raw]

  const firstPass = raw
    .split(/\s*(?:,|(?:\b(?:feat\.?|ft\.?|featuring|при уч\.?)\s+)|\s*×\s*|\s+и\s+)\s*/i)
    .map((s) => s.trim())
    .filter((s) => s.length > 0 && !/^(feat\.?|ft\.?|featuring)$/i.test(s))

  const parts: string[] = []
  for (const seg of firstPass) {
    if (KEEP_AMP_DUOS.has(seg.toLowerCase())) {
      parts.push(seg)
    } else {
      parts.push(
        ...seg
          .split(/\s+&\s+/)
          .map((s) => s.trim())
          .filter(Boolean)
      )
    }
  }

  const seen = new Set<string>()
  const out: string[] = []
  for (const p of parts) {
    const k = p.toLowerCase()
    if (seen.has(k)) continue
    seen.add(k)
    out.push(p)
  }
  return out.length ? out : [raw]
}

export function ArtistLinks({
  artist,
  artistId,
  className = 'text-sm text-muted'
}: {
  artist: string
  artistId?: string
  className?: string
}): JSX.Element {
  const navigate = useUI((s) => s.navigate)
  const { lang } = useT()
  if (isPlaceholderArtist(artist)) {
    return (
      <span className={`block min-w-0 truncate text-left ${className}`}>
        {tx('Исполнитель неизвестен', 'Unknown artist')}
      </span>
    )
  }
  const names = splitArtists(artist || 'Unknown Artist')

  return (
    <span className={`block min-w-0 truncate text-left ${className}`}>
      {names.map((name, i) => (
        <span key={`${name}-${i}`}>
          {i > 0 && <span className="text-muted">, </span>}
          <button
            onClick={(e) => {
              e.stopPropagation()
              navigate({ name: 'artist', artistId: i === 0 ? artistId : undefined, artistName: name })
            }}
            onDoubleClick={(e) => e.stopPropagation()}
            className="transition hover:text-fg hover:underline"
          >
            {name}
          </button>
        </span>
      ))}
    </span>
  )
}
