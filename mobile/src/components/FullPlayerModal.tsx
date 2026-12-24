import { LinearGradient } from 'expo-linear-gradient'
import {
  ChevronDown,
  Heart,
  Mic2,
  MoreHorizontal,
  Music2,
  Pause,
  Play,
  Radio,
  Repeat,
  Repeat1,
  Send,
  Shuffle,
  SkipBack,
  SkipForward,
  SlidersHorizontal
} from 'lucide-react-native'
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  ActivityIndicator,
  Animated,
  BackHandler,
  Dimensions,
  Image,
  PanResponder,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View
} from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { fetchLyrics } from '../lib/lyrics'
import { useLibrary } from '../store/library'
import { useCurrentTrack, usePlayer } from '../store/player'
import { useSocial } from '../store/social'
import { useColors, useTheme } from '../store/theme'
import type { LyricsResult } from '../types'

const { width: SCREEN_W, height: SCREEN_H } = Dimensions.get('window')
const ART_SIZE = Math.min(SCREEN_W - 44, Math.floor(SCREEN_H * 0.4))

function fmt(sec: number): string {
  const m = Math.floor((sec || 0) / 60)
  const s = Math.floor((sec || 0) % 60)
  return `${m}:${String(s).padStart(2, '0')}`
}

export function FullPlayerModal(): JSX.Element | null {
  const c = useColors()
  const insets = useSafeAreaInsets()
  const ru = useTheme((s) => s.lang) === 'ru'
  const ambientGradient = useTheme((s) => s.ambientGradient)
  const open = usePlayer((s) => s.fullPlayerOpen)
  const track = useCurrentTrack()
  const playing = usePlayer((s) => s.playing)
  const buffering = usePlayer((s) => s.buffering)
  const position = usePlayer((s) => s.position)
  const duration = usePlayer((s) => s.duration)
  const shuffle = usePlayer((s) => s.shuffle)
  const repeat = usePlayer((s) => s.repeat)
  const autoplayRadio = usePlayer((s) => s.autoplayRadio)
  const notice = usePlayer((s) => s.error)
  const liked = useLibrary((s) => (track ? s.likedIds.includes(track.id) : false))
  const signedIn = useSocial((s) => Boolean(s.status?.signedIn))

  const [mounted, setMounted] = useState(false)
  const [showLyrics, setShowLyrics] = useState(false)
  const [lyrics, setLyrics] = useState<LyricsResult | null>(null)
  const [lyricsLoading, setLyricsLoading] = useState(false)
  const [scrubPos, setScrubPos] = useState<number | null>(null)

  const translateY = useRef(new Animated.Value(SCREEN_H)).current
  const artX = useRef(new Animated.Value(0)).current
  const axisRef = useRef<'v' | 'h' | null>(null)
  const showLyricsRef = useRef(showLyrics)
  const isScrubbingRef = useRef(false)
  const insetsTopRef = useRef(insets.top)
  const durationRef = useRef(duration)
  const seekBarRef = useRef<View>(null)
  const seekRectRef = useRef({ x: 22, width: Math.max(1, SCREEN_W - 44) })
  const mountedRef = useRef(false)
  const dismissingRef = useRef(false)

  mountedRef.current = mounted
  showLyricsRef.current = showLyrics
  insetsTopRef.current = insets.top
  durationRef.current = duration

  const dismiss = useCallback((): void => {
    if (dismissingRef.current) return
    dismissingRef.current = true
    Animated.timing(translateY, {
      toValue: SCREEN_H,
      duration: 220,
      useNativeDriver: true
    }).start(() => {
      dismissingRef.current = false
      usePlayer.getState().setFullPlayerOpen(false)
      setMounted(false)
      artX.setValue(0)
    })
  }, [translateY, artX])

  useEffect(() => {
    if (open) {
      dismissingRef.current = false
      setMounted(true)
      translateY.setValue(SCREEN_H)
      artX.setValue(0)
      Animated.spring(translateY, {
        toValue: 0,
        damping: 26,
        stiffness: 260,
        mass: 0.9,
        useNativeDriver: true
      }).start()
    } else if (mountedRef.current && !dismissingRef.current) {
      Animated.timing(translateY, {
        toValue: SCREEN_H,
        duration: 200,
        useNativeDriver: true
      }).start(() => {
        setMounted(false)
        artX.setValue(0)
      })
    }
  }, [open, translateY, artX])

  useEffect(() => {
    if (!open) return
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      dismiss()
      return true
    })
    return () => sub.remove()
  }, [open, dismiss])

  const sheetPan = useMemo(
    () =>
      PanResponder.create({
        onMoveShouldSetPanResponderCapture: (_, g) => {
          if (isScrubbingRef.current) return false
          const isVerticalDown = g.dy > 10 && Math.abs(g.dy) > Math.abs(g.dx) * 1.15
          const inHeaderZone = g.y0 < insetsTopRef.current + 115
          if (isVerticalDown && (!showLyricsRef.current || inHeaderZone)) {
            return true
          }
          if (!showLyricsRef.current && Math.abs(g.dx) > 14 && Math.abs(g.dx) > Math.abs(g.dy) * 1.2) {
            return true
          }
          return false
        },
        onPanResponderTerminationRequest: () => false,
        onPanResponderMove: (_, g) => {
          if (!axisRef.current) {
            axisRef.current = Math.abs(g.dy) >= Math.abs(g.dx) ? 'v' : 'h'
          }
          if (axisRef.current === 'v') {
            translateY.setValue(Math.max(0, g.dy))
          } else if (axisRef.current === 'h') {
            artX.setValue(g.dx * 0.45)
          }
        },
        onPanResponderRelease: (_, g) => {
          const axis = axisRef.current
          axisRef.current = null
          if (axis === 'v') {
            if (g.dy > 95 || g.vy > 0.65) {
              dismiss()
            } else {
              Animated.spring(translateY, {
                toValue: 0,
                damping: 24,
                stiffness: 260,
                useNativeDriver: true
              }).start()
            }
          } else if (axis === 'h') {
            if (g.dx < -60 || g.vx < -0.5) {
              void usePlayer.getState().next()
            } else if (g.dx > 60 || g.vx > 0.5) {
              void usePlayer.getState().prev()
            }
            Animated.spring(artX, {
              toValue: 0,
              damping: 22,
              stiffness: 240,
              useNativeDriver: true
            }).start()
          }
        },
        onPanResponderTerminate: () => {
          axisRef.current = null
          Animated.spring(translateY, { toValue: 0, useNativeDriver: true }).start()
          Animated.spring(artX, { toValue: 0, useNativeDriver: true }).start()
        }
      }),
    [translateY, artX, dismiss]
  )

  const computeScrubRatio = (pageX: number): number => {
    const { x, width } = seekRectRef.current
    return Math.min(1, Math.max(0, (pageX - x) / Math.max(1, width)))
  }

  const scrubResponder = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => true,
        onMoveShouldSetPanResponder: () => true,
        onPanResponderTerminationRequest: () => false,
        onPanResponderGrant: (e) => {
          isScrubbingRef.current = true
          const pageX = e.nativeEvent.pageX
          seekBarRef.current?.measureInWindow((x, _y, width) => {
            if (width > 0) seekRectRef.current = { x, width }
            const ratio = computeScrubRatio(pageX)
            setScrubPos(ratio * durationRef.current)
          })
          const ratio = computeScrubRatio(pageX)
          setScrubPos(ratio * durationRef.current)
        },
        onPanResponderMove: (e) => {
          const ratio = computeScrubRatio(e.nativeEvent.pageX)
          setScrubPos(ratio * durationRef.current)
        },
        onPanResponderRelease: (e) => {
          isScrubbingRef.current = false
          const ratio = computeScrubRatio(e.nativeEvent.pageX)
          setScrubPos(null)
          if (durationRef.current > 0) {
            void usePlayer.getState().seek(ratio * durationRef.current)
          }
        },
        onPanResponderTerminate: () => {
          isScrubbingRef.current = false
          setScrubPos(null)
        }
      }),
    []
  )

  useEffect(() => {
    if (!showLyrics || !track) return
    let alive = true
    setLyricsLoading(true)
    fetchLyrics(track.artist, track.title, track.duration)
      .then((res) => alive && setLyrics(res))
      .finally(() => alive && setLyricsLoading(false))
    return () => {
      alive = false
    }
  }, [showLyrics, track?.id])

  if (!mounted || !track) return null

  const backdropOpacity = translateY.interpolate({
    inputRange: [0, SCREEN_H],
    outputRange: [0.85, 0],
    extrapolate: 'clamp'
  })

  const sheetScale = translateY.interpolate({
    inputRange: [0, SCREEN_H],
    outputRange: [1, 0.95],
    extrapolate: 'clamp'
  })

  const shownPos = scrubPos ?? position
  const activeIdx = lyrics?.synced
    ? lyrics.lines.reduce((acc, ln, i) => (ln.time <= shownPos + 0.15 ? i : acc), -1)
    : -1
  const pct = duration > 0 ? Math.min(100, (shownPos / duration) * 100) : 0
  const RepeatIcon = repeat === 'one' ? Repeat1 : Repeat
  const activeLabel = track.matchedSource
    ? track.matchedSource === 'youtube' ? 'YOUTUBE MUSIC' : 'SOUNDCLOUD'
    : track.source === 'youtube' ? 'YOUTUBE MUSIC' : track.source.toUpperCase()

  const pillBg = c.isLight ? 'rgba(0,0,0,0.07)' : 'rgba(255,255,255,0.10)'
  const activePillBg = c.isLight ? 'rgba(0,0,0,0.10)' : `${c.accent}24`

  return (
    <View style={styles.overlay} pointerEvents="box-none">
      <Animated.View
        pointerEvents="none"
        style={[StyleSheet.absoluteFillObject, { backgroundColor: '#000', opacity: backdropOpacity }]}
      />

      <Animated.View
        {...sheetPan.panHandlers}
        style={[
          styles.sheet,
          {
            backgroundColor: c.bg,
            transform: [{ translateY }, { scale: sheetScale }]
          }
        ]}
      >
        {ambientGradient && (
          <View pointerEvents="none" style={StyleSheet.absoluteFillObject}>
            {track.cover ? (
              <Image
                source={{ uri: track.cover }}
                blurRadius={55}
                style={[StyleSheet.absoluteFillObject, { opacity: c.isLight ? 0.22 : 0.42 }]}
              />
            ) : null}
            <LinearGradient
              colors={
                c.isLight
                  ? [`${c.accent}28`, `${c.bg}e6`, c.bg]
                  : [`${c.accent}38`, `${c.bg}cc`, c.bg]
              }
              locations={[0, 0.48, 0.86]}
              style={StyleSheet.absoluteFillObject}
            />
          </View>
        )}

        <View
          style={[
            styles.inner,
            {
              paddingTop: Math.max(insets.top + 8, 52),
              paddingBottom: Math.max(insets.bottom + 14, 24)
            }
          ]}
        >
          {/* Grabber + header */}
          <View>
            <View style={styles.grabberWrap}>
              <View style={[styles.grabber, { backgroundColor: `${c.fg}45` }]} />
            </View>
            <View style={styles.topBar}>
              <TouchableOpacity onPress={dismiss} style={styles.topBtn}>
                <ChevronDown size={28} color={c.fg} />
              </TouchableOpacity>
              <View style={[styles.sourcePill, { backgroundColor: pillBg }]}>
                <Text style={[styles.topLabel, { color: `${c.fg}cc` }]}>{activeLabel}</Text>
              </View>
              <TouchableOpacity onPress={() => usePlayer.getState().setActionTrack(track)} style={styles.topBtn}>
                <MoreHorizontal size={22} color={c.fg} />
              </TouchableOpacity>
            </View>
          </View>

          {showLyrics ? (
            <ScrollView style={styles.lyricsBox} contentContainerStyle={{ paddingVertical: 20 }}>
              {lyricsLoading ? (
                <ActivityIndicator color={c.accent} size="large" />
              ) : lyrics?.instrumental ? (
                <Text style={[styles.emptyLyrics, { color: c.muted }]}>
                  {ru ? 'Инструментальный трек' : 'Instrumental track'}
                </Text>
              ) : lyrics?.synced ? (
                lyrics.lines.map((ln, i) => (
                  <TouchableOpacity key={`${ln.time}-${i}`} onPress={() => void usePlayer.getState().seek(ln.time)}>
                    <Text
                      style={[
                        styles.lyricLine,
                        { color: i === activeIdx ? c.fg : `${c.muted}90`, fontSize: i === activeIdx ? 22 : 18 }
                      ]}
                    >
                      {ln.text}
                    </Text>
                  </TouchableOpacity>
                ))
              ) : lyrics?.plain ? (
                <Text style={[styles.plainLyrics, { color: c.fg }]}>{lyrics.plain}</Text>
              ) : (
                <Text style={[styles.emptyLyrics, { color: c.muted }]}>
                  {ru ? 'Текст песни не найден' : 'No lyrics found'}
                </Text>
              )}
            </ScrollView>
          ) : (
            <View style={styles.artWrap}>
              <Animated.View style={{ transform: [{ translateX: artX }] }}>
                {track.cover ? (
                  <Image source={{ uri: track.cover }} style={styles.art} />
                ) : (
                  <View
                    style={[
                      styles.art,
                      { backgroundColor: c.surface2, alignItems: 'center', justifyContent: 'center' }
                    ]}
                  >
                    <Music2 size={72} color={c.muted} />
                  </View>
                )}
              </Animated.View>
            </View>
          )}

          {notice && (
            <Text style={{ color: c.accent, fontSize: 12, fontWeight: '600', textAlign: 'center', marginBottom: 8 }}>
              {notice}
            </Text>
          )}

          <View style={styles.infoRow}>
            <View style={{ flex: 1 }}>
              <Text numberOfLines={1} style={[styles.title, { color: c.fg }]}>{track.title}</Text>
              <Text numberOfLines={1} style={[styles.artist, { color: c.muted }]}>{track.artist}</Text>
            </View>
            <TouchableOpacity onPress={() => useLibrary.getState().toggleLike(track)} style={styles.likeBtn}>
              <Heart size={25} color={liked ? c.accent : c.fg} fill={liked ? c.accent : 'none'} />
            </TouchableOpacity>
          </View>

          {/* Drag-to-scrub Seek Bar */}
          <View
            ref={seekBarRef}
            {...scrubResponder.panHandlers}
            onLayout={() => {
              seekBarRef.current?.measureInWindow((x, _y, width) => {
                if (width > 0) seekRectRef.current = { x, width }
              })
            }}
            style={styles.seekTouch}
          >
            <View pointerEvents="none" style={[styles.seekBg, { backgroundColor: `${c.fg}24` }]}>
              <View style={[styles.seekFill, { width: `${pct}%`, backgroundColor: c.accent }]} />
            </View>
            <View pointerEvents="none" style={[styles.seekKnob, { left: `${pct}%`, backgroundColor: c.fg }]} />
          </View>
          <View style={styles.timeRow}>
            <Text style={[styles.timeText, { color: c.muted }]}>{fmt(shownPos)}</Text>
            <Text style={[styles.timeText, { color: c.muted }]}>{fmt(duration)}</Text>
          </View>

          {/* Main Controls */}
          <View style={styles.controls}>
            <TouchableOpacity onPress={() => usePlayer.getState().toggleShuffle()} style={styles.ctrlSide}>
              <Shuffle size={21} color={shuffle ? c.accent : c.muted} />
            </TouchableOpacity>
            <TouchableOpacity onPress={() => void usePlayer.getState().prev()} style={styles.ctrlBtn}>
              <SkipBack size={30} color={c.fg} fill={c.fg} />
            </TouchableOpacity>
            <TouchableOpacity
              onPress={() => void usePlayer.getState().toggle()}
              style={[styles.bigPlay, { backgroundColor: c.accent }]}
            >
              {buffering ? (
                <ActivityIndicator color="#0b0b0b" size="large" />
              ) : playing ? (
                <Pause size={32} color="#0b0b0b" fill="#0b0b0b" />
              ) : (
                <Play size={32} color="#0b0b0b" fill="#0b0b0b" style={{ marginLeft: 3 }} />
              )}
            </TouchableOpacity>
            <TouchableOpacity onPress={() => void usePlayer.getState().next()} style={styles.ctrlBtn}>
              <SkipForward size={30} color={c.fg} fill={c.fg} />
            </TouchableOpacity>
            <TouchableOpacity onPress={() => usePlayer.getState().cycleRepeat()} style={styles.ctrlSide}>
              <RepeatIcon size={21} color={repeat !== 'off' ? c.accent : c.muted} />
            </TouchableOpacity>
          </View>

          {/* Bottom Actions */}
          <View style={styles.bottomActions}>
            <TouchableOpacity
              onPress={() => setShowLyrics((v) => !v)}
              style={[styles.pillBtn, { backgroundColor: showLyrics ? activePillBg : pillBg }]}
            >
              <Mic2 size={16} color={showLyrics ? c.accent : c.muted} />
              <Text style={{ color: showLyrics ? c.accent : c.fg, fontSize: 12, fontWeight: '600' }}>
                {ru ? 'Текст' : 'Lyrics'}
              </Text>
            </TouchableOpacity>
            <TouchableOpacity
              onPress={() => usePlayer.getState().toggleRadio()}
              style={[styles.pillBtn, { backgroundColor: autoplayRadio ? activePillBg : pillBg }]}
            >
              <Radio size={16} color={autoplayRadio ? c.accent : c.muted} />
              <Text style={{ color: autoplayRadio ? c.accent : c.fg, fontSize: 12, fontWeight: '600' }}>
                {ru ? 'Радио' : 'Radio'}
              </Text>
            </TouchableOpacity>
            <TouchableOpacity
              onPress={() => usePlayer.getState().setActionTrack(track)}
              style={[styles.pillBtn, { backgroundColor: pillBg }]}
            >
              <SlidersHorizontal size={15} color={c.muted} />
              <Text style={{ color: c.fg, fontSize: 12, fontWeight: '600' }}>YT / SC</Text>
            </TouchableOpacity>
            {signedIn && (
              <TouchableOpacity
                onPress={() => {
                  useSocial.getState().openShareTrack(track)
                  dismiss()
                }}
                style={[styles.pillBtn, { backgroundColor: pillBg }]}
              >
                <Send size={15} color={c.muted} />
                <Text style={{ color: c.fg, fontSize: 12, fontWeight: '600' }}>
                  {ru ? 'Другу' : 'Share'}
                </Text>
              </TouchableOpacity>
            )}
          </View>
        </View>
      </Animated.View>
    </View>
  )
}

