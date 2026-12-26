import React from 'react'
import Svg, { Path, Rect } from 'react-native-svg'
import { contrastOn } from '../store/theme'

/** SoundHub mark: a single sound-wave line (same drawing as on desktop). */
export function BrandLogo({ color, size = 44 }: { color: string; size?: number }): JSX.Element {
  return (
    <Svg width={size} height={size} viewBox="0 0 64 64">
      <Rect width="64" height="64" rx="17" fill={color} />
      <Path
        d="M14 27V37M26 14V37a6 6 0 0 0 12 0V27a6 6 0 0 1 12 0V50"
        fill="none"
        stroke={contrastOn(color)}
        strokeWidth="7"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </Svg>
  )
}
