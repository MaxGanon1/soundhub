/** SoundHub mark: a single sound-wave line. Colour comes from the theme accent. */
export function Logo({ size = 34 }: { size?: number }): JSX.Element {
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" className="shrink-0" aria-hidden="true">
      <rect width="64" height="64" rx="17" fill="rgb(var(--accent))" />
      <path
        d="M14 27V37M26 14V37a6 6 0 0 0 12 0V27a6 6 0 0 1 12 0V50"
        fill="none"
        stroke="rgb(var(--accent-contrast))"
        strokeWidth="7"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  )
}
