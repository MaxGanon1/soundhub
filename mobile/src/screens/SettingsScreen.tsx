import { Cloud, Download, RefreshCw, Sliders } from 'lucide-react-native'
import React, { useState } from 'react'
import {
  ActivityIndicator,
  Linking,
  Platform,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TouchableOpacity,
  View
} from 'react-native'
import { useLibrary } from '../store/library'
import { usePlayer } from '../store/player'
import { useSocial } from '../store/social'
import { ACCENT_COLORS, THEME_PRESETS, useColors, useTheme } from '../store/theme'
import { MOBILE_VERSION, useUpdater } from '../store/updater'
import type { PreferredAudioSource, ThemePresetId } from '../types'

export function SettingsScreen(): JSX.Element {
  const c = useColors()
  const preset = useTheme((s) => s.preset)
  const accent = useTheme((s) => s.accent)
  const lang = useTheme((s) => s.lang)
  const ambientGradient = useTheme((s) => s.ambientGradient)
  const preferredSource = useTheme((s) => s.preferredSource)
  const autoFallback = useTheme((s) => s.autoFallback)
  const launchEffects = useTheme((s) => s.launchEffects)
  const snowEffect = useTheme((s) => s.snowEffect)
  const friendNotifications = useTheme((s) => s.friendNotifications)
  const hapticsEnabled = useTheme((s) => s.hapticsEnabled)
  const autoDownloadUpdates = useTheme((s) => s.autoDownloadUpdates)
  const autoplayRadio = usePlayer((s) => s.autoplayRadio)
  const socialStatus = useSocial((s) => s.status)
  const lastSyncedAt = useSocial((s) => s.lastSyncedAt)
  const likedCount = useLibrary((s) => s.likedIds.length)
  const plCount = useLibrary((s) => s.playlists.length)
  const updStatus = useUpdater((s) => s.status)
  const updVersion = useUpdater((s) => s.latestVersion)
  const updProgress = useUpdater((s) => s.progress)
  const updError = useUpdater((s) => s.error)
  const ru = lang === 'ru'

  const [syncing, setSyncing] = useState(false)

  const handleSyncNow = async (): Promise<void> => {
    setSyncing(true)
    try {
      await useSocial.getState().syncLibrary(false)
    } finally {
      setSyncing(false)
    }
  }

  const updateSummary =
    updStatus === 'checking'
      ? ru ? 'Проверяем обновления…' : 'Checking for updates…'
      : updStatus === 'up-to-date'
        ? ru ? `Установлена последняя версия (v${MOBILE_VERSION})` : `Up to date (v${MOBILE_VERSION})`
        : updStatus === 'downloading'
          ? ru ? `Загрузка v${updVersion}: ${updProgress}%` : `Downloading v${updVersion}: ${updProgress}%`
          : updStatus === 'ready'
            ? ru ? `Обновление v${updVersion} скачано и готово к установке` : `Update v${updVersion} ready to install`
            : updStatus === 'available'
              ? ru ? `Доступна новая версия v${updVersion}` : `New version v${updVersion} available`
              : updStatus === 'error'
                ? updError || (ru ? 'Не удалось проверить обновления' : 'Could not check updates')
                : null

  return (
    <ScrollView style={styles.root} contentContainerStyle={{ paddingBottom: 34 }}>
      <Text style={[styles.heading, { color: c.fg }]}>{ru ? 'Настройки' : 'Settings'}</Text>

      {/* 1. Cloud Sync with Desktop */}
      <Text style={[styles.label, { color: c.muted }]}>{ru ? 'СИНХРОНИЗАЦИЯ С ПК' : 'PC CLOUD SYNC'}</Text>
      <View style={[styles.card, { backgroundColor: c.surface, borderColor: c.border }]}>
        <View style={styles.rowBetween}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, flex: 1 }}>
            <Cloud size={20} color={socialStatus?.signedIn ? '#10b981' : c.muted} />
            <View style={{ flex: 1 }}>
              <Text style={{ color: c.fg, fontWeight: '700', fontSize: 15 }}>
                {socialStatus?.signedIn
                  ? `@${socialStatus.profile?.username}`
                  : ru ? 'Не выполнен вход' : 'Not signed in'}
              </Text>
              <Text style={{ color: c.muted, fontSize: 12 }}>
                {socialStatus?.signedIn
                  ? ru
                    ? `Лайков: ${likedCount} • Плейлистов: ${plCount}${lastSyncedAt ? ` • в ${lastSyncedAt}` : ''}`
                    : `Likes: ${likedCount} • Playlists: ${plCount}${lastSyncedAt ? ` • ${lastSyncedAt}` : ''}`
                  : ru
                    ? 'Войди во вкладке «Друзья», чтобы подтянуть лайки с ПК'
                    : 'Sign in on Friends tab to sync PC likes'}
              </Text>
            </View>
          </View>
          {socialStatus?.signedIn && (
            <TouchableOpacity
              disabled={syncing}
              onPress={() => void handleSyncNow()}
              style={[styles.pillBtn, { backgroundColor: c.accent }]}
            >
              {syncing ? (
                <ActivityIndicator size="small" color="#0b0b0b" />
              ) : (
                <RefreshCw size={15} color="#0b0b0b" />
              )}
            </TouchableOpacity>
          )}
        </View>
      </View>

      {/* 2. Playback */}
      <Text style={[styles.label, { color: c.muted }]}>{ru ? 'ВОСПРОИЗВЕДЕНИЕ' : 'PLAYBACK'}</Text>
      <View style={[styles.card, { backgroundColor: c.surface, borderColor: c.border, gap: 14 }]}>
        <View>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 8 }}>
            <Sliders size={14} color={c.muted} />
            <Text style={{ color: c.fg, fontWeight: '700', fontSize: 14 }}>
              {ru ? 'Предпочитаемый источник аудио' : 'Preferred audio source'}
            </Text>
          </View>
          <View style={{ flexDirection: 'row', gap: 8 }}>
            {([
              ['auto', ru ? 'Авто' : 'Auto'],
              ['soundcloud', 'SoundCloud'],
              ['youtube', 'YT Music']
            ] as [PreferredAudioSource, string][]).map(([id, label]) => (
              <TouchableOpacity
                key={id}
                onPress={() => useTheme.getState().setPreferredSource(id)}
                style={[
                  styles.langBtn,
                  { backgroundColor: preferredSource === id ? c.accent : c.surface2 }
                ]}
              >
                <Text style={{ color: preferredSource === id ? '#0b0b0b' : c.fg, fontWeight: '700', fontSize: 12 }}>
                  {label}
                </Text>
              </TouchableOpacity>
            ))}
          </View>
        </View>

        <View style={styles.rowBetween}>
          <Text style={{ color: c.fg, fontSize: 14, flex: 1 }}>
            {ru ? 'Авто-радио в конце очереди' : 'Autoplay radio'}
          </Text>
          <Switch
            value={autoplayRadio}
            trackColor={{ true: c.accent }}
            onValueChange={() => usePlayer.getState().toggleRadio()}
          />
        </View>

        <View style={styles.rowBetween}>
          <Text style={{ color: c.fg, fontSize: 14, flex: 1 }}>
            {ru ? 'Автопереключение YT ↔ SC при ошибке' : 'Auto-switch YT ↔ SC on error'}
          </Text>
          <Switch
            value={autoFallback}
            trackColor={{ true: c.accent }}
            onValueChange={(v) => useTheme.getState().setAutoFallback(v)}
          />
        </View>
      </View>

      {/* 3. Appearance & Language */}
      <Text style={[styles.label, { color: c.muted }]}>{ru ? 'ОФОРМЛЕНИЕ И ЯЗЫК' : 'APPEARANCE & LANGUAGE'}</Text>
      <View style={{ flexDirection: 'row', gap: 10, marginBottom: 12 }}>
        {(['ru', 'en'] as const).map((l) => (
          <TouchableOpacity
            key={l}
            onPress={() => useTheme.getState().setLang(l)}
            style={[styles.langBtn, { backgroundColor: lang === l ? c.accent : c.surface2 }]}
          >
            <Text style={{ color: lang === l ? '#0b0b0b' : c.fg, fontWeight: '800' }}>
              {l === 'ru' ? 'Русский' : 'English'}
            </Text>
          </TouchableOpacity>
        ))}
      </View>

      <View style={{ gap: 8, marginBottom: 14 }}>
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
            <View
              style={{
                width: 22,
                height: 22,
                borderRadius: 11,
                backgroundColor: THEME_PRESETS[id].tokens.bg,
                borderWidth: 1,
                borderColor: c.border
              }}
            />
            <Text style={{ color: THEME_PRESETS[id].tokens.fg, fontWeight: '700', fontSize: 15 }}>
              {THEME_PRESETS[id].name}
            </Text>
          </TouchableOpacity>
        ))}
      </View>

      <View style={[styles.card, { backgroundColor: c.surface, borderColor: c.border, gap: 14 }]}>
        <View style={styles.rowBetween}>
          <Text style={{ color: c.fg, fontSize: 14, flex: 1 }}>
            {ru ? 'Живой градиент в плеере' : 'Ambient gradient in player'}
          </Text>
          <Switch
            value={ambientGradient}
            trackColor={{ true: c.accent }}
            onValueChange={(v) => useTheme.getState().setAmbientGradient(v)}
          />
        </View>
        <View style={styles.rowBetween}>
          <Text style={{ color: c.fg, fontSize: 14, flex: 1 }}>
            {ru ? 'Новогодний снег и гирлянда ❄️' : 'New Year snow & lights ❄️'}
          </Text>
          <Switch
            value={snowEffect}
            trackColor={{ true: c.accent }}
            onValueChange={(v) => useTheme.getState().setSnowEffect(v)}
          />
        </View>
        <View style={styles.rowBetween}>
          <Text style={{ color: c.fg, fontSize: 14, flex: 1 }}>
            {ru ? 'Эффекты при запуске и цветное лого' : 'Launch effects & tinted logo'}
          </Text>
          <Switch
            value={launchEffects}
            trackColor={{ true: c.accent }}
            onValueChange={(v) => useTheme.getState().setLaunchEffects(v)}
          />
        </View>
        <View style={styles.rowBetween}>
          <Text style={{ color: c.fg, fontSize: 14, flex: 1 }}>
            {ru ? 'Тактильная отдача (Haptics)' : 'Haptic feedback'}
          </Text>
          <Switch
            value={hapticsEnabled}
            trackColor={{ true: c.accent }}
            onValueChange={(v) => useTheme.getState().setHapticsEnabled(v)}
          />
        </View>
        <View style={styles.rowBetween}>
          <Text style={{ color: c.fg, fontSize: 14, flex: 1 }}>
            {ru ? 'Уведомления от друзей' : 'Friend notifications'}
          </Text>
          <Switch
            value={friendNotifications}
            trackColor={{ true: c.accent }}
            onValueChange={(v) => useTheme.getState().setFriendNotifications(v)}
          />
        </View>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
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
      </View>

      {/* 4. Updates */}
      <Text style={[styles.label, { color: c.muted }]}>{ru ? 'ОБНОВЛЕНИЯ' : 'UPDATES'}</Text>
      <View style={[styles.card, { backgroundColor: c.surface, borderColor: c.border, gap: 10 }]}>
        <View style={styles.rowBetween}>
          <Text style={{ color: c.fg, fontWeight: '700', fontSize: 14 }}>SoundHub Mobile v{MOBILE_VERSION}a</Text>
          <TouchableOpacity
            disabled={updStatus === 'checking' || updStatus === 'downloading'}
            onPress={() => void useUpdater.getState().checkForUpdates(false)}
            style={[styles.pillBtn, { backgroundColor: c.surface2, paddingHorizontal: 14 }]}
          >
            <Text style={{ color: c.fg, fontWeight: '700', fontSize: 12 }}>
              {updStatus === 'checking' ? '...' : ru ? 'Проверить' : 'Check'}
            </Text>
          </TouchableOpacity>
        </View>
        {Platform.OS === 'android' && (
          <View style={styles.rowBetween}>
            <Text style={{ color: c.fg, fontSize: 14, flex: 1 }}>
              {ru ? 'Автозагрузка обновлений (APK)' : 'Auto-download APK updates'}
            </Text>
            <Switch
              value={autoDownloadUpdates}
              trackColor={{ true: c.accent }}
              onValueChange={(v) => useTheme.getState().setAutoDownloadUpdates(v)}
            />
          </View>
        )}
        {updStatus === 'downloading' && (
          <View style={{ height: 5, borderRadius: 3, backgroundColor: c.surface2, overflow: 'hidden' }}>
            <View style={{ height: 5, borderRadius: 3, width: `${updProgress}%`, backgroundColor: c.accent }} />
          </View>
        )}
        {(updStatus === 'available' || updStatus === 'ready') && updVersion && (
          <TouchableOpacity
            onPress={() =>
              updStatus === 'ready' || Platform.OS === 'ios'
                ? void useUpdater.getState().installUpdate()
                : void useUpdater.getState().downloadUpdate()
            }
            style={[styles.pillBtn, { backgroundColor: c.accent, flexDirection: 'row', gap: 6, height: 38 }]}
          >
            <Download size={15} color="#0b0b0b" />
            <Text style={{ color: '#0b0b0b', fontWeight: '800', fontSize: 13 }}>
              {updStatus === 'ready'
                ? ru ? `Установить v${updVersion}` : `Install v${updVersion}`
                : Platform.OS === 'android'
                  ? ru ? `Скачать v${updVersion}` : `Download v${updVersion}`
                  : ru ? `Обновить до v${updVersion}` : `Update to v${updVersion}`}
            </Text>
          </TouchableOpacity>
        )}
        {updateSummary && <Text style={{ color: c.accent, fontSize: 12 }}>{updateSummary}</Text>}
        <TouchableOpacity onPress={() => void Linking.openURL('https://maxganon1.github.io/soundhub/')}>
          <Text style={{ color: c.muted, fontSize: 12, textDecorationLine: 'underline' }}>
            https://maxganon1.github.io/soundhub/
          </Text>
        </TouchableOpacity>
      </View>
    </ScrollView>
  )
}

const styles = StyleSheet.create({
  root: { flex: 1, paddingHorizontal: 14, paddingTop: 14 },
  heading: { fontSize: 28, fontWeight: '900', marginBottom: 16 },
  label: { fontSize: 11, fontWeight: '800', letterSpacing: 1.2, marginBottom: 8, marginTop: 12 },
  card: { padding: 14, borderRadius: 18, borderWidth: 1, marginBottom: 6 },
  rowBetween: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 },
  langBtn: { flex: 1, height: 40, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  pillBtn: { height: 34, minWidth: 34, borderRadius: 99, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 10 },
  presetCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 13,
    borderRadius: 16,
    borderWidth: 2
  },
  swatch: { width: 36, height: 36, borderRadius: 18 }
})
