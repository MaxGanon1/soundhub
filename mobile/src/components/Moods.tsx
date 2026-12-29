import { tx } from '../lib/i18n'
import React, { useEffect, useState } from 'react'
import { ActivityIndicator, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native'
import { loadMood, moodById, moods, type MoodPlaylist, type MoodSection } from '../lib/moods'
import { usePlayer } from '../store/player'
import { useColors, useTheme } from '../store/theme'
import { Cover } from './Cover'

/** Row of moods for the home page. */
export function MoodRow(): JSX.Element {
  const c = useColors()
  const ru = useTheme((s) => s.lang) === 'ru'
  return (
    <>
      <Text style={[styles.title, { color: c.fg, marginTop: 26 }]}>{tx('Под настроение', 'Moods')}</Text>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.bleed} contentContainerStyle={styles.row}>
        {moods().map((m) => (
          <TouchableOpacity
            key={m.id}
            activeOpacity={0.8}
            accessibilityRole="button"
            onPress={() => usePlayer.getState().openDetail({ kind: 'mood', id: m.id, title: tx(m.ru, m.en) })}
            style={[styles.tile, { backgroundColor: m.color }]}
          >
            <Text numberOfLines={2} style={styles.tileText}>{tx(m.ru, m.en)}</Text>
          </TouchableOpacity>
        ))}
      </ScrollView>
    </>
  )
}

export function MoodPage({ id, topPad, onOpen }: { id: string; topPad: number; onOpen: (p: MoodPlaylist, color: string) => void }): JSX.Element {
  const c = useColors()
  const lang = useTheme((s) => s.lang)
  const ru = lang === 'ru'
  const mood = moodById(id)
  const [sections, setSections] = useState<MoodSection[] | null>(null)
  const [failed, setFailed] = useState(false)
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    let alive = true
    setSections(null)
    setFailed(false)
    loadMood(id, lang)
      .then((s) => alive && setSections(s))
      .catch(() => alive && setFailed(true))
    return () => {
      alive = false
    }
  }, [id, lang, attempt])

  const color = mood?.color ?? c.surface2
  return (
    <>
      <View style={{ backgroundColor: color, paddingTop: topPad + 44, paddingHorizontal: 16, paddingBottom: 18 }}>
        <Text style={{ color: '#111', fontSize: 34, lineHeight: 38, fontWeight: '900', letterSpacing: -0.8 }}>{tx(mood?.ru ?? '', mood?.en ?? '')}</Text>
      </View>
      {failed ? (
        <View style={{ padding: 16, gap: 14, alignItems: 'flex-start' }}>
          <Text style={{ color: c.muted, fontSize: 15 }}>{tx('Не получилось загрузить плейлисты.', 'Could not load the playlists.')}</Text>
          <TouchableOpacity onPress={() => setAttempt((n) => n + 1)} style={[styles.again, { backgroundColor: c.surface2 }]}>
            <Text style={{ color: c.fg, fontSize: 14, fontWeight: '700' }}>{tx('Ещё раз', 'Try again')}</Text>
          </TouchableOpacity>
        </View>
      ) : !sections ? (
        <ActivityIndicator color={c.accent} style={{ marginTop: 40 }} />
      ) : (
        sections.map((s) => (
          <View key={s.title} style={{ paddingHorizontal: 16 }}>
            <Text style={[styles.title, { color: c.fg, marginTop: 24 }]}>{s.title}</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.bleed} contentContainerStyle={styles.row}>
              {s.items.map((p) => (
                <TouchableOpacity key={p.id} activeOpacity={0.8} onPress={() => onOpen(p, color)} style={{ width: 138 }}>
                  <Cover uri={p.cover} size={138} radius={8} />
                  <Text numberOfLines={2} style={{ color: c.fg, fontSize: 13, lineHeight: 17, fontWeight: '600', marginTop: 7 }}>{p.name}</Text>
                </TouchableOpacity>
              ))}
            </ScrollView>
          </View>
        ))
      )}
    </>
  )
}

const styles = StyleSheet.create({
  title: { fontSize: 20, fontWeight: '800', letterSpacing: -0.3, marginBottom: 12 },
  bleed: { marginHorizontal: -16 },
  row: { paddingHorizontal: 16, gap: 10 },
  tile: { width: 136, height: 78, borderRadius: 8, padding: 11, justifyContent: 'flex-end' },
  tileText: { color: '#111', fontSize: 16, lineHeight: 18, fontWeight: '800', letterSpacing: -0.3 },
  again: { paddingHorizontal: 18, height: 40, borderRadius: 20, justifyContent: 'center' }
})
