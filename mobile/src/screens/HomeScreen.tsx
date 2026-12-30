import { tx } from '../lib/i18n'
import { ChevronsUp, Heart, Pause, Play, RefreshCw } from 'lucide-react-native'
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
import { Cover } from '../components/Cover'
import { DrawerAvatarButton } from '../components/DrawerAvatarButton'
import { MIX_COLORS, MixArtwork } from '../components/MixArtwork'
import { MoodRow } from '../components/Moods'
import { RecapBanner } from '../components/RecapStory'
import { RadioDial } from '../components/RadioDial'
import { TrackRow } from '../components/TrackRow'
import { WaveOrb } from '../components/WaveOrb'
import { getFridayDropsMobile, getMixedArtistTracks, searchArtists } from '../lib/catalog'
import { DISPLAY } from '../lib/fonts'
import { mixMoods } from '../lib/moods'
import { useLibrary } from '../store/library'
import { useCurrentTrack, usePlayer, warmWave } from '../store/player'
import { useSocial } from '../store/social'
import { isBlocked, useTaste } from '../store/taste'
import { WAVE_MODES } from '../lib/waveMode'
import { useColors, useTheme } from '../store/theme'
import type { Track } from '../types'

// Below this many artists of their own the user's taste is unknown: show no artists at all
const MIN_TASTE_ARTISTS = 3

function primaryArtist(tr: Track | undefined): string {
  const name = tr?.artist?.split(/[,&]| feat\.? | ft\.? /i)[0]?.trim() ?? ''
  return /^(youtube|soundcloud|unknown)/i.test(name) ? '' : name
}

const artistPhotoCache = new Map<string, string | null>()

