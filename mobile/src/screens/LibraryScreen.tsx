import { Download, Heart, Plus, X } from 'lucide-react-native'
import React, { useState } from 'react'
import { ActivityIndicator, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native'
import { tracksWord } from '../components/ArtistAlbumOverlay'
import { Cover } from '../components/Cover'
import { DrawerAvatarButton } from '../components/DrawerAvatarButton'
import { fetchSpotifyCovers, importFromLink, importSpotifyLiked, importSpotifyPlaylist, type ImportResult } from '../lib/importer'
import type { PagePlaylist } from '../lib/spotifyPage'
import { useLibrary } from '../store/library'
import { usePlayer } from '../store/player'
import { loadSpotifyList, setSpotifySignedIn, useSpotifyWeb } from '../store/spotifyWeb'
import { useColors, useTheme } from '../store/theme'

export function LibraryScreen({ onOpenDrawer }: { onOpenDrawer?: () => void } = {}): JSX.Element {
  const c = useColors()
  const ru = useTheme((s) => s.lang) === 'ru'
  const tracksById = useLibrary((s) => s.tracksById)
  const likedIds = useLibrary((s) => s.likedIds)
  const playlists = useLibrary((s) => s.playlists)
  const openDetail = usePlayer((s) => s.openDetail)

  const [adding, setAdding] = useState(false)
  const [newPlName, setNewPlName] = useState('')
  const [linkInput, setLinkInput] = useState('')
  const [importing, setImporting] = useState(false)
  const [msg, setMsg] = useState<string | null>(null)
  const spSignedIn = useSpotifyWeb((s) => s.signedIn)
  const [spLists, setSpLists] = useState<PagePlaylist[] | null>(null)

  const likedCount = likedIds.filter((id) => tracksById[id]).length

  const handleImport = async (load?: () => Promise<ImportResult>): Promise<void> => {
    const val = linkInput.trim()
    if (!val && !load) return
    setImporting(true)
    setMsg(null)
    try {
      const res = await (load ? load() : importFromLink(val))
      if (!res.tracks.length) throw new Error('empty')
      useLibrary.getState().rememberTracks(res.tracks)
      useLibrary.getState().createPlaylist(res.name, res.tracks.map((t) => t.id), res.cover)
      const done = ru ? `Готово: «${res.name}», ${tracksWord(res.tracks.length, ru)}` : `Imported "${res.name}" (${res.tracks.length})`
      const cut = ru ? '. Spotify отдаёт только первые 100 треков' : '. Spotify only shares the first 100 tracks'
      setMsg(res.truncated ? done + cut : done)
      if (!load) setLinkInput('')
      void fetchSpotifyCovers(res.tracks).then((withCovers) => useLibrary.getState().rememberTracks(withCovers))
    } catch (e) {
      const unsupported = (e as Error).message === 'unsupported'
      setMsg(
        unsupported
          ? ru ? 'Нужна ссылка на плейлист или альбом, либо ник в SoundCloud' : 'Paste a playlist or album link, or a SoundCloud username'
          : load
            ? ru ? 'Не получилось загрузить из Spotify. Попробуй ещё раз или войди заново' : 'Could not load from Spotify. Try again or sign in again'
            : ru ? 'Не получилось. Проверь ссылку: плейлист или профиль должен быть открытым' : 'Could not import. Check the link: it must be public'
      )
    } finally {
      setImporting(false)
    }
  }

  const showSpotifyLists = async (): Promise<void> => {
    setImporting(true)
    setMsg(null)
    try {
      setSpLists((await loadSpotifyList({ kind: 'playlists' })).playlists)
    } catch {
      setMsg(ru ? 'Не получилось загрузить плейлисты Spotify. Попробуй ещё раз или войди заново' : 'Could not load Spotify playlists. Try again or sign in again')
    } finally {
      setImporting(false)
    }
  }

  const spButton = (label: string, onPress: () => void): JSX.Element => (
    <TouchableOpacity disabled={importing} onPress={onPress} style={[styles.spBtn, { backgroundColor: c.surface2, opacity: importing ? 0.5 : 1 }]}>
      <Text style={{ color: c.fg, fontSize: 14, fontWeight: '600' }}>{label}</Text>
    </TouchableOpacity>
  )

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
        <Text style={{ color: c.muted, fontSize: 13, marginTop: 3 }}>{ru ? 'Плейлист' : 'Playlist'} • {tracksWord(count, ru)}</Text>
      </View>
    </TouchableOpacity>
  )

  return (
    <ScrollView style={{ flex: 1 }} contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled">
      <View style={styles.head}>
        {onOpenDrawer && <DrawerAvatarButton onPress={onOpenDrawer} />}
        <Text style={[styles.heading, { color: c.fg }]}>{ru ? 'Медиатека' : 'Library'}</Text>
        <TouchableOpacity
          accessibilityLabel={ru ? 'Новый плейлист или импорт' : 'New playlist or import'}
          hitSlop={8}
          onPress={() => setAdding((v) => !v)}
          style={styles.plus}
        >
          {adding ? <X size={25} color={c.fg} /> : <Plus size={27} color={c.fg} />}
        </TouchableOpacity>
      </View>

      {adding && (
        <View style={[styles.panel, { backgroundColor: c.surface }]}>
          <Text style={[styles.label, { color: c.fg }]}>{ru ? 'Новый плейлист' : 'New playlist'}</Text>
          <View style={styles.inputRow}>
            <TextInput
              autoFocus
              value={newPlName}
              onChangeText={setNewPlName}
              onSubmitEditing={create}
              returnKeyType="done"
              placeholder={ru ? 'Название' : 'Name'}
              placeholderTextColor={c.muted}
              style={[styles.input, { backgroundColor: c.surface2, color: c.fg }]}
            />
            <TouchableOpacity accessibilityLabel={ru ? 'Создать' : 'Create'} onPress={create} style={[styles.btn, { backgroundColor: c.accent }]}>
              <Plus size={20} color={c.onAccent} />
            </TouchableOpacity>
          </View>
          <Text style={[styles.label, { color: c.fg, marginTop: 18 }]}>{ru ? 'Перенести плейлист' : 'Import a playlist'}</Text>
          <View style={styles.inputRow}>
            <TextInput
              value={linkInput}
              onChangeText={setLinkInput}
              onSubmitEditing={() => void handleImport()}
              returnKeyType="done"
              autoCapitalize="none"
              autoCorrect={false}
              placeholder={ru ? 'Ссылка или ник в SoundCloud' : 'Link or SoundCloud username'}
              placeholderTextColor={c.muted}
              style={[styles.input, { backgroundColor: c.surface2, color: c.fg }]}
            />
            <TouchableOpacity
              accessibilityLabel={ru ? 'Перенести' : 'Import'}
              disabled={importing}
              onPress={() => void handleImport()}
              style={[styles.btn, { backgroundColor: c.accent }]}
            >
              {importing ? <ActivityIndicator color={c.onAccent} /> : <Download size={18} color={c.onAccent} />}
            </TouchableOpacity>
          </View>
          <Text style={{ color: msg ? c.fg : c.muted, fontSize: 13, lineHeight: 18, marginTop: 10 }}>
            {msg ?? (ru ? 'Spotify, YouTube Music и SoundCloud. По нику SoundCloud перенесутся лайки.' : 'Spotify, YouTube Music and SoundCloud. A SoundCloud username imports likes.')}
          </Text>
          <Text style={[styles.label, { color: c.fg, marginTop: 18 }]}>Spotify</Text>
          {spSignedIn ? (
            <>
              <View style={styles.spRow}>
                {spButton(ru ? 'Любимые треки' : 'Liked Songs', () =>
                  void handleImport(() => importSpotifyLiked(ru ? 'Spotify: любимые треки' : 'Spotify: Liked Songs'))
                )}
                {spButton(ru ? 'Мои плейлисты' : 'My playlists', () => void showSpotifyLists())}
                {spButton(ru ? 'Выйти' : 'Sign out', () => {
                  setSpLists(null)
                  setSpotifySignedIn(false)
                })}
              </View>
              {spLists?.map((p) => (
                <TouchableOpacity key={p.id} disabled={importing} onPress={() => void handleImport(() => importSpotifyPlaylist(p.id))} style={styles.spItem}>
                  <Cover uri={p.cover} size={44} radius={6} />
                  <Text numberOfLines={1} style={{ flex: 1, color: c.fg, fontSize: 15, fontWeight: '600' }}>{p.name}</Text>
                  <Download size={18} color={c.muted} />
                </TouchableOpacity>
              ))}
              {spLists?.length === 0 && <Text style={{ color: c.muted, fontSize: 13 }}>{ru ? 'Плейлистов в Spotify нет.' : 'No Spotify playlists.'}</Text>}
            </>
          ) : (
            <>
              <Text style={{ color: c.muted, fontSize: 13, lineHeight: 18, marginBottom: 10 }}>
                {ru ? 'Открытые плейлисты переносятся по ссылке. Для любимых треков и закрытых плейлистов нужен вход.' : 'Public playlists import by link. Sign in for Liked Songs and private playlists.'}
              </Text>
              <View style={styles.spRow}>{spButton(ru ? 'Войти в Spotify' : 'Sign in to Spotify', () => useSpotifyWeb.setState({ loginOpen: true }))}</View>
            </>
          )}
        </View>
      )}

      {row(
        'liked',
        <View style={[styles.liked, { backgroundColor: '#5b3fd6' }]}>
          <Heart size={24} color="#fff" fill="#fff" />
        </View>,
        ru ? 'Любимые треки' : 'Liked Songs',
        likedCount,
        () => openDetail({ kind: 'collection', collectionType: 'liked', id: 'liked', title: ru ? 'Любимые треки' : 'Liked Songs' })
      )}
      {playlists.map((pl) => {
        const cover = pl.cover || pl.trackIds.map((id) => tracksById[id]?.cover).find(Boolean)
        return row(pl.id, <Cover uri={cover} size={64} />, pl.name, pl.trackIds.length, () =>
          openDetail({ kind: 'collection', collectionType: 'playlist', id: pl.id, title: pl.name, cover })
        )
      })}
      {playlists.length === 0 && !adding && (
        <Text style={{ color: c.muted, fontSize: 14, lineHeight: 20, marginTop: 14 }}>
          {ru ? 'Плейлистов пока нет. Нажми «+», чтобы создать свой или перенести из Spotify, YouTube Music или SoundCloud.' : 'No playlists yet. Tap “+” to create one or import from Spotify, YouTube Music or SoundCloud.'}
        </Text>
      )}
    </ScrollView>
  )
}

const styles = StyleSheet.create({
  spRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  spBtn: { height: 40, paddingHorizontal: 15, borderRadius: 20, justifyContent: 'center' },
  spItem: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 8 },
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
