import { tx } from '../lib/i18n'
import { LinearGradient } from 'expo-linear-gradient'
import {
  ChevronDown,
  ChevronRight,
  Disc3,
  Heart,
  Mic2,
  Moon,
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
  SlidersHorizontal,
  User,
  X
} from 'lucide-react-native'
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  ActivityIndicator,
  Animated,
  BackHandler,
  Dimensions,
  Image,
  PanResponder,
  StyleSheet,
  Text,
  TouchableOpacity,
  View
} from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { searchAlbums, searchArtists } from '../lib/catalog'
import { hapticLight } from '../lib/haptics'
import { SOUND_MODES, soundModeName } from '../lib/soundFx'
import { useLibrary } from '../store/library'
import { useCurrentTrack, usePlayer } from '../store/player'
import { useSocial } from '../store/social'
import { useColors, useTheme } from '../store/theme'
import { LyricsView } from './LyricsView'
import { SnackBar } from './SnackBar'
import { SourceIcon } from './SourceIcon'

const { width: SCREEN_W, height: SCREEN_H } = Dimensions.get('window')
const ART_SIZE = Math.min(SCREEN_W - 44, Math.floor(SCREEN_H * 0.4))

function fmt(sec: number): string {
  const m = Math.floor((sec || 0) / 60)
  const s = Math.floor((sec || 0) % 60)
  return `${m}:${String(s).padStart(2, '0')}`
}

