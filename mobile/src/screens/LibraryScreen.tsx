import { tx } from '../lib/i18n'
import { ArrowDownCircle, Download, Heart, Plus, WifiOff, X } from 'lucide-react-native'
import React, { useState } from 'react'
import { ActivityIndicator, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native'
import { tracksWord } from '../components/ArtistAlbumOverlay'
import { Cover } from '../components/Cover'
import { DrawerAvatarButton } from '../components/DrawerAvatarButton'
import { ServiceImport } from '../components/ServiceImport'
import { fetchSpotifyCovers, importFromLink, MAX_IMPORT_TRACKS, type ImportResult } from '../lib/importer'
import { useLibrary } from '../store/library'
import { useOffline } from '../store/offline'
import { usePlayer } from '../store/player'
import { useSpotifyWeb } from '../store/spotifyWeb'
import { useColors, useTheme } from '../store/theme'

export function LibraryScreen({
  onOpenDrawer,
  onOpenDownloads
}: {
  onOpenDrawer?: () => void
  onOpenDownloads?: () => void
} = {}): JSX.Element {
  const c = useColors()
  const ru = useTheme((s) => s.lang) === 'ru'
  const tracksById = useLibrary((s) => s.tracksById)
  const likedIds = useLibrary((s) => s.likedIds)
  const playlists = useLibrary((s) => s.playlists)
  const openDetail = usePlayer((s) => s.openDetail)
  const downloadedCount = useOffline((s) => Object.keys(s.entries).length)
  const totalBytes = useOffline((s) => s.totalBytes)
  const offlineMode = useOffline((s) => s.settings.offlineMode)

  const [adding, setAdding] = useState(false)
  const [newPlName, setNewPlName] = useState('')
  const [linkInput, setLinkInput] = useState('')
  const [importing, setImporting] = useState(false)
  const [msg, setMsg] = useState<string | null>(null)
  const progress = useSpotifyWeb((s) => s.progress)

  const likedCount = likedIds.filter((id) => tracksById[id]).length

  const handleImport = async (load?: () => Promise<ImportResult>, service = ''): Promise<void> => {
    const val = linkInput.trim()
    if (!val && !load) return
    setImporting(true)
    setMsg(null)
    try {
      const res = await (load ? load() : importFromLink(val))
      if (!res.tracks.length) throw new Error('empty')
      useLibrary.getState().rememberTracks(res.tracks)
      // Sync carries up to MAX_IMPORT_TRACKS per playlist, so a longer one becomes several. New playlists go on top: last part first
      const parts = Math.ceil(res.tracks.length / MAX_IMPORT_TRACKS)
      for (let i = parts - 1; i >= 0; i--) {
        const ids = res.tracks.slice(i * MAX_IMPORT_TRACKS, (i + 1) * MAX_IMPORT_TRACKS).map((t) => t.id)
        const name = parts === 1 ? res.name : `${res.name} (${tx('часть', 'part')} ${i + 1})`
        useLibrary.getState().createPlaylist(name, ids, res.cover)
      }
      const done = tx('Готово: «{0}», {2}', 'Imported "{0}" ({1})', res.name, res.tracks.length, tracksWord(res.tracks.length, ru))
      const cut = tx('. Spotify отдаёт только первые 100 треков', '. Spotify only shares the first 100 tracks')
      const split = parts === 1 ? '' : tx('. Плейлистов: {0}, до {1} треков в каждом', ', split into {0} playlists', parts, MAX_IMPORT_TRACKS)
      const rest = (res.total ?? 0) > res.tracks.length + 100 ? (tx('. Всего в Spotify: {0}', '. Spotify has {0} in total', res.total)) : ''
      setMsg(res.truncated ? done + cut : done + split + rest)
      if (!load) setLinkInput('')
      void fetchSpotifyCovers(res.tracks).then((withCovers) => useLibrary.getState().rememberTracks(withCovers))
    } catch (e) {
      const unsupported = (e as Error).message === 'unsupported'
      setMsg(
        unsupported
          ? tx('Нужна ссылка на плейлист или альбом, либо ник в SoundCloud', 'Paste a playlist or album link, or a SoundCloud username')
          : load
            ? (e as Error).message === 'empty'
              ? tx('В {0} тут пусто', 'Nothing here in {0}', service)
              : serviceError(service)
            : tx('Не получилось. Проверь ссылку: плейлист или профиль должен быть открытым', 'Could not import. Check the link: it must be public')
      )
    } finally {
      setImporting(false)
    }
  }

  const serviceError = (service: string): string =>
    tx('Не получилось загрузить из {0}. Попробуй ещё раз или войди заново', 'Could not load from {0}. Try again or sign in again', service)

  const runService = async (service: string, work: () => Promise<void>): Promise<void> => {
    setImporting(true)
    setMsg(null)
    try {
      await work()
    } catch {
      setMsg(serviceError(service))
    } finally {
      setImporting(false)
    }
  }

  const create = (): void => {
    if (!newPlName.trim()) return
    useLibrary.getState().createPlaylist(newPlName)
    setNewPlName('')
    setAdding(false)
  }

  const row = (key: string, art: JSX.Element, name: string, count: number, onPress: () => void): JSX.Element => (
    <TouchableOpacity key={key} activeOpacity={0.7} onPress={onPress} style={styles.row}>
      {art}
      <View style={{ flex: 1 }}>
        <Text numberOfLines={1} style={{ color: c.fg, fontSize: 16, fontWeight: '600' }}>{name}</Text>
        <Text style={{ color: c.muted, fontSize: 13, marginTop: 3 }}>{tx('Плейлист', 'Playlist')} • {tracksWord(count, ru)}</Text>
      </View>
    </TouchableOpacity>
  )

  return (
    <ScrollView style={{ flex: 1 }} contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled">
      <View style={styles.head}>
        {onOpenDrawer && <DrawerAvatarButton onPress={onOpenDrawer} />}
        <Text style={[styles.heading, { color: c.fg }]}>{tx('Медиатека', 'Library')}</Text>
        <TouchableOpacity
          accessibilityLabel={tx('Новый плейлист или импорт', 'New playlist or import')}
          hitSlop={8}
          onPress={() => setAdding((v) => !v)}
          style={styles.plus}
        >
          {adding ? <X size={25} color={c.fg} /> : <Plus size={27} color={c.fg} />}
        </TouchableOpacity>
      </View>

      {adding && (
        <View style={[styles.panel, { backgroundColor: c.surface }]}>
          <Text style={[styles.label, { color: c.fg }]}>{tx('Новый плейлист', 'New playlist')}</Text>
          <View style={styles.inputRow}>
            <TextInput
              autoFocus
              value={newPlName}
              onChangeText={setNewPlName}
              onSubmitEditing={create}
              returnKeyType="done"
              placeholder={tx('Название', 'Name')}
              placeholderTextColor={c.muted}
              style={[styles.input, { backgroundColor: c.surface2, color: c.fg }]}
            />
            <TouchableOpacity accessibilityLabel={tx('Создать', 'Create')} onPress={create} style={[styles.btn, { backgroundColor: c.accent }]}>
              <Plus size={20} color={c.onAccent} />
            </TouchableOpacity>
          </View>
          <Text style={[styles.label, { color: c.fg, marginTop: 18 }]}>{tx('Перенести плейлист', 'Import a playlist')}</Text>
          <View style={styles.inputRow}>
            <TextInput
              value={linkInput}
              onChangeText={setLinkInput}
              multiline
              autoCapitalize="none"
              autoCorrect={false}
              placeholder={tx('Ссылка, ник или список песен', 'Link, username or song list')}
              placeholderTextColor={c.muted}
              style={[styles.input, { backgroundColor: c.surface2, color: c.fg }]}
            />
            <TouchableOpacity
              accessibilityLabel={tx('Перенести', 'Import')}
              disabled={importing}
              onPress={() => void handleImport()}
              style={[styles.btn, { backgroundColor: c.accent }]}
            >
              {importing ? <ActivityIndicator color={c.onAccent} /> : <Download size={18} color={c.onAccent} />}
            </TouchableOpacity>
          </View>
          <Text style={{ color: msg ? c.fg : c.muted, fontSize: 13, lineHeight: 18, marginTop: 10 }}>
            {progress ? (tx('Загружено {0} из {1}', 'Loaded {0} of {1}', progress.loaded, progress.total)) : msg ?? (tx('Ссылка на Spotify, YouTube Music, SoundCloud или открытый канал Telegram. По нику SoundCloud перенесутся лайки. Из VK вставь список: по песне в строке, «Артист - Песня».', 'A Spotify, YouTube Music, SoundCloud or public Telegram channel link. A SoundCloud username imports likes. From VK, paste a list: one "Artist - Song" per line.'))}
          </Text>
          <ServiceImport busy={importing} run={runService} onImport={(service, load) => handleImport(load, service)} />
        </View>
      )}

      {row(
        'liked',
        <View style={[styles.liked, { backgroundColor: '#5b3fd6' }]}>
          <Heart size={24} color="#fff" fill="#fff" />
        </View>,
        tx('Любимые треки', 'Liked Songs'),
        likedCount,
        () => openDetail({ kind: 'collection', collectionType: 'liked', id: 'liked', title: tx('Любимые треки', 'Liked Songs') })
      )}
      {onOpenDownloads && (
        <TouchableOpacity key="downloads" activeOpacity={0.7} onPress={onOpenDownloads} style={styles.row}>
          <View style={[styles.liked, { backgroundColor: offlineMode ? '#d97706' : '#0f766e' }]}>
            {offlineMode ? <WifiOff size={24} color="#fff" /> : <ArrowDownCircle size={26} color="#fff" />}
          </View>
          <View style={{ flex: 1 }}>
            <Text numberOfLines={1} style={{ color: c.fg, fontSize: 16, fontWeight: '600' }}>
              {tx('Скачанное', 'Downloads')}
            </Text>
            <Text style={{ color: offlineMode ? '#fbbf24' : c.muted, fontSize: 13, marginTop: 3 }}>
              {tracksWord(downloadedCount, ru)}
              {totalBytes > 0 ? ` • ${(totalBytes / (1024 * 1024)).toFixed(1)} MB` : ''}
              {offlineMode ? (tx(' • Офлайн', ' • Offline')) : ''}
            </Text>
          </View>
        </TouchableOpacity>
      )}
      {playlists.map((pl) => {
        const cover = pl.cover || pl.trackIds.map((id) => tracksById[id]?.cover).find(Boolean)
        return row(pl.id, <Cover uri={cover} size={64} />, pl.name, pl.trackIds.length, () =>
          openDetail({ kind: 'collection', collectionType: 'playlist', id: pl.id, title: pl.name, cover })
        )
      })}
      {playlists.length === 0 && !adding && (
        <Text style={{ color: c.muted, fontSize: 14, lineHeight: 20, marginTop: 14 }}>
          {tx('Плейлистов пока нет. Нажми «+», чтобы создать свой или перенести из Spotify, YouTube Music или SoundCloud.', 'No playlists yet. Tap “+” to create one or import from Spotify, YouTube Music or SoundCloud.')}
        </Text>
      )}
    </ScrollView>
  )
}

const styles = StyleSheet.create({
  body: { paddingHorizontal: 16, paddingTop: 11, paddingBottom: 28 },
  head: { flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 14 },
  heading: { flex: 1, fontSize: 24, fontWeight: '700', letterSpacing: -0.4 },
  plus: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 14, paddingVertical: 6 },
  liked: { width: 64, height: 64, borderRadius: 6, alignItems: 'center', justifyContent: 'center' },
  panel: { borderRadius: 10, padding: 16, marginBottom: 14 },
  label: { fontSize: 15, fontWeight: '600', marginBottom: 10 },
  inputRow: { flexDirection: 'row', gap: 8 },
  input: { flex: 1, height: 46, borderRadius: 8, paddingHorizontal: 14, fontSize: 15 },
  btn: { width: 46, height: 46, borderRadius: 8, alignItems: 'center', justifyContent: 'center' }
})
