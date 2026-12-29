import { tx } from '../lib/i18n'
import AsyncStorage from '@react-native-async-storage/async-storage'
import { LinearGradient } from 'expo-linear-gradient'
import { ChevronUp, Heart, ListPlus, Play, X } from 'lucide-react-native'
import React, { memo, useEffect, useRef, useState } from 'react'
import { ActivityIndicator, Animated, BackHandler, Dimensions, Image, PanResponder, StyleSheet, Text, TouchableOpacity, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { hapticLight } from '../lib/haptics'
import { newSongs } from '../lib/wave'
import { useLibrary } from '../store/library'
import { usePlayer } from '../store/player'
import { useStats } from '../store/stats'
import { useColors, useTheme } from '../store/theme'
import type { Track } from '../types'
import { SnackBar } from './SnackBar'

const SEEN = 'soundhub-feed-seen'
const LISTENED = 20

// ponytail: the first chorus is guessed by length; ask YouTube for its "most replayed" part if the guess turns out poor
export const brightPart = (t: Track): number => (t.duration > 60 ? Math.min(60, Math.max(20, Math.round(t.duration * 0.28))) : 0)

const Card = memo(function Card({ track, height, top, bottom }: { track: Track; height: number; top: number; bottom: number }): JSX.Element {
  const c = useColors()
  const ru = useTheme((s) => s.lang) === 'ru'
  const liked = useLibrary((s) => s.likedIds.includes(track.id))
  const mine = usePlayer((s) => s.queue[s.index]?.id === track.id)
  const paused = usePlayer((s) => s.queue[s.index]?.id === track.id && !s.playing && !s.buffering)
  const loading = usePlayer((s) => s.queue[s.index]?.id === track.id && s.buffering)
  const done = usePlayer((s) => (s.queue[s.index]?.id === track.id && s.duration ? s.position / s.duration : 0))
  const art = Math.min(Dimensions.get('window').width - 56, height * 0.46)
  return (
    <View style={{ height, justifyContent: 'center' }}>
      {track.cover ? <Image source={{ uri: track.cover }} blurRadius={45} style={[StyleSheet.absoluteFill, { opacity: 0.65 }]} /> : null}
      <LinearGradient colors={['rgba(0,0,0,0.35)', 'rgba(0,0,0,0.15)', 'rgba(0,0,0,0.85)']} style={StyleSheet.absoluteFill} />
      <TouchableOpacity
        activeOpacity={0.95}
        accessibilityLabel={paused ? (tx('Слушать', 'Play')) : tx('Пауза', 'Pause')}
        onPress={() => void usePlayer.getState().toggle()}
        style={{ alignSelf: 'center', marginTop: top, marginBottom: bottom + 150 }}
      >
        <View style={{ width: art, height: art, borderRadius: 14, backgroundColor: '#222', overflow: 'hidden', alignItems: 'center', justifyContent: 'center' }}>
          {track.cover ? <Image source={{ uri: track.cover }} style={StyleSheet.absoluteFill} /> : null}
          {(paused || loading) && (
            <View style={styles.state}>{loading ? <ActivityIndicator color="#fff" size="large" /> : <Play size={34} color="#fff" fill="#fff" style={{ marginLeft: 4 }} />}</View>
          )}
        </View>
      </TouchableOpacity>
      <View style={[styles.info, { bottom: bottom + 28 }]}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
          <View style={{ flex: 1 }}>
            <Text numberOfLines={2} style={{ color: '#fff', fontSize: 25, lineHeight: 30, fontWeight: '900' }}>{track.title}</Text>
            <Text numberOfLines={1} style={{ color: 'rgba(255,255,255,0.78)', fontSize: 16, marginTop: 4 }}>{track.artist}</Text>
          </View>
          <TouchableOpacity accessibilityLabel={tx('Другие действия', 'More')} onPress={() => usePlayer.getState().setActionTrack(track)} style={styles.round}>
            <ListPlus size={24} color="#fff" />
          </TouchableOpacity>
          <TouchableOpacity
            accessibilityLabel={liked ? (tx('Убрать из любимых', 'Unlike')) : tx('Нравится', 'Like')}
            onPress={() => {
              hapticLight()
              useLibrary.getState().toggleLike(track)
            }}
            style={[styles.round, { backgroundColor: liked ? c.accent : 'rgba(255,255,255,0.18)' }]}
          >
            <Heart size={26} color={liked ? c.onAccent : '#fff'} fill={liked ? c.onAccent : 'none'} />
          </TouchableOpacity>
        </View>
        <View style={{ height: 3, borderRadius: 2, backgroundColor: 'rgba(255,255,255,0.25)', marginTop: 16, overflow: 'hidden' }}>
          <View style={{ height: 3, width: `${mine ? Math.min(100, done * 100) : 0}%`, backgroundColor: '#fff' }} />
        </View>
      </View>
    </View>
  )
})

/** New songs one after another: swipe up for the next, the bright part plays at once. */
export function Feed(): JSX.Element | null {
  const open = usePlayer((s) => s.feed)
  return open ? <FeedPage /> : null
}

function FeedPage(): JSX.Element {
  const ru = useTheme((s) => s.lang) === 'ru'
  const insets = useSafeAreaInsets()
  const [height, setHeight] = useState(0)
  const [list, setList] = useState<Track[]>([])
  const [failed, setFailed] = useState(false)
  const [hint, setHint] = useState(true)
  // the player knows which song it is, the cards only follow
  const index = usePlayer((s) => s.index)
  const y = useRef(new Animated.Value(0)).current
  const page = useRef(0)
  const before = useRef(0) // way of the finger before the swipe was recognised; in a quick flick that is nearly all of it
  const songs = useRef<Track[]>([])
  const seen = useRef<string[]>([])
  const busy = useRef(false)

  const more = async (): Promise<void> => {
    if (busy.current) return
    busy.current = true
    setFailed(false)
    try {
      const fresh = await newSongs(songs.current, seen.current)
      if (!fresh.length) throw new Error('empty')
      useLibrary.getState().rememberTracks(fresh)
      const first = !songs.current.length
      songs.current = [...songs.current, ...fresh]
      setList(songs.current)
      if (first) show(0)
      else usePlayer.setState((s) => (s.feed ? { queue: songs.current } : s))
      // a short first batch leaves nothing to swipe to
      if (usePlayer.getState().index >= songs.current.length - 4) setTimeout(() => void more(), 0)
    } catch {
      setFailed(true)
    } finally {
      busy.current = false
    }
  }

  const show = (i: number): void => {
    const t = songs.current[i]
    if (!t || !usePlayer.getState().feed) return
    void usePlayer.getState().playQueue(songs.current, i, true, brightPart(t))
  }

  const settle = (): void => {
    Animated.timing(y, { toValue: -usePlayer.getState().index * page.current, duration: 220, useNativeDriver: true }).start()
  }
  const ready = height > 0 && list.length > 0
  // swiped to or reached by itself, every song goes through here
  useEffect(() => {
    const t = songs.current[index]
    if (!ready || !t) return
    settle()
    if (index > 0) setHint(false)
    seen.current = [t.id, ...seen.current.filter((x) => x !== t.id)].slice(0, 600)
    void AsyncStorage.setItem(SEEN, JSON.stringify(seen.current)).catch(() => undefined)
    if (index >= songs.current.length - 4) void more()
  }, [index, height, ready])
  const pan = useRef(
    PanResponder.create({
      onMoveShouldSetPanResponderCapture: (_, g) => {
        before.current = g.dy
        return Math.abs(g.dy) > 8 && Math.abs(g.dy) > Math.abs(g.dx)
      },
      onPanResponderTerminationRequest: () => false,
      onPanResponderMove: (_, g) => {
        const i = usePlayer.getState().index
        const dy = before.current + g.dy
        const edge = !songs.current[dy < 0 ? i + 1 : i - 1]
        y.setValue(-i * page.current + (edge ? dy / 4 : dy))
      },
      onPanResponderRelease: (_, g) => {
        const dy = before.current + g.dy
        const step = dy < -page.current * 0.18 || g.vy < -0.35 ? 1 : dy > page.current * 0.18 || g.vy > 0.35 ? -1 : 0
        const to = usePlayer.getState().index + step
        if (step && songs.current[to]) show(to)
        else {
          settle()
          if (step > 0) void more()
        }
      },
      onPanResponderTerminate: settle
    })
  ).current

  useEffect(() => {
    void AsyncStorage.getItem(SEEN)
      .then((v) => {
        seen.current = JSON.parse(v ?? '[]') as string[]
      })
      .catch(() => undefined)
      .then(more)
    const back = BackHandler.addEventListener('hardwareBackPress', () => {
      if (usePlayer.getState().actionTrack) return false
      void usePlayer.getState().closeFeed()
      return true
    })
    // songs swiped away do not count as listened to; the ones that stayed do, and the wave learns from them
    let counted = ''
    const off = usePlayer.subscribe((s) => {
      const t = s.queue[s.index]
      if (!s.feed || !t) return
      if (counted !== t.id && s.playing && s.position > brightPart(t) + LISTENED) {
        counted = t.id
        useStats.getState().recordPlay(t)
        useLibrary.getState().pushRecent(t)
      }
    })
    return () => {
      back.remove()
      off()
    }
  }, [])

  return (
    <View style={styles.root} onLayout={(e) => {
        page.current = Math.round(e.nativeEvent.layout.height)
        setHeight(page.current)
      }}
    >
      {ready && (
        <Animated.View {...pan.panHandlers} style={[StyleSheet.absoluteFill, { height: height * list.length, transform: [{ translateY: y }] }]}>
          {list.map((t, i) =>
            Math.abs(i - index) > 1 ? null : (
              <View key={t.id} style={{ position: 'absolute', left: 0, right: 0, top: i * height }}>
                <Card track={t} height={height} top={insets.top} bottom={insets.bottom} />
              </View>
            )
          )}
        </Animated.View>
      )}
      {!list.length && (
        <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', gap: 16, padding: 32 }}>
          {failed ? (
            <>
              <Text style={{ color: '#fff', fontSize: 16, textAlign: 'center' }}>{tx('Не получилось найти новые песни. Проверь интернет.', 'Could not find new songs. Check your connection.')}</Text>
              <TouchableOpacity onPress={() => void more()} style={[styles.pill, { backgroundColor: '#fff' }]}>
                <Text style={{ color: '#000', fontWeight: '800' }}>{tx('Ещё раз', 'Try again')}</Text>
              </TouchableOpacity>
            </>
          ) : (
            <>
              <ActivityIndicator color="#fff" size="large" />
              <Text style={{ color: 'rgba(255,255,255,0.7)', fontSize: 14 }}>{tx('Ищем песни, которых ты ещё не слышал', 'Looking for songs you have not heard yet')}</Text>
            </>
          )}
        </View>
      )}
      <View pointerEvents="box-none" style={[styles.bar, { top: insets.top + 8 }]}>
        <TouchableOpacity accessibilityLabel={tx('Закрыть ленту', 'Close')} onPress={() => void usePlayer.getState().closeFeed()} style={styles.round}>
          <X size={22} color="#fff" />
        </TouchableOpacity>
        <Text style={{ flex: 1, textAlign: 'center', color: '#fff', fontSize: 16, fontWeight: '800' }}>{tx('Новое для тебя', 'New for you')}</Text>
        <TouchableOpacity disabled={!list.length} onPress={() => void usePlayer.getState().closeFeed(true)} style={[styles.pill, { opacity: list.length ? 1 : 0 }]}>
          <Text style={{ color: '#fff', fontSize: 13, fontWeight: '800' }}>{tx('Целиком', 'Full song')}</Text>
        </TouchableOpacity>
      </View>
      {hint && list.length > 0 && (
        <View pointerEvents="none" style={[styles.hint, { bottom: insets.bottom + 2 }]}>
          <ChevronUp size={18} color="rgba(255,255,255,0.75)" />
          <Text style={{ color: 'rgba(255,255,255,0.75)', fontSize: 12 }}>{tx('Листай вверх', 'Swipe up')}</Text>
        </View>
      )}
      <SnackBar bottom={insets.bottom + 140} />
    </View>
  )
}

const styles = StyleSheet.create({
  root: { ...StyleSheet.absoluteFillObject, backgroundColor: '#0b0b0d', zIndex: 60, elevation: 60 },
  state: { width: 78, height: 78, borderRadius: 39, backgroundColor: 'rgba(0,0,0,0.55)', alignItems: 'center', justifyContent: 'center' },
  info: { position: 'absolute', left: 22, right: 22 },
  round: { width: 52, height: 52, borderRadius: 26, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(255,255,255,0.18)' },
  pill: { height: 40, borderRadius: 20, paddingHorizontal: 16, justifyContent: 'center', backgroundColor: 'rgba(255,255,255,0.18)' },
  bar: { position: 'absolute', left: 14, right: 14, flexDirection: 'row', alignItems: 'center' },
  hint: { position: 'absolute', left: 0, right: 0, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 4 }
})
