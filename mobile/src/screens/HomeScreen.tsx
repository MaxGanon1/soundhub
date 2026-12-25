import { LinearGradient } from 'expo-linear-gradient'
import { Flame, Heart, Play, Radio, RefreshCw } from 'lucide-react-native'
import React, { useEffect, useMemo, useState } from 'react'
import {
  ActivityIndicator,
  Image,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View
} from 'react-native'
import { BrandLogo } from '../components/BrandLogo'
import { DrawerAvatarButton } from '../components/DrawerAvatarButton'
import { TrackRow } from '../components/TrackRow'
import { getFridayDropsMobile, searchArtists } from '../lib/catalog'
import { useLibrary } from '../store/library'
import { useCurrentTrack, usePlayer } from '../store/player'
import { useSocial } from '../store/social'
import { useColors, useTheme } from '../store/theme'
import type { Track } from '../types'

const DAILY_COLORS = ['#00F5D4', '#FF85B3', '#C6FF5E', '#B8A9FF']
const THIS_IS_COLORS = ['#FF7A70', '#F7B2E6', '#FFC966', '#2DD4BF', '#60A5FA', '#C084FC']
const STATION_COLORS: [string, string][] = [
  ['#1d4ed8', '#0ea5e9'],
  ['#7e22ce', '#ec4899'],
  ['#0f766e', '#10b981'],
  ['#b45309', '#f59e0b'],
  ['#be123c', '#f43f5e']
]
const FALLBACK_ARTISTS = ['CMH', 'Kai Angel', '9mice', 'Miyagi & Andy Panda', 'OG Buda', 'PHARAOH']

const artistPhotoCache = new Map<string, string | null>()

