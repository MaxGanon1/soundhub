import { tx } from '../lib/i18n'
import { localeTag } from '../lib/i18n'
import { Trash2 } from 'lucide-react-native'
import React, { useMemo } from 'react'
import { ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native'
import { appAlert } from '../store/dialog'
import { RecapList } from '../components/RecapStory'
import { TrackRow } from '../components/TrackRow'
import { DISPLAY } from '../lib/fonts'
import { useLibrary } from '../store/library'
import { useCurrentTrack, usePlayer } from '../store/player'
import { useSocial } from '../store/social'
import { useStats } from '../store/stats'
import { useColors, useTheme } from '../store/theme'

function fmtDuration(sec: number, ru: boolean): string {
  const totalMin = Math.floor(sec / 60)
  if (totalMin < 60) return tx('{0} мин', '{0} min', totalMin)
  const h = Math.floor(totalMin / 60)
  const m = totalMin % 60
  return tx('{0} ч {1} мин', '{0}h {1}m', h, m)
}

function dayKey(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

export function StatsScreen(): JSX.Element {
  const c = useColors()
  const ru = useTheme((s) => s.lang) === 'ru'
  const totalSeconds = useStats((s) => s.totalSeconds)
  const totalPlays = useStats((s) => s.totalPlays)
  const artistPlays = useStats((s) => s.artistPlays)
  const trackPlays = useStats((s) => s.trackPlays)
  const sourcePlays = useStats((s) => s.sourcePlays)
  const dailySeconds = useStats((s) => s.dailySeconds)
  const recentIds = useLibrary((s) => s.recentIds)
  const likedIds = useLibrary((s) => s.likedIds)
  const tracksById = useLibrary((s) => s.tracksById)
  const pointsEarnedTotal = useSocial((s) => s.status?.profile?.pointsEarnedTotal ?? 0)
  const current = useCurrentTrack()

  const weekBars = useMemo(() => {
    const namesRu = ['Вс', 'Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб']
    const namesEn = ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa']
    const out: { key: string; label: string; seconds: number }[] = []
    for (let i = 6; i >= 0; i--) {
      const d = new Date()
      d.setDate(d.getDate() - i)
      const k = dayKey(d)
      out.push({
        key: k,
        label: tx(namesRu[d.getDay()], namesEn[d.getDay()]),
        seconds: dailySeconds[k] ?? 0
      })
    }
    return out
  }, [dailySeconds, ru])

  const maxBar = Math.max(60, ...weekBars.map((b) => b.seconds))

  const topArtists = useMemo(() => {
    const fromStats = Object.values(artistPlays)
      .filter((a) => a.plays > 0 || a.seconds > 0)
      .sort((a, b) => b.seconds - a.seconds || b.plays - a.plays)
      .slice(0, 5)
    if (fromStats.length > 0) return fromStats
    // Fallback for fresh upgraders based on library
    const counts = new Map<string, { name: string; plays: number; seconds: number }>()
    for (const id of [...recentIds, ...likedIds].slice(0, 80)) {
      const tr = tracksById[id]
      const name = tr?.artist?.split(/[,&]| feat\.? /i)[0]?.trim()
      if (!name || /^(youtube|soundcloud|unknown)/i.test(name)) continue
      const k = name.toLowerCase()
      const prev = counts.get(k)
      counts.set(k, { name: prev?.name || name, plays: (prev?.plays ?? 0) + 1, seconds: 0 })
    }
    return [...counts.values()].sort((a, b) => b.plays - a.plays).slice(0, 5)
  }, [artistPlays, recentIds, likedIds, tracksById])

  const topTracks = useMemo(() => {
    return Object.values(trackPlays)
      .sort((a, b) => b.plays - a.plays || b.seconds - a.seconds)
      .slice(0, 10)
  }, [trackPlays])

  const srcTotal = sourcePlays.youtube + sourcePlays.soundcloud
  const ytPct = srcTotal > 0 ? Math.round((sourcePlays.youtube / srcTotal) * 100) : 50
  const scPct = srcTotal > 0 ? 100 - ytPct : 50

  return (
    <ScrollView style={styles.root} contentContainerStyle={{ paddingBottom: 28 }}>
      <Text style={[styles.big, { color: c.fg }]}>{fmtDuration(totalSeconds, ru)}</Text>
      <Text style={{ color: c.muted, fontSize: 15, marginTop: 2 }}>{tx('музыки прослушано', 'of music played')}</Text>
      <View style={[styles.facts, { borderColor: c.border }]}>
        <View style={{ flex: 1 }}>
          <Text style={[styles.factVal, { color: c.fg }]}>{totalPlays.toLocaleString(localeTag())}</Text>
          <Text style={{ color: c.muted, fontSize: 13 }}>{tx('включений', 'plays')}</Text>
        </View>
        <TouchableOpacity style={{ flex: 1 }} activeOpacity={0.7} onPress={() => useSocial.getState().requestNavMarket('shop')}>
          <Text style={[styles.factVal, { color: '#fbbf24' }]}>{pointsEarnedTotal.toLocaleString('ru-RU')}</Text>
          <Text style={{ color: c.muted, fontSize: 13 }}>{tx('поинтов получено', 'points earned')}</Text>
        </TouchableOpacity>
      </View>
      <RecapList />
      {srcTotal > 0 && (
        <View style={{ marginBottom: 30 }}>
          <View style={styles.split}>
            <View style={{ flex: Math.max(ytPct, 2), backgroundColor: '#ff0033' }} />
            <View style={{ flex: Math.max(scPct, 2), backgroundColor: '#ff5500', opacity: 0.55 }} />
          </View>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginTop: 8 }}>
            <Text style={{ color: c.muted, fontSize: 13 }}>YouTube Music {ytPct}%</Text>
            <Text style={{ color: c.muted, fontSize: 13 }}>SoundCloud {scPct}%</Text>
          </View>
        </View>
      )}

      {/* 7-Day Activity Chart */}
      <View style={styles.card}>
        <View style={styles.cardHeader}>
          <Text style={[styles.secTitle, { color: c.fg }]}>
            {tx('Минуты за неделю', 'Minutes this week')}
          </Text>
        </View>
        <View style={styles.chartRow}>
          {weekBars.map((b, i) => {
            const hPct = Math.max(8, Math.round((b.seconds / maxBar) * 100))
            const isToday = i === weekBars.length - 1
            return (
              <View key={b.key} style={styles.barCol}>
                <Text style={{ color: c.muted, fontSize: 11, marginBottom: 4 }}>
                  {b.seconds >= 60 ? `${Math.round(b.seconds / 60)}` : ''}
                </Text>
                <View style={styles.barTrack}>
                  <View
                    style={[
                      styles.barFill,
                      {
                        height: `${hPct}%`,
                        backgroundColor: isToday ? c.accent : b.seconds > 0 ? `${c.accent}99` : c.surface2
                      }
                    ]}
                  />
                </View>
                <Text style={{ color: isToday ? c.fg : c.muted, fontSize: 11, fontWeight: isToday ? '800' : '600', marginTop: 6 }}>
                  {b.label}
                </Text>
              </View>
            )
          })}
        </View>
      </View>

      {/* Top Artists */}
      {topArtists.length > 0 && (
        <View style={styles.card}>
          <Text style={[styles.secTitle, { color: c.fg, marginBottom: 10 }]}>
            {tx('Чаще всего слушаешь', 'Your top artists')}
          </Text>
          <View style={{ gap: 8 }}>
            {topArtists.map((a, idx) => (
              <View key={`${a.name}-${idx}`} style={styles.artistRow}>
                <Text style={{ color: c.fg, width: 34, fontFamily: DISPLAY, fontSize: 18 }}>
                  {idx + 1}
                </Text>
                <Text numberOfLines={1} style={{ color: c.fg, fontSize: 16, fontWeight: '600', flex: 1 }}>
                  {a.name}
                </Text>
                <Text style={{ color: c.muted, fontSize: 13 }}>
                  {a.seconds >= 60
                    ? fmtDuration(a.seconds, ru)
                    : `${a.plays} ${tx('вкл.', 'plays')}`}
                </Text>
              </View>
            ))}
          </View>
        </View>
      )}

      {/* Top Tracks */}
      {topTracks.length > 0 && (
        <View style={{ marginTop: 8 }}>
          <Text style={[styles.secTitle, { color: c.fg, marginBottom: 8 }]}>
            {tx('Любимое на повторе', 'On repeat')}
          </Text>
          <View style={{ gap: 2 }}>
            {topTracks.map((st, idx) => (
              <View key={st.track.id} style={{ flexDirection: 'row', alignItems: 'center' }}>
                <View style={{ flex: 1 }}>
                  <TrackRow
                    track={st.track}
                    active={current?.id === st.track.id}
                    onPress={() => void usePlayer.getState().playQueue(topTracks.map((x) => x.track), idx)}
                    onMore={() => usePlayer.getState().setActionTrack(st.track)}
                  />
                </View>
                <View style={styles.playBadge}>
                  <Text style={{ color: c.muted, fontSize: 13 }}>{st.plays}×</Text>
                </View>
              </View>
            ))}
          </View>
        </View>
      )}

      {(totalPlays > 0 || totalSeconds > 0) && (
        <TouchableOpacity
          onPress={() =>
            appAlert(
              tx('Сбросить статистику?', 'Reset stats?'),
              tx('Статистика этого телефона очистится, вместе с ней обнулятся и итоги месяца и года. Поинты останутся.', 'Stats on this phone are cleared, monthly and yearly recaps too. Points stay.'),
              [
                { text: tx('Отмена', 'Cancel'), style: 'cancel' },
                { text: tx('Сбросить', 'Reset'), style: 'destructive', onPress: () => useStats.getState().clearStats() }
              ]
            )
          }
          style={styles.resetBtn}
        >
          <Trash2 size={14} color={c.muted} />
          <Text style={{ color: c.muted, fontSize: 12, fontWeight: '700' }}>
            {tx('Сбросить локальную статистику', 'Reset local stats')}
          </Text>
        </TouchableOpacity>
      )}
    </ScrollView>
  )
}