const styles = StyleSheet.create({
  overlay: {
    ...StyleSheet.absoluteFillObject,
    zIndex: 100,
    elevation: 20
  },
  sheet: {
    flex: 1,
    overflow: 'hidden'
  },
  inner: {
    flex: 1,
    paddingHorizontal: 22
  },
  grabberWrap: { alignItems: 'center', paddingBottom: 8 },
  grabber: { width: 44, height: 5, borderRadius: 3 },
  topBar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 4 },
  topBtn: { width: 42, height: 42, alignItems: 'center', justifyContent: 'center' },
  sourcePill: { paddingHorizontal: 12, paddingVertical: 5, borderRadius: 99 },
  topLabel: { fontSize: 11, fontWeight: '800', letterSpacing: 1.4 },
  artWrap: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingVertical: 14 },
  art: {
    width: ART_SIZE,
    height: ART_SIZE,
    borderRadius: 24,
    shadowColor: '#000',
    shadowOpacity: 0.5,
    shadowRadius: 24,
    shadowOffset: { width: 0, height: 12 }
  },
  lyricsBox: { flex: 1, marginVertical: 10 },
  lyricLine: { fontWeight: '800', lineHeight: 30, marginBottom: 14 },
  plainLyrics: { fontSize: 16, lineHeight: 26 },
  emptyLyrics: { textAlign: 'center', fontSize: 14, marginTop: 40 },
  infoRow: { flexDirection: 'row', alignItems: 'center', gap: 12, marginTop: 8 },
  title: { fontSize: 22, fontWeight: '800' },
  artist: { fontSize: 15, marginTop: 3 },
  likeBtn: { padding: 6 },
  seekTouch: { paddingVertical: 16, marginTop: 8, justifyContent: 'center', position: 'relative' },
  seekBg: { height: 5, borderRadius: 3, overflow: 'hidden' },
  seekFill: { height: 5, borderRadius: 3 },
  seekKnob: {
    position: 'absolute',
    width: 14,
    height: 14,
    borderRadius: 7,
    marginLeft: -7,
    top: 11.5,
    shadowColor: '#000',
    shadowOpacity: 0.4,
    shadowRadius: 4
  },
  timeRow: { flexDirection: 'row', justifyContent: 'space-between' },
  timeText: { fontSize: 11, fontVariant: ['tabular-nums'] },
  controls: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginVertical: 18,
    paddingHorizontal: 6
  },
  ctrlSide: { padding: 8 },
  ctrlBtn: { padding: 8 },
  bigPlay: { width: 72, height: 72, borderRadius: 36, alignItems: 'center', justifyContent: 'center' },
  bottomActions: { flexDirection: 'row', justifyContent: 'space-between', gap: 8, paddingTop: 4 },
  pillBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    paddingVertical: 9,
    paddingHorizontal: 12,
    borderRadius: 99
  }
})