export function HomeScreen({ onOpenDrawer }: { onOpenDrawer?: () => void } = {}): JSX.Element {
  const c = useColors()
  const ru = useTheme((s) => s.lang) === 'ru'
  const recentIds = useLibrary((s) => s.recentIds)
  const likedIds = useLibrary((s) => s.likedIds)
  const playlists = useLibrary((s) => s.playlists)
  const tracksById = useLibrary((s) => s.tracksById)
  const profileName = useSocial((s) => s.status?.profile?.displayName)
  const current = useCurrentTrack()

  const [drops, setDrops] = useState<Track[]>([])
  const [loadingDrops, setLoadingDrops] = useState(true)
  const openDetail = usePlayer((s) => s.openDetail)

  const [artistPhotos, setArtistPhotos] = useState<Record<string, string>>(() => {
    const out: Record<string, string> = {}
    for (const [k, v] of artistPhotoCache.entries()) {
      if (v) out[k] = v
    }
    return out
  })

  const topArtists = useMemo(() => {
    const counts = new Map<string, { name: string; count: number; cover?: string }>()
    const add = (id: string, weight: number): void => {
      const tr = tracksById[id]
      if (!tr?.artist) return
      const name = tr.artist.split(/[,&]| feat\.? | ft\.? /i)[0]?.trim()
      if (!name || /^(youtube|soundcloud|unknown)/i.test(name)) return
      const key = name.toLowerCase()
      const prev = counts.get(key)
      if (prev) {
        prev.count += weight
        if (!prev.cover && tr.cover) prev.cover = tr.cover
      } else {
        counts.set(key, { name, count: weight, cover: tr.cover })
      }
    }
    recentIds.slice(0, 30).forEach((id) => add(id, 3))
    likedIds.slice(0, 60).forEach((id) => add(id, 2))
    const sorted = [...counts.values()].sort((a, b) => b.count - a.count)
    for (const fb of FALLBACK_ARTISTS) {
      if (sorted.length >= 10) break
      if (!sorted.some((x) => x.name.toLowerCase() === fb.toLowerCase())) {
        sorted.push({ name: fb, count: 0 })
      }
    }
    return sorted
  }, [recentIds, likedIds, tracksById])

  const seedNames = useMemo(() => topArtists.slice(0, 6).map((a) => a.name), [topArtists])

  useEffect(() => {
    let alive = true
    const toFetch = topArtists.slice(0, 10).map((a) => a.name).filter((n) => !artistPhotoCache.has(n.toLowerCase()))
    if (!toFetch.length) return
    toFetch.forEach((name) => {
      const key = name.toLowerCase()
      artistPhotoCache.set(key, null)
      searchArtists(name, 1)
        .then((res) => {
          const url = res[0]?.cover || ''
          artistPhotoCache.set(key, url || null)
          if (alive && url) {
            setArtistPhotos((prev) => (prev[key] === url ? prev : { ...prev, [key]: url }))
          }
        })
        .catch(() => undefined)
    })
    return () => {
      alive = false
    }
  }, [seedNames.join('|')])

  const getCover = (name: string, fallback?: string): string | undefined =>
    artistPhotos[name.toLowerCase()] || fallback

  const loadDrops = async (): Promise<void> => {
    setLoadingDrops(true)
    try {
      const list = await getFridayDropsMobile(seedNames, 12)
      useLibrary.getState().rememberTracks(list)
      setDrops(list)
    } finally {
      setLoadingDrops(false)
    }
  }

  useEffect(() => {
    void loadDrops()
  }, [seedNames.join('|')])

  const h = new Date().getHours()
  const greet = ru
    ? h < 5 ? 'Доброй ночи' : h < 12 ? 'Доброе утро' : h < 18 ? 'Добрый день' : 'Добрый вечер'
    : h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening'

  const quickItems = useMemo(() => {
    const items: Array<{ id: string; title: string; cover?: string; liked?: boolean; onPress: () => void }> = []
    items.push({
      id: 'liked',
      title: ru ? 'Любимые треки' : 'Liked Songs',
      liked: true,
      onPress: () =>
        openDetail({
          kind: 'collection',
          collectionType: 'liked',
          id: 'liked',
          title: ru ? 'Любимые треки' : 'Liked Songs'
        })
    })
    for (const pl of playlists.slice(0, 3)) {
      if (items.length >= 8) break
      const trs = pl.trackIds.map((id) => tracksById[id]).filter(Boolean)
      items.push({
        id: `pl:${pl.id}`,
        title: pl.name,
        cover: pl.cover || trs[0]?.cover,
        onPress: () =>
          openDetail({
            kind: 'collection',
            collectionType: 'playlist',
            id: pl.id,
            title: pl.name,
            cover: pl.cover || trs[0]?.cover
          })
      })
    }
    for (const a of topArtists) {
      if (items.length >= 8) break
      const artCover = getCover(a.name, a.cover)
      items.push({
        id: `ar:${a.name}`,
        title: a.name,
        cover: artCover,
        onPress: () => openDetail({ kind: 'artist', name: a.name, cover: artCover })
      })
    }
    return items.slice(0, 8)
  }, [likedIds, playlists, tracksById, topArtists, artistPhotos, ru, openDetail])

  const madeForYouTitle = profileName
    ? ru ? `Только для тебя, ${profileName}` : `Made for you, ${profileName}`
    : ru ? 'Только для тебя' : 'Made for you'
  const leadArtist = topArtists[0]
  const similarArtists = topArtists.slice(1, 7)

  return (
    <View style={{ flex: 1 }}>
      <ScrollView style={{ flex: 1 }} contentContainerStyle={styles.pad}>
        <View style={styles.greetRow}>
          {onOpenDrawer && <DrawerAvatarButton onPress={onOpenDrawer} />}
          <BrandLogo color={c.accent} size={26} />
          <Text style={[styles.greet, { color: c.fg }]} numberOfLines={1}>{greet}</Text>
        </View>

        {/* Top 2x4 Spotify-style quick access grid */}
        {quickItems.length > 0 && (
          <View style={styles.quickGrid}>
            {quickItems.map((it) => (
              <TouchableOpacity
                key={it.id}
                activeOpacity={0.8}
                onPress={it.onPress}
                style={[styles.quickCard, { backgroundColor: c.surface, borderColor: c.border }]}
              >
                {it.liked ? (
                  <LinearGradient colors={['#6366f1', '#a855f7', '#ec4899']} style={styles.quickThumb}>
                    <Heart size={18} color="#fff" fill="#fff" />
                  </LinearGradient>
                ) : it.cover ? (
                  <Image source={{ uri: it.cover }} style={styles.quickThumb} />
                ) : (
                  <View style={[styles.quickThumb, { backgroundColor: c.surface2 }]} />
                )}
                <Text numberOfLines={2} style={{ color: c.fg, fontSize: 12, fontWeight: '800', flex: 1, paddingRight: 8 }}>
                  {it.title}
                </Text>
              </TouchableOpacity>
            ))}
          </View>
        )}

        {/* Friday Drops Hero Card */}
        <TouchableOpacity
          activeOpacity={0.88}
          onPress={() =>
            openDetail({
              kind: 'collection',
              collectionType: 'friday',
              id: 'friday-drops',
              title: ru ? 'Пятничные новинки' : 'Release Radar',
              subtitle: ru
                ? `Свежие релизы за 14 дней: ${seedNames.slice(0, 3).join(', ')} и твоя сцена`
                : `Fresh releases (14d): ${seedNames.slice(0, 3).join(', ')}`,
              cover: leadArtist ? getCover(leadArtist.name, leadArtist.cover) : undefined,
              tracks: drops.length ? drops : undefined,
              seedArtists: seedNames
            })
          }
        >
          <LinearGradient colors={['#dc001c', '#8e0019', '#200308']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.hero}>
            {leadArtist && getCover(leadArtist.name, leadArtist.cover) ? (
              <Image source={{ uri: getCover(leadArtist.name, leadArtist.cover) }} style={styles.heroThumb} />
            ) : null}
            <View style={{ flex: 1 }}>
              <View style={styles.heroPill}>
                <Flame size={12} color="#fff" />
                <Text style={styles.heroPillText}>{ru ? 'НОВИНКИ • 14 ДНЕЙ' : 'NEW • 14 DAYS'}</Text>
              </View>
              <Text style={styles.heroTitle}>{ru ? 'Пятничные новинки' : 'Release Radar'}</Text>
              <Text style={styles.heroSub} numberOfLines={2}>
                {seedNames.slice(0, 3).join(', ')} {ru ? 'и твоя сцена' : '& your scene'}
              </Text>
            </View>
            <TouchableOpacity
              hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
              onPress={() => drops.length > 0 && void usePlayer.getState().playQueue(drops, 0)}
              style={[styles.heroPlay, { backgroundColor: c.accent }]}
            >
              <Play size={20} color="#0b0b0b" fill="#0b0b0b" />
            </TouchableOpacity>
          </LinearGradient>
        </TouchableOpacity>

        {/* Made For You: Daily Mixes with REAL artist photos */}
        <Text style={[styles.secTitle, { color: c.fg }]}>{madeForYouTitle}</Text>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.shelfRow}>
          {topArtists.slice(0, 4).map((a, i) => {
            const artCover = getCover(a.name, a.cover)
            const ribbon = DAILY_COLORS[i % DAILY_COLORS.length]
            const mates = topArtists.filter((x) => x.name !== a.name).slice(0, 2).map((x) => x.name)
            return (
              <TouchableOpacity
                key={`mix-${a.name}-${i}`}
                activeOpacity={0.85}
                onPress={() =>
                  openDetail({
                    kind: 'collection',
                    collectionType: 'mix',
                    id: `daily-${i + 1}-${a.name}`,
                    title: ru ? `Микс дня #${i + 1}` : `Daily Mix #${i + 1}`,
                    subtitle: `${a.name}, ${mates.join(', ')}`,
                    cover: artCover,
                    accent: ribbon,
                    seedArtists: [a.name, ...mates]
                  })
                }
                style={{ width: 140 }}
              >
                <View style={[styles.mixCard, { backgroundColor: c.surface2 }]}>
                  {artCover ? (
                    <Image source={{ uri: artCover }} style={StyleSheet.absoluteFill} resizeMode="cover" />
                  ) : (
                    <LinearGradient colors={[ribbon, '#161622']} style={StyleSheet.absoluteFill} />
                  )}
                  <LinearGradient colors={['transparent', 'rgba(0,0,0,0.72)']} style={StyleSheet.absoluteFill} />
                  <View style={[styles.mixRibbon, { backgroundColor: ribbon }]}>
                    <Text style={styles.mixRibbonText}>{ru ? `Микс #${i + 1}` : `Mix #${i + 1}`}</Text>
                  </View>
                </View>
                <Text numberOfLines={1} style={{ color: c.fg, fontSize: 13, fontWeight: '800', marginTop: 6 }}>
                  {ru ? `Микс дня #${i + 1}` : `Daily Mix #${i + 1}`}
                </Text>
                <Text numberOfLines={1} style={{ color: c.muted, fontSize: 11 }}>{a.name}</Text>
              </TouchableOpacity>
            )
          })}
        </ScrollView>

        {/* Recommended Radio Stations */}
        <Text style={[styles.secTitle, { color: c.fg }]}>
          {ru ? 'Рекомендуемые станции' : 'Recommended stations'}
        </Text>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.shelfRow}>
          {topArtists.slice(0, 5).map((a, i) => {
            const pair = STATION_COLORS[i % STATION_COLORS.length]
            const artCover = getCover(a.name, a.cover)
            const mates = topArtists.filter((x) => x.name !== a.name).slice(0, 2).map((x) => x.name)
            return (
              <TouchableOpacity
                key={`st-${a.name}-${i}`}
                activeOpacity={0.85}
                onPress={() =>
                  openDetail({
                    kind: 'collection',
                    collectionType: 'station',
                    id: `station-${a.name}`,
                    title: `${a.name}: ${ru ? 'радио' : 'Radio'}`,
                    subtitle: `${a.name}, ${mates.join(', ')}`,
                    cover: artCover,
                    accent: pair[0],
                    seedArtists: [a.name, ...mates]
                  })
                }
                style={{ width: 140 }}
              >
                <LinearGradient colors={pair} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.stationCard}>
                  <View style={styles.stationTag}>
                    <Radio size={10} color="#fff" />
                    <Text style={{ color: '#fff', fontSize: 9, fontWeight: '900' }}>RADIO</Text>
                  </View>
                  <View style={styles.stationAvatarWrap}>
                    {artCover ? (
                      <Image source={{ uri: artCover }} style={styles.stationAvatar} />
                    ) : (
                      <View style={[styles.stationAvatar, { backgroundColor: 'rgba(0,0,0,0.35)', alignItems: 'center', justifyContent: 'center' }]}>
                        <Radio size={26} color="#fff" />
                      </View>
                    )}
                  </View>
                </LinearGradient>
                <Text numberOfLines={1} style={{ color: c.fg, fontSize: 13, fontWeight: '800', marginTop: 6 }}>
                  {a.name} Radio
                </Text>
              </TouchableOpacity>
            )
          })}
        </ScrollView>

        {/* Similar to Lead Artist */}
        {leadArtist && similarArtists.length > 0 && (
          <>
            <Text style={[styles.secTitle, { color: c.fg }]}>
              {ru ? `Похоже на: ${leadArtist.name}` : `More like ${leadArtist.name}`}
            </Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.shelfRow}>
              {similarArtists.map((a) => {
                const artCover = getCover(a.name, a.cover)
                return (
                  <TouchableOpacity
                    key={`sim-${a.name}`}
                    activeOpacity={0.85}
                    onPress={() => openDetail({ kind: 'artist', name: a.name, cover: artCover })}
                    style={{ width: 132 }}
                  >
                    {artCover ? (
                      <Image source={{ uri: artCover }} style={styles.simCover} />
                    ) : (
                      <View style={[styles.simCover, { backgroundColor: c.surface2 }]} />
                    )}
                    <Text numberOfLines={1} style={{ color: c.fg, fontSize: 13, fontWeight: '800', marginTop: 6 }}>
                      {a.name}
                    </Text>
                    <Text style={{ color: c.muted, fontSize: 11 }}>{ru ? 'Исполнитель' : 'Artist'}</Text>
                  </TouchableOpacity>
                )
              })}
            </ScrollView>
          </>
        )}

        {/* THIS IS <Artist> */}
        <Text style={[styles.secTitle, { color: c.fg }]}>{ru ? 'Лучшие треки' : 'Best of artists'}</Text>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.shelfRow}>
          {topArtists.slice(0, 6).map((a, i) => {
            const artCover = getCover(a.name, a.cover)
            const bg = THIS_IS_COLORS[i % THIS_IS_COLORS.length]
            return (
              <TouchableOpacity
                key={`thisis-${a.name}`}
                activeOpacity={0.85}
                onPress={() => openDetail({ kind: 'artist', name: a.name, cover: artCover })}
                style={{ width: 138 }}
              >
                <View style={styles.thisIsCard}>
                  <View style={styles.thisIsTop}>
                    <Text style={styles.thisIsTopText}>THIS IS</Text>
                  </View>
                  <View style={[styles.thisIsBottom, { backgroundColor: bg }]}>
                    {artCover ? (
                      <Image source={{ uri: artCover }} style={styles.thisIsImg} />
                    ) : (
                      <View style={[styles.thisIsImg, { backgroundColor: 'rgba(0,0,0,0.2)' }]} />
                    )}
                    <Text numberOfLines={1} style={styles.thisIsName}>{a.name}</Text>
                  </View>
                </View>
              </TouchableOpacity>
            )
          })}
        </ScrollView>

        {/* Favorite Artists Circle Row */}
        <Text style={[styles.secTitle, { color: c.fg }]}>
          {ru ? 'Любимые исполнители' : 'Favorite artists'}
        </Text>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.shelfRow}>
          {topArtists.slice(0, 10).map((a) => {
            const artCover = getCover(a.name, a.cover)
            return (
              <TouchableOpacity
                key={`circ-${a.name}`}
                activeOpacity={0.85}
                onPress={() => openDetail({ kind: 'artist', name: a.name, cover: artCover })}
                style={{ width: 104, alignItems: 'center' }}
              >
                {artCover ? (
                  <Image source={{ uri: artCover }} style={styles.circleAvatar} />
                ) : (
                  <View style={[styles.circleAvatar, { backgroundColor: c.surface2 }]} />
                )}
                <Text numberOfLines={1} style={{ color: c.fg, fontSize: 12, fontWeight: '800', marginTop: 6, textAlign: 'center' }}>
                  {a.name}
                </Text>
              </TouchableOpacity>
            )
          })}
        </ScrollView>

        {/* Fresh Drops list */}
        <View style={styles.secHeader}>
          <Text style={[styles.secTitle, { color: c.fg, marginBottom: 0 }]}>
            {ru ? 'Свежие релизы (≤ 14 дней)' : 'Fresh Releases (≤ 14 days)'}
          </Text>
          <TouchableOpacity onPress={() => void loadDrops()}>
            <RefreshCw size={16} color={c.muted} />
          </TouchableOpacity>
        </View>
        {loadingDrops ? (
          <ActivityIndicator color={c.accent} style={{ marginVertical: 20 }} />
        ) : (
          <View style={{ gap: 2 }}>
            {drops.slice(0, 6).map((tr, i) => (
              <TrackRow
                key={`${tr.id}-${i}`}
                track={tr}
                active={current?.id === tr.id}
                onPress={() => void usePlayer.getState().playQueue(drops, i)}
                onMore={() => usePlayer.getState().setActionTrack(tr)}
              />
            ))}
          </View>
        )}
      </ScrollView>
    </View>
  )
}

