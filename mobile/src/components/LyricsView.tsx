import { tx } from '../lib/i18n'
import { Minus, Plus, RotateCcw } from 'lucide-react-native'
import React, { memo, useEffect, useMemo, useRef, useState } from 'react'
import {
  ActivityIndicator,
  Animated,
  Easing,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View
} from 'react-native'
import { hapticLight } from '../lib/haptics'
import { fetchLyrics } from '../lib/lyrics'
import { useOffline } from '../store/offline'
import { usePlayer } from '../store/player'
import { useColors, useTheme } from '../store/theme'
import type { LyricsResult, Track } from '../types'

const lyricsCache = new Map<string, Promise<LyricsResult>>()

async function fetchLyricsCached(track: Track): Promise<LyricsResult> {
  const local = await useOffline.getState().getLocalLyrics(track)
  if (local) return local
  if (useOffline.getState().settings.offlineMode) {
    return { synced: false, lines: [], plain: null, source: 'none' }
  }
  const key = `${track.artist.toLowerCase()}|${track.title.toLowerCase()}|${Math.round((track.duration || 0) / 5)}`
  const hit = lyricsCache.get(key)
  if (hit) return hit
  const p = fetchLyrics(track.artist, track.title, track.duration).catch(
    (): LyricsResult => ({ synced: false, lines: [], plain: null, source: 'none' })
  )
  lyricsCache.set(key, p)
  return p
}

