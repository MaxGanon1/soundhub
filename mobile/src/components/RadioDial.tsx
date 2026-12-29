import { tx } from '../lib/i18n'
import { Play } from 'lucide-react-native'
import React, { useRef, useState } from 'react'
import { ActivityIndicator, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native'
import { hapticLight } from '../lib/haptics'
import { useColors, useTheme } from '../store/theme'
import { Cover } from './Cover'

export interface Station {
  name: string
  cover?: string
  mates: string[]
}

const STEP = 92

/** Tuner: drag the scale to an artist, press play to hear that artist and similar ones. */
export function RadioDial({ stations, onPlay, onOpen }: { stations: Station[]; onPlay: (s: Station) => Promise<void>; onOpen: (s: Station) => void }): JSX.Element | null {
  const c = useColors()
  const ru = useTheme((s) => s.lang) === 'ru'
  const [index, setIndex] = useState(0)
  const [width, setWidth] = useState(0)
  const [busy, setBusy] = useState(false)
  const scroller = useRef<ScrollView>(null)
  const station = stations[Math.min(index, stations.length - 1)]
  if (!station) return null

  return (
    <View onLayout={(e) => setWidth(e.nativeEvent.layout.width)} style={[styles.card, { backgroundColor: c.surface }]}>
      <TouchableOpacity activeOpacity={0.8} onPress={() => onOpen(station)} style={styles.head}>
        <Cover uri={station.cover} size={62} radius={8} />
        <View style={{ flex: 1 }}>
          <Text numberOfLines={1} style={{ color: c.fg, fontSize: 20, fontWeight: '700' }}>{station.name}</Text>
          <Text numberOfLines={1} style={{ color: c.muted, fontSize: 13, marginTop: 2 }}>
            {tx('и похожие: ', 'and similar: ')}{station.mates.join(', ')}
          </Text>
        </View>
        <TouchableOpacity
          disabled={busy}
          accessibilityLabel={tx('Включить радио', 'Play radio')}
          onPress={() => {
            hapticLight()
            setBusy(true)
            void onPlay(station).finally(() => setBusy(false))
          }}
          style={[styles.play, { backgroundColor: c.accent }]}
        >
          {busy ? <ActivityIndicator color={c.onAccent} /> : <Play size={20} color={c.onAccent} fill={c.onAccent} style={{ marginLeft: 2 }} />}
        </TouchableOpacity>
      </TouchableOpacity>

      <View>
        <ScrollView
          ref={scroller}
          horizontal
          showsHorizontalScrollIndicator={false}
          snapToInterval={STEP}
          decelerationRate="fast"
          scrollEventThrottle={32}
          contentContainerStyle={{ paddingHorizontal: Math.max(0, (width - STEP) / 2) }}
          onScroll={(e) => {
            const i = Math.max(0, Math.min(stations.length - 1, Math.round(e.nativeEvent.contentOffset.x / STEP)))
            if (i !== index) {
              setIndex(i)
              hapticLight()
            }
          }}
        >
          {stations.map((s, i) => (
            <TouchableOpacity
              key={s.name}
              activeOpacity={0.8}
              onPress={() => scroller.current?.scrollTo({ x: i * STEP, animated: true })}
              style={{ width: STEP, alignItems: 'center' }}
            >
              <View style={styles.ticks}>
                {Array.from({ length: 9 }, (_, t) => (
                  <View key={t} style={{ width: t === 4 ? 2 : 1.5, height: t === 4 ? 26 : 13, backgroundColor: t === 4 ? c.fg : c.muted, opacity: t === 4 ? 1 : 0.5 }} />
                ))}
              </View>
              <Text numberOfLines={1} style={{ color: i === index ? c.fg : c.muted, fontSize: 12, fontWeight: i === index ? '700' : '400', maxWidth: STEP - 8 }}>
                {s.name}
              </Text>
            </TouchableOpacity>
          ))}
        </ScrollView>
        <View pointerEvents="none" style={[styles.needle, { left: width / 2 - 1.5, backgroundColor: c.accent }]} />
      </View>
    </View>
  )
}

const styles = StyleSheet.create({
  card: { borderRadius: 10, paddingVertical: 14, overflow: 'hidden' },
  head: { flexDirection: 'row', alignItems: 'center', gap: 13, paddingHorizontal: 14, marginBottom: 12 },
  play: { width: 46, height: 46, borderRadius: 23, alignItems: 'center', justifyContent: 'center' },
  ticks: { width: STEP, height: 38, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-evenly' },
  needle: { position: 'absolute', top: 0, width: 3, height: 38, borderRadius: 2 }
})