function splitArtistNames(artist: string): string[] {
  const parts = (artist || '')
    .split(/\s*(?:,|&|×|\bfeat\.?|\bft\.?)\s*/i)
    .map((s) => s.trim())
    .filter((s) => s.length > 0)
  return [...new Set(parts.length ? parts : [artist || 'Artist'])]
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
  const sleepTimerEndsAt = usePlayer((s) => s.sleepTimerEndsAt)
  const sleepAfterTrack = usePlayer((s) => s.sleepAfterTrack)
  const playbackRate = usePlayer((s) => s.playbackRate)
  const notice = usePlayer((s) => s.error)
  const liked = useLibrary((s) => (track ? s.likedIds.includes(track.id) : false))
  const signedIn = useSocial((s) => Boolean(s.status?.signedIn))

  const [mounted, setMounted] = useState(false)
  const [showLyrics, setShowLyrics] = useState(false)
  const [sleepMenuOpen, setSleepMenuOpen] = useState(false)
  const [soundMenuOpen, setSoundMenuOpen] = useState(false)
  const soundMode = usePlayer((s) => s.soundMode)
  const [creditsOpen, setCreditsOpen] = useState(false)
  const [creditPhotos, setCreditPhotos] = useState<Record<string, string>>({})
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
          const inHeaderZone = g.moveY - g.dy < insetsTopRef.current + 115 // y0 is still 0 here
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
              hapticLight()
              void usePlayer.getState().next()
            } else if (g.dx > 60 || g.vx > 0.5) {
              hapticLight()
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
  const pct = duration > 0 ? Math.min(100, (shownPos / duration) * 100) : 0
  const RepeatIcon = repeat === 'one' ? Repeat1 : Repeat
  const sleepActive = sleepAfterTrack || Boolean(sleepTimerEndsAt)
  const sleepMinsLeft = sleepTimerEndsAt
    ? Math.max(1, Math.ceil((sleepTimerEndsAt - Date.now()) / 60000))
    : null
  const activeSource = track.matchedSource ?? track.source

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
                style={[StyleSheet.absoluteFillObject, { opacity: c.isLight ? 0.35 : 0.6 }]}
              />
            ) : null}
            <LinearGradient
              colors={[`${c.bg}40`, `${c.bg}b0`, c.bg]}
              locations={[0, 0.5, 0.92]}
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
              <TouchableOpacity
                hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
                onPress={dismiss}
                style={styles.topBtn}
              >
                <ChevronDown size={28} color={c.fg} />
              </TouchableOpacity>
              <View style={styles.sourceTag}>
                <SourceIcon source={activeSource} size={15} />
                <Text style={{ color: c.fg, fontSize: 13, fontWeight: '600' }}>
                  {activeSource === 'youtube' ? 'YouTube Music' : activeSource === 'soundcloud' ? 'SoundCloud' : 'Spotify'}
                </Text>
              </View>
              <TouchableOpacity
                hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
                onPress={() => {
                  hapticLight()
                  usePlayer.getState().setActionTrack(track)
                }}
                style={styles.topBtn}
              >
                <MoreHorizontal size={22} color={c.fg} />
              </TouchableOpacity>
            </View>
          </View>

          {showLyrics ? (
            <LyricsView track={track} />
          ) : (
            <View style={styles.artWrap}>
              <Animated.View style={{ transform: [{ translateX: artX }] }}>
                {track.cover ? (
                  <View style={[styles.art, { backgroundColor: c.surface2 }]}>
                    <Image source={{ uri: track.cover }} style={{ width: '100%', height: '100%', borderRadius: 10 }} />
                  </View>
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
              <TouchableOpacity
                activeOpacity={0.6}
                hitSlop={{ top: 8, bottom: 8, left: 4, right: 8 }}
                onPress={() => {
                  hapticLight()
                  const names = splitArtistNames(track.artist)
                  if (names.length === 1 && !track.album) {
                    usePlayer.getState().setFullPlayerOpen(false)
                    usePlayer.getState().openDetail({ kind: 'artist', name: names[0] })
                    return
                  }
                  setCreditsOpen(true)
                  names.forEach((n) => {
                    searchArtists(n, 1)
                      .then((res) => {
                        const url = res[0]?.cover
                        if (url) setCreditPhotos((prev) => ({ ...prev, [n]: url }))
                      })
                      .catch(() => undefined)
                  })
                }}
              >
                <Text numberOfLines={1} style={[styles.artist, { color: c.muted }]}>{track.artist}</Text>
              </TouchableOpacity>
            </View>
            <TouchableOpacity
              onPress={() => {
                hapticLight()
                useLibrary.getState().toggleLike(track)
              }}
              style={styles.likeBtn}
            >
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
            <TouchableOpacity
              onPress={() => {
                hapticLight()
                void usePlayer.getState().prev()
              }}
              style={styles.ctrlBtn}
            >
              <SkipBack size={30} color={c.fg} fill={c.fg} />
            </TouchableOpacity>
            <TouchableOpacity
              onPress={() => {
                hapticLight()
                void usePlayer.getState().toggle()
              }}
              style={[styles.bigPlay, { backgroundColor: c.accent }]}
            >
              {buffering ? (
                <ActivityIndicator color={c.onAccent} size="large" />
              ) : playing ? (
                <Pause size={32} color={c.onAccent} fill={c.onAccent} />
              ) : (
                <Play size={32} color={c.onAccent} fill={c.onAccent} style={{ marginLeft: 3 }} />
              )}
            </TouchableOpacity>
            <TouchableOpacity
              onPress={() => {
                hapticLight()
                void usePlayer.getState().next()
              }}
              style={styles.ctrlBtn}
            >
              <SkipForward size={30} color={c.fg} fill={c.fg} />
            </TouchableOpacity>
            <TouchableOpacity onPress={() => usePlayer.getState().cycleRepeat()} style={styles.ctrlSide}>
              <RepeatIcon size={21} color={repeat !== 'off' ? c.accent : c.muted} />
            </TouchableOpacity>
          </View>

          {/* Sleep Timer + Speed / Slowed Popover */}
          {soundMenuOpen && (
            <View
              style={[
                styles.sleepCard,
                { bottom: Math.max(insets.bottom + 14, 24) + 64, backgroundColor: c.surface2 }
              ]}
            >
              <Text style={{ color: c.muted, fontSize: 13, fontWeight: '600', marginBottom: 8 }}>
                {tx('Режим звука', 'Sound mode')}
              </Text>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
                {SOUND_MODES.map((m) => {
                  const active = soundMode === m.id
                  return (
                    <TouchableOpacity
                      key={m.id}
                      onPress={() => {
                        hapticLight()
                        void usePlayer.getState().setSoundMode(m.id)
                      }}
                      style={[styles.sleepChip, { backgroundColor: active ? c.accent : `${c.fg}14` }]}
                    >
                      <Text style={{ color: active ? c.onAccent : c.fg, fontSize: 12, fontWeight: '700' }}>
                        {m.id === 'off' ? (tx('Обычный', 'Normal')) : soundModeName(m)}
                      </Text>
                    </TouchableOpacity>
                  )
                })}
              </View>
            </View>
          )}
          {sleepMenuOpen && (
            <View
              style={[
                styles.sleepCard,
                {
                  bottom: Math.max(insets.bottom + 14, 24) + 64,
                  backgroundColor: c.surface2
                }
              ]}
            >
              <Text style={{ color: c.muted, fontSize: 13, fontWeight: '600', marginBottom: 8 }}>
                {tx('Скорость', 'Playback speed')}
              </Text>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginBottom: 12 }}>
                {([0.75, 0.85, 1.0, 1.15, 1.25] as const).map((r) => {
                  const active = Math.abs(playbackRate - r) < 0.02
                  return (
                    <TouchableOpacity
                      key={r}
                      onPress={() => {
                        hapticLight()
                        void usePlayer.getState().setPlaybackRate(r)
                      }}
                      style={[
                        styles.sleepChip,
                        { backgroundColor: active ? c.accent : `${c.fg}14` }
                      ]}
                    >
                      <Text style={{ color: active ? c.onAccent : c.fg, fontSize: 12, fontWeight: '700' }}>
                        {r === 0.85 ? '0.85×' : r === 1.25 ? '1.25×' : `${r}×`}
                      </Text>
                    </TouchableOpacity>
                  )
                })}
              </View>
              <Text style={{ color: c.muted, fontSize: 13, fontWeight: '600', marginBottom: 8 }}>
                {tx('Таймер сна', 'Sleep timer')}
              </Text>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
                {(
                  [
                    [null, tx('Выкл', 'Off')],
                    [15, '15 м'],
                    [30, '30 м'],
                    [45, '45 м'],
                    [60, '60 м'],
                    ['track', tx('До конца трека', 'End of track')]
                  ] as [number | 'track' | null, string][]
                ).map(([val, label]) => {
                  const isActive =
                    (val === null && !sleepActive) ||
                    (val === 'track' && sleepAfterTrack)
                  return (
                    <TouchableOpacity
                      key={String(val)}
                      onPress={() => {
                        hapticLight()
                        usePlayer.getState().setSleepTimer(val)
                        setSleepMenuOpen(false)
                      }}
                      style={[
                        styles.sleepChip,
                        { backgroundColor: isActive ? c.accent : `${c.fg}14` }
                      ]}
                    >
                      <Text
                        style={{
                          color: isActive ? c.onAccent : c.fg,
                          fontSize: 12,
                          fontWeight: '700'
                        }}
                      >
                        {label}
                      </Text>
                    </TouchableOpacity>
                  )
                })}
              </View>
            </View>
          )}

          {/* Bottom Actions */}
          <View style={styles.bottomActions}>
            <TouchableOpacity
              onPress={() => {
                hapticLight()
                setShowLyrics((v) => !v)
              }}
              style={styles.toolBtn}
            >
              <Mic2 size={20} color={showLyrics ? c.accent : c.muted} />
              <Text style={{ color: showLyrics ? c.accent : c.muted, fontSize: 11, fontWeight: '500' }}>
                {tx('Текст', 'Lyrics')}
              </Text>
            </TouchableOpacity>
            <TouchableOpacity
              onPress={() => {
                hapticLight()
                usePlayer.getState().toggleRadio()
              }}
              style={styles.toolBtn}
            >
              <Radio size={20} color={autoplayRadio ? c.accent : c.muted} />
              <Text style={{ color: autoplayRadio ? c.accent : c.muted, fontSize: 11, fontWeight: '500' }}>
                {tx('Радио', 'Radio')}
              </Text>
            </TouchableOpacity>
            <TouchableOpacity
              onPress={() => {
                hapticLight()
                setSoundMenuOpen(false)
                setSleepMenuOpen((v) => !v)
              }}
              style={styles.toolBtn}
            >
              <Moon size={20} color={sleepActive || Math.abs(playbackRate - 1) > 0.02 ? c.accent : c.muted} />
              <Text
                style={{
                  color: sleepActive || Math.abs(playbackRate - 1) > 0.02 ? c.accent : c.muted,
                  fontSize: 11,
                  fontWeight: '500'
                }}
              >
                {sleepMinsLeft
                  ? `${sleepMinsLeft} ${tx('мин', 'min')}`
                  : sleepAfterTrack
                  ? (tx('До конца', 'This track'))
                  : Math.abs(playbackRate - 1) > 0.02
                  ? `${playbackRate}×`
                  : tx('Темп и сон', 'Speed, sleep')}
              </Text>
            </TouchableOpacity>
            {/* iPhone: changing speed makes the song stutter there, so the sound modes are Android only */}
            {SOUND_MODES.length > 1 && (
              <TouchableOpacity  
                onPress={() => {  
                  hapticLight()  
                  setSleepMenuOpen(false)  
                  setSoundMenuOpen((v) => !v)  
                }}  
                style={styles.toolBtn}  
              >  
                <SlidersHorizontal size={20} color={soundMode !== 'off' ? c.accent : c.muted} />  
                <Text style={{ color: soundMode !== 'off' ? c.accent : c.muted, fontSize: 11, fontWeight: '500' }}>{tx('Звук', 'Sound')}</Text>  
              </TouchableOpacity>  
            )}
            {signedIn && (
              <TouchableOpacity
                onPress={() => {
                  useSocial.getState().openShareTrack(track)
                  dismiss()
                }}
                style={styles.toolBtn}
              >
                <Send size={20} color={c.muted} />
                <Text style={{ color: c.muted, fontSize: 11, fontWeight: '500' }}>{tx('Другу', 'Share')}</Text>
              </TouchableOpacity>
            )}
          </View>
        </View>
      </Animated.View>

      {/* Spotify-style Artists / Album Credits Bottom Sheet */}
      {creditsOpen && (
        <View style={styles.creditsBackdrop}>
          <TouchableOpacity style={StyleSheet.absoluteFill} activeOpacity={1} onPress={() => setCreditsOpen(false)} />
          <View
            style={[
              styles.creditsSheet,
              {
                backgroundColor: c.surface,
                paddingBottom: Math.max(insets.bottom + 14, 24)
              }
            ]}
          >
            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 }}>
              <Text style={{ color: c.fg, fontSize: 16, fontWeight: '900' }}>
                {tx('Исполнители и альбом', 'Artists & Album')}
              </Text>
              <TouchableOpacity onPress={() => setCreditsOpen(false)}>
                <X size={20} color={c.muted} />
              </TouchableOpacity>
            </View>
            {splitArtistNames(track.artist).map((name) => (
              <TouchableOpacity
                key={name}
                onPress={() => {
                  setCreditsOpen(false)
                  usePlayer.getState().setFullPlayerOpen(false)
                  usePlayer.getState().openDetail({ kind: 'artist', name, cover: creditPhotos[name] })
                }}
                style={styles.creditRow}
              >
                {creditPhotos[name] ? (
                  <Image source={{ uri: creditPhotos[name] }} style={styles.creditAvatar} />
                ) : (
                  <View style={[styles.creditAvatar, { backgroundColor: c.surface2, alignItems: 'center', justifyContent: 'center' }]}>
                    <User size={20} color={c.muted} />
                  </View>
                )}
                <View style={{ flex: 1 }}>
                  <Text style={{ color: c.fg, fontSize: 15, fontWeight: '800' }}>{name}</Text>
                  <Text style={{ color: c.muted, fontSize: 12 }}>{tx('Исполнитель', 'Artist')}</Text>
                </View>
                <ChevronRight size={18} color={c.muted} />
              </TouchableOpacity>
            ))}
            {track.album ? (
              <TouchableOpacity
                onPress={async () => {
                  setCreditsOpen(false)
                  usePlayer.getState().setFullPlayerOpen(false)
                  if (track.albumId) {
                    usePlayer.getState().openDetail({
                      kind: 'album',
                      id: track.albumId,
                      title: track.album!,
                      artist: splitArtistNames(track.artist)[0],
                      cover: track.cover
                    })
                  } else {
                    const hit = await searchAlbums(`${track.album} ${splitArtistNames(track.artist)[0]}`, 1).catch(() => [])
                    if (hit[0]) {
                      usePlayer.getState().openDetail({
                        kind: 'album',
                        id: hit[0].id,
                        title: hit[0].name,
                        artist: hit[0].artist,
                        cover: hit[0].cover || track.cover
                      })
                    }
                  }
                }}
                style={styles.creditRow}
              >
                {track.cover ? (
                  <Image source={{ uri: track.cover }} style={styles.creditAlbum} />
                ) : (
                  <View style={[styles.creditAlbum, { backgroundColor: c.surface2, alignItems: 'center', justifyContent: 'center' }]}>
                    <Disc3 size={20} color={c.muted} />
                  </View>
                )}
                <View style={{ flex: 1 }}>
                  <Text numberOfLines={1} style={{ color: c.fg, fontSize: 15, fontWeight: '800' }}>{track.album}</Text>
                  <Text style={{ color: c.muted, fontSize: 12 }}>{tx('Альбом', 'Album')}</Text>
                </View>
                <ChevronRight size={18} color={c.muted} />
              </TouchableOpacity>
            ) : null}
          </View>
        </View>
      )}
      <SnackBar bottom={96} />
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
  sourceTag: { flexDirection: 'row', alignItems: 'center', gap: 7 },
  artWrap: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingVertical: 14 },
  art: {
    width: ART_SIZE,
    height: ART_SIZE,
    borderRadius: 10,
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
  title: { fontSize: 23, fontWeight: '700', letterSpacing: -0.4 },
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
  bottomActions: { flexDirection: 'row', justifyContent: 'space-between', gap: 4, paddingTop: 4 },
  toolBtn: { flex: 1, alignItems: 'center', gap: 5, paddingVertical: 6 },
  sleepCard: {
    // floats above the buttons so the artwork keeps its size
    position: 'absolute',
    left: 22,
    right: 22,
    zIndex: 5,
    borderRadius: 12,
    padding: 16,
    marginBottom: 10
  },
  sleepChip: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 99
  },
  creditsBackdrop: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(0,0,0,0.65)',
    justifyContent: 'flex-end',
    zIndex: 120
  },
  creditsSheet: {
    borderTopLeftRadius: 16,
    borderTopRightRadius: 16,
    padding: 18,
    gap: 6
  },
  creditRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 8
  },
  creditAvatar: { width: 46, height: 46, borderRadius: 23 },
  creditAlbum: { width: 46, height: 46, borderRadius: 8 }
})
