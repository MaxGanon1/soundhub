import { AlertCircle, ArrowDownCircle, Play, RotateCcw, Shuffle, Trash2, WifiOff, X } from 'lucide-react-native'
import React, { useMemo } from 'react'
import { ActivityIndicator, ScrollView, StyleSheet, Switch, Text, TouchableOpacity, View } from 'react-native'
import { tracksWord } from '../components/ArtistAlbumOverlay'
import { Cover } from '../components/Cover'
import { TrackRow } from '../components/TrackRow'
import { appAlert } from '../store/dialog'
import { useLibrary } from '../store/library'
import { useOffline } from '../store/offline'
import { useCurrentTrack, usePlayer } from '../store/player'
import { useColors, useTheme } from '../store/theme'
import type { OfflineQuality, Track } from '../types'

function fmtBytes(b: number): string {
  if (!b) return '0 MB'
  if (b >= 1024 * 1024 * 1024) return `${(b / (1024 * 1024 * 1024)).toFixed(2)} GB`
  return `${(b / (1024 * 1024)).toFixed(1)} MB`
}

export function DownloadsScreen(): JSX.Element {
  const c = useColors()
  const ru = useTheme((s) => s.lang) === 'ru'
  const entries = useOffline((s) => s.entries)
  const queue = useOffline((s) => s.queue)
  const settings = useOffline((s) => s.settings)
  const totalBytes = useOffline((s) => s.totalBytes)
  const current = useCurrentTrack()

  const tracks = useMemo<Track[]>(() => {
    return Object.values(entries)
      .sort((a, b) => b.downloadedAt - a.downloadedAt)
      .map((e) => ({
        ...e.track,
        cover: e.coverUri ?? e.track.cover,
        duration: e.track.duration || e.duration || 0
      }))
  }, [entries])

  const playAll = (shuffle = false): void => {
    if (!tracks.length) return
    const list = shuffle ? [...tracks].sort(() => Math.random() - 0.5) : tracks
    void usePlayer.getState().playQueue(list, 0, false)
  }

  const confirmClear = (): void => {
    appAlert(
      ru ? 'Очистить скачанное?' : 'Clear downloads?',
      ru ? 'Все сохранённые офлайн-треки, обложки и тексты будут удалены с телефона.' : 'All downloaded tracks, covers and cached lyrics will be deleted from this device.',
      [
        { text: ru ? 'Отмена' : 'Cancel', style: 'cancel' },
        { text: ru ? 'Удалить' : 'Delete', style: 'destructive', onPress: () => void useOffline.getState().clearAll() }
      ]
    )
  }

  return (
    <ScrollView style={styles.root} contentContainerStyle={styles.body}>
      {/* Hero Summary */}
      <View style={[styles.heroCard, { backgroundColor: c.surface, borderColor: c.border }]}>
        <View style={[styles.heroIcon, { backgroundColor: settings.offlineMode ? '#d97706' : '#0f766e' }]}>
          {settings.offlineMode ? <WifiOff size={34} color="#fff" /> : <ArrowDownCircle size={36} color="#fff" />}
        </View>
        <View style={{ flex: 1 }}>
          <Text style={{ color: c.fg, fontSize: 22, fontWeight: '900' }}>
            {ru ? 'Скачанное' : 'Downloads'}
          </Text>
          <Text style={{ color: c.muted, fontSize: 13, marginTop: 4 }}>
            {tracksWord(tracks.length, ru)} • {fmtBytes(totalBytes)}
          </Text>
        </View>
        <View style={{ flexDirection: 'row', gap: 8 }}>
          <TouchableOpacity
            disabled={!tracks.length}
            onPress={() => playAll(true)}
            style={[styles.iconCircle, { backgroundColor: c.surface2, opacity: tracks.length ? 1 : 0.4 }]}
            accessibilityLabel={ru ? 'Перемешать' : 'Shuffle'}
          >
            <Shuffle size={18} color={c.fg} />
          </TouchableOpacity>
          <TouchableOpacity
            disabled={!tracks.length}
            onPress={() => playAll(false)}
            style={[styles.iconCircle, { backgroundColor: c.accent, opacity: tracks.length ? 1 : 0.4 }]}
            accessibilityLabel={ru ? 'Слушать' : 'Play'}
          >
            <Play size={18} color={c.onAccent} fill={c.onAccent} style={{ marginLeft: 2 }} />
          </TouchableOpacity>
        </View>
      </View>

      {/* Settings Card */}
      <View style={[styles.card, { backgroundColor: c.surface, borderColor: c.border }]}>
        <View style={styles.rowBetween}>
          <View style={{ flex: 1, paddingRight: 12 }}>
            <Text style={{ color: c.fg, fontSize: 15, fontWeight: '700' }}>
              {ru ? 'Офлайн-режим' : 'Offline mode'}
            </Text>
            <Text style={{ color: c.muted, fontSize: 12, marginTop: 2 }}>
              {ru
                ? 'Не обращаться к сети: играют только скачанные треки и кэш текстов'
                : 'Block online requests: play downloaded tracks and cached lyrics only'}
            </Text>
          </View>
          <Switch
            value={settings.offlineMode}
            trackColor={{ true: '#f59e0b' }}
            onValueChange={(v) => useOffline.getState().setSettings({ offlineMode: v })}
          />
        </View>

        <View style={[styles.sep, { backgroundColor: c.border }]} />

        <View style={styles.rowBetween}>
          <View style={{ flex: 1, paddingRight: 12 }}>
            <Text style={{ color: c.fg, fontSize: 15, fontWeight: '700' }}>
              {ru ? 'Автоскачивание лайков' : 'Auto-download likes'}
            </Text>
            <Text style={{ color: c.muted, fontSize: 12, marginTop: 2 }}>
              {ru
                ? 'Сохранять новые любимые треки на телефон автоматически'
                : 'Automatically save newly liked tracks for offline playback'}
            </Text>
          </View>
          <Switch
            value={settings.autoDownloadLikes}
            trackColor={{ true: c.accent }}
            onValueChange={(v) => useOffline.getState().setSettings({ autoDownloadLikes: v })}
          />
        </View>

        <View style={[styles.sep, { backgroundColor: c.border }]} />

        <Text style={{ color: c.fg, fontSize: 14, fontWeight: '700', marginBottom: 8 }}>
          {ru ? 'Качество загрузки' : 'Download quality'}
        </Text>
        <View style={{ flexDirection: 'row', gap: 8 }}>
          {(
            [
              ['economy', ru ? 'Эконом (128 kbps)' : 'Economy (128 kbps)'],
              ['high', ru ? 'Высокое' : 'High']
            ] as [OfflineQuality, string][]
          ).map(([q, label]) => {
            const active = settings.quality === q
            return (
              <TouchableOpacity
                key={q}
                onPress={() => useOffline.getState().setSettings({ quality: q })}
                style={[styles.pillBtn, { backgroundColor: active ? c.accent : c.surface2 }]}
              >
                <Text style={{ color: active ? c.onAccent : c.fg, fontSize: 13, fontWeight: '700' }}>
                  {label}
                </Text>
              </TouchableOpacity>
            )
          })}
        </View>

        <TouchableOpacity
          disabled={!tracks.length && !queue.length}
          onPress={confirmClear}
          style={[
            styles.clearBtn,
            { backgroundColor: c.surface2, opacity: tracks.length || queue.length ? 1 : 0.4 }
          ]}
        >
          <Trash2 size={15} color="#f87171" />
          <Text style={{ color: '#f87171', fontSize: 13, fontWeight: '700' }}>
            {ru ? 'Очистить всё' : 'Clear all'}
          </Text>
        </TouchableOpacity>
      </View>

      {/* Queue Section */}
      {queue.length > 0 && (
        <View style={[styles.card, { backgroundColor: c.surface, borderColor: c.border }]}>
          <View style={[styles.rowBetween, { marginBottom: 10, gap: 8 }]}>
            <Text style={{ color: c.fg, fontSize: 16, fontWeight: '800', flex: 1 }}>
              {ru ? 'Очередь загрузки' : 'Download queue'} ({queue.length})
            </Text>
            {queue.some((j) => j.status === 'error') && (
              <TouchableOpacity
                onPress={() => void useOffline.getState().retryFailed()}
                style={[styles.cancelAllBtn, { backgroundColor: `${c.accent}22` }]}
              >
                <RotateCcw size={13} color={c.accent} />
                <Text style={{ color: c.accent, fontSize: 12, fontWeight: '700' }}>
                  {ru ? 'Повторить ошибки' : 'Retry failed'}
                </Text>
              </TouchableOpacity>
            )}
            <TouchableOpacity
              onPress={() => void useOffline.getState().cancelAll()}
              style={[styles.cancelAllBtn, { backgroundColor: c.surface2 }]}
            >
              <X size={13} color={c.fg} />
              <Text style={{ color: c.fg, fontSize: 12, fontWeight: '700' }}>
                {ru ? 'Отменить все' : 'Cancel all'}
              </Text>
            </TouchableOpacity>
          </View>
          <View style={{ gap: 8 }}>
            {queue.map((job) => (
              <View key={job.id} style={[styles.jobRow, { backgroundColor: c.surface2 }]}>
                <Cover uri={job.cover} size={40} />
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text numberOfLines={1} style={{ color: c.fg, fontSize: 14, fontWeight: '600' }}>
                    {job.title}
                  </Text>
                  <Text numberOfLines={1} style={{ color: job.status === 'error' ? '#f87171' : c.muted, fontSize: 12 }}>
                    {job.status === 'error'
                      ? job.error || (ru ? 'Ошибка загрузки' : 'Download failed')
                      : job.status === 'downloading'
                        ? ru ? 'Скачивается…' : 'Downloading…'
                        : ru ? 'В очереди' : 'Queued'}
                  </Text>
                </View>
                {job.status === 'downloading' && <ActivityIndicator size="small" color={c.accent} />}
                {job.status === 'error' && (
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                    <AlertCircle size={16} color="#f87171" />
                    <TouchableOpacity
                      onPress={() => {
                        const existing = useLibrary.getState().tracksById[job.id]
                        if (existing) void useOffline.getState().downloadTracks([existing])
                        else void useOffline.getState().removeTrack(job.id)
                      }}
                      hitSlop={8}
                    >
                      <RotateCcw size={16} color={c.fg} />
                    </TouchableOpacity>
                  </View>
                )}
                <TouchableOpacity onPress={() => void useOffline.getState().removeTrack(job.id)} hitSlop={8}>
                  <X size={16} color={c.muted} />
                </TouchableOpacity>
              </View>
            ))}
          </View>
        </View>
      )}

      {/* Downloaded Tracks */}
      <Text style={[styles.sectionTitle, { color: c.fg }]}>
        {ru ? 'Треки на устройстве' : 'Saved on device'}
      </Text>
      {tracks.length > 0 ? (
        <View style={{ gap: 2 }}>
          {tracks.map((tr, i) => (
            <TrackRow
              key={tr.id}
              track={tr}
              active={current?.id === tr.id}
              onPress={() => void usePlayer.getState().playQueue(tracks, i, false)}
              onMore={() => usePlayer.getState().setActionTrack(tr)}
            />
          ))}
        </View>
      ) : (
        <View style={[styles.emptyCard, { backgroundColor: c.surface, borderColor: c.border }]}>
          <ArrowDownCircle size={32} color={c.muted} />
          <Text style={{ color: c.fg, fontSize: 15, fontWeight: '700', marginTop: 8 }}>
            {ru ? 'Пока ничего не скачано' : 'Nothing downloaded yet'}
          </Text>
          <Text style={{ color: c.muted, fontSize: 13, textAlign: 'center', marginTop: 4, lineHeight: 19 }}>
            {ru
              ? 'Открой меню трека (⋮) → «Скачать офлайн» или нажми иконку загрузки в плейлисте.'
              : 'Open a track menu (⋮) → Download offline, or tap the download button in a playlist.'}
          </Text>
        </View>
      )}
    </ScrollView>
  )
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  body: { paddingHorizontal: 14, paddingBottom: 32, paddingTop: 4 },
  heroCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    borderRadius: 14,
    borderWidth: 1,
    padding: 14,
    marginBottom: 12
  },
  heroIcon: {
    width: 64,
    height: 64,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center'
  },
  iconCircle: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center'
  },
  card: {
    borderRadius: 14,
    borderWidth: 1,
    padding: 14,
    marginBottom: 12
  },
  rowBetween: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between'
  },
  sep: {
    height: 1,
    marginVertical: 12
  },
  pillBtn: {
    flex: 1,
    height: 38,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center'
  },
  clearBtn: {
    marginTop: 12,
    height: 38,
    borderRadius: 10,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6
  },
  cancelAllBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8
  },
  jobRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    padding: 8,
    borderRadius: 10
  },
  sectionTitle: {
    fontSize: 16,
    fontWeight: '800',
    marginTop: 4,
    marginBottom: 8,
    paddingHorizontal: 4
  },
  emptyCard: {
    borderRadius: 14,
    borderWidth: 1,
    paddingVertical: 28,
    paddingHorizontal: 20,
    alignItems: 'center'
  }
})