function useSmoothAudioTime(): number {
  const position = usePlayer((s) => s.position)
  const playing = usePlayer((s) => s.playing)
  const [smoothTime, setSmoothTime] = useState(position)
  const anchorPosRef = useRef(position)
  const anchorAtRef = useRef(Date.now())

  useEffect(() => {
    anchorPosRef.current = position
    anchorAtRef.current = Date.now()
    setSmoothTime(position)
  }, [position])

  useEffect(() => {
    if (!playing) return
    let raf = 0
    const tick = (): void => {
      const elapsed = Math.min(0.9, (Date.now() - anchorAtRef.current) / 1000)
      setSmoothTime(anchorPosRef.current + elapsed)
      raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [playing])

  return smoothTime
}

interface LineRowProps {
  text: string
  active: boolean
  past: boolean
  colorActive: string
  colorInactive: string
  onPress: () => void
  onLayoutMeasure: (y: number, height: number) => void
}

const LyricLineRow = memo(function LyricLineRow({
  text,
  active,
  past,
  colorActive,
  colorInactive,
  onPress,
  onLayoutMeasure
}: LineRowProps): JSX.Element {
  const targetOpacity = active ? 1 : past ? 0.34 : 0.58
  const targetScale = active ? 1.02 : 0.98
  const opacity = useRef(new Animated.Value(targetOpacity)).current
  const scale = useRef(new Animated.Value(targetScale)).current

  useEffect(() => {
    Animated.parallel([
      Animated.timing(opacity, {
        toValue: targetOpacity,
        duration: 260,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true
      }),
      Animated.timing(scale, {
        toValue: targetScale,
        duration: 280,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true
      })
    ]).start()
  }, [opacity, scale, targetOpacity, targetScale])

  return (
    <TouchableOpacity
      activeOpacity={0.75}
      onPress={onPress}
      onLayout={(e) => onLayoutMeasure(e.nativeEvent.layout.y, e.nativeEvent.layout.height)}
      style={styles.lineTouch}
    >
      <Animated.View style={{ opacity, transform: [{ scale }], transformOrigin: 'left' }}>
        <Text
          style={[
            styles.lineText,
            { color: active ? colorActive : colorInactive }
          ]}
        >
          {text}
        </Text>
      </Animated.View>
    </TouchableOpacity>
  )
})

export function LyricsView({ track }: { track: Track }): JSX.Element {
  const c = useColors()
  const ru = useTheme((s) => s.lang) === 'ru'
  const time = useSmoothAudioTime()
  const [data, setData] = useState<LyricsResult | null>(null)
  const [loading, setLoading] = useState(true)
  const [offset, setOffset] = useState(0)

  const scrollRef = useRef<ScrollView>(null)
  const containerHRef = useRef(320)
  const lineLayoutRef = useRef<Record<number, { y: number; h: number }>>({})
  const userScrolledAtRef = useRef(0)

  useEffect(() => {
    let alive = true
    setLoading(true)
    setOffset(0)
    lineLayoutRef.current = {}
    fetchLyricsCached(track).then((res) => {
      if (!alive) return
      setData(res)
      setLoading(false)
    })
    return () => {
      alive = false
    }
  }, [track.id, track.artist, track.title, track.duration])

  const activeIdx = useMemo(() => {
    if (!data?.synced || !data.lines.length) return -1
    const adj = time + offset + 0.15
    let idx = -1
    for (let i = 0; i < data.lines.length; i++) {
      if (data.lines[i].time <= adj) idx = i
      else break
    }
    return idx
  }, [data, time, offset])

  useEffect(() => {
    if (activeIdx < 0) return
    if (Date.now() - userScrolledAtRef.current < 3500) return
    const info = lineLayoutRef.current[activeIdx]
    if (!info) return
    const targetY = Math.max(0, info.y - containerHRef.current / 2 + info.h / 2)
    scrollRef.current?.scrollTo({ y: targetY, animated: true })
  }, [activeIdx])

  if (loading) {
    return (
      <View style={styles.center}>
        <ActivityIndicator color={c.accent} size="large" />
      </View>
    )
  }

  if (data?.instrumental) {
    return (
      <View style={styles.center}>
        <Text style={{ color: c.muted, fontSize: 15, fontWeight: '600' }}>
          {tx('Инструментальный трек', 'Instrumental track')}
        </Text>
      </View>
    )
  }

  if (!data || (!data.synced && !data.plain)) {
    return (
      <View style={styles.center}>
        <Text style={{ color: c.muted, fontSize: 14 }}>
          {tx('Текст песни не найден', 'No lyrics found')}
        </Text>
      </View>
    )
  }

  const pillBg = c.isLight ? 'rgba(0,0,0,0.08)' : 'rgba(255,255,255,0.10)'

  return (
    <View style={styles.root}>
      <ScrollView
        ref={scrollRef}
        onLayout={(e) => {
          containerHRef.current = e.nativeEvent.layout.height
        }}
        onScrollBeginDrag={() => {
          userScrolledAtRef.current = Date.now()
        }}
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.scrollContent}
      >
        {data.synced ? (
          data.lines.map((ln, i) => (
            <LyricLineRow
              key={`${i}-${ln.time}`}
              text={ln.text}
              active={i === activeIdx}
              past={activeIdx >= 0 && i < activeIdx}
              colorActive={c.fg}
              colorInactive={c.fg}
              onPress={() => {
                hapticLight()
                void usePlayer.getState().seek(Math.max(0, ln.time - offset))
              }}
              onLayoutMeasure={(y, h) => {
                lineLayoutRef.current[i] = { y, h }
              }}
            />
          ))
        ) : (
          <Text style={[styles.plainText, { color: c.fg }]}>{data.plain}</Text>
        )}
      </ScrollView>

      {data.synced && (
        <View style={styles.footer}>
          <View style={[styles.offsetPill, { backgroundColor: pillBg }]}>
            <TouchableOpacity
              onPress={() => {
                hapticLight()
                setOffset((o) => Number((o - 0.5).toFixed(1)))
              }}
              style={styles.offsetBtn}
            >
              <Minus size={14} color={c.fg} />
            </TouchableOpacity>
            <TouchableOpacity
              onPress={() => {
                hapticLight()
                setOffset(0)
              }}
              style={styles.offsetLabelBtn}
            >
              <Text style={[styles.offsetText, { color: c.fg }]}>
                {offset > 0 ? `+${offset.toFixed(1)}s` : `${offset.toFixed(1)}s`}
              </Text>
              {offset !== 0 && <RotateCcw size={11} color={c.muted} />}
            </TouchableOpacity>
            <TouchableOpacity
              onPress={() => {
                hapticLight()
                setOffset((o) => Number((o + 0.5).toFixed(1)))
              }}
              style={styles.offsetBtn}
            >
              <Plus size={14} color={c.fg} />
            </TouchableOpacity>
          </View>
        </View>
      )}
    </View>
  )
}

const styles = StyleSheet.create({
  root: { flex: 1, marginVertical: 6 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  scrollContent: { paddingTop: 90, paddingBottom: 140, paddingHorizontal: 8 },
  lineTouch: { paddingVertical: 8, paddingRight: 20 },
  lineText: { fontSize: 22, fontWeight: '800', lineHeight: 30 },
  plainText: { fontSize: 16, lineHeight: 26, fontWeight: '600' },
  footer: { alignItems: 'center', paddingTop: 6, paddingBottom: 2 },
  offsetPill: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 99,
    paddingHorizontal: 6,
    paddingVertical: 4,
    gap: 4
  },
  offsetBtn: {
    width: 28,
    height: 28,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center'
  },
  offsetLabelBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8
  },
  offsetText: {
    fontSize: 12,
    fontWeight: '700',
    fontVariant: ['tabular-nums']
  }
})
