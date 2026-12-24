import { useEffect } from 'react'
import { contrastOn, hexToRgb, triplet } from '@renderer/lib/colors'
import { getPreset, useTheme } from '@renderer/store/theme'

/** Pushes the theme state into CSS variables on <html>. */
export function ThemeApplier(): null {
  const preset = useTheme((s) => s.preset)
  const accent = useTheme((s) => s.accent)
  const transparency = useTheme((s) => s.transparency)
  const smoothMotion = useTheme((s) => s.smoothMotion)
  const blurStrength = useTheme((s) => s.blurStrength)

  useEffect(() => {
    const root = document.documentElement
    const p = getPreset(preset).palette
    const presetDef = getPreset(preset)
    const set = (k: string, v: string): void => root.style.setProperty(k, v)
    root.dataset.theme = preset
    root.dataset.motion = smoothMotion ? 'smooth' : 'reduced'
    root.dataset.light = presetDef.isLight ? 'true' : 'false'

    const acc = hexToRgb(accent)
    set('--accent', triplet(acc))
    set('--accent-contrast', triplet(contrastOn(acc)))
    set('--bg', p.bg)
    set('--surface', p.surface)
    set('--surface-2', p.surface2)
    set('--text', p.text)
    set('--muted', p.muted)
    set('--border', p.border)
    set('--border-alpha', String(p.borderAlpha))
    set('--radius', p.radius)
    set('--ambient-blur', `${blurStrength}px`)

    const alpha = presetDef.isLight ? 1 - (transparency / 100) * 0.52 : 1 - (transparency / 100) * 0.9
    set('--panel-alpha', alpha.toFixed(3))
    set('--panel-blur', transparency > 0 && preset !== 'minimal' ? `${Math.round(10 + transparency * 0.26)}px` : '0px')

    window.soundhub?.window
      .setTitleBarOverlay({ color: '#00000000', symbolColor: presetDef.isLight ? '#14161c' : '#e8e8e8' })
      .catch(() => undefined)
  }, [preset, accent, transparency, smoothMotion, blurStrength])

  return null
}
