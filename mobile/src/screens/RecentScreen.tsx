import { Clock, Play, Trash2 } from 'lucide-react-native'
import React, { useMemo } from 'react'
import { Alert, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native'
import { TrackRow } from '../components/TrackRow'
import { useLibrary } from '../store/library'
import { useCurrentTrack, usePlayer } from '../store/player'
import { useStats } from '../store/stats'
import { useColors, useTheme } from '../store/theme'
import type { Track } from '../types'

function formatDayLabel(ts: number, ru: boolean): string {
  const d = new Date(ts)
  const now = new Date()
  const startToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime()
  const startD = new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime()
  const diffDays = Math.round((startToday - startD) / 86400000)
  if (diffDays === 0) return ru ? 'Сегодня' : 'Today'
  if (diffDays === 1) return ru ? 'Вчера' : 'Yesterday'
  return d.toLocaleDateString(ru ? 'ru-RU' : 'en-US', {
    day: 'numeric',
    month: 'long',
    year: d.getFullYear() !== now.getFullYear() ? 'numeric' : undefined
  })
}

export function RecentScreen(): JSX.Element {
  const c = useColors()
  const ru = useTheme((s) => s.lang) === 'ru'
  const history = useStats((s) => s.history ?? [])
  const recentIds = useLibrary((s) => s.recentIds)
  const tracksById = useLibrary((s) => s.tracksById)
  const current = useCurrentTrack()

  const groups = useMemo(() => {
    const map = new Map<string, Track[]>()
    if (history.length > 0) {
      for (const h of history) {
        const tr = tracksById[h.trackId]
        if (!tr) continue
        const label = formatDayLabel(h.playedAt, ru)
        const arr = map.get(label) ?? []
        if (!arr.some((x) => x.id === tr.id)) arr.push(tr)
        map.set(label, arr)
      }
    } else {
      const list = recentIds.map((id) => tracksById[id]).filter((t): t is Track => Boolean(t))
      if (list.length) map.set(ru ? 'Недавно' : 'Recent', list)
    }
    return [...map.entries()]
  }, [history, recentIds, tracksById, ru])

  const allTracks = useMemo(() => groups.flatMap(([, list]) => list), [groups])

  return (
    <ScrollView style={styles.root} contentContainerStyle={{ paddingBottom: 28 }}>
      {allTracks.length === 0 ? (
        <View style={styles.empty}>
          <Clock size={36} color={c.muted} />
          <Text style={{ color: c.muted, fontSize: 14, marginTop: 10 }}>
            {ru ? 'История прослушиваний пока пуста.' : 'No recently played tracks yet.'}
          </Text>
        </View>
      ) : (
        <>
          <View style={styles.actions}>
            <TouchableOpacity
              onPress={() => void usePlayer.getState().playQueue(allTracks, 0)}
              style={[styles.playAllBtn, { backgroundColor: c.accent }]}
            >
              <Play size={16} color="#0b0b0b" fill="#0b0b0b" />
              <Text style={{ color: '#0b0b0b', fontSize: 13, fontWeight: '800' }}>
                {ru ? 'Слушать всё' : 'Play all'} ({allTracks.length})
              </Text>
            </TouchableOpacity>
            <TouchableOpacity
              onPress={() =>
                Alert.alert(
                  ru ? 'Очистить историю?' : 'Clear recents?',
                  ru ? 'Удалить историю прослушиваний?' : 'Remove all recently played tracks?',
                  [
                    { text: ru ? 'Отмена' : 'Cancel', style: 'cancel' },
                    {
                      text: ru ? 'Очистить' : 'Clear',
                      style: 'destructive',
                      onPress: () => {
                        useStats.getState().clearHistory()
                        useLibrary.getState().clearRecent()
                      }
                    }
                  ]
                )
              }
              style={[styles.clearBtn, { backgroundColor: c.surface2 }]}
            >
              <Trash2 size={15} color={c.muted} />
              <Text style={{ color: c.muted, fontSize: 12, fontWeight: '700' }}>
                {ru ? 'Очистить' : 'Clear'}
              </Text>
            </TouchableOpacity>
          </View>

          <View style={{ gap: 18 }}>
            {groups.map(([label, tracks]) => (
              <View key={label} style={{ gap: 4 }}>
                <Text style={{ color: c.muted, fontSize: 12, fontWeight: '800', textTransform: 'uppercase', letterSpacing: 0.7, paddingHorizontal: 4 }}>
                  {label}
                </Text>
                <View style={{ gap: 2 }}>
                  {tracks.map((tr) => {
                    const globalIdx = allTracks.findIndex((x) => x.id === tr.id)
                    return (
                      <TrackRow
                        key={`${label}-${tr.id}`}
                        track={tr}
                        active={current?.id === tr.id}
                        onPress={() => void usePlayer.getState().playQueue(allTracks, Math.max(0, globalIdx))}
                        onMore={() => usePlayer.getState().setActionTrack(tr)}
                      />
                    )
                  })}
                </View>
              </View>
            ))}
          </View>
        </>
      )}
    </ScrollView>
  )
}

const styles = StyleSheet.create({
  root: { flex: 1, paddingHorizontal: 14, paddingTop: 10 },
  actions: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 14, gap: 10 },
  playAllBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 99
  },
  clearBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 12,
    paddingVertical: 9,
    borderRadius: 99
  },
  empty: { alignItems: 'center', justifyContent: 'center', paddingTop: 80 }
})
