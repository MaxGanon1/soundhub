import { useEffect, useState } from 'react'
import { useTheme } from '@renderer/store/theme'

export function LaunchIntro(): JSX.Element | null {
  const accent = useTheme((s) => s.accent)
  const launchEffects = useTheme((s) => s.launchEffects)
  const [phase, setPhase] = useState<'enter' | 'exit' | 'done'>('enter')

  useEffect(() => {
    const enterMs = launchEffects ? 820 : 180
    const exitMs = launchEffects ? 380 : 220
    const t1 = window.setTimeout(() => setPhase('exit'), enterMs)
    const t2 = window.setTimeout(() => setPhase('done'), enterMs + exitMs)
    return () => {
      window.clearTimeout(t1)
      window.clearTimeout(t2)
    }
  }, [launchEffects])

  if (phase === 'done') return null

  return (
    <div
      className="fixed inset-0 z-[120] flex flex-col items-center justify-center bg-canvas transition-all duration-300 ease-out"
      style={{
        opacity: phase === 'exit' ? 0 : 1,
        pointerEvents: phase === 'exit' ? 'none' : 'auto'
      }}
    >
      {launchEffects && (
        <div
          className="pointer-events-none absolute h-72 w-72 rounded-full blur-3xl transition-transform duration-700"
          style={{
            background: accent,
            opacity: 0.24,
            transform: phase === 'exit' ? 'scale(1.5)' : 'scale(1)'
          }}
        />
      )}
      <div
        className="relative transition-transform duration-500 ease-out"
        style={{
          transform: phase === 'exit' ? 'scale(1.12)' : 'scale(1)',
          filter: launchEffects ? `drop-shadow(0 0 28px ${accent}88)` : undefined
        }}
      >
        <svg width="96" height="96" viewBox="0 0 64 64" aria-hidden="true">
          <rect x="2" y="2" width="60" height="60" rx="18" fill={accent} />
          <rect x="16" y="22" width="7" height="20" rx="3.5" fill="#0b0b10" />
          <rect x="28.5" y="14" width="7" height="36" rx="3.5" fill="#0b0b10" />
          <rect x="41" y="26" width="7" height="12" rx="3.5" fill="#0b0b10" />
        </svg>
      </div>
      <div className="relative mt-4 text-3xl font-black tracking-tight text-fg">
        Sound<span style={{ color: accent }}>Hub</span>
      </div>
    </div>
  )
}
