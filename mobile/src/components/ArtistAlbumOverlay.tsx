import { LinearGradient } from 'expo-linear-gradient'
import { ArrowLeft, Disc3, Play, Shuffle, User } from 'lucide-react-native'
import React, { useEffect, useState } from 'react'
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
import { getArtistProfile, getOnlineAlbum } from '../lib/catalog'
import { useLibrary } from '../store/library'
import { useCurrentTrack, usePlayer } from '../store/player'
import { useColors, useTheme } from '../store/theme'
import type { AlbumSummary, ArtistProfile, OnlineAlbum, Track } from '../types'

export type DetailTarget =
  | { kind: 'artist'; name: string; cover?: string }
  | { kind: 'album'; id: string; title: string; artist?: string; cover?: string }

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

export function ArtistAlbumOverlay({
  target,
  onClose
}: {
  target: DetailTarget | null
  onClose: () => void
}): JSX.Element {
  const c = useColors()
  const ru = useTheme((s) => s.lang) === 'ru'
  const insets = useSafeAreaInsets()
  const current = useCurrentTrack()

  const [stack, setStack] = useState<DetailTarget[]>([])
  const [artistData, setArtistData] = useState<ArtistProfile | null>(null)
  const [albumData, setAlbumData] = useState<OnlineAlbum | null>(null)
  const [loading, setLoading] = useState(false)

  useEffect(() => {
    setStack(target ? [target] : [])
  }, [target])

  const active = stack[stack.length - 1] ?? null

  useEffect(() => {
    if (!active) return
    let alive = true
    setLoading(true)
    setArtistData(null)
    setAlbumData(null)

    if (active.kind === 'artist') {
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
    } else {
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
    }

    return () => {
      alive = false
    }
  }, [active?.kind, active?.kind === 'artist' ? active.name : active?.id])

  const handleBack = (): void => {
    if (stack.length > 1) setStack((prev) => prev.slice(0, -1))
    else onClose()
  }

  const pushAlbum = (al: AlbumSummary): void => {
    setStack((prev) => [...prev, { kind: 'album', id: al.id, title: al.name, artist: al.artist, cover: al.cover }])
  }

  const pushArtist = (name: string): void => {
    const clean = name.trim()
    if (!clean) return
    setStack((prev) => [...prev, { kind: 'artist', name: clean }])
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

  const tracks = active?.kind === 'artist' ? artistData?.topTracks ?? [] : albumData?.tracks ?? []
  const cover =
    active?.kind === 'artist'
      ? artistData?.cover || active.cover
      : albumData?.cover || active?.cover

  return (
    <Modal visible={Boolean(active)} animationType="slide" presentationStyle="fullScreen" onRequestClose={handleBack}>
      <View style={[styles.root, { backgroundColor: c.bg }]}>
        {active && (
          <ScrollView contentContainerStyle={{ paddingBottom: Math.max(insets.bottom + 36, 48) }}>
            {/* Top Hero */}
            {active.kind === 'artist' ? (
              <View style={styles.artistHero}>
                {cover ? (
                  <Image source={{ uri: cover }} style={StyleSheet.absoluteFill} resizeMode="cover" />
                ) : (
                  <LinearGradient colors={['#4c1d95', '#181822']} style={StyleSheet.absoluteFill} />
                )}
                <LinearGradient
                  colors={['rgba(0,0,0,0.45)', 'transparent', 'rgba(11,11,16,0.92)', c.bg]}
                  style={StyleSheet.absoluteFill}
                />
                <TouchableOpacity
                  onPress={handleBack}
                  style={[styles.backCircle, { top: Math.max(insets.top + 10, 20) }]}
                >
                  <ArrowLeft size={22} color="#fff" />
                </TouchableOpacity>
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
            ) : (
              <LinearGradient
                colors={['#3b2a66', '#1b1529', c.bg]}
                style={[styles.albumHero, { paddingTop: Math.max(insets.top + 12, 24) }]}
              >
                <TouchableOpacity onPress={handleBack} style={styles.albumBackBtn}>
                  <ArrowLeft size={22} color="#fff" />
                </TouchableOpacity>
                <View style={styles.albumCoverWrap}>
                  {cover ? (
                    <Image source={{ uri: cover }} style={styles.albumCover} resizeMode="cover" />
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
                  {tracks.length > 0 ? ` • ${tracks.length} ${ru ? 'тр.' : 'tracks'}` : ''}
                </Text>
              </LinearGradient>
            )}

            {/* Action Buttons */}
            <View style={styles.actionsRow}>
              <TouchableOpacity
                disabled={tracks.length === 0}
                onPress={() => playTracks(tracks, 0, false)}
                style={[styles.playBigBtn, { backgroundColor: c.accent, opacity: tracks.length ? 1 : 0.45 }]}
              >
                <Play size={18} color="#0b0b0b" fill="#0b0b0b" />
                <Text style={{ color: '#0b0b0b', fontSize: 15, fontWeight: '900' }}>
                  {ru ? 'Слушать' : 'Play'}
                </Text>
              </TouchableOpacity>
              <TouchableOpacity
                disabled={tracks.length === 0}
                onPress={() => playTracks(tracks, 0, true)}
                style={[styles.shuffleBtn, { backgroundColor: c.surface2, borderColor: c.border, opacity: tracks.length ? 1 : 0.45 }]}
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
                {/* Numbered Popular / Album Tracklist */}
                {tracks.length > 0 && (
                  <View style={{ paddingHorizontal: 14, marginTop: 6 }}>
                    <Text style={[styles.secTitle, { color: c.fg }]}>
                      {active.kind === 'artist' ? (ru ? 'Популярное' : 'Popular') : ru ? 'Треки' : 'Tracks'}
                    </Text>
                    <View style={{ gap: 4 }}>
                      {tracks.map((tr, i) => {
                        const isCur = current?.id === tr.id
                        return (
                          <TouchableOpacity
                            key={`${tr.id}-${i}`}
                            activeOpacity={0.75}
                            onPress={() => playTracks(tracks, i, false)}
                            onLongPress={() => usePlayer.getState().setActionTrack(tr)}
                            style={[
                              styles.numRow,
                              isCur && { backgroundColor: `${c.accent}1a` }
                            ]}
                          >
                            <Text style={{ width: 24, textAlign: 'center', color: isCur ? c.accent : c.muted, fontSize: 13, fontWeight: '800' }}>
                              {i + 1}
                            </Text>
                            {active.kind === 'artist' && tr.cover ? (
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
                            <Text style={{ color: c.muted, fontSize: 12, fontVariant: ['tabular-nums'] }}>
                              {fmtDuration(tr.duration)}
                            </Text>
                          </TouchableOpacity>
                        )
                      })}
                    </View>
                  </View>
                )}

                {/* Albums Carousel (on Artist page) */}
                {active.kind === 'artist' && (artistData?.albums?.length ?? 0) > 0 && (
                  <View style={{ marginTop: 22 }}>
                    <Text style={[styles.secTitle, { color: c.fg, paddingHorizontal: 14 }]}>
                      {ru ? 'Альбомы и релизы' : 'Albums & Releases'}
                    </Text>
                    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: 14, gap: 12 }}>
                      {artistData!.albums.map((al) => (
                        <TouchableOpacity key={al.id} onPress={() => pushAlbum(al)} style={{ width: 140 }}>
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
                          <Text style={{ color: c.muted, fontSize: 11 }}>
                            {al.year ? `${al.year}` : ru ? 'Релиз' : 'Release'}
                            {al.trackCount ? ` • ${al.trackCount} ${ru ? 'тр.' : 'tr.'}` : ''}
                          </Text>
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
  artistHero: { width: '100%', height: 320, justifyContent: 'flex-end', overflow: 'hidden' },
  backCircle: {
    position: 'absolute',
    left: 14,
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: 'rgba(0,0,0,0.48)',
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 10
  },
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
  albumHero: { paddingHorizontal: 18, paddingBottom: 14, alignItems: 'center' },
  albumBackBtn: { alignSelf: 'flex-start', width: 40, height: 40, borderRadius: 20, backgroundColor: 'rgba(0,0,0,0.38)', alignItems: 'center', justifyContent: 'center', marginBottom: 10 },
  albumCoverWrap: { shadowColor: '#000', shadowOpacity: 0.55, shadowRadius: 18, shadowOffset: { width: 0, height: 10 } },
  albumCover: { width: 210, height: 210, borderRadius: 16 },
  albumTitle: { fontSize: 24, fontWeight: '900', textAlign: 'center', marginTop: 14 },
  albumArtist: { fontSize: 15, fontWeight: '800', marginTop: 6 },
  actionsRow: { flexDirection: 'row', gap: 10, paddingHorizontal: 14, paddingVertical: 14 },
  playBigBtn: { flex: 1, height: 46, borderRadius: 99, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 },
  shuffleBtn: { flex: 1, height: 46, borderRadius: 99, borderWidth: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 },
  secTitle: { fontSize: 18, fontWeight: '900', marginBottom: 10 },
  numRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 8, paddingHorizontal: 6, borderRadius: 12 },
  rowCover: { width: 44, height: 44, borderRadius: 8 },
  carouselCover: { width: 140, height: 140, borderRadius: 12 }
})
