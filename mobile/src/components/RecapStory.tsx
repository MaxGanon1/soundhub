import { tx } from '../lib/i18n'
import { localeTag } from '../lib/i18n'
import { ChevronRight, Play, X } from 'lucide-react-native'
import React, { useEffect, useMemo, useState } from 'react'
import { Modal, Pressable, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native'
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context'
import { searchArtists } from '../lib/catalog'
import { DISPLAY } from '../lib/fonts'
import {
  buildRecap, currentRecapPeriod, dayName, form, isRunning, minutesText, periodName, recapPeriods, recapTitle, type Recap
} from '../lib/recap'
import { usePlayer } from '../store/player'
import { allMonths, syncRecap, useAllMonths } from '../store/recap'
import { useColors, useTheme } from '../store/theme'
import { Cover } from './Cover'

type Slide = { bg: string; fg: string; body: JSX.Element }

function buildSlides(r: Recap, photo: string | undefined, ru: boolean): Slide[] {
  const year = r.period.length === 4
  const minutes = Math.max(1, Math.round(r.seconds / 60))
  const hours = Math.floor(minutes / 60)
  const top = r.artists[0]
  const title = recapTitle(r.period, ru)
  const playTop = (i = 0): void =>
    void usePlayer.getState().playQueue(r.tracks.map((t) => ({ ...t.track, source: t.track.source as 'youtube', addedAt: Date.now() })), i)
  const text = (fg: string, size: number, weight: '400' | '600' | '700' = '400') => ({ color: fg, fontSize: size, lineHeight: Math.round(size * 1.35), fontWeight: weight })
  const big = (fg: string, size: number) => ({ color: fg, fontFamily: DISPLAY, fontSize: size, lineHeight: Math.round(size * 1.15), letterSpacing: -size * 0.03 })

  const o = '#160500'
  const l = '#111500'
  const w = '#ffffff'
  const p = '#2a0714'
  const t = '#001a17'
  const slides: (Slide | false | undefined)[] = [
    {
      bg: '#ff5b2e',
      fg: o,
      body: (
        <>
          <Text style={text(o, 20, '700')}>{title}</Text>
          <Text numberOfLines={1} adjustsFontSizeToFit style={[big(o, 88), { marginTop: 18 }]}>{minutes.toLocaleString(localeTag())}</Text>
          <Text style={[text(o, 20, '700'), { marginTop: 10 }]}>{tx('{0} музыки', 'minutes of music', form(minutes, 'минута', 'минуты', 'минут'))}</Text>
          <Text style={[text(o, 16), { marginTop: 12 }]}>
            {hours >= 2 ? (tx('Это {0} {1} подряд. ', 'That is {0} hours in a row. ', hours, form(hours, 'час', 'часа', 'часов'))) : ''}
            {isRunning(r.period)
              ? tx('{1} ещё идёт, так что это не конец.', '{0} is not over yet.', periodName(r.period, false), periodName(r.period, true))
              : ''}
          </Text>
        </>
      )
    },
    top && {
      bg: '#d7ff3e',
      fg: l,
      body: (
        <>
          <Cover uri={photo ?? top.cover} size={236} radius={118} />
          <Text style={[text(l, 18, '700'), { marginTop: 32 }]}>{year ? tx('Исполнитель года', 'Artist of the year') : tx('Исполнитель месяца', 'Artist of the month')}</Text>
          <Text numberOfLines={3} adjustsFontSizeToFit style={[big(l, 42), { marginTop: 8 }]}>{top.name}</Text>
          {top.seconds >= 60 && <Text style={[text(l, 17), { marginTop: 10 }]}>{tx('{1} вместе', '{0} together', minutesText(top.seconds, false), minutesText(top.seconds, true))}</Text>}
        </>
      )
    },
    r.tracks.length > 0 && {
      bg: '#5b3fd6',
      fg: w,
      body: (
        <>
          <Text style={big(w, 34)}>{year ? tx('Треки года', 'Top songs') : tx('Треки месяца', 'Top songs')}</Text>
          <View style={{ marginTop: 20, gap: 14 }}>
            {r.tracks.map((x, i) => (
              <TouchableOpacity key={x.track.id} activeOpacity={0.7} onPress={() => playTop(i)} style={styles.track}>
                <Text style={[big(w, 20), { width: 24 }]}>{i + 1}</Text>
                <Cover uri={x.track.cover} size={52} />
                <View style={{ flex: 1 }}>
                  <Text numberOfLines={1} style={text(w, 16, '600')}>{x.track.title}</Text>
                  <Text numberOfLines={1} style={text('#ffffffbf', 14)}>
                    {x.track.artist}{x.seconds >= 60 ? ` • ${minutesText(x.seconds, ru)}` : ''}
                  </Text>
                </View>
              </TouchableOpacity>
            ))}
          </View>
          <TouchableOpacity activeOpacity={0.8} onPress={() => playTop()} style={styles.play}>
            <Play size={17} color="#000" fill="#000" />
            <Text style={text('#000000', 16, '700')}>{tx('Включить', 'Play')}</Text>
          </TouchableOpacity>
        </>
      )
    },
    r.artists.length > 1 && {
      bg: '#ffb3d1',
      fg: p,
      body: (
        <>
          <Text style={big(p, 34)}>{tx('Кого слушали чаще всего', 'Top artists')}</Text>
          <View style={{ marginTop: 26, gap: 20 }}>
            {r.artists.map((a, i) => (
              <View key={a.name}>
                <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 12 }}>
                  <Text numberOfLines={1} style={[text(p, 20, '700'), { flex: 1 }]}>{i + 1}. {a.name}</Text>
                  {a.seconds >= 60 && <Text style={text(p, 14)}>{minutesText(a.seconds, ru)}</Text>}
                </View>
                <View style={{ height: 9, borderRadius: 5, marginTop: 6, backgroundColor: p, width: `${Math.max(3, (a.seconds / Math.max(1, r.artists[0].seconds)) * 100)}%` }} />
              </View>
            ))}
          </View>
        </>
      )
    },
    r.bestDay && r.bestDay.seconds >= 60 && {
      bg: '#1fb7a6',
      fg: t,
      body: (
        <>
          <Text style={text(t, 20, '700')}>{tx('Самый музыкальный день', 'Your most musical day')}</Text>
          <Text numberOfLines={2} adjustsFontSizeToFit style={[big(t, 52), { marginTop: 14 }]}>{dayName(r.bestDay.date, ru)}</Text>
          <Text style={[text(t, 20, '700'), { marginTop: 16 }]}>{minutesText(r.bestDay.seconds, ru)}</Text>
          {r.activeDays > 1 && (
            <Text style={[text(t, 16), { marginTop: 8 }]}>
              {tx('А всего музыка играла {0} {1}.', 'Music was playing on {0} days.', r.activeDays, form(r.activeDays, 'день', 'дня', 'дней'))}
            </Text>
          )}
        </>
      )
    },
    {
      bg: '#101012',
      fg: w,
      body: (
        <>
          <Text style={big(w, 32)}>{title}</Text>
          <Text style={[text('#d7ff3e', 18, '700'), { marginTop: 6 }]}>{minutesText(r.seconds, ru)}</Text>
          {r.tracks.length > 0 && (
            <View style={{ flexDirection: 'row', gap: 6, marginTop: 20 }}>
              {r.tracks.map((x) => <Cover key={x.track.id} uri={x.track.cover} style={{ flex: 1, aspectRatio: 1 }} />)}
            </View>
          )}
          <View style={{ flexDirection: 'row', gap: 18, marginTop: 24 }}>
            {([[tx('Исполнители', 'Artists'), r.artists.map((a) => a.name)], [tx('Треки', 'Songs'), r.tracks.map((x) => x.track.title)]] as const).map(
              ([head, names]) => (
                <View key={head} style={{ flex: 1 }}>
                  <Text style={[text('#ffffff99', 14), { marginBottom: 6 }]}>{head}</Text>
                  {names.map((n, i) => <Text key={i} numberOfLines={1} style={[text(w, 15, '600'), { paddingVertical: 4 }]}>{i + 1}. {n}</Text>)}
                </View>
              )
            )}
          </View>
          <Text style={[text('#ffffff99', 14), { marginTop: 26 }]}>SoundHub</Text>
        </>
      )
    }
  ]
  return slides.filter(Boolean) as Slide[]
}

