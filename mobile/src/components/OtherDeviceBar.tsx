import { MonitorSpeaker, Smartphone, X } from 'lucide-react-native'
import React, { useEffect, useState } from 'react'
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native'
import { continueHere, pickActiveDevice, useDevices } from '../store/devices'
import { usePlayer } from '../store/player'
import { useColors, useTheme } from '../store/theme'

export function OtherDeviceBar(): JSX.Element | null {
  const c = useColors()
  const ru = useTheme((s) => s.lang) === 'ru'
  const devices = useDevices((s) => s.devices)
  const dismissed = useDevices((s) => s.dismissed)
  const busyHere = usePlayer((s) => s.playing || s.buffering)
  const [, tick] = useState(0)
  // Re-check once in a while so a device that went silent disappears.
  useEffect(() => {
    const t = setInterval(() => tick((n) => n + 1), 30_000)
    return () => clearInterval(t)
  }, [])

  const d = busyHere ? null : pickActiveDevice(devices, dismissed)
  if (!d) return null
  const t = d.tracks[0]
  const Icon = d.platform === 'desktop' ? MonitorSpeaker : Smartphone
  const name = d.platform === 'desktop' ? (ru ? 'ПК' : 'PC') : d.platform === 'ios' ? 'iPhone' : 'Android'
  return (
    <View style={[styles.bar, { backgroundColor: c.surface2 }]}>
      <Icon size={20} color={c.accent} />
      <View style={styles.meta}>
        <Text numberOfLines={1} style={{ color: c.muted, fontSize: 12 }}>
          {d.isPlaying ? (ru ? `Играет: ${name}` : `Playing on ${name}`) : ru ? `На паузе: ${name}` : `Paused on ${name}`}
        </Text>
        <Text numberOfLines={1} style={{ color: c.fg, fontSize: 14, fontWeight: '600' }}>
          {t.title} · {t.artist}
        </Text>
      </View>
      <TouchableOpacity onPress={() => void continueHere(d)} style={[styles.btn, { backgroundColor: c.accent }]}>
        <Text style={{ color: c.onAccent, fontSize: 13, fontWeight: '700' }}>{ru ? 'Слушать здесь' : 'Play here'}</Text>
      </TouchableOpacity>
      <TouchableOpacity
        accessibilityLabel={ru ? 'Скрыть' : 'Hide'}
        hitSlop={{ top: 10, bottom: 10, left: 6, right: 10 }}
        onPress={() => useDevices.setState({ dismissed: `${d.deviceId}:${t.id}` })}
      >
        <X size={18} color={c.muted} />
      </TouchableOpacity>
    </View>
  )
}

const styles = StyleSheet.create({
  bar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginHorizontal: 10,
    marginBottom: 8,
    paddingVertical: 9,
    paddingHorizontal: 12,
    borderRadius: 10
  },
  meta: { flex: 1, minWidth: 0 },
  btn: { paddingHorizontal: 12, height: 34, borderRadius: 17, justifyContent: 'center' }
})
