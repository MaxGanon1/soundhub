import { tx } from '../lib/i18n'
import { Download } from 'lucide-react-native'
import React, { useState } from 'react'
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native'
import {
  importSoundCloudLiked, importSpotifyLiked, importSpotifyPlaylist, importYouTubeLiked, listYouTubePlaylists, MAX_IMPORT_TRACKS, type ImportResult
} from '../lib/importer'
import { importSoundCloudPlaylist, listMySoundCloudPlaylists } from '../lib/soundcloud'
import { importYouTubePlaylist } from '../lib/ytartist'
import { signOut, useAccounts, ytBrowse } from '../store/accounts'
import { loadSpotifyList, setSpotifySignedIn, useSpotifyWeb } from '../store/spotifyWeb'
import { useColors, useTheme } from '../store/theme'
import { Cover } from './Cover'

type Item = { id: string; name: string; cover?: string }
type Key = 'spotify' | 'youtube' | 'soundcloud'

interface Service {
  title: string
  signedIn: boolean
  signIn: () => void
  signOut: () => void
  liked: (name: string) => Promise<ImportResult>
  lists: () => Promise<Item[]>
  open: (id: string) => Promise<ImportResult>
}

/** Liked songs and own playlists from a signed-in account of another service. */
export function ServiceImport({
  busy,
  run,
  onImport
}: {
  busy: boolean
  /** Shows progress and, on failure, a message with the service name. */
  run: (service: string, work: () => Promise<void>) => Promise<void>
  onImport: (service: string, load: () => Promise<ImportResult>) => Promise<void>
}): JSX.Element {
  const c = useColors()
  const ru = useTheme((s) => s.lang) === 'ru'
  const spotify = useSpotifyWeb((s) => s.signedIn)
  const youtube = useAccounts((s) => s.ytSignedIn)
  const soundcloud = useAccounts((s) => Boolean(s.scToken))
  const [tab, setTab] = useState<Key>('spotify')
  const [lists, setLists] = useState<Partial<Record<Key, Item[]>>>({})

  const services: Record<Key, Service> = {
    spotify: {
      title: 'Spotify',
      signedIn: spotify,
      signIn: () => useSpotifyWeb.setState({ loginOpen: true }),
      signOut: () => setSpotifySignedIn(false),
      liked: importSpotifyLiked,
      lists: async () => (await loadSpotifyList({ kind: 'playlists' })).playlists,
      open: importSpotifyPlaylist
    },
    youtube: {
      title: 'YouTube Music',
      signedIn: youtube,
      signIn: () => useAccounts.setState({ login: 'youtube' }),
      signOut: () => signOut('youtube'),
      liked: importYouTubeLiked,
      lists: listYouTubePlaylists,
      open: (id) => importYouTubePlaylist(id, MAX_IMPORT_TRACKS, ytBrowse)
    },
    soundcloud: {
      title: 'SoundCloud',
      signedIn: soundcloud,
      signIn: () => useAccounts.setState({ login: 'soundcloud' }),
      signOut: () => signOut('soundcloud'),
      liked: importSoundCloudLiked,
      lists: listMySoundCloudPlaylists,
      open: (id) => importSoundCloudPlaylist(id)
    }
  }
  const s = services[tab]
  const items = s.signedIn ? lists[tab] : undefined

  const button = (label: string, onPress: () => void): JSX.Element => (
    <TouchableOpacity disabled={busy} onPress={onPress} style={[styles.btn, { backgroundColor: c.surface2, opacity: busy ? 0.5 : 1 }]}>
      <Text style={{ color: c.fg, fontSize: 14, fontWeight: '600' }}>{label}</Text>
    </TouchableOpacity>
  )

  return (
    <View style={{ marginTop: 20 }}>
      <Text style={{ color: c.fg, fontSize: 15, fontWeight: '600', marginBottom: 4 }}>{tx('Из своего аккаунта', 'From your account')}</Text>
      <View style={styles.tabs}>
        {(Object.keys(services) as Key[]).map((k) => (
          <TouchableOpacity key={k} accessibilityRole="tab" accessibilityState={{ selected: k === tab }} onPress={() => setTab(k)} style={[styles.tab, { borderColor: k === tab ? c.accent : 'transparent' }]}>
            <Text style={{ color: k === tab ? c.fg : c.muted, fontSize: 14, fontWeight: '600' }}>{services[k].title}</Text>
          </TouchableOpacity>
        ))}
      </View>
      {s.signedIn ? (
        <>
          <View style={styles.row}>
            {button(tx('Любимые треки', 'Liked songs'), () =>
              void onImport(s.title, () => s.liked(tx('{0}: любимые треки', '{0}: Liked Songs', s.title)))
            )}
            {button(tx('Мои плейлисты', 'My playlists'), () =>
              void run(s.title, async () => {
                const found = await s.lists()
                setLists((l) => ({ ...l, [tab]: found }))
              })
            )}
            {button(tx('Выйти', 'Sign out'), () => {
              setLists((l) => ({ ...l, [tab]: undefined }))
              s.signOut()
            })}
          </View>
          {items?.map((p) => (
            <TouchableOpacity key={p.id} disabled={busy} onPress={() => void onImport(s.title, () => s.open(p.id))} style={styles.item}>
              <Cover uri={p.cover} size={44} radius={6} />
              <Text numberOfLines={1} style={{ flex: 1, color: c.fg, fontSize: 15, fontWeight: '600' }}>{p.name}</Text>
              <Download size={18} color={c.muted} />
            </TouchableOpacity>
          ))}
          {items?.length === 0 && <Text style={{ color: c.muted, fontSize: 13, marginTop: 10 }}>{tx('Плейлистов там нет.', 'No playlists there.')}</Text>}
        </>
      ) : (
        <>
          <Text style={{ color: c.muted, fontSize: 13, lineHeight: 18, marginBottom: 10 }}>
            {tx('Открытые плейлисты переносятся по ссылке. Для любимых треков и закрытых плейлистов нужен вход.', 'Public playlists import by link. Sign in for liked songs and private playlists.')}
          </Text>
          <View style={styles.row}>{button(tx('Войти в {0}', 'Sign in to {0}', s.title), s.signIn)}</View>
        </>
      )}
    </View>
  )
}

const styles = StyleSheet.create({
  tabs: { flexDirection: 'row', gap: 18, marginBottom: 14 },
  tab: { paddingVertical: 9, borderBottomWidth: 2 },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  btn: { height: 40, paddingHorizontal: 15, borderRadius: 20, justifyContent: 'center' },
  item: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 8 }
})