export function HomeScreen({ onOpenDrawer }: { onOpenDrawer?: () => void } = {}): JSX.Element {
  const [onScreen, setOnScreen] = useState(true) // the orb rests while scrolled away
  const c = useColors()
  const ru = useTheme((s) => s.lang) === 'ru'
  const recentIds = useLibrary((s) => s.recentIds)
  const likedIds = useLibrary((s) => s.likedIds)
  const playlists = useLibrary((s) => s.playlists)
  const tracksById = useLibrary((s) => s.tracksById)
  const current = useCurrentTrack()
  const blocked = useTaste((s) => s.blocked)

  const [drops, setDrops] = useState<Track[]>([])
  const [loadingDrops, setLoadingDrops] = useState(true)
  const myName = useSocial((s) => s.status?.profile?.displayName?.trim())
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
      if (!tr?.artist || isBlocked(tr)) return
      const name = primaryArtist(tr)
      if (!name) return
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
    return sorted.length >= MIN_TASTE_ARTISTS ? sorted : []
  }, [recentIds, likedIds, tracksById, blocked])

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
    if (likedIds.length > 0) items.push({
      id: 'liked',
      title: tx('Любимые треки', 'Liked Songs'),
      liked: true,
      onPress: () =>
        openDetail({
          kind: 'collection',
          collectionType: 'liked',
          id: 'liked',
          title: tx('Любимые треки', 'Liked Songs')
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
    // Recently played artists, newest first: empty for a new account
    const recentArtists = new Map<string, { name: string; cover?: string }>()
    for (const id of recentIds) {
      const name = primaryArtist(tracksById[id])
      if (name && !recentArtists.has(name.toLowerCase())) recentArtists.set(name.toLowerCase(), { name, cover: tracksById[id]?.cover })
    }
    for (const a of recentArtists.values()) {
      if (items.length >= 8) break
      const artCover = getCover(a.name, a.cover)
      items.push({
        id: `ar:${a.name}`,
        title: a.name,
        cover: artCover,
        onPress: () => openDetail({ kind: 'artist', name: a.name, cover: artCover })
      })
    }
    // an even number keeps the two columns level
    return items.length > 2 ? items.slice(0, Math.min(8, items.length - (items.length % 2))) : items
  }, [likedIds, playlists, tracksById, recentIds, artistPhotos, ru, openDetail])

  const similarArtists = topArtists.slice(1, 7)
  const leadArtist = topArtists[0]
  const matesOf = (name: string): string[] => topArtists.filter((x) => x.name !== name).slice(0, 2).map((x) => x.name)
  const dropCovers = drops.filter((d) => d.cover).slice(0, 4)

  const openMix = (type: 'mix' | 'station', a: { name: string; cover?: string }, title: string, accent: string): void => {
    const mates = matesOf(a.name)
    openDetail({
      kind: 'collection',
      collectionType: type,
      id: `${type}-${a.name}`,
      title,
      subtitle: [a.name, ...mates].join(', '),
      cover: getCover(a.name, a.cover),
      accent,
      seedArtists: [a.name, ...mates]
    })
  }

  const openFriday = (): void =>
    openDetail({
      kind: 'collection',
      collectionType: 'friday',
      id: 'friday-drops',
      title: tx('Пятничные новинки', 'Release Radar'),
      subtitle: tx('Свежие релизы за две недели', 'Fresh releases from the last two weeks'),
      cover: dropCovers[0]?.cover,
      tracks: drops.length ? drops : undefined,
      seedArtists: seedNames
    })

  // Fresh releases grouped by day, newest first
  const dropDays = useMemo(() => {
    const days = new Map<string, Track[]>()
    for (const tr of drops.slice(0, 8)) {
      const k = tr.releaseDate ?? ''
      days.set(k, [...(days.get(k) ?? []), tr])
    }
    return [...days.entries()]
  }, [drops])

  return (
    <ScrollView style={{ flex: 1 }} contentContainerStyle={styles.pad} scrollEventThrottle={200} onScroll={(e) => setOnScreen(e.nativeEvent.contentOffset.y < 220)}>
      <View style={styles.greetRow}>
        {onOpenDrawer && <DrawerAvatarButton onPress={onOpenDrawer} />}
        <BrandLogo color={c.accent} size={28} />
        <Text style={[styles.greet, { color: c.fg }]} numberOfLines={1}>{greet}</Text>
      </View>

      <WaveBanner onScreen={onScreen} />
      <WaveTuning />

      <TouchableOpacity accessibilityRole="button" activeOpacity={0.85} onPress={() => usePlayer.getState().openFeed()} style={[styles.feed, { backgroundColor: c.surface }]}>
        <View style={[styles.feedIcon, { backgroundColor: c.accent }]}>
          <ChevronsUp size={22} color={c.onAccent} />
        </View>
        <View style={{ flex: 1 }}>
          <Text style={{ color: c.fg, fontSize: 16, fontWeight: '800' }}>{tx('Лента новых песен', 'Feed of new songs')}</Text>
          <Text style={{ color: c.muted, fontSize: 13, marginTop: 2 }}>{tx('Листай вверх и лайкай, волна подстроится', 'Swipe up and like, the wave will learn')}</Text>
        </View>
      </TouchableOpacity>

      {quickItems.length > 0 && <View style={styles.quickGrid}>
        {quickItems.map((it) => (
          <TouchableOpacity key={it.id} activeOpacity={0.8} onPress={it.onPress} style={[styles.quickCard, { backgroundColor: c.surface }]}>
            {it.liked ? (
              <View style={[styles.quickThumb, { backgroundColor: '#5b3fd6' }]}>
                <Heart size={20} color="#fff" fill="#fff" />
              </View>
            ) : (
              <Cover uri={it.cover} size={54} radius={0} />
            )}
            <Text numberOfLines={2} style={{ color: c.fg, fontSize: 13, lineHeight: 16, fontWeight: '600', flex: 1, paddingRight: 8 }}>
              {it.title}
            </Text>
          </TouchableOpacity>
        ))}
      </View>}

      <RecapBanner />

      <TouchableOpacity activeOpacity={0.9} onPress={openFriday} style={styles.friday}>
        {dropCovers.length > 0 && (
          <View style={styles.fridayCovers}>
            {dropCovers.map((d) => (
              <Cover key={d.id} uri={d.cover} radius={0} style={{ flex: 1, height: 92 }} />
            ))}
          </View>
        )}
        <View style={styles.fridayBody}>
          <View style={{ flex: 1 }}>
            <Text style={styles.fridayTitle}>{tx('Пятничные новинки', 'Release Radar')}</Text>
            <Text numberOfLines={1} style={styles.fridaySub}>
              {loadingDrops
                ? tx('Ищем свежие релизы…', 'Looking for fresh releases…')
                : topArtists.length === 0
                  ? tx('Популярное за две недели', 'Popular from the last two weeks')
                  : tx('Свежие релизы за две недели', 'Fresh releases from the last two weeks')}
            </Text>
          </View>
          <TouchableOpacity
            hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
            disabled={!drops.length}
            onPress={() => void usePlayer.getState().playQueue(drops, 0, true)}
            style={[styles.fridayPlay, { opacity: drops.length ? 1 : 0.6 }]}
          >
            <Play size={20} color="#c4122a" fill="#c4122a" style={{ marginLeft: 2 }} />
          </TouchableOpacity>
        </View>
      </TouchableOpacity>

      <MoodRow />

      {topArtists.length === 0 ? (
        <View style={{ marginTop: 24, borderRadius: 16, padding: 18, backgroundColor: c.surface }}>
          <Text style={{ color: c.fg, fontSize: 17, fontWeight: '700' }}>{tx('Здесь появятся твои миксы', 'Your mixes will show up here')}</Text>
          <Text style={{ color: c.muted, fontSize: 14, lineHeight: 20, marginTop: 6 }}>
            {tx('Послушай или лайкни треки хотя бы трёх исполнителей, и SoundHub соберёт миксы и радио под твой вкус.', 'Play or like tracks by at least three artists and SoundHub will build mixes and radio around your taste.')}
          </Text>
        </View>
      ) : (
      <>
      <Text style={[styles.secTitle, { color: c.fg }]}>{(tx('Только для тебя', 'Made for you')) + (myName ? `, ${myName}` : '')}</Text>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.shelf} contentContainerStyle={styles.shelfRow}>
        {topArtists.slice(0, 4).map((a, i) => (
          <TouchableOpacity
            key={a.name}
            activeOpacity={0.85}
            onPress={() => openMix('mix', a, tx('Микс дня {0}', 'Daily Mix {0}', i + 1), MIX_COLORS[i])}
            style={{ width: 124 }}
          >
            <MixArtwork size={124} label={tx('Микс дня', 'Daily mix')} word={String(i + 1)} color={MIX_COLORS[i]} cover={getCover(a.name, a.cover)} />
            <Text numberOfLines={2} style={[styles.caption, { color: c.muted }]}>{[a.name, ...matesOf(a.name)].join(', ')}</Text>
          </TouchableOpacity>
        ))}
      </ScrollView>

      <Text style={[styles.secTitle, { color: c.fg }]}>{tx('Твои миксы под настроение', 'Your mood mixes')}</Text>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.shelf} contentContainerStyle={styles.shelfRow}>
        {mixMoods().map((m, i) => {
          const a = topArtists[i % topArtists.length]
          const title = tx(m.ru, m.en)
          return (
            <TouchableOpacity
              key={m.id}
              activeOpacity={0.85}
              onPress={() =>
                openDetail({ kind: 'collection', collectionType: 'mix', id: `mood-${m.id}`, moodId: m.id, title, subtitle: tx('Твои артисты и похожие', 'Your artists and similar'), cover: getCover(a.name, a.cover), accent: m.color })
              }
            >
              <MixArtwork size={124} label={tx('Твой микс', 'Your mix')} word={title} color={m.color} cover={getCover(a.name, a.cover)} />
            </TouchableOpacity>
          )
        })}
      </ScrollView>

      <Text style={[styles.secTitle, { color: c.fg }]}>{tx('Радио по артисту', 'Artist radio')}</Text>
      <RadioDial
        stations={topArtists.slice(0, 8).map((a) => ({ name: a.name, cover: getCover(a.name, a.cover), mates: matesOf(a.name) }))}
        onOpen={(s) => openMix('station', s, tx('{0}: радио', '{0} radio', s.name), c.accent)}
        onPlay={async (s) => {
          const res = await getMixedArtistTracks([s.name, ...s.mates], 24).catch(() => null)
          if (!res?.tracks.length) return openMix('station', s, tx('{0}: радио', '{0} radio', s.name), c.accent)
          useLibrary.getState().rememberTracks(res.tracks)
          await usePlayer.getState().playQueue(res.tracks, 0, true)
        }}
      />
      </>
      )}

      <View style={styles.secHeader}>
        <Text style={[styles.secTitle, { color: c.fg, marginTop: 0, marginBottom: 0 }]}>{tx('Свежие релизы', 'Fresh releases')}</Text>
        <TouchableOpacity accessibilityLabel={tx('Обновить', 'Refresh')} hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }} onPress={() => void loadDrops()}>
          <RefreshCw size={17} color={c.muted} />
        </TouchableOpacity>
      </View>
      {loadingDrops ? (
        <ActivityIndicator color={c.accent} style={{ marginVertical: 20 }} />
      ) : dropDays.length === 0 ? (
        <Text style={{ color: c.muted, fontSize: 14 }}>{tx('Не получилось загрузить релизы. Проверь интернет и нажми «Обновить» справа.', 'Could not load releases. Check your connection and tap Refresh.')}</Text>
      ) : (
        dropDays.map(([day, list]) => {
          const { num, word } = dayParts(day, ru)
          return (
            <View key={day} style={[styles.day, { borderTopColor: c.surface2 }]}>
              <View style={{ width: 62, paddingTop: 5 }}>
                <Text style={{ color: c.fg, fontFamily: DISPLAY, fontSize: 21 }}>{num}</Text>
                <Text style={{ color: c.muted, fontSize: 12 }}>{word}</Text>
              </View>
              <View style={{ flex: 1 }}>
                {list.map((tr) => (
                  <TrackRow
                    key={tr.id}
                    track={{ ...tr, releaseDate: undefined }}
                    active={current?.id === tr.id}
                    onPress={() => void usePlayer.getState().playQueue(drops, Math.max(0, drops.indexOf(tr)))}
                    onMore={() => usePlayer.getState().setActionTrack(tr)}
                  />
                ))}
              </View>
            </View>
          )
        })
      )}

      {leadArtist && similarArtists.length > 0 && (
        <>
          <Text style={[styles.secTitle, { color: c.fg }]}>{tx('Похоже на: {0}', 'More like {0}', leadArtist.name)}</Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.shelf} contentContainerStyle={styles.shelfRow}>
            {similarArtists.map((a) => (
              <TouchableOpacity key={a.name} activeOpacity={0.85} onPress={() => openDetail({ kind: 'artist', name: a.name, cover: getCover(a.name, a.cover) })} style={{ width: 116 }}>
                <Cover uri={getCover(a.name, a.cover)} size={116} radius={58} />
                <Text numberOfLines={1} style={[styles.caption, { color: c.fg, fontWeight: '600', textAlign: 'center' }]}>{a.name}</Text>
              </TouchableOpacity>
            ))}
          </ScrollView>
        </>
      )}

      {topArtists.length > 0 && (
      <>
      <Text style={[styles.secTitle, { color: c.fg }]}>{tx('Лучшие треки', 'Best of artists')}</Text>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.shelf} contentContainerStyle={styles.shelfRow}>
        {topArtists.slice(0, 6).map((a, i) => (
          <TouchableOpacity key={a.name} activeOpacity={0.85} onPress={() =>
            openDetail({
              kind: 'collection',
              collectionType: 'custom',
              id: `best-${a.name}`,
              title: tx('Лучшее: {0}', 'Best of {0}', a.name),
              cover: getCover(a.name, a.cover),
              accent: MIX_COLORS[(i + 4) % MIX_COLORS.length],
              seedArtists: [a.name]
            })
          }>
            <MixArtwork size={124} label={tx('Лучшее', 'Best of')} word={a.name} color={MIX_COLORS[(i + 4) % MIX_COLORS.length]} cover={getCover(a.name, a.cover)} />
          </TouchableOpacity>
        ))}
      </ScrollView>
      </>
      )}
    </ScrollView>
  )
}

