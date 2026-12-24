import { Music2, Pause, Play, SkipForward } from 'lucide-react-native'
import React, { useMemo, useRef } from 'react'
import { ActivityIndicator, Animated, Image, PanResponder, StyleSheet, Text, TouchableOpacity, View } from 'react-native'
import { useCurrentTrack, usePlayer } from '../store/player'
import { useColors } from '../store/theme'

export function MiniPlayer(): JSX.Element | null {
  const c = useColors()
  const track = useCurrentTrack()
  const playing = usePlayer((s) => s.playing)
  const buffering = usePlayer((s) => s.buffering)
  const position = usePlayer((s) => s.position)
  const duration = usePlayer((s) => s.duration)
  const toggle = usePlayer((s) => s.toggle)
  const next = usePlayer((s) => s.next)
  const openFull = usePlayer((s) => s.setFullPlayerOpen)

  const slideX = useRef(new Animated.Value(0)).current
  const liftY = useRef(new Animated.Value(0)).current
  const axisRef = useRef<'h' | 'v' | null>(null)

  const swipe = useMemo(
    () =>
      PanResponder.create({
        onMoveShouldSetPanResponderCapture: (_, g) =>
          (Math.abs(g.dx) > 12 && Math.abs(g.dx) > Math.abs(g.dy) * 1.1) ||
          (g.dy < -12 && Math.abs(g.dy) > Math.abs(g.dx) * 1.1),
        onPanResponderTerminationRequest: () => false,
        onPanResponderMove: (_, g) => {
          if (!axisRef.current) {
            axisRef.current = Math.abs(g.dx) >= Math.abs(g.dy) ? 'h' : 'v'
          }
          if (axisRef.current === 'h') {
            slideX.setValue(Math.max(-80, Math.min(80, g.dx * 0.55)))
          } else {
            liftY.setValue(Math.max(-32, Math.min(0, g.dy * 0.45)))
          }
        },
        onPanResponderRelease: (_, g) => {
          const axis = axisRef.current
          axisRef.current = null
          if (axis === 'h') {
            if (g.dx < -42 || g.vx < -0.45) void usePlayer.getState().next()
            else if (g.dx > 42 || g.vx > 0.45) void usePlayer.getState().prev()
            Animated.spring(slideX, {
              toValue: 0,
              damping: 20,
              stiffness: 260,
              useNativeDriver: true
            }).start()
          } else if (axis === 'v') {
            if (g.dy < -26 || g.vy < -0.35) usePlayer.getState().setFullPlayerOpen(true)
            Animated.spring(liftY, {
              toValue: 0,
              damping: 20,
              stiffness: 260,
              useNativeDriver: true
            }).start()
          }
        },
        onPanResponderTerminate: () => {
          axisRef.current = null
          Animated.spring(slideX, { toValue: 0, useNativeDriver: true }).start()
          Animated.spring(liftY, { toValue: 0, useNativeDriver: true }).start()
        }
      }),
    [slideX, liftY]
  )

  if (!track) return null
  const pct = duration > 0 ? Math.min(100, (position / duration) * 100) : 0
  const cardBg = c.isLight ? '#ffffff' : '#181822'

  return (
    <Animated.View
      {...swipe.panHandlers}
      style={[
        styles.bar,
        {
          backgroundColor: cardBg,
          borderColor: c.border,
          transform: [{ translateX: slideX }, { translateY: liftY }]
        }
      ]}
    >
      <TouchableOpacity activeOpacity={0.88} onPress={() => openFull(true)} style={styles.content}>
        {track.cover ? (
          <Image source={{ uri: track.cover }} style={styles.cover} />
        ) : (
          <View style={[styles.cover, { backgroundColor: c.surface2, alignItems: 'center', justifyContent: 'center' }]}>
            <Music2 size={18} color={c.muted} />
          </View>
        )}
        <View style={styles.meta}>
          <Text numberOfLines={1} style={[styles.title, { color: c.fg }]}>{track.title}</Text>
          <Text numberOfLines={1} style={[styles.artist, { color: c.muted }]}>{track.artist}</Text>
        </View>
        <TouchableOpacity
          onPress={(e) => {
            e.stopPropagation()
            void toggle()
          }}
          style={[styles.playBtn, { backgroundColor: c.accent }]}
        >
          {buffering ? (
            <ActivityIndicator size="small" color="#0b0b0b" />
          ) : playing ? (
            <Pause size={18} color="#0b0b0b" fill="#0b0b0b" />
          ) : (
            <Play size={18} color="#0b0b0b" fill="#0b0b0b" style={{ marginLeft: 2 }} />
          )}
        </TouchableOpacity>
        <TouchableOpacity
          onPress={(e) => {
            e.stopPropagation()
            void next()
          }}
          style={styles.iconBtn}
        >
          <SkipForward size={20} color={c.fg} />
        </TouchableOpacity>
      </TouchableOpacity>
      <View style={[styles.progressBg, { backgroundColor: c.surface2 }]}>
        <View style={[styles.progressFill, { width: `${pct}%`, backgroundColor: c.accent }]} />
      </View>
    </Animated.View>
  )
}

const styles = StyleSheet.create({
  bar: {
    marginHorizontal: 10,
    marginBottom: 8,
    borderRadius: 18,
    borderWidth: 1,
    overflow: 'hidden',
    shadowColor: '#000',
    shadowOpacity: 0.35,
    shadowRadius: 14,
    shadowOffset: { width: 0, height: 6 },
    elevation: 6
  },
  content: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 8,
    gap: 10
  },
  cover: {
    width: 44,
    height: 44,
    borderRadius: 10
  },
  meta: {
    flex: 1,
    minWidth: 0
  },
  title: {
    fontSize: 14,
    fontWeight: '700'
  },
  artist: {
    fontSize: 12,
    marginTop: 1
  },
  playBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center'
  },
  iconBtn: {
    width: 34,
    height: 34,
    alignItems: 'center',
    justifyContent: 'center'
  },
  progressBg: {
    height: 2.5,
    width: '100%'
  },
  progressFill: {
    height: 2.5
  }
})
