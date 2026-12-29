import { tx } from '../lib/i18n'
import { Heart, HeartOff, ListStart } from 'lucide-react-native'
import React, { useMemo, useRef, useState } from 'react'
import { Animated, PanResponder, StyleSheet, View } from 'react-native'
import { hapticLight } from '../lib/haptics'
import { useLibrary } from '../store/library'
import { usePlayer } from '../store/player'
import { showSnack } from '../store/snack'
import { useColors, useTheme } from '../store/theme'
import type { Track } from '../types'

const FIRE = 76
const MAX = 116

/** Drag a song right to play it next, left to like it or take the like back. A short drag does nothing. */
export function SwipeRow({ track, children }: { track: Track; children: React.ReactNode }): JSX.Element {
  const c = useColors()
  const x = useRef(new Animated.Value(0)).current
  // the coloured sides exist only while the finger moves: a list may have hundreds of rows
  const [side, setSide] = useState<0 | 1 | -1>(0)
  const [ready, setReady] = useState(false)
  const now = useRef({ track, side: 0, ready: false })
  now.current.track = track

  const pan = useMemo(() => {
    const back = (): void =>
      Animated.timing(x, { toValue: 0, duration: 180, useNativeDriver: true }).start(() => {
        now.current.side = 0
        setSide(0)
      })
    const arm = (on: boolean): void => {
      if (on === now.current.ready) return
      now.current.ready = on
      setReady(on)
      if (on) hapticLight()
    }
    return PanResponder.create({
      onMoveShouldSetPanResponderCapture: (_, g) => Math.abs(g.dx) > 14 && Math.abs(g.dx) > Math.abs(g.dy) * 2,
      onPanResponderTerminationRequest: () => false,
      onPanResponderMove: (_, g) => {
        const s = g.dx > 0 ? 1 : -1
        if (s !== now.current.side) {
          now.current.side = s
          setSide(s)
        }
        const d = Math.min(MAX, Math.abs(g.dx) * 0.9)
        x.setValue(d * s)
        arm(d >= FIRE)
      },
      onPanResponderRelease: () => {
        const { ready: fire, side: s, track: t } = now.current
        arm(false)
        back()
        if (!fire) return
        const ru = useTheme.getState().lang === 'ru'
        if (s > 0) {
          usePlayer.getState().playNext(t)
          showSnack(tx('Сыграет следующей', 'Will play next'))
        } else if (useLibrary.getState().toggleLike(t)) showSnack(tx('Добавлено в любимые', 'Added to Liked'))
      },
      onPanResponderTerminate: () => {
        arm(false)
        back()
      }
    })
  }, [x])

  const liked = side < 0 && useLibrary.getState().likedIds.includes(track.id)
  const Icon = side > 0 ? ListStart : liked ? HeartOff : Heart
  return (
    <View style={{ overflow: 'hidden', marginHorizontal: -8 }} {...pan.panHandlers}>
      <Animated.View style={{ transform: [{ translateX: x }] }}>
        {children}
        {side !== 0 && (
          <View style={[styles.pane, side > 0 ? { right: '100%', alignItems: 'flex-end' } : { left: '100%', alignItems: 'flex-start' }, { backgroundColor: ready ? c.accent : c.surface2 }]}>
            <Icon size={22} color={ready ? c.onAccent : c.muted} />
          </View>
        )}
      </Animated.View>
    </View>
  )
}

const styles = StyleSheet.create({
  pane: { position: 'absolute', top: 2, bottom: 2, width: 200, borderRadius: 10, justifyContent: 'center', paddingHorizontal: 26 }
})
