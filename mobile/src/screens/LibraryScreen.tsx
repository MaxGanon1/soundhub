import { DISPLAY } from '../lib/fonts'
import { tx } from '../lib/i18n'
import { LinearGradient } from 'expo-linear-gradient'
import { ArrowDownCircle, ChevronDown, ChevronRight, Clock, Download, Flame, Folder, History, Play, Plus, Sparkles, WifiOff, X } from 'lucide-react-native'
import React, { useMemo, useState } from 'react'
import { ActivityIndicator, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native'
import { tracksWord } from '../components/ArtistAlbumOverlay'
import { Cover } from '../components/Cover'
import { DrawerAvatarButton } from '../components/DrawerAvatarButton'
import { ServiceImport } from '../components/ServiceImport'
import { AUTO_IDS, forgotten, recentlyAdded, topMonth, type AutoId } from '../lib/autoPlaylists'
import { monthKey } from '../lib/recap'
import { fetchSpotifyCovers, importFromLink, MAX_IMPORT_TRACKS, type ImportResult } from '../lib/importer'
import { useLibrary } from '../store/library'
import { useOffline } from '../store/offline'
import { usePlayer } from '../store/player'
import { allMonths } from '../store/recap'
import { useStats } from '../store/stats'
import { useSpotifyWeb } from '../store/spotifyWeb'
import { useColors, useTheme } from '../store/theme'
import type { Playlist, Track } from '../types'

const autoName = (id: AutoId): string =>
  id === 'auto:top-month' ? tx('Топ месяца', 'Top of the month') : id === 'auto:forgotten' ? tx('Давно не слушал', 'Not played lately') : tx('Недавно добавленные', 'Recently added')

/** Counted from what the stores hold right now; nothing is saved. */
function autoTracks(id: AutoId): Track[] {
  const lib = useLibrary.getState()
  if (id === 'auto:top-month') {
    // this phone plus the account's other devices
    const sum = new Map<string, { track: Track; plays: number; seconds: number }>()
    for (const months of allMonths())
      for (const r of Object.values(months[monthKey()]?.tracks ?? {})) {
        const row = sum.get(r.track.id) ?? { track: lib.tracksById[r.track.id] ?? (r.track as Track), plays: 0, seconds: 0 }
        row.plays += r.plays
        row.seconds += r.seconds
        sum.set(r.track.id, row)
      }
    return topMonth([...sum.values()])
  }
  const liked = lib.likedIds.map((tid) => lib.tracksById[tid]).filter((t): t is Track => Boolean(t))
  if (id === 'auto:forgotten') {
    const plays = useStats.getState().trackPlays
    return forgotten(liked, (tid) => plays[tid]?.lastPlayedAt ?? 0)
  }
  const inPlaylists = lib.playlists.flatMap((p) => p.trackIds.map((tid) => lib.tracksById[tid])).filter((t): t is Track => Boolean(t))
  return recentlyAdded([...liked, ...inPlaylists])
}

export function LibraryScreen({
  onOpenDrawer,
  onOpenDownloads,
  onOpenRecent
}: {
  onOpenDrawer?: () => void
  onOpenDownloads?: () => void
  onOpenRecent?: () => void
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
  /** Folders the user folded */
  const [closed, setClosed] = useState<Record<string, boolean>>({})
  const folderNames = [...new Set(playlists.map((p) => p.folder).filter((f): f is string => Boolean(f)))].sort((a, b) => a.localeCompare(b))
  // counts for the rows; the songs are counted again when a list is opened
  const autos = useMemo(() => AUTO_IDS.map((id) => ({ id, tracks: autoTracks(id) })).filter((a) => a.tracks.length), [likedIds, playlists, tracksById])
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

  const tile = (key: string, art: JSX.Element, name: string, count: number, onPress: () => void): JSX.Element => (
    <TouchableOpacity key={key} activeOpacity={0.75} onPress={onPress} style={styles.tile}>
      {art}
      <Text numberOfLines={1} style={{ color: c.fg, fontSize: 14, fontWeight: '600', marginTop: 8 }}>{name}</Text>
      <Text numberOfLines={1} style={{ color: c.muted, fontSize: 12, marginTop: 2 }}>{tracksWord(count, ru)}</Text>
    </TouchableOpacity>
  )

  const playlistTile = (pl: Playlist): JSX.Element => {
    const cover = pl.cover || pl.trackIds.map((id) => tracksById[id]?.cover).find(Boolean)
    return tile(pl.id, <Cover uri={cover} radius={16} style={styles.tileArt} />, pl.name, pl.trackIds.length, () =>
      openDetail({ kind: 'collection', collectionType: 'playlist', id: pl.id, title: pl.name, cover })
    )
  }

  const openLiked = (): void => openDetail({ kind: 'collection', collectionType: 'liked', id: 'liked', title: tx('Любимые треки', 'Liked Songs') })
  const playLiked = (): void =>
    void usePlayer.getState().playQueue(likedIds.map((id) => tracksById[id]).filter((t): t is Track => Boolean(t)), 0)
  const loose = playlists.filter((pl) => !pl.folder)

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

      <TouchableOpacity activeOpacity={0.85} onPress={openLiked}>
        <LinearGradient colors={[c.accent, '#ff6ad5']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.hero}>
          <View style={{ flex: 1 }}>
            <Text numberOfLines={1} style={[styles.heroTitle, { color: c.onAccent }]}>{tx('Любимые треки', 'Liked Songs')}</Text>
            <Text style={{ color: c.onAccent, opacity: 0.75, fontSize: 13, marginTop: 4 }}>{tracksWord(likedCount, ru)}</Text>
          </View>
          {likedCount > 0 && (
            <TouchableOpacity accessibilityLabel={tx('Слушать', 'Play')} hitSlop={8} onPress={playLiked} style={styles.heroPlay}>
              <Play size={20} color="#fff" fill="#fff" />
            </TouchableOpacity>
          )}
        </LinearGradient>
      </TouchableOpacity>
      <View style={styles.pair}>
        {onOpenRecent && (
          <TouchableOpacity activeOpacity={0.75} onPress={onOpenRecent} style={[styles.mini, { backgroundColor: c.surface, borderColor: c.border }]}>
            <View style={[styles.miniIc, { backgroundColor: c.surface2 }]}>
              <History size={18} color={c.fg} />
            </View>
            <Text numberOfLines={1} style={{ flex: 1, color: c.fg, fontSize: 14, fontWeight: '700' }}>{tx('Недавние', 'Recents')}</Text>
          </TouchableOpacity>
        )}
        {onOpenDownloads && (
          <TouchableOpacity activeOpacity={0.75} onPress={onOpenDownloads} style={[styles.mini, { backgroundColor: c.surface, borderColor: c.border }]}>
            <View style={[styles.miniIc, { backgroundColor: offlineMode ? '#d97706' : c.surface2 }]}>
              {offlineMode ? <WifiOff size={18} color="#fff" /> : <ArrowDownCircle size={19} color={c.fg} />}
            </View>
            <View style={{ flex: 1 }}>
              <Text numberOfLines={1} style={{ color: c.fg, fontSize: 14, fontWeight: '700' }}>{tx('Скачанное', 'Downloads')}</Text>
              <Text numberOfLines={1} style={{ color: offlineMode ? '#fbbf24' : c.muted, fontSize: 12 }}>
                {offlineMode ? tx('Офлайн', 'Offline') : totalBytes > 0 ? `${downloadedCount} • ${(totalBytes / (1024 * 1024)).toFixed(0)} MB` : tracksWord(downloadedCount, ru)}
              </Text>
            </View>
          </TouchableOpacity>
        )}
      </View>
      {loose.length > 0 && (
        <>
          <Text style={[styles.section, { color: c.fg }]}>{tx('Мои плейлисты', 'My playlists')}</Text>
          <View style={styles.grid}>{loose.map(playlistTile)}</View>
        </>
      )}
      {folderNames.map((f) => {
        const inside = playlists.filter((pl) => pl.folder === f)
        return (
          <View key={`folder:${f}`}>
            <TouchableOpacity
              activeOpacity={0.7}
              accessibilityState={{ expanded: !closed[f] }}
              onPress={() => setClosed((s) => ({ ...s, [f]: !s[f] }))}
              style={styles.folder}
            >
              {closed[f] ? <ChevronRight size={18} color={c.muted} /> : <ChevronDown size={18} color={c.muted} />}
              <Folder size={18} color={c.muted} />
              <Text numberOfLines={1} style={{ color: c.fg, fontSize: 16, fontWeight: '700', flexShrink: 1 }}>{f}</Text>
              <Text style={{ color: c.muted, fontSize: 13 }}>{inside.length}</Text>
            </TouchableOpacity>
            {!closed[f] && <View style={styles.grid}>{inside.map(playlistTile)}</View>}
          </View>
        )
      })}
      {autos.length > 0 && (
        <>
          <Text style={[styles.section, { color: c.fg }]}>{tx('Автоплейлисты', 'Auto-playlists')}</Text>
          <View style={styles.grid}>
            {autos.map(({ id, tracks }) => {
              const Icon = id === 'auto:top-month' ? Flame : id === 'auto:forgotten' ? Clock : Sparkles
              return tile(
                id,
                <View style={[styles.tileArt, styles.autoArt, { backgroundColor: c.surface2 }]}>
                  <Icon size={36} color={c.accent} />
                </View>,
                autoName(id),
                tracks.length,
                () => openDetail({ kind: 'collection', collectionType: 'custom', id, title: autoName(id), tracks: autoTracks(id) })
              )
            })}
          </View>
        </>
      )}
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
  heading: { flex: 1, fontSize: 20, fontFamily: DISPLAY, letterSpacing: -0.4 },
  plus: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center' },
  hero: { height: 112, borderRadius: 22, padding: 18, flexDirection: 'row', alignItems: 'flex-end' },
  heroTitle: { fontFamily: DISPLAY, fontSize: 19, letterSpacing: -0.4 },
  heroPlay: { width: 48, height: 48, borderRadius: 24, backgroundColor: '#12061f', alignItems: 'center', justifyContent: 'center' },
  pair: { flexDirection: 'row', gap: 10, marginTop: 10 },
  mini: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 10, padding: 10, borderRadius: 16, borderWidth: 1 },
  miniIc: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
  section: { fontSize: 16, fontWeight: '700', marginTop: 22, marginBottom: 12 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', rowGap: 16 },
  tile: { width: '47.5%' },
  tileArt: { width: '100%', aspectRatio: 1 },
  autoArt: { borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
  folder: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingTop: 20, paddingBottom: 12 },
  panel: { borderRadius: 10, padding: 16, marginBottom: 14 },
  label: { fontSize: 15, fontWeight: '600', marginBottom: 10 },
  inputRow: { flexDirection: 'row', gap: 8 },
  input: { flex: 1, height: 46, borderRadius: 8, paddingHorizontal: 14, fontSize: 15 },
  btn: { width: 46, height: 46, borderRadius: 8, alignItems: 'center', justifyContent: 'center' }
})
