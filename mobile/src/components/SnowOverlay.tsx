import React, { useEffect, useMemo, useRef } from 'react'
import { Animated, Dimensions, Easing, StyleSheet, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { useColors, useTheme } from '../store/theme'

const { width: W, height: H } = Dimensions.get('window')

interface FlakeSpec {
  id: number
  x: number
  size: number
  opacity: number
  duration: number
  sway: number
  delay: number
}

const GARLAND_COUNT = 9

function SnowFlake({ spec, color }: { spec: FlakeSpec; color: string }): JSX.Element {
  const y = useRef(new Animated.Value(-20)).current
  const sway = useRef(new Animated.Value(0)).current

  useEffect(() => {
    const fallAnim = Animated.loop(
      Animated.sequence([
        Animated.delay(spec.delay),
        Animated.timing(y, {
          toValue: H + 30,
          duration: spec.duration,
          easing: Easing.linear,
          useNativeDriver: true
        }),
        Animated.timing(y, {
          toValue: -20,
          duration: 0,
          useNativeDriver: true
        })
      ])
    )
    const swayAnim = Animated.loop(
      Animated.sequence([
        Animated.timing(sway, {
          toValue: spec.sway,
          duration: 2400 + (spec.id % 5) * 420,
          easing: Easing.inOut(Easing.sin),
          useNativeDriver: true
        }),
        Animated.timing(sway, {
          toValue: -spec.sway,
          duration: 2400 + (spec.id % 5) * 420,
          easing: Easing.inOut(Easing.sin),
          useNativeDriver: true
        })
      ])
    )
    fallAnim.start()
    swayAnim.start()
    return () => {
      fallAnim.stop()
      swayAnim.stop()
    }
  }, [spec, sway, y])

  return (
    <Animated.View
      style={{
        position: 'absolute',
        left: spec.x,
        top: 0,
        width: spec.size,
        height: spec.size,
        borderRadius: spec.size / 2,
        backgroundColor: color,
        opacity: spec.opacity,
        transform: [{ translateY: y }, { translateX: sway }]
      }}
    />
  )
}

function GarlandBulb({ color, delay }: { color: string; delay: number }): JSX.Element {
  const op = useRef(new Animated.Value(0.25)).current
  useEffect(() => {
    const loop = Animated.loop(
      Animated.sequence([
        Animated.delay(delay),
        Animated.timing(op, { toValue: 0.78, duration: 900, useNativeDriver: true }),
        Animated.timing(op, { toValue: 0.22, duration: 1100, useNativeDriver: true })
      ])
    )
    loop.start()
    return () => loop.stop()
  }, [delay, op])

  return (
    <Animated.View
      style={{
        width: 5.5,
        height: 5.5,
        borderRadius: 2.75,
        backgroundColor: color,
        opacity: op,
        shadowColor: color,
        shadowOpacity: 0.7,
        shadowRadius: 4,
        shadowOffset: { width: 0, height: 0 }
      }}
    />
  )
}

export function SnowOverlay(): JSX.Element | null {
  const snowEffect = useTheme((s) => s.snowEffect)
  const c = useColors()
  const insets = useSafeAreaInsets()

  const flakes = useMemo<FlakeSpec[]>(() => {
    return Array.from({ length: 26 }, (_, i) => {
      const seed = (i * 9301 + 49297) % 233280
      const r = seed / 233280
      const r2 = ((i * 4241 + 17291) % 233280) / 233280
      return {
        id: i,
        x: Math.round(r * (W - 12)),
        size: 3 + (i % 6),
        opacity: 0.28 + r2 * 0.5,
        duration: 6800 + Math.round(r2 * 7200),
        sway: 10 + Math.round(r * 18),
        delay: Math.round(((i * 317) % 100) * 85)
      }
    })
  }, [])

  if (!snowEffect) return null

  const bulbPalette = [c.accent, '#fde68a', '#bae6fd', '#f9a8d4']
  const flakeColor = c.isLight ? '#94a3b8' : '#ffffff'

  return (
    <View pointerEvents="none" style={styles.root}>
      {/* Subtle festive twinkling garland strip tucked cleanly along top edge */}
      <View style={[styles.garland, { top: Math.max(insets.top - 4, 2) }]}>
        {Array.from({ length: GARLAND_COUNT }, (_, i) => (
          <GarlandBulb
            key={i}
            color={bulbPalette[i % bulbPalette.length]}
            delay={(i % 4) * 260}
          />
        ))}
      </View>

      {flakes.map((spec) => (
        <SnowFlake key={spec.id} spec={spec} color={flakeColor} />
      ))}
    </View>
  )
}

const styles = StyleSheet.create({
  root: {
    ...StyleSheet.absoluteFillObject,
    zIndex: 150,
    elevation: 15
  },
  garland: {
    position: 'absolute',
    left: 16,
    right: 16,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center'
  }
})
