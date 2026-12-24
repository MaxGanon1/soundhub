import { Search, X } from 'lucide-react-native'
import React, { useState } from 'react'
import {
  ActivityIndicator,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View
} from 'react-native'
import { TrackRow } from '../components/TrackRow'
import { searchSoundCloud } from '../lib/soundcloud'
import { searchYouTubeMusic } from '../lib/ytmusic'
import { useLibrary } from '../store/library'
import { useCurrentTrack, usePlayer } from '../store/player'
import { useColors, useTheme } from '../store/theme'
import type { SourceFilter, Track } from '../types'

export function SearchScreen(): JSX.Element {
  const c = useColors()
  const ru = useTheme((s) => s.lang) === 'ru'
  const current = useCurrentTrack()
  const [query, setQuery] = useState('')
  const [filter, setFilter] = useState<SourceFilter>('all')
  const [results, setResults] = useState<Track[]>([])
  const [loading, setLoading] = useState(false)
  const [err, setErr] = useState<string | null>(null)

  const runSearch = async (overrideFilter?: SourceFilter): Promise<void> => {
    const q = query.trim()
    if (!q) return
    const active = overrideFilter ?? filter
    setLoading(true)
    setErr(null)
    try {
      const [yt, sc] = await Promise.all([
        active === 'all' || active === 'youtube' ? searchYouTubeMusic(q, 18).catch(() => []) : Promise.resolve([]),
        active === 'all' || active === 'soundcloud' ? searchSoundCloud(q, 18).catch(() => []) : Promise.resolve([])
      ])
      const merged: Track[] = []
      const maxLen = Math.max(yt.length, sc.length)
      for (let i = 0; i < maxLen; i++) {
        if (yt[i]) merged.push(yt[i])
        if (sc[i]) merged.push(sc[i])
      }
      useLibrary.getState().rememberTracks(merged)
      setResults(merged)
    } catch (e) {
      setErr((e as Error).message)
    } finally {
      setLoading(false)
    }
  }

  return (
    <View style={styles.root}>
      <Text style={[styles.heading, { color: c.fg }]}>{ru ? 'Поиск' : 'Search'}</Text>
      <View style={[styles.searchBox, { backgroundColor: c.surface2, borderColor: c.border }]}>
        <Search size={18} color={c.muted} />
        <TextInput
          value={query}
          onChangeText={setQuery}
          onSubmitEditing={() => void runSearch()}
          returnKeyType="search"
          placeholder={ru ? 'Трек, артист, ремикс, фит…' : 'Track, artist, remix, feat…'}
          placeholderTextColor={c.muted}
          style={[styles.input, { color: c.fg }]}
        />
        {query.length > 0 && (
          <TouchableOpacity onPress={() => { setQuery(''); setResults([]) }}>
            <X size={18} color={c.muted} />
          </TouchableOpacity>
        )}
      </View>

      <View style={styles.pills}>
        {([
          ['all', ru ? 'Все' : 'All'],
          ['youtube', 'YT Music'],
          ['soundcloud', 'SoundCloud']
        ] as [SourceFilter, string][]).map(([id, label]) => (
          <TouchableOpacity
            key={id}
            onPress={() => {
              setFilter(id)
              if (query.trim()) void runSearch(id)
            }}
            style={[
              styles.pill,
              { backgroundColor: filter === id ? c.accent : c.surface2 }
            ]}
          >
            <Text style={{ color: filter === id ? '#0b0b0b' : c.fg, fontSize: 12, fontWeight: '700' }}>
              {label}
            </Text>
          </TouchableOpacity>
        ))}
      </View>

      {loading ? (
        <ActivityIndicator color={c.accent} style={{ marginTop: 32 }} />
      ) : err ? (
        <Text style={{ color: '#ff6b6b', fontSize: 13, marginTop: 20 }}>{err}</Text>
      ) : (
        <ScrollView contentContainerStyle={{ paddingBottom: 24, gap: 2 }}>
          {results.map((tr, i) => (
            <TrackRow
              key={`${tr.id}-${i}`}
              track={tr}
              active={current?.id === tr.id}
              onPress={() => void usePlayer.getState().playQueue(results, i)}
              onMore={() => usePlayer.getState().setActionTrack(tr)}
            />
          ))}
          {!results.length && query.trim().length > 0 && (
            <Text style={{ color: c.muted, textAlign: 'center', marginTop: 32, fontSize: 13 }}>
              {ru ? 'Ничего не найдено' : 'No results'}
            </Text>
          )}
        </ScrollView>
      )}
    </View>
  )
}

const styles = StyleSheet.create({
  root: { flex: 1, paddingHorizontal: 14, paddingTop: 14 },
  heading: { fontSize: 28, fontWeight: '900', marginBottom: 12 },
  searchBox: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 16,
    borderWidth: 1,
    paddingHorizontal: 12,
    height: 46,
    gap: 10
  },
  input: { flex: 1, fontSize: 15 },
  pills: { flexDirection: 'row', gap: 8, marginVertical: 12 },
  pill: { paddingHorizontal: 14, paddingVertical: 7, borderRadius: 99 }
})
