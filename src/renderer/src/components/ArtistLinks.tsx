import { useUI } from '@renderer/store/ui'

/**
 * Splits collaboration strings into individual artist names while preserving
 * duo names using "&" (e.g. "Miyagi & Andy Panda").
 */
export function splitArtists(artistStr: string): string[] {
  const raw = (artistStr || '').trim()
  if (!raw) return []
  const parts = raw
    .split(/\s*(?:,|(?:\b(?:feat\.?|ft\.?|featuring|при уч\.?)\s+)|\s*×\s*|\s+и\s+)\s*/i)
    .map((s) => s.trim())
    .filter((s) => s.length > 0 && !/^(feat\.?|ft\.?|featuring)$/i.test(s))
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
