import React from 'react'
import Svg, { Rect } from 'react-native-svg'

export function BrandLogo({ color, size = 44 }: { color: string; size?: number }): JSX.Element {
  return (
    <Svg width={size} height={size} viewBox="0 0 64 64">
      <Rect x="2" y="2" width="60" height="60" rx="18" fill={color} />
      <Rect x="16" y="22" width="7" height="20" rx="3.5" fill="#0b0b10" />
      <Rect x="28.5" y="14" width="7" height="36" rx="3.5" fill="#0b0b10" />
      <Rect x="41" y="26" width="7" height="12" rx="3.5" fill="#0b0b10" />
    </Svg>
  )
}
