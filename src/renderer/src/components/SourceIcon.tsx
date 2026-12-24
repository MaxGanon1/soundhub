import type { SourceId } from '@shared/types'

interface Props {
  source: SourceId
  size?: number
  className?: string
}

/** Compact brand-like glyphs for each source. */
export function SourceIcon({ source, size = 14, className }: Props): JSX.Element {
  switch (source) {
    case 'spotify':
      return (
        <svg viewBox="0 0 24 24" width={size} height={size} className={className} aria-label="Spotify">
          <circle cx="12" cy="12" r="12" fill="#1DB954" />
          <path
            d="M6.4 9.1c3.9-1.1 8.1-.8 11.3 1.1M7.1 12.3c3.2-.9 6.6-.6 9.3 1M7.9 15.4c2.5-.6 5-.4 7.1.8"
            stroke="#000"
            strokeWidth="1.7"
            strokeLinecap="round"
            fill="none"
          />
        </svg>
      )
    case 'youtube':
      return (
        <svg viewBox="0 0 24 24" width={size} height={size} className={className} aria-label="YouTube">
          <rect x="0.5" y="4" width="23" height="16" rx="5" fill="#FF0033" />
          <path d="M9.8 8.6l5.6 3.4-5.6 3.4z" fill="#fff" />
        </svg>
      )
    case 'soundcloud':
      return (
        <svg viewBox="0 0 24 24" width={size} height={size} className={className} aria-label="SoundCloud">
          <circle cx="12" cy="12" r="12" fill="#FF5500" />
          <path d="M9.6 16.2h7.3a2.6 2.6 0 0 0 .3-5.2 4 4 0 0 0-7.6-1.4z" fill="#fff" />
          <path d="M5.2 13.4v2.8M6.8 12.2v4M8.3 11v5.2" stroke="#fff" strokeWidth="1.1" strokeLinecap="round" />
        </svg>
      )
    default:
      return (
        <svg viewBox="0 0 24 24" width={size} height={size} className={className} aria-label="Local PC">
          <circle cx="12" cy="12" r="12" fill="#3B82F6" />
          <rect x="6.3" y="6.8" width="11.4" height="7.8" rx="1.3" stroke="#fff" strokeWidth="1.6" fill="none" />
          <path d="M9.8 17.6h4.4M12 14.6v3" stroke="#fff" strokeWidth="1.6" strokeLinecap="round" />
        </svg>
      )
  }
}
