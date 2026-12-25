import { Clock, Disc3, Heart, ListMusic, Play, Search, User, X } from 'lucide-react-native'
import React, { useMemo, useState } from 'react'
import {
  ActivityIndicator,
  Image,
  Modal,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View
} from 'react-native'
import { DrawerAvatarButton } from '../components/DrawerAvatarButton'
import { TrackRow } from '../components/TrackRow'
import { BadgeList, FramedAvatar } from '../components/UserBadges'
import { getArtistProfile, getOnlineAlbum, searchAlbums, searchArtists } from '../lib/catalog'
import { mobileSocial } from '../lib/social'
import { searchSoundCloud } from '../lib/soundcloud'
import { searchYouTubeMusic } from '../lib/ytmusic'
import { useLibrary } from '../store/library'
import { useCurrentTrack, usePlayer } from '../store/player'
import { useSocial } from '../store/social'
import { useColors, useTheme } from '../store/theme'
import type { AlbumSummary, ArtistSummary, SocialProfile, SourceFilter, Track } from '../types'

type Category = 'all' | 'tracks' | 'artists' | 'albums' | 'playlists' | 'profiles'

function scoreText(text: string, qNorm: string, boost = 0): number {
  const s = text.toLowerCase().trim()
  if (!s || !qNorm) return boost
  if (s === qNorm) return 100 + boost
  if (s.startsWith(qNorm)) return 80 + boost
  if (s.includes(qNorm)) return 60 + boost
  return boost
}

