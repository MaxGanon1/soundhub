import { useEffect } from 'react'
import { extractPalette, hexToRgb, rgbCss, shiftHue, toGlow, type Rgb } from '@renderer/lib/colors'
import { useCurrentTrack } from '@renderer/store/player'
import { getPreset, useTheme } from '@renderer/store/theme'

/** Full-window background: blurred cover art + soft gradient glow from dominant cover colors. */
export function Ambient(): JSX.Element {
  const preset = useTheme((s) => s.preset)
  const coverAmbiance = useTheme((s) => s.coverAmbiance)
  const ambientBlur = useTheme((s) => s.ambientBlur)
  const animatedAmbient = useTheme((s) => s.animatedAmbient)
  const blurStrength = useTheme((s) => s.blurStrength)
  const accent = useTheme((s) => s.accent)
  const palette = useTheme((s) => s.ambient)
  const setAmbient = useTheme((s) => s.setAmbient)
  const track = useCurrentTrack()
  const cover = track?.cover
  const isLight = Boolean(getPreset(preset).isLight)

  useEffect(() => {
    let alive = true
    if (!cover) {
      setAmbient(null)
      return
    }
    extractPalette(cover)
      .then((p) => alive && setAmbient(p))
      .catch(() => alive && setAmbient(null))
    return () => {
      alive = false
    }
  }, [cover, setAmbient])

  const base = toGlow(hexToRgb(accent))
  const colors: Rgb[] = palette ?? [base, shiftHue(base, 50), shiftHue(base, -60)]
  const strength = palette ? (isLight ? 0.55 : 1) : isLight ? 0.35 : 0.55

  return (
    <div className="pointer-events-none fixed inset-0 z-0 overflow-hidden" aria-hidden>
      {cover && (
        <img
          key={cover}
          src={cover}
          alt=""
          className="absolute inset-0 h-full w-full scale-125 object-cover saturate-150 transition-opacity duration-1000"
          style={{
            opacity: ambientBlur ? (isLight ? 0.24 : 0.36) : 0,
            filter: `blur(${blurStrength}px)`
          }}
        />
      )}
      <div className="absolute inset-0 transition-opacity duration-1000" style={{ opacity: coverAmbiance ? strength : 0 }}>
        <div
          className="amb-blob"
          style={{
            backgroundColor: rgbCss(colors[0]),
            width: '58vw',
            height: '58vw',
            left: '-14vw',
            top: '-22vw',
            opacity: isLight ? 0.32 : 0.44,
            animation: animatedAmbient ? 'drift1 22s ease-in-out infinite' : 'none'
          }}
        />
        <div
          className="amb-blob"
          style={{
            backgroundColor: rgbCss(colors[1]),
            width: '50vw',
            height: '50vw',
            right: '-12vw',
            bottom: '-20vw',
            opacity: isLight ? 0.28 : 0.36,
            animation: animatedAmbient ? 'drift2 26s ease-in-out infinite' : 'none'
          }}
        />
        <div
          className="amb-blob"
          style={{
            backgroundColor: rgbCss(colors[2]),
            width: '36vw',
            height: '36vw',
            left: '55%',
            top: '35%',
            opacity: isLight ? 0.2 : 0.24,
            animation: animatedAmbient ? 'drift3 30s ease-in-out infinite' : 'none'
          }}
        />
      </div>
      <div
        className="absolute inset-0"
        style={{
          background: isLight
            ? 'radial-gradient(ellipse at 50% 0%, transparent 0%, rgb(var(--bg) / 0.45) 75%)'
            : 'radial-gradient(ellipse at 50% 0%, transparent 0%, rgb(var(--bg) / 0.62) 78%)'
        }}
      />
    </div>
  )
}