function RecapStory({ period, onClose }: { period: string; onClose: () => void }): JSX.Element {
  const ru = useTheme((s) => s.lang) === 'ru'
  // a copy: the numbers must not jump while the story is open
  const [recap, setRecap] = useState(() => buildRecap(allMonths(), period))
  const [photo, setPhoto] = useState<string>()
  const [i, setI] = useState(0)
  const slides = useMemo(() => buildSlides(recap, photo, ru), [recap, photo, ru])
  const last = slides.length - 1
  const step = (d: number): void => (i + d > last ? onClose() : setI(Math.max(0, i + d)))

  useEffect(() => {
    let alive = true
    void syncRecap().then(() => alive && setRecap(buildRecap(allMonths(), period)))
    return () => {
      alive = false
    }
  }, [period])
  const topName = recap.artists[0]?.name
  useEffect(() => {
    if (topName) searchArtists(topName, 1).then((a) => setPhoto(a[0]?.cover || undefined)).catch(() => undefined)
  }, [topName])

  const s = slides[Math.min(i, last)]
  return (
    <Modal visible animationType="fade" onRequestClose={onClose}>
      <SafeAreaProvider>
        <SafeAreaView style={{ flex: 1, backgroundColor: s.bg }}>
          <View style={styles.top}>
            {slides.map((_, n) => (
              <View key={n} style={{ flex: 1, height: 4, borderRadius: 2, backgroundColor: s.fg, opacity: n <= i ? 1 : 0.25 }} />
            ))}
            <TouchableOpacity accessibilityLabel={tx('Закрыть', 'Close')} hitSlop={14} onPress={onClose} style={{ marginLeft: 10 }}>
              <X size={26} color={s.fg} />
            </TouchableOpacity>
          </View>
          <ScrollView key={i} style={{ flex: 1 }} contentContainerStyle={styles.body}>
            {/* tap the left third to go back, anywhere else to go on */}
            <View style={[StyleSheet.absoluteFill, { flexDirection: 'row' }]}>
              <Pressable accessibilityLabel={tx('Назад', 'Back')} style={{ flex: 1 }} onPress={() => step(-1)} />
              <Pressable accessibilityLabel={tx('Дальше', 'Next')} style={{ flex: 2 }} onPress={() => step(1)} />
            </View>
            <View pointerEvents="box-none">{s.body}</View>
          </ScrollView>
        </SafeAreaView>
      </SafeAreaProvider>
    </Modal>
  )
}

