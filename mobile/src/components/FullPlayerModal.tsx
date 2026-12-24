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
import React, { useEffect, useMemo, useRef, useState } from 'react'
import {
  ActivityIndicator,
  Animated,
  Dimensions,
  Image,
  Modal,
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

const SCREEN_H = Dimensions.get('window').height

function fmt(sec: number): string {
  const m = Math.floor((sec || 0) / 60)
  const s = Math.floor((sec || 0) % 60)
  return `${m}:${String(s).padStart(2, '0')}`
}

export function FullPlayerModal(): JSX.Element {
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

  const [showLyrics, setShowLyrics] = useState(false)
  const [lyrics, setLyrics] = useState<LyricsResult | null>(null)
  const [lyricsLoading, setLyricsLoading] = useState(false)
  const [scrubWidth, setScrubWidth] = useState(300)
  const [scrubPos, setScrubPos] = useState<number | null>(null)

  const translateY = useRef(new Animated.Value(0)).current

  const dismiss = (): void => {
    Animated.timing(translateY, {
      toValue: SCREEN_H,
      duration: 210,
      useNativeDriver: true
    }).start(() => {
      usePlayer.getState().setFullPlayerOpen(false)
      translateY.setValue(0)
    })
  }

  useEffect(() => {
    if (open) translateY.setValue(0)
  }, [open, translateY])

  const dragDismiss = useMemo(
    () =>
      PanResponder.create({
        onMoveShouldSetPanResponder: (_, g) => g.dy > 8 && Math.abs(g.dy) > Math.abs(g.dx) * 1.2,
        onPanResponderMove: (_, g) => {
          if (g.dy > 0) translateY.setValue(g.dy)
        },
        onPanResponderRelease: (_, g) => {
          if (g.dy > 110 || g.vy > 0.7) {
            dismiss()
          } else {
            Animated.spring(translateY, {
              toValue: 0,
              damping: 22,
              stiffness: 240,
              useNativeDriver: true
            }).start()
          }
        },
        onPanResponderTerminate: () => {
          Animated.spring(translateY, { toValue: 0, useNativeDriver: true }).start()
        }
      }),
    [translateY]
  )

  const scrubResponder = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => true,
        onMoveShouldSetPanResponder: () => true,
        onPanResponderGrant: (e) => {
          const ratio = Math.min(1, Math.max(0, e.nativeEvent.locationX / Math.max(1, scrubWidth)))
          setScrubPos(ratio * duration)
        },
        onPanResponderMove: (e) => {
          const ratio = Math.min(1, Math.max(0, e.nativeEvent.locationX / Math.max(1, scrubWidth)))
          setScrubPos(ratio * duration)
        },
        onPanResponderRelease: (e) => {
          const ratio = Math.min(1, Math.max(0, e.nativeEvent.locationX / Math.max(1, scrubWidth)))
          setScrubPos(null)
          if (duration > 0) void usePlayer.getState().seek(ratio * duration)
        }
      }),
    [scrubWidth, duration]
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

  if (!track) return <></>
  const shownPos = scrubPos ?? position
  const activeIdx = lyrics?.synced
    ? lyrics.lines.reduce((acc, ln, i) => (ln.time <= shownPos + 0.15 ? i : acc), -1)
    : -1
  const pct = duration > 0 ? Math.min(100, (shownPos / duration) * 100) : 0
  const RepeatIcon = repeat === 'one' ? Repeat1 : Repeat
  const activeLabel = track.matchedSource
    ? track.matchedSource === 'youtube' ? 'YOUTUBE MUSIC' : 'SOUNDCLOUD'
    : track.source === 'youtube' ? 'YOUTUBE MUSIC' : track.source.toUpperCase()

  return (
    <Modal visible={open} transparent animationType="slide" onRequestClose={dismiss}>
      <Animated.View style={[styles.animWrap, { transform: [{ translateY }] }]}>
        <LinearGradient
          colors={ambientGradient ? [`${c.accent}70`, `${c.bg}ee`, c.bg] : [c.bg, c.bg]}
          style={[
            styles.root,
            {
              paddingTop: Math.max(insets.top + 8, 52),
              paddingBottom: Math.max(insets.bottom + 14, 24)
            }
          ]}
        >
          {/* Swipe-down grabber + header */}
          <View {...dragDismiss.panHandlers}>
            <View style={styles.grabberWrap}>
              <View style={[styles.grabber, { backgroundColor: `${c.fg}45` }]} />
            </View>
            <View style={styles.topBar}>
              <TouchableOpacity onPress={dismiss} style={styles.topBtn}>
                <ChevronDown size={28} color={c.fg} />
              </TouchableOpacity>
              <Text style={[styles.topLabel, { color: `${c.fg}aa` }]}>{activeLabel}</Text>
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
            <View {...dragDismiss.panHandlers} style={styles.artWrap}>
              {track.cover ? (
                <Image source={{ uri: track.cover }} style={styles.art} />
              ) : (
                <View style={[styles.art, { backgroundColor: c.surface2, alignItems: 'center', justifyContent: 'center' }]}>
                  <Music2 size={72} color={c.muted} />
                </View>
              )}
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
            {...scrubResponder.panHandlers}
            onLayout={(e) => setScrubWidth(e.nativeEvent.layout.width)}
            style={styles.seekTouch}
          >
            <View style={[styles.seekBg, { backgroundColor: `${c.fg}22` }]}>
              <View style={[styles.seekFill, { width: `${pct}%`, backgroundColor: c.accent }]} />
            </View>
            <View style={[styles.seekKnob, { left: `${pct}%`, backgroundColor: c.fg }]} />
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
                <Play size={32} color="#0b0b0b" fill="#0b0b0b" />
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
            <TouchableOpacity onPress={() => setShowLyrics((v) => !v)} style={styles.pillBtn}>
              <Mic2 size={17} color={showLyrics ? c.accent : c.muted} />
              <Text style={{ color: showLyrics ? c.accent : c.muted, fontSize: 12, fontWeight: '600' }}>
                {ru ? 'Текст' : 'Lyrics'}
              </Text>
            </TouchableOpacity>
            <TouchableOpacity onPress={() => usePlayer.getState().toggleRadio()} style={styles.pillBtn}>
              <Radio size={17} color={autoplayRadio ? c.accent : c.muted} />
              <Text style={{ color: autoplayRadio ? c.accent : c.muted, fontSize: 12, fontWeight: '600' }}>
                {ru ? 'Радио' : 'Radio'}
              </Text>
            </TouchableOpacity>
            <TouchableOpacity onPress={() => usePlayer.getState().setActionTrack(track)} style={styles.pillBtn}>
              <SlidersHorizontal size={16} color={c.muted} />
              <Text style={{ color: c.muted, fontSize: 12, fontWeight: '600' }}>YT / SC</Text>
            </TouchableOpacity>
            {signedIn && (
              <TouchableOpacity
                onPress={() => {
                  useSocial.getState().openShareTrack(track)
                  dismiss()
                }}
                style={styles.pillBtn}
              >
                <Send size={16} color={c.muted} />
                <Text style={{ color: c.muted, fontSize: 12, fontWeight: '600' }}>
                  {ru ? 'Другу' : 'Share'}
                </Text>
              </TouchableOpacity>
            )}
          </View>
        </LinearGradient>
      </Animated.View>
    </Modal>
  )
}

const styles = StyleSheet.create({
  animWrap: { flex: 1 },
  root: { flex: 1, paddingHorizontal: 22 },
  grabberWrap: { alignItems: 'center', paddingBottom: 6 },
  grabber: { width: 44, height: 5, borderRadius: 3 },
  topBar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 4 },
  topBtn: { width: 42, height: 42, alignItems: 'center', justifyContent: 'center' },
  topLabel: { fontSize: 11, fontWeight: '800', letterSpacing: 1.5 },
  artWrap: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingVertical: 14 },
  art: {
    width: '92%',
    aspectRatio: 1,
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
  seekTouch: { paddingVertical: 14, marginTop: 8, justifyContent: 'center', position: 'relative' },
  seekBg: { height: 5, borderRadius: 3, overflow: 'hidden' },
  seekFill: { height: 5, borderRadius: 3 },
  seekKnob: {
    position: 'absolute',
    width: 14,
    height: 14,
    borderRadius: 7,
    marginLeft: -7,
    top: 9.5,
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
  bottomActions: { flexDirection: 'row', justifyContent: 'space-around', paddingTop: 4 },
  pillBtn: { flexDirection: 'row', alignItems: 'center', gap: 5, padding: 8 }
})