// Heights of the bars, the same every time: this is a drawing, not a real spectrum
const WAVE_BARS = Array.from({ length: 26 }, (_, i) => 12 + Math.round(40 * Math.abs(Math.sin(i * 0.55) * Math.cos(i * 0.17 + 0.6))))

/** One button for endless music around the user's taste. */
function WaveBanner({ onScreen }: { onScreen: boolean }): JSX.Element {
  const c = useColors()
  const ru = useTheme((s) => s.lang) === 'ru'
  const wave = usePlayer((s) => s.wave)
  const playing = usePlayer((s) => s.wave && s.playing)
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState(false)
  const [noGl, setNoGl] = useState(false)
  const effect = useTheme((s) => s.waveEffect) && !noGl
  const covered = usePlayer((s) => s.fullPlayerOpen)
  useEffect(() => {
    if (wave) return
    const go = (): void => void warmWave()
    if (useLibrary.persist.hasHydrated()) return go()
    return useLibrary.persist.onFinishHydration(go)
  }, [wave])
  const track = usePlayer((s) => (s.wave ? s.queue[s.index] : undefined))

  const press = async (): Promise<void> => {
    if (busy) return
    if (wave) return usePlayer.getState().toggle()
    setBusy(true)
    setFailed(false)
    const ok = await usePlayer.getState().playWave().catch(() => false)
    setBusy(false)
    setFailed(!ok)
  }

  const problem = tx('Не вышло, проверь интернет', 'Failed, check your connection')
  if (effect)
    return (
      <TouchableOpacity activeOpacity={0.85} accessibilityRole="button" accessibilityLabel={tx('Моя волна', 'My wave')} onPress={() => void press()} style={[styles.orb, { backgroundColor: c.surface, borderColor: c.border }]}>
        <View pointerEvents="none" style={styles.orbArt}>
          <WaveOrb playing={playing} visible={onScreen && !covered} accent={c.accent} onFail={() => setNoGl(true)} />
        </View>
        <Text style={{ color: c.muted, fontSize: 10, fontWeight: '800', letterSpacing: 1.2 }}>{tx('Бесконечный поток', 'Endless stream').toUpperCase()}</Text>
        <Text style={{ color: c.fg, fontSize: 21, fontFamily: DISPLAY, marginTop: 4 }}>{tx('Моя волна', 'My wave')}</Text>
        <Text numberOfLines={1} style={{ color: c.muted, fontSize: 12, marginTop: 4, maxWidth: '66%' }}>
          {failed ? problem : track ? `${track.artist} · ${track.title}` : tx('Музыка под твой вкус', 'Music around your taste')}
        </Text>
        <View style={[styles.wavePlay, { backgroundColor: c.accent, marginTop: 12 }]}>
          {busy ? <ActivityIndicator color={c.onAccent} /> : playing ? <Pause size={20} color={c.onAccent} fill={c.onAccent} /> : <Play size={20} color={c.onAccent} fill={c.onAccent} style={{ marginLeft: 2 }} />}
        </View>
      </TouchableOpacity>
    )

  return (
    <TouchableOpacity activeOpacity={0.85} accessibilityRole="button" accessibilityLabel={tx('Моя волна', 'My wave')} onPress={() => void press()} style={[styles.wave, { backgroundColor: c.surface }]}>
      <View style={[styles.wavePlay, { backgroundColor: c.accent }]}>
        {busy ? (
          <ActivityIndicator color={c.onAccent} />
        ) : playing ? (
          <Pause size={20} color={c.onAccent} fill={c.onAccent} />
        ) : (
          <Play size={20} color={c.onAccent} fill={c.onAccent} style={{ marginLeft: 2 }} />
        )}
      </View>
      <View style={{ flexShrink: 1 }}>
        <Text style={{ color: c.fg, fontSize: 19, fontWeight: '900' }}>{tx('Моя волна', 'My wave')}</Text>
        <Text style={{ color: c.muted, fontSize: 13, marginTop: 2 }}>
          {failed ? problem : tx('Музыка под твой вкус', 'Music around your taste')}
        </Text>
      </View>
      <View style={styles.waveBars}>
        {WAVE_BARS.map((h, i) => (
          <View key={i} style={{ width: 3, height: h, borderRadius: 2, backgroundColor: playing ? c.accent : c.surface2 }} />
        ))}
      </View>
    </TouchableOpacity>
  )
}

