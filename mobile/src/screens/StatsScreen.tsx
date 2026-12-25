import { Coins, Disc3, Flame, Headphones, Music2, Trash2 } from 'lucide-react-native'
import React, { useMemo } from 'react'
import { Alert, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native'
import { TrackRow } from '../components/TrackRow'
import { useLibrary } from '../store/library'
import { useCurrentTrack, usePlayer } from '../store/player'
import { useSocial } from '../store/social'
import { useStats } from '../store/stats'
import { useColors, useTheme } from '../store/theme'

function fmtDuration(sec: number, ru: boolean): string {
  const totalMin = Math.floor(sec / 60)
  if (totalMin < 60) return ru ? `${totalMin} мин` : `${totalMin} min`
  const h = Math.floor(totalMin / 60)
  const m = totalMin % 60
  return ru ? `${h} ч ${m} мин` : `${h}h ${m}m`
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
        label: (ru ? namesRu : namesEn)[d.getDay()],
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
      <View style={styles.kpiGrid}>
        <View style={[styles.kpiCard, { backgroundColor: c.surface, borderColor: c.border }]}>
          <Headphones size={18} color={c.accent} />
          <Text style={[styles.kpiVal, { color: c.fg }]}>{fmtDuration(totalSeconds, ru)}</Text>
          <Text style={[styles.kpiLbl, { color: c.muted }]}>{ru ? 'Время прослушивания' : 'Listening time'}</Text>
        </View>
        <View style={[styles.kpiCard, { backgroundColor: c.surface, borderColor: c.border }]}>
          <Music2 size={18} color="#22d3ee" />
          <Text style={[styles.kpiVal, { color: c.fg }]}>{totalPlays}</Text>
          <Text style={[styles.kpiLbl, { color: c.muted }]}>{ru ? 'Треков включено' : 'Tracks played'}</Text>
        </View>
        <TouchableOpacity
          activeOpacity={0.8}
          onPress={() => useSocial.getState().requestNavMarket('shop')}
          style={[styles.kpiCard, { backgroundColor: c.surface, borderColor: 'rgba(251,191,36,0.38)' }]}
        >
          <Coins size={18} color="#fbbf24" />
          <Text style={[styles.kpiVal, { color: '#fbbf24' }]}>{pointsEarnedTotal.toLocaleString('ru-RU')}</Text>
          <Text style={[styles.kpiLbl, { color: c.muted }]}>{ru ? 'Поинтов заработано' : 'Points earned'}</Text>
        </TouchableOpacity>
        <View style={[styles.kpiCard, { backgroundColor: c.surface, borderColor: c.border }]}>
          <Disc3 size={18} color="#ff7a1a" />
          <Text style={[styles.kpiVal, { color: c.fg, fontSize: 18 }]}>
            {ytPct}% / {scPct}%
          </Text>
          <Text style={[styles.kpiLbl, { color: c.muted }]}>YT Music / SoundCloud</Text>
        </View>
      </View>

      {/* 7-Day Activity Chart */}
      <View style={[styles.card, { backgroundColor: c.surface, borderColor: c.border }]}>
        <View style={styles.cardHeader}>
          <Flame size={16} color={c.accent} />
          <Text style={[styles.secTitle, { color: c.fg }]}>
            {ru ? 'Активность за 7 дней' : 'Last 7 days'}
          </Text>
        </View>
        <View style={styles.chartRow}>
          {weekBars.map((b, i) => {
            const hPct = Math.max(8, Math.round((b.seconds / maxBar) * 100))
            const isToday = i === weekBars.length - 1
            return (
              <View key={b.key} style={styles.barCol}>
                <Text style={{ color: c.muted, fontSize: 9, marginBottom: 4 }}>
                  {b.seconds >= 60 ? `${Math.round(b.seconds / 60)}м` : ''}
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
        <View style={[styles.card, { backgroundColor: c.surface, borderColor: c.border }]}>
          <Text style={[styles.secTitle, { color: c.fg, marginBottom: 10 }]}>
            {ru ? 'Топ исполнителей' : 'Top artists'}
          </Text>
          <View style={{ gap: 8 }}>
            {topArtists.map((a, idx) => (
              <View key={`${a.name}-${idx}`} style={styles.artistRow}>
                <Text style={{ color: idx === 0 ? '#fbbf24' : c.muted, width: 22, fontWeight: '900', fontSize: 14 }}>
                  {idx + 1}
                </Text>
                <Text numberOfLines={1} style={{ color: c.fg, fontSize: 14, fontWeight: '700', flex: 1 }}>
                  {a.name}
                </Text>
                <Text style={{ color: c.muted, fontSize: 12, fontWeight: '600' }}>
                  {a.seconds >= 60
                    ? fmtDuration(a.seconds, ru)
                    : `${a.plays} ${ru ? 'вкл.' : 'plays'}`}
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
            {ru ? 'Топ треков' : 'Top tracks'}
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
                <View style={[styles.playBadge, { backgroundColor: c.surface2 }]}>
                  <Text style={{ color: c.accent, fontSize: 11, fontWeight: '800' }}>{st.plays}×</Text>
                </View>
              </View>
            ))}
          </View>
        </View>
      )}

      {(totalPlays > 0 || totalSeconds > 0) && (
        <TouchableOpacity
          onPress={() =>
            Alert.alert(
              ru ? 'Сбросить статистику?' : 'Reset stats?',
              ru ? 'Локальная статистика прослушивания на этом устройстве очистится. Поинты останутся.' : 'Local stats will be cleared. Points stay.',
              [
                { text: ru ? 'Отмена' : 'Cancel', style: 'cancel' },
                { text: ru ? 'Сбросить' : 'Reset', style: 'destructive', onPress: () => useStats.getState().clearStats() }
              ]
            )
          }
          style={[styles.resetBtn, { borderColor: c.border }]}
        >
          <Trash2 size={14} color={c.muted} />
          <Text style={{ color: c.muted, fontSize: 12, fontWeight: '700' }}>
            {ru ? 'Сбросить локальную статистику' : 'Reset local stats'}
          </Text>
        </TouchableOpacity>
      )}
    </ScrollView>
  )
}

const styles = StyleSheet.create({
  root: { flex: 1, paddingHorizontal: 14, paddingTop: 6 },
  kpiGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginBottom: 12 },
  kpiCard: {
    width: '48.3%',
    borderRadius: 16,
    borderWidth: 1,
    padding: 14,
    gap: 6
  },
  kpiVal: { fontSize: 22, fontWeight: '900' },
  kpiLbl: { fontSize: 11, fontWeight: '600' },
  card: { borderRadius: 16, borderWidth: 1, padding: 14, marginBottom: 12 },
  cardHeader: { flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 12 },
  secTitle: { fontSize: 16, fontWeight: '800' },
  chartRow: { flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between', height: 120, gap: 6 },
  barCol: { flex: 1, alignItems: 'center', height: '100%', justifyContent: 'flex-end' },
  barTrack: { width: 18, height: 80, borderRadius: 6, justifyContent: 'flex-end', overflow: 'hidden' },
  barFill: { width: '100%', borderRadius: 6 },
  artistRow: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 4 },
  playBadge: { paddingHorizontal: 8, paddingVertical: 4, borderRadius: 99, marginLeft: 4 },
  resetBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 11,
    borderRadius: 12,
    borderWidth: 1,
    marginTop: 18
  }
})
