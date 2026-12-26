import { Pause, Play, SkipForward } from 'lucide-react-native'
import React, { useMemo, useRef } from 'react'
import { ActivityIndicator, Animated, Image, PanResponder, StyleSheet, Text, TouchableOpacity, View } from 'react-native'
import { useCurrentTrack, usePlayer } from '../store/player'
import { useRemoteDevice } from '../store/devices'
import { useColors } from '../store/theme'
import { Cover } from './Cover'

export function MiniPlayer(): JSX.Element | null {
  const c = useColors()
  const track = useCurrentTrack()
  const remote = useRemoteDevice()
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

  // While another device plays, its card takes this place
  if (!track || remote?.isPlaying) return null
  const pct = duration > 0 ? Math.min(100, (position / duration) * 100) : 0

  return (
    <Animated.View
      {...swipe.panHandlers}
      style={[
        styles.bar,
        {
          transform: [{ translateX: slideX }, { translateY: liftY }]
        }
      ]}
    >
      {/* The card takes its colour from the artwork; the lighter part is the progress. */}
      {track.cover ? <Image source={{ uri: track.cover }} blurRadius={40} style={styles.tint} resizeMode="cover" /> : null}
      <View style={[StyleSheet.absoluteFill, { backgroundColor: 'rgba(14,14,17,0.62)' }]} />
      <View style={[styles.progress, { width: `${pct}%` }]} />
      <TouchableOpacity activeOpacity={0.88} onPress={() => openFull(true)} style={styles.content}>
        <Cover uri={track.cover} size={46} radius={7} />
        <View style={styles.meta}>
          <Text numberOfLines={1} style={styles.title}>{track.title}</Text>
          <Text numberOfLines={1} style={styles.artist}>{track.artist}</Text>
        </View>
        <TouchableOpacity
          onPress={(e) => {
            e.stopPropagation()
            void toggle()
          }}
          style={[styles.playBtn, { backgroundColor: c.accent }]}
        >
          {buffering ? (
            <ActivityIndicator size="small" color={c.onAccent} />
          ) : playing ? (
            <Pause size={18} color={c.onAccent} fill={c.onAccent} />
          ) : (
            <Play size={18} color={c.onAccent} fill={c.onAccent} style={{ marginLeft: 2 }} />
          )}
        </TouchableOpacity>
        <TouchableOpacity
          onPress={(e) => {
            e.stopPropagation()
            void next()
          }}
          style={styles.iconBtn}
        >
          <SkipForward size={22} color="#fff" fill="#fff" />
        </TouchableOpacity>
      </TouchableOpacity>
    </Animated.View>
  )
}

const styles = StyleSheet.create({
  bar: {
    marginHorizontal: 10,
    marginBottom: 8,
    borderRadius: 10,
    overflow: 'hidden',
    backgroundColor: '#1c1c20'
  },
  content: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 8,
    gap: 10
  },
  tint: { ...StyleSheet.absoluteFillObject, transform: [{ scale: 1.4 }] },
  progress: { position: 'absolute', left: 0, top: 0, bottom: 0, backgroundColor: 'rgba(255,255,255,0.13)' },
  meta: {
    flex: 1,
    minWidth: 0
  },
  title: {
    color: '#fff',
    fontSize: 15,
    fontWeight: '600'
  },
  artist: {
    color: 'rgba(255,255,255,0.72)',
    fontSize: 13,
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
  }
})
