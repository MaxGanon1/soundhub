import { useSocial } from '../store/social'
import { isSharedId, saveSharedCopy, sharePlaylistLink } from '../lib/shareLink'
import { tx } from '../lib/i18n'
import { LinearGradient } from 'expo-linear-gradient'
import { ArrowDownCircle, ArrowLeft, Heart, Link2, ListPlus, MoreHorizontal, Pause, Pencil, Play, Shuffle, Trash2 } from 'lucide-react-native'
import React, { useEffect, useMemo, useRef, useState } from 'react'
import { type NativeScrollEvent, type NativeSyntheticEvent, ActivityIndicator, Animated, BackHandler, Dimensions, PanResponder, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { getArtistProfile, getFridayDropsMobile, getMixedArtistTracks, getOnlineAlbum } from '../lib/catalog'
import { type ArtistTop, getArtistTop, importYouTubePlaylist } from '../lib/ytartist'
import { friendNote } from '../lib/friendMix'
import { friendMix, moodMix } from '../lib/wave'
import { useFriendMix } from '../store/friendMix'
import { appAlert } from '../store/dialog'
import { useLibrary } from '../store/library'
import { useOffline } from '../store/offline'
import { type DetailTarget, useCurrentTrack, usePlayer } from '../store/player'
import { showSnack } from '../store/snack'
import { useColors, useTheme } from '../store/theme'
import type { AlbumSummary, ArtistProfile, OnlineAlbum, Track } from '../types'
import { albumKind, ArtistPage, HERO_H } from './ArtistPage'
import { Cover } from './Cover'
import { PlaylistEditor, useListTools } from './ListTools'
import { MixArtwork } from './MixArtwork'
import { MoodPage } from './Moods'
import { TrackRow } from './TrackRow'

export type { DetailTarget }

type DiscFilter = 'all' | 'album' | 'single'

const SCREEN_W = Dimensions.get('window').width

function fmtDuration(sec?: number): string {
  const s = Math.max(0, Math.round(sec || 0))
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
}

/** "1 трек", "3 трека", "12 треков" */
export function tracksWord(n: number, ru: boolean): string {
  if (!ru) return n === 1 ? tx('1 трек', '1 track') : tx('{0} треков', '{0} tracks', n)
  const d = n % 100 > 10 && n % 100 < 20 ? 5 : n % 10
  return `${n} ${d === 1 ? 'трек' : d >= 2 && d <= 4 ? 'трека' : 'треков'}`
}

/**
 * Artist, album and playlist pages. A plain layer over the current tab (not a Modal), so the
 * mini player and the bottom bar stay visible and the track menu can open above it on iOS.
 */
export function ArtistAlbumOverlay(): JSX.Element | null {
  const c = useColors()
  const ru = useTheme((s) => s.lang) === 'ru'
  const insets = useSafeAreaInsets()
  const current = useCurrentTrack()
  const playing = usePlayer((s) => s.playing)
  const globalTarget = usePlayer((s) => s.detailTarget)
  const likedIds = useLibrary((s) => s.likedIds)
  const playlists = useLibrary((s) => s.playlists)
  const tracksById = useLibrary((s) => s.tracksById)
  const offlineEntries = useOffline((s) => s.entries)
  const offlineQueue = useOffline((s) => s.queue)

  const [stack, setStack] = useState<DetailTarget[]>([])
  const signedInSocial = useSocial((s) => Boolean(s.status?.signedIn))
  const [artistData, setArtistData] = useState<ArtistProfile | null>(null)
  const [artistTop, setArtistTop] = useState<ArtistTop | null>(null)
  const [albumData, setAlbumData] = useState<OnlineAlbum | null>(null)
  const [colTracks, setColTracks] = useState<Track[]>([])
  const [colSubtitle, setColSubtitle] = useState<string | undefined>()
  const [colCover, setColCover] = useState<string | undefined>()
  const [loading, setLoading] = useState(false)
  const [discOpen, setDiscOpen] = useState(false)
  const [discFilter, setDiscFilter] = useState<DiscFilter>('all')
  const scrollY = useRef(new Animated.Value(0)).current
  const slideX = useRef(new Animated.Value(0)).current

  useEffect(() => {
    setStack(globalTarget ? [globalTarget] : [])
    setDiscOpen(false)
    setDiscFilter('all')
  }, [globalTarget])

  const active = stack[stack.length - 1] ?? null

  useEffect(() => {
    if (!active) return
    let alive = true
    setDiscOpen(false)
    setDiscFilter('all')
    setArtistData(null)
    setArtistTop(null)
    scrollY.setValue(0)
    setAlbumData(null)
    setColTracks([])
    setColSubtitle(active.kind === 'collection' ? active.subtitle : undefined)
    setColCover(active.kind === 'collection' ? active.cover : undefined)

    if (active.kind === 'artist') {
      setLoading(true)
      const yt = Promise.race([
        getArtistTop(active.name).catch(() => null),
        new Promise<null>((resolve) => setTimeout(() => resolve(null), 9000))
      ])
      Promise.all([getArtistProfile(active.name).catch(() => null), yt])
        .then(([res, top]) => {
          if (!alive) return
          useLibrary.getState().rememberTracks([...(res?.topTracks ?? []), ...(top?.tracks ?? []), ...(top?.videos ?? [])])
          setArtistData(res)
          setArtistTop(top)
        })
        .finally(() => {
          if (alive) setLoading(false)
        })
    } else if (active.kind === 'album') {
      setLoading(true)
      getOnlineAlbum(active.id)
        .then((res) => {
          if (!alive) return
          if (res.tracks.length) useLibrary.getState().rememberTracks(res.tracks)
          setAlbumData(res)
        })
        .catch(() => undefined)
        .finally(() => {
          if (alive) setLoading(false)
        })
    } else if (active.kind === 'collection') {
      if (active.collectionType === 'liked' || active.collectionType === 'playlist' || active.collectionType === 'custom') {
        setLoading(false)
        if (active.tracks?.length) setColTracks(active.tracks)
        else if (active.youtubeId) {
          setLoading(true)
          importYouTubePlaylist(`VL${active.youtubeId}`, 200)
            .then((res) => {
              if (!alive) return
              useLibrary.getState().rememberTracks(res.tracks)
              setColTracks(res.tracks)
            })
            .catch(() => undefined)
            .finally(() => {
              if (alive) setLoading(false)
            })
        } else if (active.seedArtists?.[0]) {
          // "Best of": the artist's top songs as one playlist
          const seed = active.seedArtists[0]
          setLoading(true)
          getArtistTop(seed)
            .catch(() => null)
            .then(async (top) => (top?.tracks.length ? top.tracks : (await getArtistProfile(seed)).topTracks))
            .then((list) => {
              if (!alive) return
              useLibrary.getState().rememberTracks(list)
              setColTracks(list)
            })
            .catch(() => undefined)
            .finally(() => {
              if (alive) setLoading(false)
            })
        }
      } else if (active.collectionType === 'friday') {
        if (active.tracks?.length) {
          setColTracks(active.tracks)
          setLoading(false)
        } else {
          setLoading(true)
          getFridayDropsMobile(active.seedArtists ?? [], 20)
            .then((res) => {
              if (!alive) return
              if (res.length) useLibrary.getState().rememberTracks(res)
              setColTracks(res)
            })
            .catch(() => undefined)
            .finally(() => {
              if (alive) setLoading(false)
            })
        }
      } else {
        // mix or station
        setLoading(true)
        const source: ReturnType<typeof getMixedArtistTracks> = active.friendId
          ? friendMix(active.friendId).then((tracks) => ({ tracks, artists: [], cover: tracks[0]?.cover }))
          : active.moodId
          ? moodMix(active.moodId).then((tracks) => ({ tracks, artists: [], cover: tracks[0]?.cover }))
          : getMixedArtistTracks(active.seedArtists ?? [], 24)
        source
          .then((res) => {
            if (!alive) return
            if (res.tracks.length) useLibrary.getState().rememberTracks(res.tracks)
            setColTracks(res.tracks)
            if (res.cover && !active.cover) setColCover(res.cover)
            if (res.artists.length) {
              const label =
                active.collectionType === 'station'
                  ? `${res.artists.slice(0, 3).join(', ')} ${tx('и другие', 'and more')}`
                  : `${res.artists.slice(0, 3).join(', ')} ${tx('и не только', 'and more')}`
              setColSubtitle(label)
            }
          })
          .catch(() => undefined)
          .finally(() => {
            if (alive) setLoading(false)
          })
      }
    }

    return () => {
      alive = false
    }
  }, [
    active?.kind,
    active?.kind === 'artist' ? active.name : active?.kind === 'album' ? active.id : active?.id
  ])

  const liveCollectionTracks = useMemo(() => {
    if (!active || active.kind !== 'collection') return []
    if (active.collectionType === 'liked') {
      return likedIds.map((id) => tracksById[id]).filter(Boolean)
    }
    if (active.collectionType === 'playlist') {
      const pl = playlists.find((p) => p.id === active.id)
      return (pl?.trackIds ?? []).map((id) => tracksById[id]).filter(Boolean)
    }
    if (active.collectionType === 'custom' && active.tracks) return active.tracks
    return colTracks
  }, [active, likedIds, playlists, tracksById, colTracks])

  const listKind = active?.kind !== 'collection' ? 'other' : active.collectionType === 'liked' ? 'liked' : active.collectionType === 'playlist' ? 'playlist' : 'other'
  const list = useListTools(active?.kind === 'collection' ? active.id : '', liveCollectionTracks, listKind)
  const taste = useFriendMix((s) => s.byId[(active?.kind === 'collection' && active.friendId) || ''])
  const [editing, setEditing] = useState(false)
  const [name, setName] = useState('')
  /** Folder label typed in edit mode; empty means no folder */
  const [folder, setFolder] = useState('')
  // hundreds of rows at once make opening slow: more appear while scrolling
  const [limit, setLimit] = useState(PAGE)
  const page = useRef<ScrollView>(null)
  const offset = useRef(0)
  const bottom = useRef(0)
  const [locked, setLocked] = useState(false)
  const scroll = useRef({
    y: () => offset.current,
    to: (y: number) => {
      offset.current = Math.min(y, bottom.current)
      page.current?.scrollTo({ y: offset.current, animated: false })
    },
    lock: setLocked
  }).current
  useEffect(() => {
    setEditing(false)
    setLimit(PAGE)
    offset.current = 0
  }, [active])

  const likedByArtist = useMemo(() => {
    if (!active || active.kind !== 'artist') return []
    const needle = (artistData?.name || active.name).toLowerCase()
    return likedIds
      .map((id) => tracksById[id])
      .filter((tr): tr is Track => Boolean(tr && tr.artist.toLowerCase().includes(needle)))
  }, [active, artistData?.name, likedIds, tracksById])

  const handleBack = (): void => {
    if (editing) {
      setEditing(false)
      return
    }
    if (discOpen) {
      setDiscOpen(false)
      return
    }
    if (stack.length > 1) setStack((prev) => prev.slice(0, -1))
    else usePlayer.getState().openDetail(null)
  }

  const pushAlbum = (al: AlbumSummary): void => {
    setStack((prev) => [...prev, { kind: 'album', id: al.id, title: al.name, artist: al.artist, cover: al.cover }])
  }

  const pushArtist = (name: string, cover?: string): void => {
    const clean = name.trim()
    if (!clean) return
    setStack((prev) => [...prev, { kind: 'artist', name: clean, cover }])
  }

  const pushCollection = (col: Extract<DetailTarget, { kind: 'collection' }>): void => {
    setStack((prev) => [...prev, col])
  }

  const playTracks = (list: Track[], startIdx = 0, shuffle = false): void => {
    if (!list.length) return
    void usePlayer.getState().playQueue(shuffle ? [...list].sort(() => Math.random() - 0.5) : list, startIdx, active?.kind === 'collection' && active.collectionType !== 'liked' && active.collectionType !== 'playlist')
  }

  const allTracks = active?.kind === 'album' ? albumData?.tracks ?? [] : liveCollectionTracks
  const shownTracks = active?.kind === 'album' || editing ? allTracks : list.shown
  const pl = playlists.find((p) => p.id === (active?.kind === 'collection' ? active.id : ''))
  const plName = pl?.name
  const folderNames = [...new Set(playlists.map((p) => p.folder).filter((f): f is string => Boolean(f)))].sort()
  // only a real change is saved: saving bumps the playlist's date and sends it to the other devices
  const saveFolder = (to = folder): void => {
    if (pl && (to.trim() || undefined) !== pl.folder) useLibrary.getState().setPlaylistFolder(pl.id, to)
  }

  const heroCover =
    active?.kind === 'artist'
      ? artistData?.cover || active.cover
      : active?.kind === 'album'
        ? albumData?.cover || active.cover
        : colCover || active?.cover || shownTracks[0]?.cover

  const topBarTitle = discOpen
    ? tx('Релизы', 'Releases')
    : active?.kind === 'artist'
      ? artistData?.name || active.name
      : active?.kind === 'album'
        ? albumData?.name || active.title
        : plName || active?.title || ''

  const allAlbums = artistData?.albums ?? []
  const filteredDiscography = allAlbums.filter(
    (a) => discFilter === 'all' || (!a.recordType || a.recordType === 'album') === (discFilter === 'album')
  )

  const backRef = useRef(handleBack)
  backRef.current = handleBack
  const isOpen = Boolean(active)
  useEffect(() => {
    if (!isOpen) return
    slideX.setValue(SCREEN_W * 0.25)
    Animated.timing(slideX, { toValue: 0, duration: 200, useNativeDriver: true }).start()
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (usePlayer.getState().fullPlayerOpen) return false
      backRef.current()
      return true
    })
    return () => sub.remove()
  }, [isOpen, slideX])

  // Swipe from the left edge goes back, like everywhere else on iOS.
  // g.x0 stays 0 until the gesture is granted, so the start point is moveX - dx.
  const edgePan = useMemo(
    () =>
      PanResponder.create({
        onMoveShouldSetPanResponderCapture: (_, g) => g.moveX - g.dx < 28 && g.dx > 12 && g.dx > Math.abs(g.dy) * 1.5,
        onPanResponderMove: (_, g) => slideX.setValue(Math.max(0, g.dx)),
        onPanResponderRelease: (_, g) => {
          if (g.dx > 90 || g.vx > 0.5) backRef.current()
          Animated.timing(slideX, { toValue: 0, duration: 160, useNativeDriver: true }).start()
        },
        onPanResponderTerminate: () => slideX.setValue(0)
      }),
    [slideX]
  )

  if (!active) return null

  const isArtist = active.kind === 'artist' && !discOpen
  const topPad = insets.top + 48
  const fadeAt = isArtist ? HERO_H - topPad - 40 : 230
  const barOpacity = discOpen ? 1 : scrollY.interpolate({ inputRange: [fadeAt - 50, fadeAt], outputRange: [0, 1], extrapolate: 'clamp' })
  const live = playing && shownTracks.some((t) => t.id === current?.id)
  const col = active.kind === 'collection' ? active : null
  const tint =
    col?.collectionType === 'liked' ? '#5b3fd6' : col?.collectionType === 'friday' ? '#c4122a' : col?.accent || c.surface2
  const lead = col?.seedArtists?.[0] ?? ''

  const deletePlaylist = (): void => {
    usePlayer.getState().openDetail(null)
    if (col) useLibrary.getState().deletePlaylist(col.id) // can be undone from the message
  }

  const artwork =
    col?.collectionType === 'liked' ? (
      <View style={[styles.art, { backgroundColor: tint, alignItems: 'center', justifyContent: 'center' }]}>
        <Heart size={78} color="#fff" fill="#fff" />
      </View>
    ) : col?.collectionType === 'custom' && lead ? (
      <MixArtwork size={ART} label={tx('Лучшее', 'Best of')} word={lead} color={tint} cover={heroCover} />
    ) : col?.collectionType === 'mix' || col?.collectionType === 'station' ? (
      <MixArtwork
        size={ART}
        label={col.friendId ? (tx('Общий микс', 'Mix for two')) : col.moodId ? (tx('Твой микс', 'Your mix')) : col.collectionType === 'mix' ? (tx('Микс дня', 'Daily mix')) : tx('Радио', 'Radio')}
        word={(!col.friendId && col.collectionType === 'mix' && /\d+$/.exec(col.title)?.[0]) || lead || col.title}
        color={tint}
        cover={heroCover}
      />
    ) : (
      <Cover uri={heroCover} size={ART} radius={8} />
    )

  return (
    <Animated.View
      {...edgePan.panHandlers}
      style={[styles.root, { top: -insets.top, backgroundColor: c.bg, transform: [{ translateX: slideX }] }]}
    >
      {discOpen && active.kind === 'artist' ? (
        <ScrollView contentContainerStyle={{ paddingTop: topPad + 12, paddingHorizontal: 16, paddingBottom: 28, gap: 14 }}>
          <View style={{ flexDirection: 'row', gap: 8 }}>
            {([
              ['all', tx('Все', 'All')],
              ['album', tx('Альбомы', 'Albums')],
              ['single', tx('Синглы и EP', 'Singles & EPs')]
            ] as [DiscFilter, string][]).map(([id, label]) => (
              <TouchableOpacity key={id} onPress={() => setDiscFilter(id)} style={[styles.pill, { backgroundColor: discFilter === id ? c.fg : c.surface2 }]}>
                <Text style={{ color: discFilter === id ? c.bg : c.fg, fontSize: 13, fontWeight: '600' }}>{label}</Text>
              </TouchableOpacity>
            ))}
          </View>
          {filteredDiscography.map((al) => (
            <TouchableOpacity key={al.id} activeOpacity={0.75} onPress={() => pushAlbum(al)} style={styles.releaseRow}>
              <Cover uri={al.cover} size={72} />
              <View style={{ flex: 1 }}>
                <Text numberOfLines={1} style={{ color: c.fg, fontSize: 16, fontWeight: '600' }}>{al.name}</Text>
                <Text style={{ color: c.muted, fontSize: 13, marginTop: 3 }}>
                  {[albumKind(al, ru), al.year, al.trackCount ? tracksWord(al.trackCount, ru) : ''].filter(Boolean).join(' • ')}
                </Text>
              </View>
            </TouchableOpacity>
          ))}
        </ScrollView>
      ) : (
        <Animated.ScrollView
          key={stack.length}
          ref={page}
          scrollEnabled={!locked}
          keyboardShouldPersistTaps="handled"
          scrollEventThrottle={16}
          onScroll={Animated.event([{ nativeEvent: { contentOffset: { y: scrollY } } }], {
            useNativeDriver: true,
            listener: (e: NativeSyntheticEvent<NativeScrollEvent>) => {
              const { contentOffset, contentSize, layoutMeasurement } = e.nativeEvent
              if (!locked) offset.current = contentOffset.y
              bottom.current = Math.max(0, contentSize.height - layoutMeasurement.height)
              if (contentOffset.y + layoutMeasurement.height > contentSize.height - 1500) setLimit((n) => (n < allTracks.length ? n + PAGE : n))
            }
          })}
          contentContainerStyle={{ paddingBottom: list.bar ? 90 : 32 }}
        >
          {active.kind === 'artist' ? (
            <ArtistPage
              key={active.name}
              name={artistData?.name || active.name}
              profile={artistData}
              top={artistTop}
              loading={loading}
              heroCover={heroCover}
              liked={likedByArtist}
              onOpenAlbum={pushAlbum}
              onOpenArtist={pushArtist}
              onOpenDiscography={() => setDiscOpen(true)}
              onOpenLiked={() =>
                pushCollection({
                  kind: 'collection',
                  collectionType: 'custom',
                  id: `liked-by-${active.name}`,
                  title: tx('Тебе понравилось', 'Liked by you'),
                  subtitle: artistData?.name || active.name,
                  tracks: likedByArtist,
                  cover: heroCover
                })
              }
            />
          ) : active.kind === 'mood' ? (
            <MoodPage
              id={active.id}
              topPad={topPad}
              onOpen={(p, accent) => pushCollection({ kind: 'collection', collectionType: 'custom', id: `yt-${p.id}`, title: p.name, subtitle: 'YouTube Music', cover: p.cover, accent, youtubeId: p.id })}
            />
          ) : (
            <>
              <LinearGradient colors={[tint, c.bg]} style={{ paddingTop: topPad + 8, paddingHorizontal: 16 }}>
                <View style={styles.artShadow}>{artwork}</View>
                {editing && col ? (
                  <TextInput
                    value={name}
                    onChangeText={setName}
                    onEndEditing={() => useLibrary.getState().renamePlaylist(col.id, name)}
                    returnKeyType="done"
                    accessibilityLabel={tx('Название плейлиста', 'Playlist name')}
                    style={[styles.title, { color: c.fg, lineHeight: undefined, paddingVertical: 6, borderBottomWidth: 2, borderBottomColor: c.accent }]}
                  />
                ) : (
                  <Text style={[styles.title, { color: c.fg }]}>{active.kind === 'album' ? albumData?.name || active.title : plName || active.title}</Text>
                )}
                {editing && col && (
                  <View style={{ marginTop: 12, gap: 8 }}>
                    <TextInput
                      value={folder}
                      onChangeText={(v) => setFolder(v.slice(0, 60))}
                      onEndEditing={() => saveFolder()}
                      returnKeyType="done"
                      placeholder={tx('Папка (пусто, если без папки)', 'Folder (empty for none)')}
                      placeholderTextColor={c.muted}
                      accessibilityLabel={tx('Папка', 'Folder')}
                      style={{ color: c.fg, fontSize: 15, paddingVertical: 6, borderBottomWidth: 1, borderBottomColor: c.border }}
                    />
                    {folderNames.length > 0 && (
                      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                        {folderNames.map((f) => (
                          <TouchableOpacity
                            key={f}
                            onPress={() => {
                              setFolder(f)
                              saveFolder(f)
                            }}
                            style={[styles.pill, { backgroundColor: f === folder.trim() ? c.accent : c.surface2 }]}
                          >
                            <Text style={{ color: f === folder.trim() ? c.onAccent : c.fg, fontWeight: '600' }}>{f}</Text>
                          </TouchableOpacity>
                        ))}
                      </View>
                    )}
                  </View>
                )}
                {active.kind === 'album' ? (
                  <TouchableOpacity hitSlop={8} onPress={() => pushArtist(albumData?.artist || active.artist || '')}>
                    <Text style={{ color: c.fg, fontSize: 15, fontWeight: '600', marginTop: 6 }}>{albumData?.artist || active.artist || ''}</Text>
                  </TouchableOpacity>
                ) : col?.friendId ? (
                  <Text style={{ color: c.muted, fontSize: 14, lineHeight: 20, marginTop: 6 }}>{friendNote(taste, col.subtitle ?? '', ru)}</Text>
                ) : colSubtitle ? (
                  <Text numberOfLines={2} style={{ color: c.muted, fontSize: 14, marginTop: 6 }}>{colSubtitle}</Text>
                ) : null}
              </LinearGradient>
              <View style={styles.actions}>
                <Text style={{ color: c.muted, fontSize: 13, flex: 1 }}>
                  {[active.kind === 'album' && (tx('Альбом', 'Album')), active.kind === 'album' && albumData?.year, shownTracks.length > 0 && tracksWord(shownTracks.length, ru)]
                    .filter(Boolean)
                    .join(' • ')}
                </Text>
                {col?.collectionType === 'playlist' && (
                  <TouchableOpacity
                    accessibilityLabel={editing ? (tx('Готово', 'Done')) : tx('Изменить название и папку', 'Edit name and folder')}
                    onPress={() => {
                      if (editing) {
                        useLibrary.getState().renamePlaylist(col.id, name)
                        saveFolder()
                      } else {
                        setName(plName || active.title || '')
                        setFolder(pl?.folder ?? '')
                      }
                      setEditing(!editing)
                    }}
                    style={editing ? [styles.pill, { backgroundColor: c.accent }] : styles.icon}
                  >
                    {editing ? <Text style={{ color: c.onAccent, fontWeight: '800' }}>{tx('Готово', 'Done')}</Text> : <Pencil size={20} color={c.muted} />}
                  </TouchableOpacity>
                )}
                {col?.collectionType === 'custom' && isSharedId(col.id) && shownTracks.length > 0 && (
                  <TouchableOpacity
                    accessibilityLabel={tx('Сохранить себе', 'Save to my library')}
                    onPress={() => {
                      saveSharedCopy(active.title || 'Playlist', shownTracks, col.cover)
                      showSnack(tx('Плейлист сохранён в медиатеку', 'Playlist saved to your library'))
                    }}
                    style={[styles.pill, { backgroundColor: c.accent, flexDirection: 'row', gap: 6 }]}
                  >
                    <ListPlus size={16} color={c.onAccent} />
                    <Text style={{ color: c.onAccent, fontWeight: '800' }}>{tx('Сохранить себе', 'Save to my library')}</Text>
                  </TouchableOpacity>
                )}
                {col?.collectionType === 'playlist' && !editing && signedInSocial && (
                  <TouchableOpacity accessibilityLabel={tx('Поделиться ссылкой', 'Share a link')} onPress={() => void sharePlaylistLink(col.id)} style={styles.icon}>
                    <Link2 size={20} color={c.muted} />
                  </TouchableOpacity>
                )}
                {col?.collectionType === 'playlist' && !editing && (
                  <TouchableOpacity accessibilityLabel={tx('Удалить плейлист', 'Delete playlist')} onPress={deletePlaylist} style={styles.icon}>
                    <Trash2 size={21} color={c.muted} />
                  </TouchableOpacity>
                )}
                {shownTracks.length > 0 && !editing && (() => {
                  const downloadedInCol = shownTracks.filter((tr) => Boolean(offlineEntries[tr.id])).length
                  const activeInCol = shownTracks.some((tr) =>
                    offlineQueue.some((j) => j.id === tr.id && (j.status === 'queued' || j.status === 'downloading'))
                  )
                  const allDownloaded = downloadedInCol === shownTracks.length
                  return (
                    <TouchableOpacity
                      accessibilityLabel={tx('Скачать офлайн', 'Download offline')}
                      onPress={() => {
                        if (allDownloaded) {
                          appAlert(
                            tx('Удалить из скачанного?', 'Remove from downloads?'),
                            tx('Удалить скачанные файлы этого списка с устройства?', 'Remove downloaded files for this list from this device?'),
                            [
                              { text: tx('Отмена', 'Cancel'), style: 'cancel' },
                              {
                                text: tx('Удалить', 'Remove'),
                                style: 'destructive',
                                onPress: () => {
                                  void useOffline.getState().removeTracks(shownTracks.map((tr) => tr.id))
                                  showSnack(tx('Удалено из скачанного', 'Removed from downloads'))
                                }
                              }
                            ]
                          )
                        } else {
                          void useOffline.getState().downloadTracks(shownTracks.filter((tr) => !offlineEntries[tr.id]))
                        }
                      }}
                      style={styles.icon}
                    >
                      {activeInCol ? (
                        <ActivityIndicator size="small" color={c.accent} />
                      ) : (
                        <ArrowDownCircle size={22} color={allDownloaded ? c.accent : c.muted} />
                      )}
                    </TouchableOpacity>
                  )
                })()}
                <TouchableOpacity accessibilityLabel={tx('Перемешать', 'Shuffle')} disabled={!shownTracks.length} onPress={() => playTracks(shownTracks, 0, true)} style={styles.icon}>
                  <Shuffle size={24} color={c.fg} />
                </TouchableOpacity>
                <TouchableOpacity
                  accessibilityLabel={live ? (tx('Пауза', 'Pause')) : tx('Слушать', 'Play')}
                  disabled={!shownTracks.length}
                  onPress={() => (live ? void usePlayer.getState().toggle() : playTracks(shownTracks))}
                  style={[styles.play, { backgroundColor: c.accent, opacity: shownTracks.length ? 1 : 0.4 }]}
                >
                  {live ? <Pause size={24} color={c.onAccent} fill={c.onAccent} /> : <Play size={24} color={c.onAccent} fill={c.onAccent} style={{ marginLeft: 3 }} />}
                </TouchableOpacity>
              </View>

              {col && !editing && !loading && allTracks.length > 0 && list.tools}

              {loading ? (
                <ActivityIndicator color={c.accent} size="large" style={{ marginVertical: 40 }} />
              ) : editing && col ? (
                <PlaylistEditor id={col.id} tracks={allTracks.slice(0, limit)} scroll={scroll} />
              ) : allTracks.length > 0 && shownTracks.length === 0 ? (
                <Text style={{ color: c.muted, fontSize: 14, paddingHorizontal: 16, marginTop: 16 }}>{tx('Ничего не нашлось.', 'Nothing found.')}</Text>
              ) : shownTracks.length === 0 ? (
                <Text style={{ color: c.muted, fontSize: 14, paddingHorizontal: 16, marginTop: 16 }}>
                  {col?.friendId ? '' : col?.collectionType === 'liked'
                    ? tx('Нажми на сердечко у трека, и он появится здесь.', 'Tap the heart on a track and it will appear here.')
                    : tx('Здесь пока нет треков.', 'No tracks here yet.')}
                </Text>
              ) : (
                <View style={{ paddingHorizontal: 16 }}>
                  {shownTracks.slice(0, limit).map((tr, i) => {
                    const on = current?.id === tr.id
                    if (active.kind !== 'album')
                      return (
                        <TrackRow
                          key={`${tr.id}-${i}`}
                          track={tr}
                          active={on}
                          onPress={() => (list.picked ? list.pick(tr.id) : playTracks(shownTracks, i))}
                          onLongPress={() => list.pick(tr.id)}
                          selected={list.picked ? list.picked.has(tr.id) : undefined}
                          onMore={() => usePlayer.getState().setActionTrack(tr)}
                        />
                      )
                    return (
                      <TouchableOpacity
                        key={`${tr.id}-${i}`}
                        activeOpacity={0.7}
                        onPress={() => playTracks(shownTracks, i)}
                        onLongPress={() => usePlayer.getState().setActionTrack(tr)}
                        style={styles.albumRow}
                      >
                        <Text style={{ width: 22, color: on ? c.accent : c.muted, fontSize: 14, fontVariant: ['tabular-nums'] }}>{i + 1}</Text>
                        <View style={{ flex: 1 }}>
                          <Text numberOfLines={1} style={{ color: on ? c.accent : c.fg, fontSize: 15, fontWeight: '600' }}>{tr.title}</Text>
                          <Text numberOfLines={1} style={{ color: c.muted, fontSize: 13, marginTop: 2 }}>{tr.artist}</Text>
                        </View>
                        <Text style={{ color: c.muted, fontSize: 13, fontVariant: ['tabular-nums'] }}>{fmtDuration(tr.duration)}</Text>
                        <TouchableOpacity accessibilityLabel={tx('Действия', 'More')} hitSlop={12} onPress={() => usePlayer.getState().setActionTrack(tr)} style={{ padding: 4 }}>
                          <MoreHorizontal size={20} color={c.muted} />
                        </TouchableOpacity>
                      </TouchableOpacity>
                    )
                  })}
                </View>
              )}
            </>
          )}
        </Animated.ScrollView>
      )}

      {list.bar}

      {/* The bar with the name fades in once the big title has scrolled away. */}
      <View pointerEvents="box-none" style={[styles.bar, { height: topPad, paddingTop: insets.top }]}>
        <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: c.bg, opacity: barOpacity }]} />
        <TouchableOpacity accessibilityLabel={tx('Назад', 'Back')} hitSlop={10} onPress={handleBack} style={[styles.back, isArtist && { backgroundColor: 'rgba(0,0,0,0.45)' }]}>
          <ArrowLeft size={21} color={isArtist ? '#fff' : c.fg} />
        </TouchableOpacity>
        <Animated.Text numberOfLines={1} style={[styles.barTitle, { color: c.fg, opacity: barOpacity }]}>{topBarTitle}</Animated.Text>
        <View style={{ width: 34 }} />
      </View>
    </Animated.View>
  )
}