/** Buttons with every available recap (stats page). */
export function RecapList(): JSX.Element {
  const c = useColors()
  const ru = useTheme((s) => s.lang) === 'ru'
  const all = useAllMonths()
  const periods = useMemo(() => recapPeriods(all), [all])
  const [open, setOpen] = useState<string | null>(null)
  useEffect(() => void syncRecap(), [])
  return (
    <View style={{ marginBottom: 26 }}>
      <Text style={{ color: c.fg, fontSize: 20, fontWeight: '700', marginBottom: 12 }}>{tx('Итоги', 'Recaps')}</Text>
      {periods.length === 0 ? (
        <Text style={{ color: c.muted, fontSize: 14 }}>{tx('Появятся, когда наберётся хотя бы 10 минут музыки.', 'They show up after 10 minutes of music.')}</Text>
      ) : (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          {periods.map((x, n) => (
            <TouchableOpacity key={x} activeOpacity={0.8} onPress={() => setOpen(x)} style={[styles.chip, { backgroundColor: n === 0 ? '#ff5b2e' : c.surface2 }]}>
              <Text style={{ color: n === 0 ? '#160500' : c.fg, fontSize: 15, fontWeight: '700' }}>{periodName(x, ru)}</Text>
            </TouchableOpacity>
          ))}
        </View>
      )}
      {open && <RecapStory period={open} onClose={() => setOpen(null)} />}
    </View>
  )
}

/** Shown on the home page around New Year and in the first week of a month. */
export function RecapBanner(): JSX.Element | null {
  const ru = useTheme((s) => s.lang) === 'ru'
  const all = useAllMonths()
  const period = useMemo(() => currentRecapPeriod(recapPeriods(all)), [all])
  const [open, setOpen] = useState(false)
  if (!period) return null
  return (
    <>
      <TouchableOpacity activeOpacity={0.85} onPress={() => setOpen(true)} style={styles.banner}>
        <Text numberOfLines={1} adjustsFontSizeToFit style={{ flex: 1, color: '#160500', fontFamily: DISPLAY, fontSize: 19 }}>{recapTitle(period, ru)}</Text>
        <ChevronRight size={22} color="#160500" />
      </TouchableOpacity>
      {open && <RecapStory period={period} onClose={() => setOpen(false)} />}
    </>
  )
}

const styles = StyleSheet.create({
  top: { flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 18, paddingTop: 12 },
  body: { flexGrow: 1, justifyContent: 'center', paddingHorizontal: 24, paddingVertical: 24 },
  track: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  play: { alignSelf: 'flex-start', flexDirection: 'row', alignItems: 'center', gap: 8, height: 48, paddingHorizontal: 22, borderRadius: 24, backgroundColor: '#fff', marginTop: 26 },
  chip: { height: 42, paddingHorizontal: 18, borderRadius: 21, justifyContent: 'center' },
  banner: { flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: '#ff5b2e', borderRadius: 12, paddingHorizontal: 18, paddingVertical: 16, marginTop: 14 }
})
