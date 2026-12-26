import { LinearGradient } from 'expo-linear-gradient'
import { Heart, MoreHorizontal, Pause, Play, Radio, Shuffle } from 'lucide-react-native'
import React, { useMemo, useState } from 'react'
import { ActivityIndicator, Image, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native'
import type { ArtistTop } from '../lib/ytartist'
import { getYouTubeMusicRadio } from '../lib/ytmusic'
import { useLibrary } from '../store/library'
import { useCurrentTrack, usePlayer } from '../store/player'
import { useColors, useTheme } from '../store/theme'
import type { AlbumSummary, ArtistProfile, Track } from '../types'
import { Cover } from './Cover'
import { MixArtwork } from './MixArtwork'

export const HERO_H = 350
const SHORT_LIST = 5
type DiscTab = 'popular' | 'album' | 'single'

/** 1234567 -> "1,2 млн". Written out because Hermes has no compact number format. */
export function fmtCount(n: number, ru: boolean): string {
  const [v, unit] = n >= 1e9 ? [n / 1e9, ru ? ' млрд' : 'B'] : n >= 1e6 ? [n / 1e6, ru ? ' млн' : 'M'] : n >= 1e3 ? [n / 1e3, ru ? ' тыс.' : 'K'] : [n, '']
  const s = v < 10 && unit ? String(Math.round(v * 10) / 10) : String(Math.round(v))
  return (ru ? s.replace('.', ',') : s) + unit
}

export const albumKind = (a: AlbumSummary, ru: boolean): string =>
  a.recordType === 'single' ? (ru ? 'Сингл' : 'Single') : a.recordType === 'ep' ? 'EP' : ru ? 'Альбом' : 'Album'

const isAlbum = (a: AlbumSummary): boolean => !a.recordType || a.recordType === 'album'

export function ArtistPage({
  name,
  profile,
  top,
  loading,
  heroCover,
  liked,
  onOpenAlbum,
  onOpenArtist,
  onOpenLiked,
  onOpenDiscography
}: {
  name: string
  profile: ArtistProfile | null
  top: ArtistTop | null
  loading: boolean
  heroCover?: string
  liked: Track[]
  onOpenAlbum: (a: AlbumSummary) => void
  onOpenArtist: (name: string, cover?: string) => void
  onOpenLiked: () => void
  onOpenDiscography: () => void
}): JSX.Element {
  const c = useColors()
  const ru = useTheme((s) => s.lang) === 'ru'
  const current = useCurrentTrack()
  const playing = usePlayer((s) => s.playing)
  const [expanded, setExpanded] = useState(false)
  const [aboutOpen, setAboutOpen] = useState(false)
  const [disc, setDisc] = useState<DiscTab>('popular')
  const [radioBusy, setRadioBusy] = useState(false)

  const tracks = top?.tracks.length ? top.tracks : profile?.topTracks ?? []
  const albums = profile?.albums ?? []
  const latest = albums[0]
  const related = top?.related.length ? top.related : profile?.relatedArtists ?? []
  const videos = top?.videos ?? []
  const listeners = top?.monthlyListeners
    ? `${fmtCount(top.monthlyListeners, ru)} ${ru ? 'слушателей за месяц' : 'monthly listeners'}`
    : profile?.fans
      ? `${fmtCount(profile.fans, ru)} ${ru ? 'поклонников' : 'fans'}`
      : ''
  const live = playing && tracks.some((t) => t.id === current?.id)
  const shelf = useMemo(
    () => (disc === 'popular' ? albums : albums.filter((a) => isAlbum(a) === (disc === 'album'))).slice(0, 12),
    [albums, disc]
  )

  const play = (list: Track[], i = 0): void => void usePlayer.getState().playQueue(list, i)
  const playAll = (): void => (live ? void usePlayer.getState().toggle() : play(tracks))
  const shuffleAll = (): void => play([...tracks].sort(() => Math.random() - 0.5))
  const startRadio = async (): Promise<void> => {
    const seed = tracks.find((t) => t.source === 'youtube') ?? tracks[0]
    if (!seed || radioBusy) return
    setRadioBusy(true)
    const more = seed.source === 'youtube' ? await getYouTubeMusicRadio(seed.id.slice(3), 25).catch(() => []) : []
    setRadioBusy(false)
    if (more.length) useLibrary.getState().rememberTracks(more)
    // Without a radio answer the player keeps adding similar tracks after the first one itself.
    play([seed, ...more])
  }

  const discTabs: [DiscTab, string][] = [
    ['popular', ru ? 'Все релизы' : 'All releases'],
    ...(albums.some(isAlbum) ? [['album', ru ? 'Альбомы' : 'Albums'] as [DiscTab, string]] : []),
    ...(albums.some((a) => !isAlbum(a)) ? [['single', ru ? 'Синглы и EP' : 'Singles & EPs'] as [DiscTab, string]] : [])
  ]
  const title = (text: string): JSX.Element => <Text style={[styles.sec, { color: c.fg }]}>{text}</Text>
  const row = { horizontal: true, showsHorizontalScrollIndicator: false, contentContainerStyle: styles.shelf } as const

  return (
    <>
      <View style={styles.hero}>
        {top?.photo || heroCover ? (
          <Image source={{ uri: top?.photo || heroCover }} style={StyleSheet.absoluteFill} resizeMode="cover" />
        ) : (
          <View style={[StyleSheet.absoluteFill, { backgroundColor: c.surface2 }]} />
        )}
        <LinearGradient colors={['rgba(0,0,0,0.35)', 'transparent', 'rgba(0,0,0,0.75)']} locations={[0, 0.35, 1]} style={StyleSheet.absoluteFill} />
        <Text numberOfLines={2} adjustsFontSizeToFit minimumFontScale={0.6} style={styles.name}>{name}</Text>
      </View>

      <View style={styles.pad}>
        {listeners ? <Text style={{ color: c.muted, fontSize: 14, marginTop: 12 }}>{listeners}</Text> : null}
        <View style={styles.actions}>
          {latest && (
            <TouchableOpacity
              accessibilityLabel={ru ? 'Последний релиз' : 'Latest release'}
              onPress={() => onOpenAlbum(latest)}
              style={[styles.latestThumb, { borderColor: c.muted }]}
            >
              <Cover uri={latest.cover} radius={4} style={{ flex: 1 }} />
            </TouchableOpacity>
          )}
          <TouchableOpacity accessibilityLabel={ru ? 'Радио' : 'Radio'} disabled={!tracks.length} onPress={() => void startRadio()} style={styles.icon}>
            {radioBusy ? <ActivityIndicator color={c.muted} /> : <Radio size={24} color={c.muted} />}
          </TouchableOpacity>
          <View style={{ flex: 1 }} />
          <TouchableOpacity accessibilityLabel={ru ? 'Перемешать' : 'Shuffle'} disabled={!tracks.length} onPress={shuffleAll} style={styles.icon}>
            <Shuffle size={24} color={c.fg} />
          </TouchableOpacity>
          <TouchableOpacity
            accessibilityLabel={live ? (ru ? 'Пауза' : 'Pause') : ru ? 'Слушать' : 'Play'}
            disabled={!tracks.length}
            onPress={playAll}
            style={[styles.play, { backgroundColor: c.accent, opacity: tracks.length ? 1 : 0.4 }]}
          >
            {live ? <Pause size={24} color={c.onAccent} fill={c.onAccent} /> : <Play size={24} color={c.onAccent} fill={c.onAccent} style={{ marginLeft: 3 }} />}
          </TouchableOpacity>
        </View>
      </View>

      {loading ? (
        <ActivityIndicator color={c.accent} size="large" style={{ marginVertical: 48 }} />
      ) : (
        <>
          {title(ru ? 'Популярные треки' : 'Popular')}
          {tracks.length ? (
            <View style={styles.pad}>
              {(expanded ? tracks : tracks.slice(0, SHORT_LIST)).map((tr, i) => {
                const on = current?.id === tr.id
                return (
                  <TouchableOpacity
                    key={tr.id}
                    activeOpacity={0.7}
                    onPress={() => play(tracks, i)}
                    onLongPress={() => usePlayer.getState().setActionTrack(tr)}
                    style={styles.track}
                  >
                    <Text style={[styles.num, { color: on ? c.accent : c.fg }]}>{i + 1}</Text>
                    <Cover uri={tr.cover} size={48} radius={4} />
                    <View style={{ flex: 1 }}>
                      <Text numberOfLines={1} style={{ color: on ? c.accent : c.fg, fontSize: 15, fontWeight: '600' }}>{tr.title}</Text>
                      <View style={styles.subRow}>
                        {tr.explicit && <Text style={[styles.e, { backgroundColor: c.muted, color: c.bg }]}>E</Text>}
                        <Text numberOfLines={1} style={{ color: c.muted, fontSize: 13, flexShrink: 1 }}>
                          {tr.playCount ? tr.playCount.toLocaleString(ru ? 'ru-RU' : 'en-US') : tr.artist}
                        </Text>
                      </View>
                    </View>
                    <TouchableOpacity accessibilityLabel={ru ? 'Действия' : 'More'} hitSlop={12} onPress={() => usePlayer.getState().setActionTrack(tr)} style={{ padding: 4 }}>
                      <MoreHorizontal size={20} color={c.muted} />
                    </TouchableOpacity>
                  </TouchableOpacity>
                )
              })}
              {tracks.length > SHORT_LIST && (
                <TouchableOpacity onPress={() => setExpanded((v) => !v)} style={[styles.pill, { alignSelf: 'center', borderWidth: 1, borderColor: c.muted, marginTop: 10 }]}>
                  <Text style={{ color: c.fg, fontSize: 13, fontWeight: '600' }}>{expanded ? (ru ? 'Свернуть' : 'Show less') : ru ? 'Ещё' : 'See more'}</Text>
                </TouchableOpacity>
              )}
            </View>
          ) : (
            <Text style={[styles.pad, { color: c.muted, fontSize: 14 }]}>{ru ? 'Треков пока не нашлось.' : 'No tracks found yet.'}</Text>
          )}

          {liked.length > 0 && (
            <TouchableOpacity activeOpacity={0.75} onPress={onOpenLiked} style={[styles.pad, styles.wideRow, { marginTop: 26 }]}>
              <View>
                <Cover uri={heroCover} size={64} radius={32} />
                <View style={[styles.heart, { backgroundColor: c.accent, borderColor: c.bg }]}>
                  <Heart size={11} color={c.onAccent} fill={c.onAccent} />
                </View>
              </View>
              <View style={{ flex: 1 }}>
                <Text style={{ color: c.fg, fontSize: 16, fontWeight: '600' }}>{ru ? 'Тебе понравилось' : 'Liked by you'}</Text>
                <Text numberOfLines={1} style={{ color: c.muted, fontSize: 13, marginTop: 2 }}>
                  {ru ? `Треков: ${liked.length}` : `${liked.length} tracks`} • {name}
                </Text>
              </View>
            </TouchableOpacity>
          )}

          {latest && (
            <>
              {title(ru ? 'Последний релиз' : 'Latest release')}
              <TouchableOpacity activeOpacity={0.75} onPress={() => onOpenAlbum(latest)} style={[styles.pad, styles.wideRow]}>
                <Cover uri={latest.cover} size={88} radius={6} />
                <View style={{ flex: 1 }}>
                  <Text numberOfLines={2} style={{ color: c.fg, fontSize: 16, fontWeight: '600' }}>{latest.name}</Text>
                  <Text style={{ color: c.muted, fontSize: 13, marginTop: 3 }}>{[albumKind(latest, ru), latest.year].filter(Boolean).join(' • ')}</Text>
                </View>
              </TouchableOpacity>
            </>
          )}

          {albums.length > 1 && (
            <>
              <View style={{ flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between' }}>
                {title(ru ? 'Музыка' : 'Discography')}
                <TouchableOpacity hitSlop={10} onPress={onOpenDiscography} style={{ paddingRight: 16, paddingBottom: 13 }}>
                  <Text style={{ color: c.muted, fontSize: 13, fontWeight: '600' }}>{ru ? 'Показать все' : 'Show all'}</Text>
                </TouchableOpacity>
              </View>
              <ScrollView {...row} contentContainerStyle={[styles.shelf, { gap: 8, marginBottom: 14 }]}>
                {discTabs.map(([id, label]) => (
                  <TouchableOpacity key={id} onPress={() => setDisc(id)} style={[styles.pill, { backgroundColor: disc === id ? c.fg : c.surface2 }]}>
                    <Text style={{ color: disc === id ? c.bg : c.fg, fontSize: 13, fontWeight: '600' }}>{label}</Text>
                  </TouchableOpacity>
                ))}
              </ScrollView>
              <ScrollView key={disc} {...row}>
                {shelf.map((a) => (
                  <TouchableOpacity key={a.id} activeOpacity={0.8} onPress={() => onOpenAlbum(a)} style={{ width: 144 }}>
                    <Cover uri={a.cover} size={144} />
                    <Text numberOfLines={1} style={[styles.cap, { color: c.fg }]}>{a.name}</Text>
                    <Text style={[styles.sub, { color: c.muted }]}>{[a.year, albumKind(a, ru)].filter(Boolean).join(' • ')}</Text>
                  </TouchableOpacity>
                ))}
              </ScrollView>
            </>
          )}

          {tracks.length > 0 && (
            <>
              {title(ru ? `${name} и не только` : `Featuring ${name}`)}
              <ScrollView {...row}>
                <TouchableOpacity activeOpacity={0.8} onPress={() => play(tracks)} style={{ width: 144 }}>
                  <MixArtwork size={144} label={ru ? 'Лучшее' : 'Best of'} word={name} color="#ff9ec4" cover={heroCover} />
                  <Text numberOfLines={2} style={[styles.sub, { color: c.muted, marginTop: 8 }]}>{ru ? 'Самые популярные треки подряд' : 'Top tracks in a row'}</Text>
                </TouchableOpacity>
                <TouchableOpacity activeOpacity={0.8} onPress={() => void startRadio()} style={{ width: 144 }}>
                  <MixArtwork size={144} label={ru ? 'Радио' : 'Radio'} word={name} color="#7fd6d0" cover={related[0]?.cover ?? heroCover} />
                  <Text numberOfLines={2} style={[styles.sub, { color: c.muted, marginTop: 8 }]}>
                    {related.length ? `${related.slice(0, 2).map((a) => a.name).join(', ')} ${ru ? 'и другие' : 'and more'}` : ru ? 'Похожая музыка' : 'Similar music'}
                  </Text>
                </TouchableOpacity>
              </ScrollView>
            </>
          )}

          {videos.length > 0 && (
            <>
              {title(ru ? 'Звук из клипов' : 'Audio from music videos')}
              <ScrollView {...row}>
                {videos.map((v, i) => (
                  <TouchableOpacity key={v.id} activeOpacity={0.8} onPress={() => play(videos, i)} style={{ width: 224 }}>
                    <Cover uri={v.cover} style={{ width: 224, height: 126 }} />
                    <Text numberOfLines={1} style={[styles.cap, { color: c.fg }]}>{v.title}</Text>
                    <Text style={[styles.sub, { color: c.muted }]}>{v.playCount ? `${fmtCount(v.playCount, ru)} ${ru ? 'просмотров' : 'views'}` : v.artist}</Text>
                  </TouchableOpacity>
                ))}
              </ScrollView>
            </>
          )}

          {related.length > 0 && (
            <>
              {title(ru ? 'Поклонникам также нравится' : 'Fans also like')}
              <ScrollView {...row}>
                {related.map((a) => (
                  <TouchableOpacity key={a.name} activeOpacity={0.8} onPress={() => onOpenArtist(a.name, a.cover)} style={{ width: 128 }}>
                    <Cover uri={a.cover} size={128} radius={64} />
                    <Text numberOfLines={1} style={[styles.cap, { color: c.fg, textAlign: 'center' }]}>{a.name}</Text>
                  </TouchableOpacity>
                ))}
              </ScrollView>
            </>
          )}

          {top?.about ? (
            <>
              {title(ru ? 'Об исполнителе' : 'About')}
              <TouchableOpacity activeOpacity={0.9} onPress={() => setAboutOpen((v) => !v)} style={[styles.about, { backgroundColor: c.surface }]}>
                <Cover uri={top.photo || heroCover} radius={0} style={{ width: '100%', height: 210 }} />
                <View style={{ padding: 16 }}>
                  {listeners ? <Text style={{ color: c.fg, fontSize: 16, fontWeight: '600', marginBottom: 6 }}>{listeners}</Text> : null}
                  <Text numberOfLines={aboutOpen ? undefined : 4} style={{ color: c.muted, fontSize: 14, lineHeight: 21 }}>{top.about}</Text>
                  <Text style={{ color: c.fg, fontSize: 13, fontWeight: '600', marginTop: 10 }}>{aboutOpen ? (ru ? 'Свернуть' : 'Less') : ru ? 'Читать дальше' : 'Read more'}</Text>
                </View>
              </TouchableOpacity>
            </>
          ) : null}
        </>
      )}
    </>
  )
}

const styles = StyleSheet.create({
  hero: { height: HERO_H, justifyContent: 'flex-end', overflow: 'hidden' },
  name: { color: '#fff', fontSize: 46, lineHeight: 52, fontWeight: '900', letterSpacing: -1, paddingHorizontal: 16, paddingBottom: 12 },
  pad: { paddingHorizontal: 16 },
  actions: { flexDirection: 'row', alignItems: 'center', gap: 14, marginTop: 14 },
  latestThumb: { width: 38, height: 46, borderRadius: 8, borderWidth: 2, padding: 2 },
  icon: { width: 40, height: 44, alignItems: 'center', justifyContent: 'center' },
  play: { width: 56, height: 56, borderRadius: 28, alignItems: 'center', justifyContent: 'center' },
  sec: { fontSize: 21, fontWeight: '700', letterSpacing: -0.3, paddingHorizontal: 16, marginTop: 30, marginBottom: 12 },
  track: { flexDirection: 'row', alignItems: 'center', gap: 12, height: 62 },
  num: { width: 20, textAlign: 'center', fontSize: 14, fontVariant: ['tabular-nums'] },
  subRow: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 2 },
  e: { fontSize: 9, fontWeight: '700', width: 14, height: 14, lineHeight: 14, borderRadius: 2, textAlign: 'center', overflow: 'hidden' },
  pill: { height: 34, paddingHorizontal: 16, borderRadius: 17, justifyContent: 'center' },
  wideRow: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  heart: { position: 'absolute', right: -3, bottom: -1, width: 26, height: 26, borderRadius: 13, borderWidth: 3, alignItems: 'center', justifyContent: 'center' },
  shelf: { paddingHorizontal: 16, gap: 14 },
  cap: { fontSize: 14, fontWeight: '600', marginTop: 8 },
  sub: { fontSize: 13, lineHeight: 18, marginTop: 1 },
  about: { marginHorizontal: 16, borderRadius: 10, overflow: 'hidden' }
})
