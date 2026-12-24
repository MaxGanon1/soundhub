import React from 'react'
import { ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native'
import { ACCENT_COLORS, THEME_PRESETS, useColors, useTheme } from '../store/theme'
import type { ThemePresetId } from '../types'

export function SettingsScreen(): JSX.Element {
  const c = useColors()
  const preset = useTheme((s) => s.preset)
  const accent = useTheme((s) => s.accent)
  const lang = useTheme((s) => s.lang)
  const ru = lang === 'ru'

  return (
    <ScrollView style={styles.root} contentContainerStyle={{ paddingBottom: 28 }}>
      <Text style={[styles.heading, { color: c.fg }]}>{ru ? 'Настройки' : 'Settings'}</Text>

      <Text style={[styles.label, { color: c.muted }]}>{ru ? 'ЯЗЫК / LANGUAGE' : 'LANGUAGE'}</Text>
      <View style={{ flexDirection: 'row', gap: 10, marginBottom: 20 }}>
        {(['ru', 'en'] as const).map((l) => (
          <TouchableOpacity
            key={l}
            onPress={() => useTheme.getState().setLang(l)}
            style={[
              styles.langBtn,
              { backgroundColor: lang === l ? c.accent : c.surface2 }
            ]}
          >
            <Text style={{ color: lang === l ? '#0b0b0b' : c.fg, fontWeight: '800' }}>
              {l === 'ru' ? 'Русский' : 'English'}
            </Text>
          </TouchableOpacity>
        ))}
      </View>

      <Text style={[styles.label, { color: c.muted }]}>{ru ? 'ТЕМА ОФОРМЛЕНИЯ' : 'THEME PRESET'}</Text>
      <View style={{ gap: 8, marginBottom: 20 }}>
        {(Object.keys(THEME_PRESETS) as ThemePresetId[]).map((id) => (
          <TouchableOpacity
            key={id}
            onPress={() => useTheme.getState().setPreset(id)}
            style={[
              styles.presetCard,
              {
                backgroundColor: THEME_PRESETS[id].tokens.surface,
                borderColor: preset === id ? c.accent : c.border
              }
            ]}
          >
            <View style={{ width: 22, height: 22, borderRadius: 11, backgroundColor: THEME_PRESETS[id].tokens.bg, borderWidth: 1, borderColor: c.border }} />
            <Text style={{ color: THEME_PRESETS[id].tokens.fg, fontWeight: '700', fontSize: 15 }}>
              {THEME_PRESETS[id].name}
            </Text>
          </TouchableOpacity>
        ))}
      </View>

      <Text style={[styles.label, { color: c.muted }]}>{ru ? 'АКЦЕНТНЫЙ ЦВЕТ' : 'ACCENT COLOR'}</Text>
      <View style={{ flexDirection: 'row', gap: 12, marginBottom: 24 }}>
        {ACCENT_COLORS.map((col) => (
          <TouchableOpacity
            key={col}
            onPress={() => useTheme.getState().setAccent(col)}
            style={[
              styles.swatch,
              { backgroundColor: col, borderWidth: accent === col ? 3 : 0, borderColor: c.fg }
            ]}
          />
        ))}
      </View>

      <Text style={{ color: c.muted, fontSize: 12, textAlign: 'center', marginTop: 12 }}>
        SoundHub Mobile v1.0.0 • Android & iOS{'\n'}
        YouTube Music • SoundCloud • Supabase E2EE
      </Text>
    </ScrollView>
  )
}

const styles = StyleSheet.create({
  root: { flex: 1, paddingHorizontal: 14, paddingTop: 14 },
  heading: { fontSize: 28, fontWeight: '900', marginBottom: 18 },
  label: { fontSize: 11, fontWeight: '800', letterSpacing: 1.2, marginBottom: 8 },
  langBtn: { flex: 1, height: 42, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  presetCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 14,
    borderRadius: 16,
    borderWidth: 2
  },
  swatch: { width: 38, height: 38, borderRadius: 19 }
})
