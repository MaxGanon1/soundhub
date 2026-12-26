import React, { useEffect, useRef, useState } from 'react'
import { Animated, Easing, StyleSheet, Text, View } from 'react-native'
import { useColors, useTheme } from '../store/theme'
import { BrandLogo } from './BrandLogo'

export function LaunchIntro(): JSX.Element | null {
  const c = useColors()
  const launchEffects = useTheme((s) => s.launchEffects)
  const [visible, setVisible] = useState(true)

  const overlayOpacity = useRef(new Animated.Value(1)).current
  const logoScale = useRef(new Animated.Value(launchEffects ? 0.6 : 0.96)).current
  const logoOpacity = useRef(new Animated.Value(launchEffects ? 0 : 1)).current
  const wordY = useRef(new Animated.Value(launchEffects ? 18 : 0)).current
  const wordOpacity = useRef(new Animated.Value(0)).current
  const ring1Scale = useRef(new Animated.Value(0.65)).current
  const ring1Opacity = useRef(new Animated.Value(0.45)).current
  const ring2Scale = useRef(new Animated.Value(0.65)).current
  const ring2Opacity = useRef(new Animated.Value(0.32)).current

  useEffect(() => {
    if (!launchEffects) {
      const t = setTimeout(() => {
        Animated.timing(overlayOpacity, {
          toValue: 0,
          duration: 280,
          useNativeDriver: true
        }).start(() => setVisible(false))
      }, 140)
      return () => clearTimeout(t)
    }

    Animated.parallel([
      Animated.spring(logoScale, {
        toValue: 1,
        damping: 13,
        stiffness: 180,
        mass: 0.8,
        useNativeDriver: true
      }),
      Animated.timing(logoOpacity, {
        toValue: 1,
        duration: 280,
        useNativeDriver: true
      }),
      Animated.timing(wordOpacity, {
        toValue: 1,
        duration: 380,
        delay: 140,
        useNativeDriver: true
      }),
      Animated.timing(wordY, {
        toValue: 0,
        duration: 420,
        delay: 140,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true
      }),
      Animated.timing(ring1Scale, {
        toValue: 2.15,
        duration: 950,
        easing: Easing.out(Easing.quad),
        useNativeDriver: true
      }),
      Animated.timing(ring1Opacity, {
        toValue: 0,
        duration: 950,
        easing: Easing.out(Easing.quad),
        useNativeDriver: true
      }),
      Animated.sequence([
        Animated.delay(180),
        Animated.parallel([
          Animated.timing(ring2Scale, {
            toValue: 2.35,
            duration: 900,
            easing: Easing.out(Easing.quad),
            useNativeDriver: true
          }),
          Animated.timing(ring2Opacity, {
            toValue: 0,
            duration: 900,
            easing: Easing.out(Easing.quad),
            useNativeDriver: true
          })
        ])
      ])
    ]).start()

    const exitTimer = setTimeout(() => {
      Animated.parallel([
        Animated.timing(logoScale, {
          toValue: 1.14,
          duration: 280,
          easing: Easing.in(Easing.cubic),
          useNativeDriver: true
        }),
        Animated.timing(overlayOpacity, {
          toValue: 0,
          duration: 320,
          easing: Easing.out(Easing.cubic),
          useNativeDriver: true
        })
      ]).start(() => setVisible(false))
    }, 980)

    return () => clearTimeout(exitTimer)
  }, [
    launchEffects,
    logoOpacity,
    logoScale,
    overlayOpacity,
    ring1Opacity,
    ring1Scale,
    ring2Opacity,
    ring2Scale,
    wordOpacity,
    wordY
  ])

  if (!visible) return null

  return (
    <Animated.View
      pointerEvents="auto"
      style={[
        styles.root,
        {
          backgroundColor: c.bg,
          opacity: overlayOpacity
        }
      ]}
    >
      {launchEffects && (
        <>
          <View
            pointerEvents="none"
            style={[
              styles.glow,
              {
                backgroundColor: c.accent,
                opacity: c.isLight ? 0.14 : 0.22
              }
            ]}
          />
          <Animated.View
            pointerEvents="none"
            style={[
              styles.ring,
              {
                borderColor: c.accent,
                opacity: ring1Opacity,
                transform: [{ scale: ring1Scale }]
              }
            ]}
          />
          <Animated.View
            pointerEvents="none"
            style={[
              styles.ring,
              {
                borderColor: c.accent,
                opacity: ring2Opacity,
                transform: [{ scale: ring2Scale }]
              }
            ]}
          />
        </>
      )}

      <Animated.View
        style={{
          opacity: logoOpacity,
          transform: [{ scale: logoScale }],
          shadowColor: c.accent,
          shadowOpacity: 0.55,
          shadowRadius: 28,
          shadowOffset: { width: 0, height: 0 }
        }}
      >
        <BrandLogo color={c.accent} size={96} />
      </Animated.View>

      <Animated.View
        style={{
          marginTop: 18,
          opacity: launchEffects ? wordOpacity : 1,
          transform: [{ translateY: wordY }]
        }}
      >
        <Text style={[styles.word, { color: c.fg }]}>
          Sound<Text style={{ color: c.accent, fontWeight: '900' }}>Hub</Text>
        </Text>
      </Animated.View>
    </Animated.View>
  )
}

const styles = StyleSheet.create({
  root: {
    ...StyleSheet.absoluteFillObject,
    zIndex: 250,
    elevation: 40,
    alignItems: 'center',
    justifyContent: 'center'
  },
  glow: {
    position: 'absolute',
    width: 260,
    height: 260,
    borderRadius: 130
  },
  ring: {
    position: 'absolute',
    width: 120,
    height: 120,
    borderRadius: 60,
    borderWidth: 2
  },
  word: {
    fontSize: 30,
    fontWeight: '900',
    letterSpacing: -0.6
  }
})
