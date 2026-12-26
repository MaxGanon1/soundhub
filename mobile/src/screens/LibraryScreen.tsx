import { Download, Heart, Plus, X } from 'lucide-react-native'
import React, { useState } from 'react'
import { ActivityIndicator, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native'
import { tracksWord } from '../components/ArtistAlbumOverlay'
import { Cover } from '../components/Cover'
import { DrawerAvatarButton } from '../components/DrawerAvatarButton'
import { importSoundCloudPlaylist, importSoundCloudProfileLikes } from '../lib/soundcloud'
import { useLibrary } from '../store/library'
import { usePlayer } from '../store/player'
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
  const [scInput, setScInput] = useState('')
  const [importing, setImporting] = useState(false)
  const [msg, setMsg] = useState<string | null>(null)

  const likedCount = likedIds.filter((id) => tracksById[id]).length

  const handleImport = async (): Promise<void> => {
    const val = scInput.trim()
    if (!val) return
    setImporting(true)
    setMsg(null)
    try {
      if (val.includes('/sets/')) {
        const res = await importSoundCloudPlaylist(val)
        useLibrary.getState().rememberTracks(res.tracks)
        useLibrary.getState().createPlaylist(res.name, res.tracks.map((t) => t.id))
        setMsg(ru ? `Готово: «${res.name}», ${tracksWord(res.tracks.length, ru)}` : `Imported "${res.name}" (${res.tracks.length})`)
      } else {
        const res = await importSoundCloudProfileLikes(val, 100)
        useLibrary.getState().rememberTracks(res.tracks)
        useLibrary.getState().createPlaylist(`SC • ${res.username}`, res.tracks.map((t) => t.id))
        setMsg(ru ? `Готово: лайки ${res.username}, ${tracksWord(res.tracks.length, ru)}` : `Imported ${res.tracks.length} likes`)
      }
      setScInput('')
    } catch (e) {
      setMsg((e as Error).message)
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
          <Text style={[styles.label, { color: c.fg, marginTop: 18 }]}>{ru ? 'Перенести из SoundCloud' : 'Import from SoundCloud'}</Text>
          <View style={styles.inputRow}>
            <TextInput
              value={scInput}
              onChangeText={setScInput}
              autoCapitalize="none"
              autoCorrect={false}
              placeholder={ru ? 'Ник или ссылка на плейлист' : 'Username or playlist link'}
              placeholderTextColor={c.muted}
              style={[styles.input, { backgroundColor: c.surface2, color: c.fg }]}
            />
            <TouchableOpacity
              accessibilityLabel={ru ? 'Перенести' : 'Import'}
              disabled={importing}
              onPress={() => void handleImport()}
              style={[styles.btn, { backgroundColor: '#ff5500' }]}
            >
              {importing ? <ActivityIndicator color="#fff" /> : <Download size={18} color="#fff" />}
            </TouchableOpacity>
          </View>
          {msg && <Text style={{ color: c.fg, fontSize: 13, marginTop: 10 }}>{msg}</Text>}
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
          {ru ? 'Плейлистов пока нет. Нажми «+», чтобы создать свой или перенести из SoundCloud.' : 'No playlists yet. Tap “+” to create one or import from SoundCloud.'}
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
