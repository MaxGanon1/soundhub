import { LinearGradient } from 'expo-linear-gradient'
import React from 'react'
import { Image, StyleSheet, Text, View } from 'react-native'
import { DISPLAY } from '../lib/fonts'

export const MIX_COLORS = ['#e8e337', '#ff5a3c', '#37c871', '#5aa9ff', '#ff9ec4', '#c9b8ff', '#f0a030', '#7fd6d0']

/** One cover series for every mix: colour band, photo tinted in that colour, big number or name. */
export function MixArtwork({ label, word, color, cover, size }: { label: string; word: string; color: string; cover?: string; size: number }): JSX.Element {
  const band = Math.round(size * 0.18)
  const big = word.length <= 2
  // long names shrink so they never run out of the cover
  const longest = Math.max(...word.split(/\s+/).map((w) => w.length), 1)
  const fontSize = big ? size * 0.46 : Math.min(size * 0.14, (size * 0.98) / longest)
  return (
    <View style={{ width: size, height: size, borderRadius: 8, overflow: 'hidden', backgroundColor: color }}>
      <View style={{ position: 'absolute', left: 0, right: 0, top: band, bottom: 0, backgroundColor: '#000' }}>
        {cover ? <Image source={{ uri: cover }} style={StyleSheet.absoluteFill} resizeMode="cover" /> : null}
        <View style={[StyleSheet.absoluteFill, { backgroundColor: color, opacity: cover ? 0.42 : 0.55 }]} />
        <LinearGradient colors={['transparent', 'rgba(0,0,0,0.72)']} locations={[0.25, 1]} style={StyleSheet.absoluteFill} />
      </View>
      <View style={{ height: band, justifyContent: 'center', paddingHorizontal: size * 0.07 }}>
        <Text numberOfLines={1} style={{ color: '#0b0b0d', fontSize: Math.max(10, size * 0.088), fontWeight: '900' }}>{label}</Text>
      </View>
      <Text
        numberOfLines={big ? 1 : 3}
        style={{
          position: 'absolute',
          left: size * 0.07,
          right: 4,
          bottom: big ? size * 0.02 : size * 0.07,
          color: '#fff',
          fontFamily: DISPLAY,
          fontSize,
          lineHeight: fontSize * (big ? 1.08 : 1.15)
        }}
      >
        {word}
      </Text>
    </View>
  )
}
