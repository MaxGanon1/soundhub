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
  SkipForward
} from 'lucide-react-native'
import React, { useEffect, useState } from 'react'
import {
  ActivityIndicator,
  Image,
  Modal,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View
} from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import { fetchLyrics } from '../lib/lyrics'
import { useLibrary } from '../store/library'
import { useCurrentTrack, usePlayer } from '../store/player'
import { useSocial } from '../store/social'
import { useColors, useTheme } from '../store/theme'
import type { LyricsResult } from '../types'

function fmt(sec: number): string {
  const m = Math.floor((sec || 0) / 60)
  const s = Math.floor((sec || 0) % 60)
  return `${m}:${String(s).padStart(2, '0')}`
}

export function FullPlayerModal(): JSX.Element {
  const c = useColors()
  const ru = useTheme((s) => s.lang) === 'ru'
  const open = usePlayer((s) => s.fullPlayerOpen)
  const close = () => usePlayer.getState().setFullPlayerOpen(false)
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
  const [barWidth, setBarWidth] = useState(300)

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
  const activeIdx =
    lyrics?.synced
      ? lyrics.lines.reduce((acc, ln, i) => (ln.time <= position + 0.15 ? i : acc), -1)
      : -1
  const pct = duration > 0 ? Math.min(100, (position / duration) * 100) : 0
  const RepeatIcon = repeat === 'one' ? Repeat1 : Repeat

  return (
    <Modal visible={open} animationType="slide" onRequestClose={close}>
      <LinearGradient colors={[`${c.accent}55`, c.bg, c.bg]} style={styles.root}>
        <SafeAreaView style={styles.safe}>
          <View style={styles.topBar}>
            <TouchableOpacity onPress={close} style={styles.topBtn}>
              <ChevronDown size={26} color={c.fg} />
            </TouchableOpacity>
            <Text style={[styles.topLabel, { color: c.muted }]}>
              {track.matchedSource
                ? track.matchedSource === 'youtube' ? 'YOUTUBE MUSIC' : 'SOUNDCLOUD'
                : track.source.toUpperCase()}
            </Text>
            <TouchableOpacity onPress={() => usePlayer.getState().setActionTrack(track)} style={styles.topBtn}>
              <MoreHorizontal size={22} color={c.fg} />
            </TouchableOpacity>
          </View>

          {showLyrics ? (
            <ScrollView style={styles.lyricsBox} contentContainerStyle={{ paddingVertical: 24 }}>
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
                        { color: i === activeIdx ? c.fg : `${c.muted}99`, fontSize: i === activeIdx ? 22 : 18 }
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
            <Text style={{ color: c.accent, fontSize: 12, textAlign: 'center', marginBottom: 6 }}>{notice}</Text>
          )}

          <View style={styles.infoRow}>
            <View style={{ flex: 1 }}>
              <Text numberOfLines={1} style={[styles.title, { color: c.fg }]}>{track.title}</Text>
              <Text numberOfLines={1} style={[styles.artist, { color: c.muted }]}>{track.artist}</Text>
            </View>
            <TouchableOpacity onPress={() => useLibrary.getState().toggleLike(track)} style={styles.likeBtn}>
              <Heart size={24} color={liked ? c.accent : c.fg} fill={liked ? c.accent : 'none'} />
            </TouchableOpacity>
          </View>

          {/* Seek bar */}
          <TouchableOpacity
            activeOpacity={1}
            onLayout={(e) => setBarWidth(e.nativeEvent.layout.width)}
            onPress={(e) => {
              if (duration > 0 && barWidth > 0) {
                const ratio = Math.min(1, Math.max(0, e.nativeEvent.locationX / barWidth))
                void usePlayer.getState().seek(ratio * duration)
              }
            }}
            style={styles.seekTouch}
          >
            <View style={[styles.seekBg, { backgroundColor: c.surface2 }]}>
              <View style={[styles.seekFill, { width: `${pct}%`, backgroundColor: c.accent }]} />
            </View>
          </TouchableOpacity>
          <View style={styles.timeRow}>
            <Text style={[styles.timeText, { color: c.muted }]}>{fmt(position)}</Text>
            <Text style={[styles.timeText, { color: c.muted }]}>{fmt(duration)}</Text>
          </View>

          {/* Main Controls */}
          <View style={styles.controls}>
            <TouchableOpacity onPress={() => usePlayer.getState().toggleShuffle()}>
              <Shuffle size={21} color={shuffle ? c.accent : c.muted} />
            </TouchableOpacity>
            <TouchableOpacity onPress={() => void usePlayer.getState().prev()}>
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
            <TouchableOpacity onPress={() => void usePlayer.getState().next()}>
              <SkipForward size={30} color={c.fg} fill={c.fg} />
            </TouchableOpacity>
            <TouchableOpacity onPress={() => usePlayer.getState().cycleRepeat()}>
              <RepeatIcon size={21} color={repeat !== 'off' ? c.accent : c.muted} />
            </TouchableOpacity>
          </View>

          {/* Bottom actions */}
          <View style={styles.bottomActions}>
            <TouchableOpacity onPress={() => setShowLyrics((v) => !v)} style={styles.pillBtn}>
              <Mic2 size={18} color={showLyrics ? c.accent : c.muted} />
              <Text style={{ color: showLyrics ? c.accent : c.muted, fontSize: 12, fontWeight: '600' }}>
                {ru ? 'Текст' : 'Lyrics'}
              </Text>
            </TouchableOpacity>
            <TouchableOpacity onPress={() => usePlayer.getState().toggleRadio()} style={styles.pillBtn}>
              <Radio size={18} color={autoplayRadio ? c.accent : c.muted} />
              <Text style={{ color: autoplayRadio ? c.accent : c.muted, fontSize: 12, fontWeight: '600' }}>
                {ru ? 'Радио' : 'Radio'}
              </Text>
            </TouchableOpacity>
            {signedIn && (
              <TouchableOpacity
                onPress={() => {
                  useSocial.getState().openShareTrack(track)
                  close()
                }}
                style={styles.pillBtn}
              >
                <Send size={17} color={c.muted} />
                <Text style={{ color: c.muted, fontSize: 12, fontWeight: '600' }}>
                  {ru ? 'Другу' : 'Share'}
                </Text>
              </TouchableOpacity>
            )}
          </View>
        </SafeAreaView>
      </LinearGradient>
    </Modal>
  )
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  safe: { flex: 1, paddingHorizontal: 22, paddingBottom: 16 },
  topBar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 8 },
  topBtn: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center' },
  topLabel: { fontSize: 11, fontWeight: '800', letterSpacing: 1.5 },
  artWrap: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingVertical: 14 },
  art: { width: '92%', aspectRatio: 1, borderRadius: 24 },
  lyricsBox: { flex: 1, marginVertical: 10 },
  lyricLine: { fontWeight: '800', lineHeight: 30, marginBottom: 14 },
  plainLyrics: { fontSize: 16, lineHeight: 26 },
  emptyLyrics: { textAlign: 'center', fontSize: 14, marginTop: 40 },
  infoRow: { flexDirection: 'row', alignItems: 'center', gap: 12, marginTop: 8 },
  title: { fontSize: 22, fontWeight: '800' },
  artist: { fontSize: 15, marginTop: 3 },
  likeBtn: { padding: 6 },
  seekTouch: { paddingVertical: 12, marginTop: 8 },
  seekBg: { height: 5, borderRadius: 3, overflow: 'hidden' },
  seekFill: { height: 5, borderRadius: 3 },
  timeRow: { flexDirection: 'row', justifyContent: 'space-between' },
  timeText: { fontSize: 11, fontVariant: ['tabular-nums'] },
  controls: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginVertical: 20,
    paddingHorizontal: 8
  },
  bigPlay: { width: 70, height: 70, borderRadius: 35, alignItems: 'center', justifyContent: 'center' },
  bottomActions: { flexDirection: 'row', justifyContent: 'space-around', paddingTop: 6 },
  pillBtn: { flexDirection: 'row', alignItems: 'center', gap: 6, padding: 8 }
})
