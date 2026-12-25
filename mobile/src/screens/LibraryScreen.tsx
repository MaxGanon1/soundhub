import { Download, Heart, ListMusic, Plus, Trash2 } from 'lucide-react-native'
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
import { DrawerAvatarButton } from '../components/DrawerAvatarButton'
import { TrackRow } from '../components/TrackRow'
import { importSoundCloudPlaylist, importSoundCloudProfileLikes } from '../lib/soundcloud'
import { useLibrary } from '../store/library'
import { useCurrentTrack, usePlayer } from '../store/player'
import { useColors, useTheme } from '../store/theme'

export function LibraryScreen({ onOpenDrawer }: { onOpenDrawer?: () => void } = {}): JSX.Element {
  const c = useColors()
  const ru = useTheme((s) => s.lang) === 'ru'
  const tracksById = useLibrary((s) => s.tracksById)
  const likedIds = useLibrary((s) => s.likedIds)
  const playlists = useLibrary((s) => s.playlists)
  const current = useCurrentTrack()

  const [openPl, setOpenPl] = useState<'liked' | string | null>(null)
  const [newPlName, setNewPlName] = useState('')
  const [scInput, setScInput] = useState('')
  const [importing, setImporting] = useState(false)
  const [msg, setMsg] = useState<string | null>(null)

  const likedTracks = likedIds.map((id) => tracksById[id]).filter(Boolean)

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
        setMsg(ru ? `Импортирован «${res.name}» (${res.tracks.length})` : `Imported "${res.name}" (${res.tracks.length})`)
      } else {
        const res = await importSoundCloudProfileLikes(val, 100)
        useLibrary.getState().rememberTracks(res.tracks)
        useLibrary.getState().createPlaylist(`SC • ${res.username}`, res.tracks.map((t) => t.id))
        setMsg(ru ? `Импортированы лайки ${res.username} (${res.tracks.length})` : `Imported ${res.tracks.length} likes`)
      }
      setScInput('')
    } catch (e) {
      setMsg((e as Error).message)
    } finally {
      setImporting(false)
    }
  }

  if (openPl) {
    const isLiked = openPl === 'liked'
    const pl = isLiked ? null : playlists.find((p) => p.id === openPl)
    const list = isLiked
      ? likedTracks
      : (pl?.trackIds ?? []).map((id) => tracksById[id]).filter(Boolean)
    return (
      <View style={styles.root}>
        <TouchableOpacity onPress={() => setOpenPl(null)}>
          <Text style={{ color: c.accent, fontWeight: '700', marginBottom: 8 }}>← {ru ? 'Назад' : 'Back'}</Text>
        </TouchableOpacity>
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 }}>
          <Text style={[styles.heading, { color: c.fg, marginBottom: 0 }]}>
            {isLiked ? (ru ? 'Любимые треки' : 'Liked Songs') : pl?.name}
          </Text>
          {!isLiked && pl && (
            <TouchableOpacity onPress={() => { useLibrary.getState().deletePlaylist(pl.id); setOpenPl(null) }}>
              <Trash2 size={20} color="#ff6b6b" />
            </TouchableOpacity>
          )}
        </View>
        <ScrollView contentContainerStyle={{ gap: 2, paddingBottom: 24 }}>
          {list.map((tr, i) => (
            <TrackRow
              key={`${tr.id}-${i}`}
              track={tr}
              active={current?.id === tr.id}
              onPress={() => void usePlayer.getState().playQueue(list, i)}
              onMore={() => usePlayer.getState().setActionTrack(tr)}
            />
          ))}
        </ScrollView>
      </View>
    )
  }

  return (
    <ScrollView style={styles.root} contentContainerStyle={{ paddingBottom: 24 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 14 }}>
        {onOpenDrawer && <DrawerAvatarButton onPress={onOpenDrawer} />}
        <Text style={[styles.heading, { color: c.fg, marginBottom: 0 }]}>{ru ? 'Медиатека' : 'Library'}</Text>
      </View>

      <TouchableOpacity
        onPress={() => setOpenPl('liked')}
        style={[styles.card, { backgroundColor: `${c.accent}24`, borderColor: c.border }]}
      >
        <View style={[styles.iconBox, { backgroundColor: c.accent }]}>
          <Heart size={20} color="#0b0b0b" fill="#0b0b0b" />
        </View>
        <View style={{ flex: 1 }}>
          <Text style={[styles.cardTitle, { color: c.fg }]}>{ru ? 'Любимые треки' : 'Liked Songs'}</Text>
          <Text style={{ color: c.muted, fontSize: 12 }}>{likedTracks.length} {ru ? 'треков' : 'tracks'}</Text>
        </View>
      </TouchableOpacity>

      {/* Create playlist */}
      <View style={styles.rowInput}>
        <TextInput
          value={newPlName}
          onChangeText={setNewPlName}
          placeholder={ru ? 'Новый плейлист…' : 'New playlist name…'}
          placeholderTextColor={c.muted}
          style={[styles.input, { backgroundColor: c.surface2, color: c.fg, borderColor: c.border }]}
        />
        <TouchableOpacity
          onPress={() => {
            if (!newPlName.trim()) return
            useLibrary.getState().createPlaylist(newPlName)
            setNewPlName('')
          }}
          style={[styles.addBtn, { backgroundColor: c.accent }]}
        >
          <Plus size={20} color="#0b0b0b" />
        </TouchableOpacity>
      </View>

      {playlists.map((pl) => (
        <TouchableOpacity
          key={pl.id}
          onPress={() => setOpenPl(pl.id)}
          style={[styles.card, { backgroundColor: c.surface, borderColor: c.border }]}
        >
          <View style={[styles.iconBox, { backgroundColor: c.surface2 }]}>
            <ListMusic size={20} color={c.accent} />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={[styles.cardTitle, { color: c.fg }]}>{pl.name}</Text>
            <Text style={{ color: c.muted, fontSize: 12 }}>{pl.trackIds.length} {ru ? 'треков' : 'tracks'}</Text>
          </View>
        </TouchableOpacity>
      ))}

      {/* SoundCloud Import */}
      <Text style={[styles.sec, { color: c.fg }]}>
        {ru ? 'Импорт из SoundCloud' : 'Import from SoundCloud'}
      </Text>
      <View style={styles.rowInput}>
        <TextInput
          value={scInput}
          onChangeText={setScInput}
          autoCapitalize="none"
          placeholder={ru ? 'Ник или ссылка на плейлист SC…' : 'SC username or playlist URL…'}
          placeholderTextColor={c.muted}
          style={[styles.input, { backgroundColor: c.surface2, color: c.fg, borderColor: c.border }]}
        />
        <TouchableOpacity
          disabled={importing}
          onPress={() => void handleImport()}
          style={[styles.addBtn, { backgroundColor: '#ff7a1a' }]}
        >
          {importing ? <ActivityIndicator color="#0b0b0b" /> : <Download size={18} color="#0b0b0b" />}
        </TouchableOpacity>
      </View>
      {msg && <Text style={{ color: c.accent, fontSize: 12, marginTop: 6 }}>{msg}</Text>}
    </ScrollView>
  )
}

const styles = StyleSheet.create({
  root: { flex: 1, paddingHorizontal: 14, paddingTop: 14 },
  heading: { fontSize: 28, fontWeight: '900', marginBottom: 14 },
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 12,
    borderRadius: 16,
    borderWidth: 1,
    marginBottom: 8
  },
  iconBox: { width: 44, height: 44, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  cardTitle: { fontSize: 15, fontWeight: '700' },
  rowInput: { flexDirection: 'row', gap: 8, marginVertical: 8 },
  input: { flex: 1, height: 44, borderRadius: 14, borderWidth: 1, paddingHorizontal: 12, fontSize: 14 },
  addBtn: { width: 44, height: 44, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  sec: { fontSize: 16, fontWeight: '800', marginTop: 18 }
})