export function SearchScreen({ onOpenDrawer }: { onOpenDrawer?: () => void } = {}): JSX.Element {
  const c = useColors()
  const ru = useTheme((s) => s.lang) === 'ru'
  const current = useCurrentTrack()
  const socialSignedIn = useSocial((s) => Boolean(s.status?.signedIn))
  const recentSearches = useLibrary((s) => s.recentSearches)
  const playlists = useLibrary((s) => s.playlists)
  const likedIds = useLibrary((s) => s.likedIds)

  const [query, setQuery] = useState('')
  const [filter, setFilter] = useState<SourceFilter>('all')
  const [category, setCategory] = useState<Category>('all')
  const [tracks, setTracks] = useState<Track[]>([])
  const [artists, setArtists] = useState<ArtistSummary[]>([])
  const [albums, setAlbums] = useState<AlbumSummary[]>([])
  const [profiles, setProfiles] = useState<SocialProfile[]>([])
  const [loading, setLoading] = useState(false)
  const [searched, setSearched] = useState(false)

  // Detail modal for Artist or Album
  const [detailTitle, setDetailTitle] = useState('')
  const [detailCover, setDetailCover] = useState<string | undefined>()
  const [detailTracks, setDetailTracks] = useState<Track[] | null>(null)
  const [detailLoading, setDetailLoading] = useState(false)

  const runSearch = async (overrideQ?: string, overrideFilter?: SourceFilter): Promise<void> => {
    const q = (overrideQ ?? query).trim()
    if (!q) return
    if (overrideQ !== undefined) setQuery(q)
    const active = overrideFilter ?? filter
    useLibrary.getState().addRecentSearch(q)
    setLoading(true)
    setSearched(true)
    try {
      const [yt, sc, ars, als, profs] = await Promise.all([
        active === 'all' || active === 'youtube' ? searchYouTubeMusic(q, 18).catch(() => []) : Promise.resolve([]),
        active === 'all' || active === 'soundcloud' ? searchSoundCloud(q, 18).catch(() => []) : Promise.resolve([]),
        searchArtists(q, 10).catch(() => []),
        searchAlbums(q, 10).catch(() => []),
        socialSignedIn ? mobileSocial.searchUsers(q.replace(/^@/, '')).catch(() => []) : Promise.resolve([])
      ])
      const merged: Track[] = []
      const maxLen = Math.max(yt.length, sc.length)
      for (let i = 0; i < maxLen; i++) {
        if (yt[i]) merged.push(yt[i])
        if (sc[i]) merged.push(sc[i])
      }
      useLibrary.getState().rememberTracks(merged)
      setTracks(merged)
      setArtists(ars)
      setAlbums(als)
      setProfiles(profs)
    } finally {
      setLoading(false)
    }
  }

  const qNorm = query.trim().toLowerCase()
  const matchedPlaylists = useMemo(
    () => (qNorm ? playlists.filter((p) => p.name.toLowerCase().includes(qNorm)) : []),
    [playlists, qNorm]
  )

  const openArtist = async (a: ArtistSummary): Promise<void> => {
    setDetailTitle(a.name)
    setDetailCover(a.cover)
    setDetailTracks([])
    setDetailLoading(true)
    try {
      const prof = await getArtistProfile(a.name)
      useLibrary.getState().rememberTracks(prof.topTracks)
      setDetailTracks(prof.topTracks)
      if (prof.cover) setDetailCover(prof.cover)
    } finally {
      setDetailLoading(false)
    }
  }

  const openAlbum = async (al: AlbumSummary): Promise<void> => {
    setDetailTitle(al.name)
    setDetailCover(al.cover)
    setDetailTracks([])
    setDetailLoading(true)
    try {
      const full = await getOnlineAlbum(al.id)
      useLibrary.getState().rememberTracks(full.tracks)
      setDetailTracks(full.tracks)
      if (full.cover) setDetailCover(full.cover)
    } finally {
      setDetailLoading(false)
    }
  }

  const heroTrack = tracks[0] ?? null
  const heroArtist = useMemo(() => {
    const exact = artists.find((a) => scoreText(a.name, qNorm) >= 80)
    return exact ?? null
  }, [artists, qNorm])

  const mixedItems = useMemo(() => {
    type Item =
      | { kind: 'track'; score: number; key: string; tr: Track; idx: number }
      | { kind: 'artist'; score: number; key: string; a: ArtistSummary }
      | { kind: 'album'; score: number; key: string; al: AlbumSummary }
      | { kind: 'profile'; score: number; key: string; pr: SocialProfile }
    const out: Item[] = []
    artists.slice(0, 3).forEach((a, i) => {
      if (heroArtist?.id === a.id) return
      out.push({ kind: 'artist', score: scoreText(a.name, qNorm, 12 - i * 3), key: `a:${a.id}`, a })
    })
    tracks.slice(0, 8).forEach((tr, i) => {
      if (!heroArtist && heroTrack?.id === tr.id) return
      out.push({ kind: 'track', score: scoreText(tr.title, qNorm, 10 - i * 2), key: `t:${tr.id}:${i}`, tr, idx: i })
    })
    albums.slice(0, 3).forEach((al, i) => {
      out.push({ kind: 'album', score: scoreText(`${al.name} ${al.artist}`, qNorm, 4 - i), key: `al:${al.id}`, al })
    })
    profiles.slice(0, 2).forEach((pr) => {
      out.push({ kind: 'profile', score: scoreText(pr.username, qNorm.replace(/^@/, ''), 2), key: `pr:${pr.id}`, pr })
    })
    return out.sort((x, y) => y.score - x.score).slice(0, 14)
  }, [artists, tracks, albums, profiles, heroArtist, heroTrack, qNorm])

  return (
    <View style={styles.root}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 12 }}>
        {onOpenDrawer && <DrawerAvatarButton onPress={onOpenDrawer} />}
        <Text style={[styles.heading, { color: c.fg, marginBottom: 0 }]}>{ru ? 'Поиск' : 'Search'}</Text>
      </View>
      <View style={[styles.searchBox, { backgroundColor: c.surface2, borderColor: c.border }]}>
        <Search size={18} color={c.muted} />
        <TextInput
          value={query}
          onChangeText={(txt) => {
            setQuery(txt)
            if (!txt.trim()) {
              setSearched(false)
              setCategory('all')
            }
          }}
          onSubmitEditing={() => void runSearch()}
          returnKeyType="search"
          placeholder={ru ? 'Трек, артист, альбом, @профиль…' : 'Track, artist, album, @profile…'}
          placeholderTextColor={c.muted}
          style={[styles.input, { color: c.fg }]}
        />
        {query.length > 0 && (
          <TouchableOpacity
            onPress={() => {
              setQuery('')
              setTracks([])
              setArtists([])
              setAlbums([])
              setProfiles([])
              setSearched(false)
              setCategory('all')
            }}
          >
            <X size={18} color={c.muted} />
          </TouchableOpacity>
        )}
      </View>

      {/* Spotify-style category pills */}
      {searched && (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ maxHeight: 40, marginTop: 10 }} contentContainerStyle={{ gap: 6, alignItems: 'center' }}>
          {([
            ['all', ru ? 'Все' : 'All'],
            ['tracks', ru ? 'Треки' : 'Tracks'],
            ['artists', ru ? 'Исполнители' : 'Artists'],
            ['albums', ru ? 'Альбомы' : 'Albums'],
            ['playlists', ru ? 'Плейлисты' : 'Playlists'],
            ['profiles', ru ? 'Профили' : 'Profiles']
          ] as [Category, string][]).map(([id, label]) => (
            <TouchableOpacity
              key={id}
              onPress={() => setCategory(id)}
              style={[
                styles.catPill,
                { backgroundColor: category === id ? c.fg : c.surface2 }
              ]}
            >
              <Text style={{ color: category === id ? c.bg : c.fg, fontSize: 12, fontWeight: '800' }}>{label}</Text>
            </TouchableOpacity>
          ))}
        </ScrollView>
      )}

      {/* Source filter */}
      <View style={styles.pills}>
        {([
          ['all', ru ? 'Все' : 'All'],
          ['youtube', 'YT Music'],
          ['soundcloud', 'SoundCloud']
        ] as [SourceFilter, string][]).map(([id, label]) => (
          <TouchableOpacity
            key={id}
            onPress={() => {
              setFilter(id)
              if (query.trim()) void runSearch(query, id)
            }}
            style={[styles.pill, { backgroundColor: filter === id ? c.accent : c.surface2 }]}
          >
            <Text style={{ color: filter === id ? '#0b0b0b' : c.fg, fontSize: 11, fontWeight: '800' }}>{label}</Text>
          </TouchableOpacity>
        ))}
      </View>

      {!searched ? (
        <ScrollView contentContainerStyle={{ paddingBottom: 24 }}>
          {recentSearches.length > 0 && (
            <View>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                  <Clock size={14} color={c.muted} />
                  <Text style={{ color: c.fg, fontSize: 14, fontWeight: '800' }}>
                    {ru ? 'Недавние запросы' : 'Recent searches'}
                  </Text>
                </View>
                <TouchableOpacity onPress={() => useLibrary.getState().clearRecentSearches()}>
                  <Text style={{ color: c.muted, fontSize: 12, fontWeight: '700' }}>{ru ? 'Очистить' : 'Clear'}</Text>
                </TouchableOpacity>
              </View>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                {recentSearches.map((item) => (
                  <View key={item} style={[styles.recentChip, { backgroundColor: c.surface2 }]}>
                    <TouchableOpacity onPress={() => void runSearch(item)}>
                      <Text style={{ color: c.fg, fontSize: 13, fontWeight: '600' }}>{item}</Text>
                    </TouchableOpacity>
                    <TouchableOpacity onPress={() => useLibrary.getState().removeRecentSearch(item)}>
                      <X size={13} color={c.muted} />
                    </TouchableOpacity>
                  </View>
                ))}
              </View>
            </View>
          )}
        </ScrollView>
      ) : loading ? (
        <ActivityIndicator color={c.accent} style={{ marginTop: 32 }} />
      ) : (
        <ScrollView contentContainerStyle={{ paddingBottom: 28, gap: 6 }}>
          {category === 'all' && (
            <>
              {/* Hero Card */}
              {heroArtist ? (
                <TouchableOpacity
                  onPress={() => void openArtist(heroArtist)}
                  style={[styles.heroCard, { backgroundColor: c.surface, borderColor: c.border }]}
                >
                  {heroArtist.cover ? (
                    <Image source={{ uri: heroArtist.cover }} style={styles.heroRound} />
                  ) : (
                    <View style={[styles.heroRound, { backgroundColor: c.surface2, alignItems: 'center', justifyContent: 'center' }]}>
                      <User size={26} color={c.muted} />
                    </View>
                  )}
                  <View style={{ flex: 1 }}>
                    <Text numberOfLines={1} style={{ color: c.fg, fontSize: 18, fontWeight: '900' }}>{heroArtist.name}</Text>
                    <Text style={{ color: c.muted, fontSize: 12 }}>{ru ? 'Исполнитель' : 'Artist'}</Text>
                  </View>
                  <View style={[styles.playCircle, { backgroundColor: c.accent }]}>
                    <Play size={18} color="#0b0b0b" fill="#0b0b0b" />
                  </View>
                </TouchableOpacity>
              ) : heroTrack ? (
                <TouchableOpacity
                  onPress={() => void usePlayer.getState().playQueue(tracks, 0)}
                  style={[styles.heroCard, { backgroundColor: c.surface, borderColor: c.border }]}
                >
                  {heroTrack.cover ? (
                    <Image source={{ uri: heroTrack.cover }} style={styles.heroSquare} />
                  ) : (
                    <View style={[styles.heroSquare, { backgroundColor: c.surface2 }]} />
                  )}
                  <View style={{ flex: 1 }}>
                    <Text numberOfLines={1} style={{ color: c.fg, fontSize: 17, fontWeight: '900' }}>{heroTrack.title}</Text>
                    <Text numberOfLines={1} style={{ color: c.muted, fontSize: 12 }}>
                      {ru ? 'Трек' : 'Track'} • {heroTrack.artist}
                    </Text>
                  </View>
                  <TouchableOpacity onPress={() => useLibrary.getState().toggleLike(heroTrack)} style={{ padding: 6 }}>
                    <Heart size={20} color={likedIds.includes(heroTrack.id) ? c.accent : c.muted} fill={likedIds.includes(heroTrack.id) ? c.accent : 'none'} />
                  </TouchableOpacity>
                  <View style={[styles.playCircle, { backgroundColor: c.accent }]}>
                    <Play size={18} color="#0b0b0b" fill="#0b0b0b" />
                  </View>
                </TouchableOpacity>
              ) : null}

              {/* Unified mixed rows */}
              {mixedItems.map((it) => {
                if (it.kind === 'track') {
                  return (
                    <TrackRow
                      key={it.key}
                      track={it.tr}
                      active={current?.id === it.tr.id}
                      onPress={() => void usePlayer.getState().playQueue(tracks, it.idx)}
                      onMore={() => usePlayer.getState().setActionTrack(it.tr)}
                    />
                  )
                }
                if (it.kind === 'artist') {
                  return (
                    <TouchableOpacity key={it.key} onPress={() => void openArtist(it.a)} style={styles.mixedRow}>
                      {it.a.cover ? (
                        <Image source={{ uri: it.a.cover }} style={styles.round46} />
                      ) : (
                        <View style={[styles.round46, { backgroundColor: c.surface2, alignItems: 'center', justifyContent: 'center' }]}>
                          <User size={20} color={c.muted} />
                        </View>
                      )}
                      <View style={{ flex: 1 }}>
                        <Text numberOfLines={1} style={{ color: c.fg, fontSize: 14, fontWeight: '700' }}>{it.a.name}</Text>
                        <Text style={{ color: c.muted, fontSize: 11 }}>{ru ? 'Исполнитель' : 'Artist'}</Text>
                      </View>
                      <View style={[styles.typeTag, { backgroundColor: c.surface2 }]}>
                        <Text style={{ color: c.muted, fontSize: 10, fontWeight: '700' }}>{ru ? 'Артист' : 'Artist'}</Text>
                      </View>
                    </TouchableOpacity>
                  )
                }
                if (it.kind === 'album') {
                  return (
                    <TouchableOpacity key={it.key} onPress={() => void openAlbum(it.al)} style={styles.mixedRow}>
                      {it.al.cover ? (
                        <Image source={{ uri: it.al.cover }} style={styles.sq46} />
                      ) : (
                        <View style={[styles.sq46, { backgroundColor: c.surface2, alignItems: 'center', justifyContent: 'center' }]}>
                          <Disc3 size={20} color={c.muted} />
                        </View>
                      )}
                      <View style={{ flex: 1 }}>
                        <Text numberOfLines={1} style={{ color: c.fg, fontSize: 14, fontWeight: '700' }}>{it.al.name}</Text>
                        <Text numberOfLines={1} style={{ color: c.muted, fontSize: 11 }}>
                          {it.al.artist}{it.al.year ? ` • ${it.al.year}` : ''}
                        </Text>
                      </View>
                      <View style={[styles.typeTag, { backgroundColor: c.surface2 }]}>
                        <Text style={{ color: c.muted, fontSize: 10, fontWeight: '700' }}>{ru ? 'Альбом' : 'Album'}</Text>
                      </View>
                    </TouchableOpacity>
                  )
                }
                return (
                  <TouchableOpacity
                    key={it.key}
                    onPress={() => useSocial.getState().requestNavSocial(it.pr.id, 'profile')}
                    style={styles.mixedRow}
                  >
                    <FramedAvatar src={it.pr.avatarData} name={it.pr.displayName} size={44} badges={it.pr.badges} ringColor={it.pr.profileAccent} />
                    <View style={{ flex: 1 }}>
                      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
                        <Text numberOfLines={1} style={{ color: c.fg, fontSize: 14, fontWeight: '700' }}>{it.pr.displayName}</Text>
                        <BadgeList badges={it.pr.badges} size="xs" ru={ru} />
                      </View>
                      <Text style={{ color: c.muted, fontSize: 11 }}>@{it.pr.username}</Text>
                    </View>
                    <View style={[styles.typeTag, { backgroundColor: c.surface2 }]}>
                      <Text style={{ color: c.muted, fontSize: 10, fontWeight: '700' }}>{ru ? 'Профиль' : 'Profile'}</Text>
                    </View>
                  </TouchableOpacity>
                )
              })}
            </>
          )}

          {category === 'tracks' &&
            tracks.map((tr, i) => (
              <TrackRow
                key={`${tr.id}-${i}`}
                track={tr}
                active={current?.id === tr.id}
                onPress={() => void usePlayer.getState().playQueue(tracks, i)}
                onMore={() => usePlayer.getState().setActionTrack(tr)}
              />
            ))}

          {category === 'artists' &&
            artists.map((a) => (
              <TouchableOpacity key={a.id} onPress={() => void openArtist(a)} style={styles.mixedRow}>
                {a.cover ? (
                  <Image source={{ uri: a.cover }} style={styles.round46} />
                ) : (
                  <View style={[styles.round46, { backgroundColor: c.surface2, alignItems: 'center', justifyContent: 'center' }]}>
                    <User size={20} color={c.muted} />
                  </View>
                )}
                <View style={{ flex: 1 }}>
                  <Text style={{ color: c.fg, fontSize: 15, fontWeight: '700' }}>{a.name}</Text>
                  <Text style={{ color: c.muted, fontSize: 11 }}>{ru ? 'Исполнитель' : 'Artist'}</Text>
                </View>
              </TouchableOpacity>
            ))}

          {category === 'albums' &&
            albums.map((al) => (
              <TouchableOpacity key={al.id} onPress={() => void openAlbum(al)} style={styles.mixedRow}>
                {al.cover ? (
                  <Image source={{ uri: al.cover }} style={styles.sq46} />
                ) : (
                  <View style={[styles.sq46, { backgroundColor: c.surface2, alignItems: 'center', justifyContent: 'center' }]}>
                    <Disc3 size={20} color={c.muted} />
                  </View>
                )}
                <View style={{ flex: 1 }}>
                  <Text numberOfLines={1} style={{ color: c.fg, fontSize: 14, fontWeight: '700' }}>{al.name}</Text>
                  <Text numberOfLines={1} style={{ color: c.muted, fontSize: 11 }}>
                    {al.artist}{al.year ? ` • ${al.year}` : ''}
                  </Text>
                </View>
              </TouchableOpacity>
            ))}

          {category === 'playlists' &&
            matchedPlaylists.map((pl) => (
              <View key={pl.id} style={styles.mixedRow}>
                <View style={[styles.sq46, { backgroundColor: c.surface2, alignItems: 'center', justifyContent: 'center' }]}>
                  <ListMusic size={20} color={c.accent} />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={{ color: c.fg, fontSize: 14, fontWeight: '700' }}>{pl.name}</Text>
                  <Text style={{ color: c.muted, fontSize: 11 }}>{pl.trackIds.length} {ru ? 'тр.' : 'tracks'}</Text>
                </View>
              </View>
            ))}

          {category === 'profiles' &&
            profiles.map((pr) => (
              <TouchableOpacity
                key={pr.id}
                onPress={() => useSocial.getState().requestNavSocial(pr.id, 'profile')}
                style={styles.mixedRow}
              >
                <FramedAvatar src={pr.avatarData} name={pr.displayName} size={46} badges={pr.badges} ringColor={pr.profileAccent} />
                <View style={{ flex: 1 }}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
                    <Text style={{ color: c.fg, fontSize: 14, fontWeight: '700' }}>{pr.displayName}</Text>
                    <BadgeList badges={pr.badges} size="xs" ru={ru} />
                  </View>
                  <Text style={{ color: c.muted, fontSize: 12 }}>@{pr.username}</Text>
                </View>
              </TouchableOpacity>
            ))}
        </ScrollView>
      )}

      {/* Artist / Album Detail Modal */}
      <Modal visible={detailTracks !== null} transparent animationType="slide" onRequestClose={() => setDetailTracks(null)}>
        <View style={styles.modalBackdrop}>
          <View style={[styles.modalSheet, { backgroundColor: c.bg, borderColor: c.border }]}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 12 }}>
              {detailCover ? <Image source={{ uri: detailCover }} style={styles.sq46} /> : null}
              <Text numberOfLines={1} style={{ flex: 1, color: c.fg, fontSize: 18, fontWeight: '900' }}>{detailTitle}</Text>
              <TouchableOpacity onPress={() => setDetailTracks(null)}>
                <X size={22} color={c.muted} />
              </TouchableOpacity>
            </View>
            {detailLoading ? (
              <ActivityIndicator color={c.accent} style={{ marginVertical: 28 }} />
            ) : (
              <ScrollView style={{ maxHeight: 420 }}>
                {(detailTracks ?? []).map((tr, i) => (
                  <TrackRow
                    key={`${tr.id}-${i}`}
                    track={tr}
                    active={current?.id === tr.id}
                    onPress={() => {
                      void usePlayer.getState().playQueue(detailTracks ?? [], i)
                      setDetailTracks(null)
                    }}
                    onMore={() => usePlayer.getState().setActionTrack(tr)}
                  />
                ))}
              </ScrollView>
            )}
          </View>
        </View>
      </Modal>
    </View>
  )
}