/** One tuning at a time; pressing the chosen one again brings the usual wave back. */
function WaveTuning(): JSX.Element {
  const c = useColors()
  const ru = useTheme((s) => s.lang) === 'ru'
  const mode = useTaste((s) => s.waveMode)
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginHorizontal: -16, marginBottom: 18, flexGrow: 0 }} contentContainerStyle={{ paddingHorizontal: 16, gap: 8 }}>
      {WAVE_MODES.map((m) => {
        const on = mode === m.id
        return (
          <TouchableOpacity key={m.id} accessibilityRole="button" accessibilityState={{ selected: on }} onPress={() => void usePlayer.getState().tuneWave(on ? 'all' : m.id)} style={{ height: 36, borderRadius: 18, paddingHorizontal: 15, justifyContent: 'center', backgroundColor: on ? c.fg : c.surface2 }}>
            <Text style={{ color: on ? c.bg : c.fg, fontSize: 13, fontWeight: '700' }}>{tx(m.ru, m.en)}</Text>
          </TouchableOpacity>
        )
      })}
    </ScrollView>
  )
}

function dayParts(iso: string, ru: boolean): { num: string; word: string } {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso)
  if (!m) return { num: '—', word: '' }
  const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]))
  const now = new Date()
  const diff = Math.round((new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime() - d.getTime()) / 86_400_000)
  const months = ru
    ? ['января', 'февраля', 'марта', 'апреля', 'мая', 'июня', 'июля', 'августа', 'сентября', 'октября', 'ноября', 'декабря']
    : ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
  const word = diff === 0 ? (tx('сегодня', 'today')) : diff === 1 ? (tx('вчера', 'yesterday')) : months[d.getMonth()]
  return { num: String(d.getDate()), word }
}