const PAGE = 60
const ART = Math.min(224, SCREEN_W - 120)

const styles = StyleSheet.create({
  root: { ...StyleSheet.absoluteFillObject, zIndex: 5 },
  bar: { position: 'absolute', left: 0, right: 0, top: 0, flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 12 },
  back: { width: 34, height: 34, borderRadius: 17, alignItems: 'center', justifyContent: 'center' },
  barTitle: { flex: 1, textAlign: 'center', fontSize: 16, fontWeight: '700' },
  art: { width: ART, height: ART, borderRadius: 8 },
  artShadow: { alignSelf: 'center', shadowColor: '#000', shadowOpacity: 0.45, shadowRadius: 20, shadowOffset: { width: 0, height: 10 } },
  title: { fontSize: 27, lineHeight: 33, fontWeight: '800', letterSpacing: -0.5, marginTop: 20 },
  actions: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingBottom: 12, paddingTop: 4 },
  icon: { width: 40, height: 44, alignItems: 'center', justifyContent: 'center' },
  play: { width: 56, height: 56, borderRadius: 28, alignItems: 'center', justifyContent: 'center' },
  pill: { height: 34, paddingHorizontal: 16, borderRadius: 17, justifyContent: 'center' },
  releaseRow: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  albumRow: { flexDirection: 'row', alignItems: 'center', gap: 10, height: 60 }
})