const styles = StyleSheet.create({
  root: { flex: 1, paddingHorizontal: 14, paddingTop: 14 },
  heading: { fontSize: 28, fontWeight: '900', marginBottom: 10 },
  searchBox: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 16,
    borderWidth: 1,
    paddingHorizontal: 12,
    height: 46,
    gap: 10
  },
  input: { flex: 1, fontSize: 15 },
  catPill: { paddingHorizontal: 13, paddingVertical: 6, borderRadius: 99 },
  pills: { flexDirection: 'row', gap: 8, marginVertical: 10 },
  pill: { paddingHorizontal: 12, paddingVertical: 5, borderRadius: 99 },
  recentChip: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 12, paddingVertical: 7, borderRadius: 99 },
  heroCard: { flexDirection: 'row', alignItems: 'center', gap: 12, borderRadius: 18, borderWidth: 1, padding: 12, marginBottom: 6 },
  heroRound: { width: 58, height: 58, borderRadius: 29 },
  heroSquare: { width: 58, height: 58, borderRadius: 12 },
  playCircle: { width: 42, height: 42, borderRadius: 21, alignItems: 'center', justifyContent: 'center' },
  mixedRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 7, paddingHorizontal: 6, borderRadius: 12 },
  round46: { width: 46, height: 46, borderRadius: 23 },
  sq46: { width: 46, height: 46, borderRadius: 10 },
  typeTag: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: 8 },
  modalBackdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.72)', justifyContent: 'flex-end' },
  modalSheet: { borderTopLeftRadius: 24, borderTopRightRadius: 24, borderWidth: 1, borderBottomWidth: 0, padding: 16 }
})