const styles = StyleSheet.create({
  pad: { paddingHorizontal: 16, paddingTop: 10, paddingBottom: 28 },
  greetRow: { flexDirection: 'row', alignItems: 'center', gap: 11, marginBottom: 16 },
  greet: { fontSize: 19, fontFamily: DISPLAY, letterSpacing: -0.4, flex: 1 },
  quickGrid: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', rowGap: 7 },
  quickCard: { width: '49%', height: 54, borderRadius: 14, overflow: 'hidden', flexDirection: 'row', alignItems: 'center', gap: 10 },
  quickThumb: { width: 54, height: 54, alignItems: 'center', justifyContent: 'center' },
  orb: { height: 178, borderRadius: 22, borderWidth: 1, overflow: 'hidden', justifyContent: 'flex-end', padding: 16, marginBottom: 4 },
  orbArt: { position: 'absolute', right: -56, top: -31, width: 240, height: 240 },
  wave: { marginBottom: 16, height: 84, borderRadius: 18, overflow: 'hidden', flexDirection: 'row', alignItems: 'center', gap: 13, paddingLeft: 14 },
  feed: { flexDirection: 'row', alignItems: 'center', gap: 13, borderRadius: 18, padding: 12, marginBottom: 18 },
  feedIcon: { width: 42, height: 42, borderRadius: 21, alignItems: 'center', justifyContent: 'center' },
  wavePlay: { width: 46, height: 46, borderRadius: 23, alignItems: 'center', justifyContent: 'center' },
  waveBars: { flex: 1, height: '100%', flexDirection: 'row', alignItems: 'center', justifyContent: 'flex-start', gap: 4, overflow: 'hidden' },
  friday: { marginTop: 16, borderRadius: 8, overflow: 'hidden', backgroundColor: '#c4122a' },
  fridayCovers: { flexDirection: 'row', gap: 2 },
  fridayBody: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 14, paddingVertical: 14 },
  fridayTitle: { color: '#fff', fontSize: 20, fontWeight: '900' },
  fridaySub: { color: 'rgba(255,255,255,0.85)', fontSize: 13, marginTop: 2 },
  fridayPlay: { width: 46, height: 46, borderRadius: 23, backgroundColor: '#fff', alignItems: 'center', justifyContent: 'center' },
  secTitle: { fontSize: 19, fontWeight: '900', marginTop: 28, marginBottom: 12 },
  secHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 28, marginBottom: 12 },
  shelf: { marginHorizontal: -16 },
  shelfRow: { gap: 11, paddingHorizontal: 16 },
  caption: { fontSize: 13, lineHeight: 17, marginTop: 8 },
  day: { flexDirection: 'row', borderTopWidth: 1, paddingVertical: 8 }
})