const styles = StyleSheet.create({
  root: { flex: 1, paddingHorizontal: 16, paddingTop: 6 },
  big: { fontSize: 34, lineHeight: 42, fontFamily: DISPLAY, marginTop: 10 },
  facts: { flexDirection: 'row', gap: 16, borderTopWidth: 1, marginTop: 20, paddingTop: 16, marginBottom: 26 },
  factVal: { fontSize: 24, fontWeight: '700', letterSpacing: -0.4 },
  split: { flexDirection: 'row', gap: 3, height: 8, borderRadius: 4, overflow: 'hidden' },
  card: { marginBottom: 30 },
  cardHeader: { flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 12 },
  secTitle: { fontSize: 20, fontWeight: '700', letterSpacing: -0.3 },
  chartRow: { flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between', height: 120, gap: 6 },
  barCol: { flex: 1, alignItems: 'center', height: '100%', justifyContent: 'flex-end' },
  barTrack: { width: '100%', height: 80, borderRadius: 4, justifyContent: 'flex-end', overflow: 'hidden' },
  barFill: { width: '100%', borderRadius: 4 },
  artistRow: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 4 },
  playBadge: { paddingHorizontal: 8, paddingVertical: 4, borderRadius: 99, marginLeft: 4 },
  resetBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 11,
    marginTop: 18
  }
})