const styles = StyleSheet.create({
  pad: { paddingHorizontal: 14, paddingTop: 12, paddingBottom: 28 },
  greetRow: { flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 14 },
  greet: { fontSize: 24, fontWeight: '900', letterSpacing: -0.4, flex: 1 },
  quickGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 16 },
  quickCard: {
    width: '48.8%',
    height: 54,
    borderRadius: 10,
    borderWidth: 1,
    overflow: 'hidden',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8
  },
  quickThumb: { width: 54, height: 54, alignItems: 'center', justifyContent: 'center' },
  hero: {
    borderRadius: 20,
    padding: 15,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    marginBottom: 20
  },
  heroThumb: { width: 64, height: 64, borderRadius: 12 },
  heroPill: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: 4,
    backgroundColor: 'rgba(0,0,0,0.35)',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 99,
    marginBottom: 5
  },
  heroPillText: { color: '#fff', fontSize: 9, fontWeight: '900', letterSpacing: 0.7 },
  heroTitle: { color: '#fff', fontSize: 19, fontWeight: '900' },
  heroSub: { color: 'rgba(255,255,255,0.8)', fontSize: 11, marginTop: 2 },
  heroPlay: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
  secHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8, marginTop: 4 },
  secTitle: { fontSize: 18, fontWeight: '900', marginBottom: 10 },
  shelfRow: { gap: 11, paddingBottom: 20 },
  mixCard: { width: 140, height: 140, borderRadius: 14, overflow: 'hidden', justifyContent: 'flex-end', padding: 8 },
  mixRibbon: { alignSelf: 'flex-start', paddingHorizontal: 8, paddingVertical: 3, borderRadius: 6 },
  mixRibbonText: { color: '#0b0b0b', fontSize: 11, fontWeight: '900' },
  stationCard: { width: 140, height: 140, borderRadius: 14, padding: 10, justifyContent: 'space-between' },
  stationTag: { flexDirection: 'row', alignItems: 'center', alignSelf: 'flex-start', gap: 4, backgroundColor: 'rgba(0,0,0,0.28)', paddingHorizontal: 7, paddingVertical: 3, borderRadius: 99 },
  stationAvatarWrap: { alignItems: 'center', marginBottom: 6 },
  stationAvatar: { width: 76, height: 76, borderRadius: 38, borderWidth: 2, borderColor: 'rgba(255,255,255,0.35)' },
  simCover: { width: 132, height: 132, borderRadius: 14 },
  thisIsCard: { width: 138, height: 158, borderRadius: 14, overflow: 'hidden', backgroundColor: '#fff' },
  thisIsTop: { height: 34, alignItems: 'center', justifyContent: 'center', backgroundColor: '#fff' },
  thisIsTopText: { color: '#000', fontSize: 13, fontWeight: '900', letterSpacing: 0.8 },
  thisIsBottom: { flex: 1, alignItems: 'center', justifyContent: 'flex-end', paddingBottom: 8 },
  thisIsImg: { position: 'absolute', top: -10, width: 82, height: 82, borderRadius: 8 },
  thisIsName: { color: '#000', fontSize: 12, fontWeight: '900', paddingHorizontal: 6 },
  circleAvatar: { width: 96, height: 96, borderRadius: 48 }
})
