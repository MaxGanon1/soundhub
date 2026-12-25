import { Clock, Play, Trash2 } from 'lucide-react-native'
import React from 'react'
import { Alert, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native'
import { TrackRow } from '../components/TrackRow'
import { useLibrary } from '../store/library'
import { useCurrentTrack, usePlayer } from '../store/player'
import { useColors, useTheme } from '../store/theme'

export function RecentScreen(): JSX.Element {
  const c = useColors()
  const ru = useTheme((s) => s.lang) === 'ru'
  const recentIds = useLibrary((s) => s.recentIds)
  const tracksById = useLibrary((s) => s.tracksById)
  const current = useCurrentTrack()

  const recentTracks = recentIds.map((id) => tracksById[id]).filter(Boolean)

  return (
    <ScrollView style={styles.root} contentContainerStyle={{ paddingBottom: 28 }}>
      {recentTracks.length === 0 ? (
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
              onPress={() => void usePlayer.getState().playQueue(recentTracks, 0)}
              style={[styles.playAllBtn, { backgroundColor: c.accent }]}
            >
              <Play size={16} color="#0b0b0b" fill="#0b0b0b" />
              <Text style={{ color: '#0b0b0b', fontSize: 13, fontWeight: '800' }}>
                {ru ? 'Слушать всё' : 'Play all'} ({recentTracks.length})
              </Text>
            </TouchableOpacity>
            <TouchableOpacity
              onPress={() =>
                Alert.alert(
                  ru ? 'Очистить историю?' : 'Clear recents?',
                  ru ? 'Удалить список недавних треков?' : 'Remove all recently played tracks?',
                  [
                    { text: ru ? 'Отмена' : 'Cancel', style: 'cancel' },
                    { text: ru ? 'Очистить' : 'Clear', style: 'destructive', onPress: () => useLibrary.getState().clearRecent() }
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
          <View style={{ gap: 2 }}>
            {recentTracks.map((tr, i) => (
              <TrackRow
                key={`${tr.id}-${i}`}
                track={tr}
                active={current?.id === tr.id}
                onPress={() => void usePlayer.getState().playQueue(recentTracks, i)}
                onMore={() => usePlayer.getState().setActionTrack(tr)}
              />
            ))}
          </View>
        </>
      )}
    </ScrollView>
  )
}

const styles = StyleSheet.create({
  root: { flex: 1, paddingHorizontal: 14, paddingTop: 6 },
  actions: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12, gap: 10 },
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
