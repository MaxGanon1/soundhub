import { ArrowDownCircle, Check, MoreHorizontal } from 'lucide-react-native'
import React, { useEffect, useRef } from 'react'
import { ActivityIndicator, Animated, StyleSheet, Text, TouchableOpacity, View } from 'react-native'
import { useOffline } from '../store/offline'
import { usePlayer } from '../store/player'
import { useColors } from '../store/theme'
import type { Track } from '../types'
import { Cover } from './Cover'
import { SourceIcon } from './SourceIcon'
import { SwipeRow } from './SwipeRow'

function LiveEq({ color }: { color: string }): JSX.Element {
  const b1 = useRef(new Animated.Value(0.35)).current
  const b2 = useRef(new Animated.Value(0.9)).current
  const b3 = useRef(new Animated.Value(0.55)).current

  useEffect(() => {
    const mk = (v: Animated.Value, lo: number, hi: number, d: number) =>
      Animated.loop(
        Animated.sequence([
          Animated.timing(v, { toValue: hi, duration: d, useNativeDriver: true }),
          Animated.timing(v, { toValue: lo, duration: d, useNativeDriver: true })
        ])
      )
    const l1 = mk(b1, 0.25, 1, 380)
    const l2 = mk(b2, 0.3, 1, 300)
    const l3 = mk(b3, 0.25, 0.95, 440)
    l1.start()
    l2.start()
    l3.start()
    return () => {
      l1.stop()
      l2.stop()
      l3.stop()
    }
  }, [b1, b2, b3])

  return (
    <View style={styles.eqWrap}>
      {[b1, b2, b3].map((v, idx) => (
        <Animated.View
          key={idx}
          style={[
            styles.eqBar,
            { backgroundColor: color, transform: [{ scaleY: v }] }
          ]}
        />
      ))}
    </View>
  )
}

function fmtTime(sec: number): string {
  if (!sec || !Number.isFinite(sec)) return ''
  const m = Math.floor(sec / 60)
  const s = Math.floor(sec % 60)
  return `${m}:${String(s).padStart(2, '0')}`
}

function fmtDate(iso?: string): string | null {
  if (!iso || !/^\d{4}-\d{2}-\d{2}$/.test(iso)) return null
  const [, m, d] = iso.split('-')
  return `${d}.${m}`
}

export function TrackRow({
  track,
  active,
  onPress,
  onMore,
  onLongPress,
  selected
}: {
  track: Track
  active?: boolean
  onPress: () => void
  onMore?: () => void
  onLongPress?: () => void
  /** Set while several songs are being picked */
  selected?: boolean
}): JSX.Element {
  const c = useColors()
  const playing = usePlayer((s) => s.playing)
  const offlineEntry = useOffline((s) => s.entries[track.id])
  const offlineJobStatus = useOffline((s) => s.queue.find((j) => j.id === track.id)?.status)
  const offlineMode = useOffline((s) => s.settings.offlineMode)
  const unavailableOffline = offlineMode && !offlineEntry
  const dateLabel = fmtDate(track.releaseDate)

  const picking = selected !== undefined
  const row = (
    <TouchableOpacity
      onPress={onPress}
      onLongPress={onLongPress}
      accessibilityState={picking ? { selected } : undefined}
      activeOpacity={0.72}
      style={[
        styles.row,
        active && { backgroundColor: `${c.accent}1f` },
        unavailableOffline && { opacity: 0.42 }
      ]}
    >
      {picking && (
        <View style={[styles.check, { borderColor: selected ? c.accent : c.muted, backgroundColor: selected ? c.accent : 'transparent' }]}>
          {selected && <Check size={14} color={c.onAccent} strokeWidth={4} />}
        </View>
      )}
      <Cover uri={offlineEntry?.coverUri ?? track.cover} size={48} />
      <View style={styles.meta}>
        <Text numberOfLines={1} style={[styles.title, { color: active ? c.accent : c.fg }]}>
          {track.title}
        </Text>
        <View style={styles.subRow}>
          {offlineEntry ? (
            <ArrowDownCircle size={13} color={c.accent} />
          ) : offlineJobStatus === 'queued' || offlineJobStatus === 'downloading' ? (
            <ActivityIndicator size={11} color={c.accent} />
          ) : null}
          <SourceIcon source={track.source} size={13} />
          {dateLabel && (
            <View style={[styles.dateBadge, { backgroundColor: c.surface2 }]}>
              <Text style={[styles.dateText, { color: c.muted }]}>{dateLabel}</Text>
            </View>
          )}
          <Text numberOfLines={1} style={[styles.artist, { color: c.muted }]}>
            {track.artist}
          </Text>
        </View>
      </View>
      {active && playing ? (
        <LiveEq color={c.accent} />
      ) : track.duration > 0 ? (
        <Text style={[styles.dur, { color: c.muted }]}>{fmtTime(track.duration)}</Text>
      ) : null}
      {onMore && !picking && (
        <TouchableOpacity onPress={onMore} hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }} style={styles.more}>
          <MoreHorizontal size={18} color={c.muted} />
        </TouchableOpacity>
      )}
    </TouchableOpacity>
  )
  return picking ? <View style={{ marginHorizontal: -8 }}>{row}</View> : <SwipeRow track={track}>{row}</SwipeRow>
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 8,
    paddingHorizontal: 8,
    borderRadius: 8,
    gap: 12
  },
  check: { width: 24, height: 24, borderRadius: 12, borderWidth: 2, alignItems: 'center', justifyContent: 'center' },
  meta: {
    flex: 1,
    minWidth: 0
  },
  title: {
    fontSize: 15,
    fontWeight: '600'
  },
  subRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 3,
    gap: 5
  },
  dateBadge: {
    paddingHorizontal: 5,
    paddingVertical: 1,
    borderRadius: 4
  },
  dateText: {
    fontSize: 11,
    fontWeight: '600'
  },
  artist: {
    fontSize: 13,
    flexShrink: 1
  },
  dur: {
    fontSize: 12,
    fontVariant: ['tabular-nums']
  },
  more: {
    paddingLeft: 4
  },
  eqWrap: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: 2,
    height: 14,
    paddingHorizontal: 2
  },
  eqBar: {
    width: 3,
    height: 14,
    borderRadius: 1.5
  }
})
