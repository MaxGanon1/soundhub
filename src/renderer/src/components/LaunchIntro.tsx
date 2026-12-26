import { useEffect, useState } from 'react'
import { Logo } from './Logo'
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
        <Logo size={96} />
      </div>
      <div className="relative mt-4 text-3xl font-black tracking-tight text-fg">
        Sound<span style={{ color: accent }}>Hub</span>
      </div>
    </div>
  )
}
