import { LinearGradient } from 'expo-linear-gradient'
import { Flame, Play, RefreshCw } from 'lucide-react-native'
import React, { useEffect, useMemo, useState } from 'react'
import {
  ActivityIndicator,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View
} from 'react-native'
import { BrandLogo } from '../components/BrandLogo'
import { DrawerAvatarButton } from '../components/DrawerAvatarButton'
import { TrackRow } from '../components/TrackRow'
import { getFridayDropsMobile } from '../lib/catalog'
import { searchSoundCloud } from '../lib/soundcloud'
import { searchYouTubeMusic } from '../lib/ytmusic'
import { useLibrary } from '../store/library'
import { useCurrentTrack, usePlayer } from '../store/player'
import { useColors, useTheme } from '../store/theme'
import type { Track } from '../types'

export function HomeScreen({ onOpenDrawer }: { onOpenDrawer?: () => void } = {}): JSX.Element {
  const c = useColors()
  const ru = useTheme((s) => s.lang) === 'ru'
  const recentIds = useLibrary((s) => s.recentIds)
  const likedIds = useLibrary((s) => s.likedIds)
  const tracksById = useLibrary((s) => s.tracksById)
  const current = useCurrentTrack()
  const [drops, setDrops] = useState<Track[]>([])
  const [loading, setLoading] = useState(true)

  const seedArtists = useMemo(() => {
    const counts = new Map<string, number>()
    for (const id of [...recentIds, ...likedIds].slice(0, 40)) {
      const a = tracksById[id]?.artist?.split(/[,&]| feat\.? /i)[0]?.trim()
      if (!a || /^(youtube|soundcloud|unknown)/i.test(a)) continue
      counts.set(a, (counts.get(a) ?? 0) + 1)
    }
    const sorted = [...counts.entries()].sort((a, b) => b[1] - a[1]).map((e) => e[0])
    return sorted.length ? sorted.slice(0, 6) : ['CMH', 'Kai Angel', '9mice', 'OG Buda']
  }, [recentIds, likedIds, tracksById])

  const loadDrops = async (): Promise<void> => {
    setLoading(true)
    try {
      const list = await getFridayDropsMobile(seedArtists, 16)
      useLibrary.getState().rememberTracks(list)
      setDrops(list)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    void loadDrops()
  }, [seedArtists.join('|')])

  const recentTracks = recentIds.map((id) => tracksById[id]).filter(Boolean).slice(0, 12)
  const h = new Date().getHours()
  const greet = ru
    ? h < 5 ? 'Доброй ночи' : h < 12 ? 'Доброе утро' : h < 18 ? 'Добрый день' : 'Добрый вечер'
    : h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening'

  const playDailyMix = async (artist: string): Promise<void> => {
    const [sc, yt] = await Promise.all([
      searchSoundCloud(artist, 8).catch(() => []),
      searchYouTubeMusic(artist, 8).catch(() => [])
    ])
    const list = [...sc, ...yt].slice(0, 16)
    if (list.length) {
      useLibrary.getState().rememberTracks(list)
      await usePlayer.getState().playQueue(list, 0)
    }
  }
  const mixColors = ['#00F5D4', '#FF85B3', '#C6FF5E', '#B8A9FF']

  return (
    <ScrollView style={{ flex: 1 }} contentContainerStyle={styles.pad}>
      <View style={styles.greetRow}>
        {onOpenDrawer && <DrawerAvatarButton onPress={onOpenDrawer} />}
        <BrandLogo color={c.accent} size={28} />
        <Text style={[styles.greet, { color: c.fg, marginBottom: 0, flex: 1 }]} numberOfLines={1}>{greet}</Text>
      </View>

      {/* Friday Drops Hero Card */}
      <TouchableOpacity
        activeOpacity={0.88}
        onPress={() => drops.length > 0 && void usePlayer.getState().playQueue(drops, 0)}
      >
        <LinearGradient colors={['#dc001c', '#8e0019', '#200308']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.hero}>
          <View style={{ flex: 1 }}>
            <View style={styles.heroPill}>
              <Flame size={13} color="#fff" />
              <Text style={styles.heroPillText}>
                {ru ? 'ТОЛЬКО ЗА 14 ДНЕЙ' : 'LAST 14 DAYS'}
              </Text>
            </View>
            <Text style={styles.heroTitle}>
              {ru ? 'Новинки по пятницам' : 'Release Radar'}
            </Text>
            <Text style={styles.heroSub} numberOfLines={2}>
              {seedArtists.slice(0, 3).join(', ')} {ru ? 'и твоя сцена' : '& your scene'}
            </Text>
          </View>
          <View style={[styles.heroPlay, { backgroundColor: c.accent }]}>
            <Play size={22} color="#0b0b0b" fill="#0b0b0b" />
          </View>
        </LinearGradient>
      </TouchableOpacity>

      {/* Made For You horizontal Daily Mixes */}
      <Text style={[styles.secTitle, { color: c.fg, marginBottom: 10 }]}>
        {ru ? 'Только для тебя' : 'Made For You'}
      </Text>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 10, paddingBottom: 18 }}>
        {seedArtists.slice(0, 4).map((artist, i) => (
          <TouchableOpacity
            key={`mix-${artist}-${i}`}
            activeOpacity={0.85}
            onPress={() => void playDailyMix(artist)}
            style={{ width: 132 }}
          >
            <LinearGradient
              colors={[mixColors[i % mixColors.length], '#161622']}
              start={{ x: 0, y: 0 }}
              end={{ x: 0, y: 1 }}
              style={styles.mixCard}
            >
              <View style={[styles.mixRibbon, { backgroundColor: mixColors[i % mixColors.length] }]}>
                <Text style={styles.mixRibbonText}>{ru ? `Микс #${i + 1}` : `Mix #${i + 1}`}</Text>
              </View>
            </LinearGradient>
            <Text numberOfLines={1} style={{ color: c.fg, fontSize: 13, fontWeight: '700', marginTop: 6 }}>
              {artist}
            </Text>
          </TouchableOpacity>
        ))}
      </ScrollView>

      <View style={styles.secHeader}>
        <Text style={[styles.secTitle, { color: c.fg }]}>
          {ru ? 'Свежие релизы (≤ 14 дней)' : 'Fresh Releases (≤ 14 days)'}
        </Text>
        <TouchableOpacity onPress={() => void loadDrops()}>
          <RefreshCw size={16} color={c.muted} />
        </TouchableOpacity>
      </View>

      {loading ? (
        <ActivityIndicator color={c.accent} style={{ marginVertical: 24 }} />
      ) : drops.length === 0 ? (
        <Text style={{ color: c.muted, fontSize: 13, marginBottom: 16 }}>
          {ru ? 'За последние 14 дней новинок не найдено.' : 'No fresh releases found in the last 14 days.'}
        </Text>
      ) : (
        <View style={{ gap: 2 }}>
          {drops.map((tr, i) => (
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

      {recentTracks.length > 0 && (
        <>
          <Text style={[styles.secTitle, { color: c.fg, marginTop: 22, marginBottom: 8 }]}>
            {ru ? 'Недавние треки' : 'Recently Played'}
          </Text>
          <View style={{ gap: 2 }}>
            {recentTracks.map((tr, i) => (
              <TrackRow
                key={`rec-${tr.id}-${i}`}
                track={tr}
                active={current?.id === tr.id}
                onPress={() => void usePlayer.getState().playQueue(recentTracks, i)}
                onMore={() => usePlayer.getState().setActionTrack(tr)}
              />
            ))}
          </View>
        </>
      )}
    </ScrollView>
  )
}

const styles = StyleSheet.create({
  pad: { paddingHorizontal: 14, paddingTop: 14, paddingBottom: 24 },
  greetRow: { flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 16 },
  greet: { fontSize: 28, fontWeight: '900', letterSpacing: -0.5, marginBottom: 16 },
  hero: {
    borderRadius: 22,
    padding: 18,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    marginBottom: 20
  },
  heroPill: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: 4,
    backgroundColor: 'rgba(0,0,0,0.35)',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 99,
    marginBottom: 8
  },
  heroPillText: { color: '#fff', fontSize: 10, fontWeight: '800', letterSpacing: 0.8 },
  heroTitle: { color: '#fff', fontSize: 22, fontWeight: '900' },
  heroSub: { color: 'rgba(255,255,255,0.8)', fontSize: 12, marginTop: 4 },
  heroPlay: { width: 48, height: 48, borderRadius: 24, alignItems: 'center', justifyContent: 'center' },
  secHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 },
  secTitle: { fontSize: 18, fontWeight: '800' },
  mixCard: { width: 132, height: 132, borderRadius: 16, justifyContent: 'flex-end', padding: 8 },
  mixRibbon: { alignSelf: 'flex-start', paddingHorizontal: 8, paddingVertical: 3, borderRadius: 6 },
  mixRibbonText: { color: '#0b0b0b', fontSize: 11, fontWeight: '900' }
})
