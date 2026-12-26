import React from 'react'
import Svg, { Circle, Path, Rect } from 'react-native-svg'
import type { SourceId } from '../types'

export function SourceIcon({ source, size = 14 }: { source: SourceId; size?: number }): JSX.Element {
  return (
    <Svg viewBox="0 0 24 24" width={size} height={size}>
      {source === 'youtube' ? (
        <>
          <Rect x="0.5" y="4" width="23" height="16" rx="5" fill="#FF0033" />
          <Path d="M9.8 8.6l5.6 3.4-5.6 3.4z" fill="#fff" />
        </>
      ) : source === 'soundcloud' ? (
        <>
          <Circle cx="12" cy="12" r="12" fill="#FF5500" />
          <Path d="M9.6 16.2h7.3a2.6 2.6 0 0 0 .3-5.2 4 4 0 0 0-7.6-1.4z" fill="#fff" />
          <Path d="M5.2 13.4v2.8M6.8 12.2v4M8.3 11v5.2" stroke="#fff" strokeWidth="1.1" strokeLinecap="round" />
        </>
      ) : (
        <>
          <Circle cx="12" cy="12" r="12" fill="#1DB954" />
          <Path
            d="M6.4 9.1c3.9-1.1 8.1-.8 11.3 1.1M7.1 12.3c3.2-.9 6.6-.6 9.3 1M7.9 15.4c2.5-.6 5-.4 7.1.8"
            stroke="#000"
            strokeWidth="1.7"
            strokeLinecap="round"
            fill="none"
          />
        </>
      )}
    </Svg>
  )
}
