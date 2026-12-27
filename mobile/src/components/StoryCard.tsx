import * as FileSystem from 'expo-file-system'
import * as Sharing from 'expo-sharing'
import { Share2, X } from 'lucide-react-native'
import React, { useEffect, useRef, useState } from 'react'
import { ActivityIndicator, Dimensions, Modal, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import Svg, { ClipPath, Defs, G, Image as SvgImage, LinearGradient, Path, Rect, Stop, Text as SvgText } from 'react-native-svg'
import { fetchLyrics } from '../lib/lyrics'
import { usePlayer } from '../store/player'
import { contrastOn, useColors, useTheme } from '../store/theme'
import type { Track } from '../types'

const W = 1080
const H = 1920

/** Drawings do not wrap text; width is estimated from the number of letters. */
export function wrapText(text: string, size: number, max: number, width = 880): string[] {
  const fit = Math.floor(width / (size * 0.57))
  const lines: string[] = []
  let line = ''
  for (const word of text.split(/\s+/)) {
    if (line && line.length + word.length + 1 > fit) {
      lines.push(line)
      line = word
    } else line = line ? `${line} ${word}` : word
  }
  if (line) lines.push(line)
  return lines.slice(0, max).map((l, i) => (l.length > fit ? `${l.slice(0, fit - 1)}…` : i === max - 1 && lines.length > max ? `${l.slice(0, fit - 1).trimEnd()}…` : l))
}

/** A tiny copy of the cover stretched over the whole card looks blurred by itself. */
const tiny = (url: string): string =>
  url
    .replace(/=w\d+-h\d+/, '=w32-h32')
    .replace(/\/\d{3,4}x\d{3,4}-/, '/56x56-')
    .replace(/-t\d+x\d+\./, '-small.')

type SvgRef = Svg & { toDataURL: (cb: (base64: string) => void, options?: { width: number; height: number }) => void }

/** Picture of a song for stories: cover, title and, if wanted, one line of the lyrics. */
export function StoryCard(): JSX.Element | null {
  const track = usePlayer((s) => s.storyTrack)
  return track ? <Card key={track.id} track={track} /> : null
}

function Card({ track }: { track: Track }): JSX.Element {
  const c = useColors()
  const ru = useTheme((s) => s.lang) === 'ru'
  const insets = useSafeAreaInsets()
  const svg = useRef<SvgRef>(null)
  const [lines, setLines] = useState<string[] | null>(null)
  const [line, setLine] = useState('')
  const [cover, setCover] = useState<string | undefined>()
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState(false)
  const close = (): void => usePlayer.setState({ storyTrack: null })

  useEffect(() => {
    void fetchLyrics(track.artist, track.title, track.duration)
      .then((r) => setLines([...new Set((r.lines.length ? r.lines.map((l) => l.text) : (r.plain ?? '').split('\n')).map((l) => l.trim()).filter((l) => l.length > 3))]))
      .catch(() => setLines([]))
    // a file from the phone is always there when the picture is taken, a link may still be loading
    const path = `${FileSystem.cacheDirectory ?? ''}story-cover.jpg`
    if (track.cover)
      void FileSystem.downloadAsync(track.cover, path)
        .then(() => FileSystem.readAsStringAsync(path, { encoding: 'base64' }))
        .then((b64) => setCover(`data:image/jpeg;base64,${b64}`))
        .catch(() => setCover(track.cover))
  }, [track])

  const share = async (): Promise<void> => {
    if (busy || !svg.current) return
    setBusy(true)
    setFailed(false)
    try {
      const base64 = await Promise.race([
        new Promise<string>((resolve) => svg.current?.toDataURL(resolve, { width: W, height: H })),
        new Promise<string>((_, reject) => setTimeout(() => reject(new Error('timeout')), 10_000))
      ])
      const file = `${FileSystem.cacheDirectory ?? ''}soundhub-story.png`
      await FileSystem.writeAsStringAsync(file, base64.replace(/^data:[^,]*,|\s/g, ''), { encoding: 'base64' })
      await Sharing.shareAsync(file, { mimeType: 'image/png', UTI: 'public.png', dialogTitle: 'SoundHub' })
    } catch {
      setFailed(true)
    } finally {
      setBusy(false)
    }
  }

  const shown = Math.min(Dimensions.get('window').width * 0.56, 260)
  const size = line ? 760 : 880
  const top = 320
  const title = wrapText(track.title, 72, 2)
  const quote = line ? wrapText(line, 54, 4) : []
  const titleY = top + size + 110
  const artistY = titleY + title.length * 84
  return (
    <Modal visible transparent animationType="slide" onRequestClose={close}>
      <View style={{ flex: 1, backgroundColor: c.bg, paddingTop: insets.top + 10, paddingBottom: insets.bottom + 12, paddingHorizontal: 16 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', marginBottom: 12 }}>
          <Text style={{ flex: 1, color: c.fg, fontSize: 20, fontWeight: '800' }}>{ru ? 'Карточка для сторис' : 'Story card'}</Text>
          <TouchableOpacity accessibilityLabel={ru ? 'Закрыть' : 'Close'} hitSlop={12} onPress={close}>
            <X size={24} color={c.fg} />
          </TouchableOpacity>
        </View>
        <View style={{ alignSelf: 'center', borderRadius: 14, overflow: 'hidden' }}>
          <Svg ref={svg} width={shown} height={(shown * H) / W} viewBox={`0 0 ${W} ${H}`}>
            <Defs>
              <LinearGradient id="shade" x1="0" y1="0" x2="0" y2="1">
                <Stop offset="0" stopColor="#000" stopOpacity="0.4" />
                <Stop offset="1" stopColor="#000" stopOpacity="0.78" />
              </LinearGradient>
              <ClipPath id="art">
                <Rect x={100} y={top} width={size} height={size} rx={36} />
              </ClipPath>
            </Defs>
            <Rect width={W} height={H} fill="#17171c" />
            {track.cover ? <SvgImage href={{ uri: tiny(track.cover) }} x={-420} y={0} width={H} height={H} preserveAspectRatio="xMidYMid slice" /> : null}
            <Rect width={W} height={H} fill="url(#shade)" />
            <G transform="translate(100 150) scale(1.4)">
              <Rect width={64} height={64} rx={17} fill={c.accent} />
              <Path d="M14 27V37M26 14V37a6 6 0 0 0 12 0V27a6 6 0 0 1 12 0V50" fill="none" stroke={contrastOn(c.accent)} strokeWidth={7} strokeLinecap="round" strokeLinejoin="round" />
            </G>
            <SvgText x={214} y={212} fill="#fff" fontFamily="Onest_700" fontSize={48}>SoundHub</SvgText>
            <Rect x={100} y={top} width={size} height={size} rx={36} fill="#26262c" />
            {cover ? <SvgImage href={{ uri: cover }} x={100} y={top} width={size} height={size} preserveAspectRatio="xMidYMid slice" clipPath="url(#art)" /> : null}
            {title.map((l, i) => (
              <SvgText key={i} x={100} y={titleY + i * 84} fill="#fff" fontFamily="Onest_700" fontSize={72}>{l}</SvgText>
            ))}
            <SvgText x={100} y={artistY} fill="#fff" fillOpacity={0.75} fontFamily="Onest_500" fontSize={46}>{wrapText(track.artist, 46, 1)[0]}</SvgText>
            {quote.map((l, i) => (
              <SvgText key={i} x={100} y={artistY + 130 + i * 72} fill="#fff" fontFamily="Onest_600" fontSize={54}>{l}</SvgText>
            ))}
            <SvgText x={100} y={H - 110} fill="#fff" fillOpacity={0.6} fontFamily="Onest_500" fontSize={36}>soundhubapp.com</SvgText>
          </Svg>
        </View>
        <Text style={{ color: c.muted, fontSize: 13, marginTop: 14, marginBottom: 6 }}>
          {lines === null ? (ru ? 'Ищем текст песни…' : 'Looking for the lyrics…') : lines.length ? (ru ? 'Можно добавить строчку из песни:' : 'Add a line of the song if you like:') : ru ? 'Текста этой песни не нашлось' : 'No lyrics for this song'}
        </Text>
        <ScrollView style={{ flex: 1 }}>
          {lines?.map((l) => (
            <TouchableOpacity key={l} accessibilityState={{ selected: line === l }} onPress={() => setLine(line === l ? '' : l)} style={[styles.line, line === l && { backgroundColor: `${c.accent}2e` }]}>
              <Text style={{ color: line === l ? c.fg : c.muted, fontSize: 15, fontWeight: line === l ? '700' : '500' }}>{l}</Text>
            </TouchableOpacity>
          ))}
        </ScrollView>
        {failed && <Text style={{ color: '#ff7a7a', fontSize: 13, textAlign: 'center', marginTop: 8 }}>{ru ? 'Не получилось сделать картинку, попробуй ещё раз' : 'Could not make the picture, try again'}</Text>}
        <TouchableOpacity accessibilityRole="button" disabled={busy} onPress={() => void share()} style={[styles.share, { backgroundColor: c.accent }]}>
          {busy ? <ActivityIndicator color={c.onAccent} /> : <Share2 size={19} color={c.onAccent} />}
          <Text style={{ color: c.onAccent, fontSize: 16, fontWeight: '800' }}>{ru ? 'Поделиться' : 'Share'}</Text>
        </TouchableOpacity>
      </View>
    </Modal>
  )
}

const styles = StyleSheet.create({
  line: { borderRadius: 8, paddingHorizontal: 10, paddingVertical: 9 },
  share: { height: 52, borderRadius: 26, marginTop: 10, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10 }
})
