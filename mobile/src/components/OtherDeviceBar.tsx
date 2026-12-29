import { tx } from '../lib/i18n'
import { MonitorSpeaker, Pause, Play, SkipBack, SkipForward, Smartphone, X } from 'lucide-react-native'
import React from 'react'
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native'
import { continueHere, devicePosition, sendCommand, useDevices, useRemoteDevice } from '../store/devices'
import { useColors, useTheme } from '../store/theme'
import { Cover } from './Cover'

/** What plays on the user's other device, with remote control. The sound stays there until "Play here". */
export function OtherDeviceBar(): JSX.Element | null {
  const c = useColors()
  const ru = useTheme((s) => s.lang) === 'ru'
  const noReply = useDevices((s) => s.noReply)
  const d = useRemoteDevice()
  if (!d) return null
  const t = d.tracks[0]
  const Icon = d.platform === 'desktop' ? MonitorSpeaker : Smartphone
  const name = d.platform === 'desktop' ? (tx('ПК', 'PC')) : d.platform === 'ios' ? 'iPhone' : 'Android'
  const status =
    noReply === d.deviceId
      ? tx('{0} не отвечает', '{0} is not responding', name)
      : d.isPlaying
        ? tx('Играет: {0}', 'Playing on {0}', name)
        : tx('На паузе: {0}', 'Paused on {0}', name)
  const pct = t.duration ? Math.min(100, (devicePosition(d) / t.duration) * 100) : 0
  const hit = { top: 8, bottom: 8, left: 6, right: 6 }
  return (
    <View style={[styles.bar, { backgroundColor: c.surface2 }]}>
      <View style={styles.row}>
        <Cover uri={t.cover} size={46} radius={7} />
        <View style={styles.meta}>
          <Text numberOfLines={1} style={{ color: c.fg, fontSize: 15, fontWeight: '600' }}>{t.title}</Text>
          <Text numberOfLines={1} style={{ color: c.muted, fontSize: 13 }}>{t.artist}</Text>
        </View>
        <TouchableOpacity accessibilityLabel={tx('Предыдущий', 'Previous')} hitSlop={hit} style={styles.icon} onPress={() => sendCommand(d, 'prev')}>
          <SkipBack size={21} color={c.fg} fill={c.fg} />
        </TouchableOpacity>
        <TouchableOpacity
          accessibilityLabel={d.isPlaying ? (tx('Пауза', 'Pause')) : tx('Играть', 'Play')}
          hitSlop={hit}
          style={[styles.play, { backgroundColor: c.accent }]}
          onPress={() => sendCommand(d, d.isPlaying ? 'pause' : 'play')}
        >
          {d.isPlaying ? <Pause size={19} color={c.onAccent} fill={c.onAccent} /> : <Play size={19} color={c.onAccent} fill={c.onAccent} />}
        </TouchableOpacity>
        <TouchableOpacity accessibilityLabel={tx('Следующий', 'Next')} hitSlop={hit} style={styles.icon} onPress={() => sendCommand(d, 'next')}>
          <SkipForward size={21} color={c.fg} fill={c.fg} />
        </TouchableOpacity>
      </View>
      <View style={[styles.track, { backgroundColor: c.surface }]}>
        <View style={{ width: `${pct}%`, height: 3, backgroundColor: c.accent }} />
      </View>
      <View style={styles.row}>
        <Icon size={16} color={c.accent} />
        <Text numberOfLines={1} style={{ flex: 1, color: c.accent, fontSize: 13, fontWeight: '600' }}>{status}</Text>
        <TouchableOpacity hitSlop={hit} onPress={() => void continueHere(d)}>
          <Text style={{ color: c.fg, fontSize: 13, fontWeight: '700' }}>{tx('Слушать здесь', 'Play here')}</Text>
        </TouchableOpacity>
        <TouchableOpacity
          accessibilityLabel={tx('Скрыть', 'Hide')}
          hitSlop={{ top: 10, bottom: 10, left: 4, right: 10 }}
          onPress={() => useDevices.setState({ dismissed: `${d.deviceId}:${t.id}` })}
        >
          <X size={17} color={c.muted} />
        </TouchableOpacity>
      </View>
    </View>
  )
}

const styles = StyleSheet.create({
  bar: { marginHorizontal: 10, marginBottom: 8, padding: 10, borderRadius: 10, gap: 9 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  meta: { flex: 1, minWidth: 0 },
  icon: { width: 30, height: 38, alignItems: 'center', justifyContent: 'center' },
  play: { width: 38, height: 38, borderRadius: 19, alignItems: 'center', justifyContent: 'center' },
  track: { height: 3, borderRadius: 2, overflow: 'hidden' }
})
