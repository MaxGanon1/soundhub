import { LinearGradient } from 'expo-linear-gradient'
import {
  ArrowLeft,
  ChevronRight,
  Disc3,
  Flame,
  Heart,
  MoreHorizontal,
  Music2,
  Play,
  Radio,
  Shuffle,
  User
} from 'lucide-react-native'
import React, { useEffect, useMemo, useState } from 'react'
import {
  ActivityIndicator,
  Image,
  Modal,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View
} from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { getArtistProfile, getFridayDropsMobile, getMixedArtistTracks, getOnlineAlbum } from '../lib/catalog'
import { useLibrary } from '../store/library'
import { type DetailTarget, useCurrentTrack, usePlayer } from '../store/player'
import { useColors, useTheme } from '../store/theme'
import type { AlbumSummary, ArtistProfile, OnlineAlbum, Track } from '../types'

export type { DetailTarget }

type DiscFilter = 'all' | 'album' | 'single'

function fmtDuration(sec?: number): string {
  const s = Math.max(0, Math.round(sec || 0))
  const m = Math.floor(s / 60)
  const r = s % 60
  return `${m}:${String(r).padStart(2, '0')}`
}

function fmtFans(n?: number, ru = true): string {
  if (!n || n <= 0) return ''
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M ${ru ? 'слушателей' : 'listeners'}`
  if (n >= 1_000) return `${Math.round(n / 1_000)}K ${ru ? 'слушателей' : 'listeners'}`
  return `${n} ${ru ? 'слушателей' : 'listeners'}`
}

export function ArtistAlbumOverlay(): JSX.Element {
  const c = useColors()
  const ru = useTheme((s) => s.lang) === 'ru'
  const insets = useSafeAreaInsets()
  const current = useCurrentTrack()
  const globalTarget = usePlayer((s) => s.detailTarget)
  const likedIds = useLibrary((s) => s.likedIds)
  const playlists = useLibrary((s) => s.playlists)
  const tracksById = useLibrary((s) => s.tracksById)

  const [stack, setStack] = useState<DetailTarget[]>([])
  const [artistData, setArtistData] = useState<ArtistProfile | null>(null)
  const [albumData, setAlbumData] = useState<OnlineAlbum | null>(null)
  const [colTracks, setColTracks] = useState<Track[]>([])
  const [colSubtitle, setColSubtitle] = useState<string | undefined>()
  const [colCover, setColCover] = useState<string | undefined>()
  const [loading, setLoading] = useState(false)

  // Artist page extras
  const [showAllPopular, setShowAllPopular] = useState(false)
  const [discOpen, setDiscOpen] = useState(false)
  const [discFilter, setDiscFilter] = useState<DiscFilter>('all')

  useEffect(() => {
    setStack(globalTarget ? [globalTarget] : [])
    setShowAllPopular(false)
    setDiscOpen(false)
    setDiscFilter('all')
  }, [globalTarget])

  const active = stack[stack.length - 1] ?? null

  useEffect(() => {
    if (!active) return
    let alive = true
    setShowAllPopular(false)
    setDiscOpen(false)
    setDiscFilter('all')
    setArtistData(null)
    setAlbumData(null)
    setColTracks([])
    setColSubtitle(active.kind === 'collection' ? active.subtitle : undefined)
    setColCover(active.kind === 'collection' ? active.cover : undefined)

    if (active.kind === 'artist') {
      setLoading(true)
      getArtistProfile(active.name)
        .then((res) => {
          if (!alive) return
          if (res.topTracks.length) useLibrary.getState().rememberTracks(res.topTracks)
          setArtistData(res)
        })
        .catch(() => undefined)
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
        getMixedArtistTracks(active.seedArtists ?? [], 24)
          .then((res) => {
            if (!alive) return
            if (res.tracks.length) useLibrary.getState().rememberTracks(res.tracks)
            setColTracks(res.tracks)
            if (res.cover && !active.cover) setColCover(res.cover)
            if (res.artists.length) {
              const label =
                active.collectionType === 'station'
                  ? `${res.artists.slice(0, 3).join(', ')} ${ru ? 'и другие' : 'and more'}`
                  : `${res.artists.slice(0, 3).join(', ')} ${ru ? 'и не только' : 'and more'}`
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

  const likedByArtist = useMemo(() => {
    if (!active || active.kind !== 'artist') return []
    const needle = (artistData?.name || active.name).toLowerCase()
    return likedIds
      .map((id) => tracksById[id])
      .filter((tr): tr is Track => Boolean(tr && tr.artist.toLowerCase().includes(needle)))
  }, [active, artistData?.name, likedIds, tracksById])

  const handleBack = (): void => {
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
    if (shuffle) {
      const shuffled = [...list].sort(() => Math.random() - 0.5)
      void usePlayer.getState().playQueue(shuffled, 0)
    } else {
      void usePlayer.getState().playQueue(list, startIdx)
    }
  }

  const shownTracks =
    active?.kind === 'artist'
      ? artistData?.topTracks ?? []
      : active?.kind === 'album'
        ? albumData?.tracks ?? []
        : liveCollectionTracks

  const heroCover =
    active?.kind === 'artist'
      ? artistData?.cover || active.cover
      : active?.kind === 'album'
        ? albumData?.cover || active.cover
        : colCover || active?.cover || shownTracks[0]?.cover

  const topBarTitle = discOpen
    ? ru ? 'Релизы' : 'Releases'
    : active?.kind === 'artist'
      ? artistData?.name || active.name
      : active?.kind === 'album'
        ? albumData?.name || active.title
        : active?.title || ''

  const allAlbums = artistData?.albums ?? []
  const filteredDiscography = useMemo(() => {
    if (discFilter === 'all') return allAlbums
    if (discFilter === 'album') return allAlbums.filter((a) => !a.recordType || a.recordType === 'album')
    return allAlbums.filter((a) => a.recordType === 'single' || a.recordType === 'ep')
  }, [allAlbums, discFilter])

  return (
    <Modal
      visible={Boolean(active)}
      animationType="slide"
      presentationStyle="fullScreen"
      onRequestClose={handleBack}
    >
      <View style={[styles.root, { backgroundColor: c.bg }]}>
        {/* Sticky Safe-Area Top Header — never overlaps iPhone status bar */}
        <View
          style={[
            styles.stickyHeader,
            {
              paddingTop: Math.max(insets.top + 4, 14),
              backgroundColor: 'rgba(12,12,18,0.92)',
              borderBottomColor: 'rgba(255,255,255,0.06)'
            }
          ]}
        >
          <TouchableOpacity
            hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
            onPress={handleBack}
            style={styles.backBtn}
          >
            <ArrowLeft size={22} color="#fff" />
          </TouchableOpacity>
          <Text numberOfLines={1} style={styles.stickyTitle}>
            {topBarTitle}
          </Text>
          <View style={{ width: 38 }} />
        </View>

        {active && discOpen && active.kind === 'artist' ? (
          /* ─── Full Discography View (matching Spotify "Релизы") ─── */
          <ScrollView contentContainerStyle={{ padding: 14, paddingBottom: Math.max(insets.bottom + 36, 48), gap: 12 }}>
            <View style={{ flexDirection: 'row', gap: 8 }}>
              {([
                ['all', ru ? 'Все' : 'All'],
                ['album', ru ? 'Альбомы' : 'Albums'],
                ['single', ru ? 'Синглы' : 'Singles']
              ] as [DiscFilter, string][]).map(([id, label]) => (
                <TouchableOpacity
                  key={id}
                  onPress={() => setDiscFilter(id)}
                  style={[
                    styles.filterPill,
                    { backgroundColor: discFilter === id ? c.accent : c.surface2 }
                  ]}
                >
                  <Text style={{ color: discFilter === id ? '#0b0b0b' : c.fg, fontSize: 13, fontWeight: '800' }}>
                    {label}
                  </Text>
                </TouchableOpacity>
              ))}
            </View>
            {filteredDiscography.map((al) => (
              <TouchableOpacity key={al.id} onPress={() => pushAlbum(al)} style={styles.releaseRow}>
                {al.cover ? (
                  <Image source={{ uri: al.cover }} style={styles.releaseCover} />
                ) : (
                  <View style={[styles.releaseCover, { backgroundColor: c.surface2, alignItems: 'center', justifyContent: 'center' }]}>
                    <Disc3 size={24} color={c.muted} />
                  </View>
                )}
                <View style={{ flex: 1 }}>
                  <Text numberOfLines={1} style={{ color: c.fg, fontSize: 15, fontWeight: '800' }}>{al.name}</Text>
                  <Text style={{ color: c.muted, fontSize: 12, marginTop: 2 }}>
                    {al.recordType === 'single' ? (ru ? 'Сингл' : 'Single') : al.recordType === 'ep' ? 'EP' : ru ? 'Альбом' : 'Album'}
                    {al.year ? ` • ${al.year}` : ''}
                    {al.trackCount ? ` • ${al.trackCount} ${ru ? 'тр.' : 'tr.'}` : ''}
                  </Text>
                </View>
                <ChevronRight size={18} color={c.muted} />
              </TouchableOpacity>
            ))}
          </ScrollView>
        ) : active && (
          <ScrollView contentContainerStyle={{ paddingBottom: Math.max(insets.bottom + 40, 52) }}>
            {/* ─── HERO ─── */}
            {active.kind === 'artist' ? (
              <View style={styles.artistHero}>
                {heroCover ? (
                  <Image source={{ uri: heroCover }} style={StyleSheet.absoluteFill} resizeMode="cover" />
                ) : (
                  <LinearGradient colors={['#4c1d95', '#181822']} style={StyleSheet.absoluteFill} />
                )}
                <LinearGradient
                  colors={['rgba(0,0,0,0.2)', 'rgba(11,11,16,0.55)', c.bg]}
                  style={StyleSheet.absoluteFill}
                />
                <View style={styles.artistHeroText}>
                  <View style={styles.verifiedTag}>
                    <User size={11} color="#fff" />
                    <Text style={styles.verifiedText}>{ru ? 'ИСПОЛНИТЕЛЬ' : 'ARTIST'}</Text>
                  </View>
                  <Text style={styles.artistName} numberOfLines={2}>
                    {artistData?.name || active.name}
                  </Text>
                  {artistData?.fans ? (
                    <Text style={styles.artistFans}>{fmtFans(artistData.fans, ru)}</Text>
                  ) : null}
                </View>
              </View>
            ) : active.kind === 'album' ? (
              <LinearGradient colors={['#3b2a66', '#1b1529', c.bg]} style={styles.albumHero}>
                <View style={styles.albumCoverWrap}>
                  {heroCover ? (
                    <Image source={{ uri: heroCover }} style={styles.albumCover} resizeMode="cover" />
                  ) : (
                    <View style={[styles.albumCover, { backgroundColor: c.surface2, alignItems: 'center', justifyContent: 'center' }]}>
                      <Disc3 size={64} color={c.muted} />
                    </View>
                  )}
                </View>
                <Text style={[styles.albumTitle, { color: c.fg }]}>{albumData?.name || active.title}</Text>
                <TouchableOpacity onPress={() => pushArtist(albumData?.artist || active.artist || '')}>
                  <Text style={[styles.albumArtist, { color: c.accent }]}>
                    {albumData?.artist || active.artist || ''}
                  </Text>
                </TouchableOpacity>
                <Text style={{ color: c.muted, fontSize: 12, marginTop: 4 }}>
                  {ru ? 'Альбом' : 'Album'}
                  {albumData?.year ? ` • ${albumData.year}` : ''}
                  {shownTracks.length > 0 ? ` • ${shownTracks.length} ${ru ? 'тр.' : 'tracks'}` : ''}
                </Text>
              </LinearGradient>
            ) : (
              /* ─── Collection Hero: Liked / Playlist / Friday / Mix / Station ─── */
              <LinearGradient
                colors={[
                  active.collectionType === 'liked'
                    ? '#4338ca'
                    : active.collectionType === 'friday'
                      ? '#990014'
                      : active.accent || '#3b2a66',
                  '#15131f',
                  c.bg
                ]}
                style={styles.albumHero}
              >
                <View style={styles.albumCoverWrap}>
                  {active.collectionType === 'liked' ? (
                    <LinearGradient colors={['#6366f1', '#a855f7', '#ec4899']} style={[styles.albumCover, { alignItems: 'center', justifyContent: 'center' }]}>
                      <Heart size={76} color="#fff" fill="#fff" />
                    </LinearGradient>
                  ) : active.collectionType === 'station' ? (
                    <LinearGradient colors={[active.accent || '#7e22ce', '#1e1b4b']} style={[styles.albumCover, { alignItems: 'center', justifyContent: 'center' }]}>
                      {heroCover ? (
                        <Image source={{ uri: heroCover }} style={{ width: 132, height: 132, borderRadius: 66, borderWidth: 3, borderColor: 'rgba(255,255,255,0.35)' }} />
                      ) : (
                        <Radio size={72} color="#fff" />
                      )}
                    </LinearGradient>
                  ) : heroCover ? (
                    <View style={{ width: 204, height: 204, borderRadius: 16, overflow: 'hidden' }}>
                      <Image source={{ uri: heroCover }} style={{ width: '100%', height: '100%' }} resizeMode="cover" />
                      {active.collectionType === 'mix' && (
                        <View style={[styles.mixBannerRibbon, { backgroundColor: active.accent || '#00F5D4' }]}>
                          <Text style={{ color: '#0b0b0b', fontSize: 13, fontWeight: '900' }}>{active.title}</Text>
                        </View>
                      )}
                      {active.collectionType === 'friday' && (
                        <View style={[styles.mixBannerRibbon, { backgroundColor: '#ff1e3a' }]}>
                          <Flame size={12} color="#fff" />
                          <Text style={{ color: '#fff', fontSize: 11, fontWeight: '900' }}>{ru ? 'НОВИНКИ' : 'NEW'}</Text>
                        </View>
                      )}
                    </View>
                  ) : (
                    <View style={[styles.albumCover, { backgroundColor: c.surface2, alignItems: 'center', justifyContent: 'center' }]}>
                      <Music2 size={64} color={c.muted} />
                    </View>
                  )}
                </View>
                <Text style={[styles.albumTitle, { color: c.fg }]}>{active.title}</Text>
                {colSubtitle ? (
                  <Text style={{ color: c.muted, fontSize: 13, textAlign: 'center', marginTop: 4 }} numberOfLines={2}>
                    {colSubtitle}
                  </Text>
                ) : null}
                <Text style={{ color: c.muted, fontSize: 12, marginTop: 4 }}>
                  {active.collectionType === 'mix' || active.collectionType === 'station'
                    ? ru ? 'Для тебя • ' : 'Made for you • '
                    : ''}
                  {shownTracks.length} {ru ? 'треков' : 'tracks'}
                </Text>
              </LinearGradient>
            )}

            {/* Action Buttons */}
            <View style={styles.actionsRow}>
              <TouchableOpacity
                disabled={shownTracks.length === 0}
                onPress={() => playTracks(shownTracks, 0, false)}
                style={[styles.playBigBtn, { backgroundColor: c.accent, opacity: shownTracks.length ? 1 : 0.45 }]}
              >
                <Play size={18} color="#0b0b0b" fill="#0b0b0b" />
                <Text style={{ color: '#0b0b0b', fontSize: 15, fontWeight: '900' }}>
                  {ru ? 'Слушать' : 'Play'}
                </Text>
              </TouchableOpacity>
              <TouchableOpacity
                disabled={shownTracks.length === 0}
                onPress={() => playTracks(shownTracks, 0, true)}
                style={[styles.shuffleBtn, { backgroundColor: c.surface2, borderColor: c.border, opacity: shownTracks.length ? 1 : 0.45 }]}
              >
                <Shuffle size={18} color={c.fg} />
                <Text style={{ color: c.fg, fontSize: 14, fontWeight: '800' }}>
                  {ru ? 'Перемешать' : 'Shuffle'}
                </Text>
              </TouchableOpacity>
            </View>

            {loading ? (
              <ActivityIndicator color={c.accent} size="large" style={{ marginVertical: 40 }} />
            ) : (
              <>
                {/* Artist: Liked tracks by this artist */}
                {active.kind === 'artist' && likedByArtist.length > 0 && (
                  <TouchableOpacity
                    onPress={() =>
                      pushCollection({
                        kind: 'collection',
                        collectionType: 'custom',
                        id: `liked-by-${active.name}`,
                        title: ru ? `Тебе понравилось: ${artistData?.name || active.name}` : `Liked: ${artistData?.name || active.name}`,
                        tracks: likedByArtist,
                        cover: heroCover
                      })
                    }
                    style={[styles.likedArtistCard, { backgroundColor: c.surface, borderColor: c.border }]}
                  >
                    <View style={styles.likedArtistIcon}>
                      <Heart size={18} color="#fff" fill="#fff" />
                    </View>
                    <View style={{ flex: 1 }}>
                      <Text style={{ color: c.fg, fontSize: 14, fontWeight: '800' }}>
                        {ru ? 'Тебе понравилось' : 'Liked Songs'}
                      </Text>
                      <Text style={{ color: c.muted, fontSize: 12 }}>
                        {likedByArtist.length} {ru ? 'треков' : 'tracks'} • {artistData?.name || active.name}
                      </Text>
                    </View>
                    <ChevronRight size={18} color={c.muted} />
                  </TouchableOpacity>
                )}

                {/* Tracks List */}
                {shownTracks.length > 0 ? (
                  <View style={{ paddingHorizontal: 14, marginTop: 6 }}>
                    <Text style={[styles.secTitle, { color: c.fg }]}>
                      {active.kind === 'artist' ? (ru ? 'Популярное' : 'Popular') : ru ? 'Треки' : 'Tracks'}
                    </Text>
                    <View style={{ gap: 2 }}>
                      {(active.kind === 'artist' && !showAllPopular ? shownTracks.slice(0, 5) : shownTracks).map((tr, i) => {
                        const isCur = current?.id === tr.id
                        const isLiked = likedIds.includes(tr.id)
                        return (
                          <TouchableOpacity
                            key={`${tr.id}-${i}`}
                            activeOpacity={0.75}
                            onPress={() => playTracks(shownTracks, i, false)}
                            onLongPress={() => usePlayer.getState().setActionTrack(tr)}
                            style={[
                              styles.numRow,
                              isCur && { backgroundColor: `${c.accent}1a` }
                            ]}
                          >
                            {active.kind === 'artist' || active.kind === 'album' ? (
                              <Text style={{ width: 22, textAlign: 'center', color: isCur ? c.accent : c.muted, fontSize: 13, fontWeight: '800' }}>
                                {i + 1}
                              </Text>
                            ) : null}
                            {active.kind !== 'album' && tr.cover ? (
                              <Image source={{ uri: tr.cover }} style={styles.rowCover} />
                            ) : null}
                            <View style={{ flex: 1 }}>
                              <Text numberOfLines={1} style={{ color: isCur ? c.accent : c.fg, fontSize: 14, fontWeight: '700' }}>
                                {tr.title}
                              </Text>
                              <Text numberOfLines={1} style={{ color: c.muted, fontSize: 11, marginTop: 1 }}>
                                {tr.artist}
                              </Text>
                            </View>
                            <TouchableOpacity
                              hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                              onPress={() => useLibrary.getState().toggleLike(tr)}
                              style={{ padding: 6 }}
                            >
                              <Heart size={16} color={isLiked ? c.accent : c.muted} fill={isLiked ? c.accent : 'none'} />
                            </TouchableOpacity>
                            <TouchableOpacity
                              hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                              onPress={() => usePlayer.getState().setActionTrack(tr)}
                              style={{ padding: 4 }}
                            >
                              <MoreHorizontal size={18} color={c.muted} />
                            </TouchableOpacity>
                            {active.kind === 'album' && (
                              <Text style={{ color: c.muted, fontSize: 11, fontVariant: ['tabular-nums'], minWidth: 32, textAlign: 'right' }}>
                                {fmtDuration(tr.duration)}
                              </Text>
                            )}
                          </TouchableOpacity>
                        )
                      })}
                    </View>

                    {active.kind === 'artist' && shownTracks.length > 5 && (
                      <TouchableOpacity
                        onPress={() => setShowAllPopular((v) => !v)}
                        style={[styles.moreBtn, { borderColor: c.border }]}
                      >
                        <Text style={{ color: c.fg, fontSize: 12, fontWeight: '800' }}>
                          {showAllPopular ? (ru ? 'Скрыть' : 'Show less') : ru ? 'Ещё' : 'See more'}
                        </Text>
                      </TouchableOpacity>
                    )}
                  </View>
                ) : (
                  <Text style={{ color: c.muted, textAlign: 'center', marginTop: 32, fontSize: 13 }}>
                    {ru ? 'Пока нет треков.' : 'No tracks yet.'}
                  </Text>
                )}

                {/* Artist: Popular Releases + Full Discography button */}
                {active.kind === 'artist' && allAlbums.length > 0 && (
                  <View style={{ paddingHorizontal: 14, marginTop: 22 }}>
                    <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
                      <Text style={[styles.secTitle, { color: c.fg, marginBottom: 0 }]}>
                        {ru ? 'Популярные релизы' : 'Popular releases'}
                      </Text>
                      <TouchableOpacity onPress={() => setDiscOpen(true)}>
                        <Text style={{ color: c.muted, fontSize: 12, fontWeight: '700' }}>
                          {ru ? 'Показать все' : 'See all'}
                        </Text>
                      </TouchableOpacity>
                    </View>
                    <View style={{ gap: 10 }}>
                      {allAlbums.slice(0, 4).map((al, idx) => (
                        <TouchableOpacity key={al.id} onPress={() => pushAlbum(al)} style={styles.releaseRow}>
                          {al.cover ? (
                            <Image source={{ uri: al.cover }} style={styles.releaseCover} />
                          ) : (
                            <View style={[styles.releaseCover, { backgroundColor: c.surface2, alignItems: 'center', justifyContent: 'center' }]}>
                              <Disc3 size={24} color={c.muted} />
                            </View>
                          )}
                          <View style={{ flex: 1 }}>
                            {idx === 0 && (
                              <Text style={{ color: c.accent, fontSize: 10, fontWeight: '900', marginBottom: 2 }}>
                                {ru ? 'НОВЫЙ РЕЛИЗ' : 'LATEST RELEASE'}
                              </Text>
                            )}
                            <Text numberOfLines={1} style={{ color: c.fg, fontSize: 15, fontWeight: '800' }}>{al.name}</Text>
                            <Text style={{ color: c.muted, fontSize: 12, marginTop: 1 }}>
                              {al.recordType === 'single' ? (ru ? 'Сингл' : 'Single') : al.recordType === 'ep' ? 'EP' : ru ? 'Альбом' : 'Album'}
                              {al.year ? ` • ${al.year}` : ''}
                            </Text>
                          </View>
                          <ChevronRight size={18} color={c.muted} />
                        </TouchableOpacity>
                      ))}
                    </View>
                    <TouchableOpacity
                      onPress={() => setDiscOpen(true)}
                      style={[styles.moreBtn, { borderColor: c.border, marginTop: 14 }]}
                    >
                      <Text style={{ color: c.fg, fontSize: 12, fontWeight: '800' }}>
                        {ru ? 'Открыть дискографию' : 'See discography'}
                      </Text>
                    </TouchableOpacity>
                  </View>
                )}

                {/* Artist: Fans Also Like */}
                {active.kind === 'artist' && (artistData?.relatedArtists?.length ?? 0) > 0 && (
                  <View style={{ marginTop: 24 }}>
                    <Text style={[styles.secTitle, { color: c.fg, paddingHorizontal: 14 }]}>
                      {ru ? 'Поклонникам также нравится' : 'Fans also like'}
                    </Text>
                    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: 14, gap: 14 }}>
                      {artistData!.relatedArtists!.map((ra) => (
                        <TouchableOpacity
                          key={ra.id}
                          onPress={() => pushArtist(ra.name, ra.cover)}
                          style={{ width: 104, alignItems: 'center' }}
                        >
                          {ra.cover ? (
                            <Image source={{ uri: ra.cover }} style={styles.relCircle} />
                          ) : (
                            <View style={[styles.relCircle, { backgroundColor: c.surface2, alignItems: 'center', justifyContent: 'center' }]}>
                              <User size={30} color={c.muted} />
                            </View>
                          )}
                          <Text numberOfLines={1} style={{ color: c.fg, fontSize: 12, fontWeight: '800', marginTop: 6, textAlign: 'center' }}>
                            {ra.name}
                          </Text>
                        </TouchableOpacity>
                      ))}
                    </ScrollView>
                  </View>
                )}

                {/* Artist: More albums carousel */}
                {active.kind === 'artist' && allAlbums.length > 4 && (
                  <View style={{ marginTop: 24 }}>
                    <Text style={[styles.secTitle, { color: c.fg, paddingHorizontal: 14 }]}>
                      {ru ? 'Ещё с этим исполнителем' : 'More releases'}
                    </Text>
                    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: 14, gap: 12 }}>
                      {allAlbums.slice(4, 14).map((al) => (
                        <TouchableOpacity key={al.id} onPress={() => pushAlbum(al)} style={{ width: 136 }}>
                          {al.cover ? (
                            <Image source={{ uri: al.cover }} style={styles.carouselCover} />
                          ) : (
                            <View style={[styles.carouselCover, { backgroundColor: c.surface2, alignItems: 'center', justifyContent: 'center' }]}>
                              <Disc3 size={34} color={c.muted} />
                            </View>
                          )}
                          <Text numberOfLines={1} style={{ color: c.fg, fontSize: 13, fontWeight: '800', marginTop: 6 }}>
                            {al.name}
                          </Text>
                          <Text style={{ color: c.muted, fontSize: 11 }}>{al.year || ''}</Text>
                        </TouchableOpacity>
                      ))}
                    </ScrollView>
                  </View>
                )}
              </>
            )}
          </ScrollView>
        )}
      </View>
    </Modal>
  )
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  stickyHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 10,
    paddingBottom: 10,
    borderBottomWidth: 1,
    zIndex: 20
  },
  backBtn: { width: 38, height: 38, borderRadius: 19, alignItems: 'center', justifyContent: 'center' },
  stickyTitle: { flex: 1, textAlign: 'center', color: '#fff', fontSize: 16, fontWeight: '900' },
  artistHero: { width: '100%', height: 270, justifyContent: 'flex-end', overflow: 'hidden' },
  artistHeroText: { paddingHorizontal: 16, paddingBottom: 16 },
  verifiedTag: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: 5,
    backgroundColor: 'rgba(0,0,0,0.45)',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 99,
    marginBottom: 8
  },
  verifiedText: { color: '#fff', fontSize: 10, fontWeight: '900', letterSpacing: 0.9 },
  artistName: { color: '#fff', fontSize: 34, fontWeight: '900', letterSpacing: -0.6 },
  artistFans: { color: 'rgba(255,255,255,0.78)', fontSize: 12, fontWeight: '600', marginTop: 4 },
  albumHero: { paddingHorizontal: 18, paddingTop: 22, paddingBottom: 14, alignItems: 'center' },
  albumCoverWrap: { shadowColor: '#000', shadowOpacity: 0.55, shadowRadius: 18, shadowOffset: { width: 0, height: 10 } },
  albumCover: { width: 204, height: 204, borderRadius: 16 },
  mixBannerRibbon: {
    position: 'absolute',
    bottom: 12,
    left: 0,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 12,
    paddingVertical: 5
  },
  albumTitle: { fontSize: 24, fontWeight: '900', textAlign: 'center', marginTop: 14 },
  albumArtist: { fontSize: 15, fontWeight: '800', marginTop: 6 },
  actionsRow: { flexDirection: 'row', gap: 10, paddingHorizontal: 14, paddingVertical: 14 },
  playBigBtn: { flex: 1, height: 46, borderRadius: 99, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 },
  shuffleBtn: { flex: 1, height: 46, borderRadius: 99, borderWidth: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 },
  likedArtistCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    marginHorizontal: 14,
    marginBottom: 14,
    padding: 12,
    borderRadius: 14,
    borderWidth: 1
  },
  likedArtistIcon: {
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: '#7c3aed',
    alignItems: 'center',
    justifyContent: 'center'
  },
  secTitle: { fontSize: 18, fontWeight: '900', marginBottom: 10 },
  numRow: { flexDirection: 'row', alignItems: 'center', gap: 9, paddingVertical: 7, paddingHorizontal: 6, borderRadius: 12 },
  rowCover: { width: 44, height: 44, borderRadius: 8 },
  moreBtn: {
    alignSelf: 'center',
    marginTop: 12,
    paddingHorizontal: 22,
    paddingVertical: 8,
    borderRadius: 99,
    borderWidth: 1
  },
  releaseRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  releaseCover: { width: 64, height: 64, borderRadius: 10 },
  relCircle: { width: 96, height: 96, borderRadius: 48 },
  carouselCover: { width: 136, height: 136, borderRadius: 12 },
  filterPill: { paddingHorizontal: 14, paddingVertical: 8, borderRadius: 99 }
})
