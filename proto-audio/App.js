// Test of react-native-audio-api as the SoundHub phone engine: streaming + equalizer + reverb + rate + lock screen.
// Everything that happens is written to the log on screen, because nobody can attach a debugger to the tester's phone.
import React, { useEffect, useRef, useState } from 'react'
import { PermissionsAndroid, Platform, Pressable, SafeAreaView, ScrollView, Text, TextInput, View } from 'react-native'
import * as RNAA from 'react-native-audio-api'
import { resolveSoundCloud, resolveYouTube } from './streams'

const { Audio, AudioContext, AudioManager, PlaybackNotificationManager } = RNAA

// [bass shelf dB, 250 Hz, 1 kHz, 3 kHz, treble shelf dB], rate, reverb 0..1
const PRESETS = {
  'Обычный': { eq: [0, 0, 0, 0, 0], rate: 1, wet: 0 },
  'Bass Boost': { eq: [9, 3, 0, 0, 0], rate: 1, wet: 0 },
  'Vocal': { eq: [-3, -1, 3, 5, 1], rate: 1, wet: 0 },
  'Phonk': { eq: [10, 2, -2, 3, 4], rate: 1, wet: 0.08 },
  'Late Night': { eq: [4, 1, -1, -3, -6], rate: 1, wet: 0.15 },
  'Slowed + Reverb': { eq: [3, 0, 0, -1, -2], rate: 0.85, wet: 0.35 },
  'Speed up': { eq: [0, 0, 0, 1, 2], rate: 1.2, wet: 0 }
}
const BANDS = [
  { type: 'lowshelf', frequency: 90 },
  { type: 'peaking', frequency: 250 },
  { type: 'peaking', frequency: 1000 },
  { type: 'peaking', frequency: 3000 },
  { type: 'highshelf', frequency: 9000 }
]

const fmt = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`

export default function App() {
  const [log, setLog] = useState([])
  const [track, setTrack] = useState(null)
  const [playing, setPlaying] = useState(false)
  const [pos, setPos] = useState(0)
  const [preset, setPreset] = useState('Обычный')
  const [yt, setYt] = useState('dQw4w9WgXcQ')
  const [sc, setSc] = useState('https://soundcloud.com/forss/flickermood')

  const ctx = useRef(null)
  const audio = useRef(null)
  const graph = useRef(null)
  const posRef = useRef(0)
  const stateRef = useRef({ track: null, playing: false, preset: 'Обычный' })
  stateRef.current = { track, playing, preset }

  const say = (m) => setLog((l) => [`${new Date().toISOString().slice(11, 19)} ${m}`, ...l].slice(0, 80))
  const attempt = (name, fn) => {
    try {
      const r = fn()
      if (r && typeof r.catch === 'function') r.catch((e) => say(`ОШИБКА ${name}: ${e?.message ?? e}`))
      return r
    } catch (e) {
      say(`ОШИБКА ${name}: ${e?.message ?? e}`)
    }
  }

  if (!ctx.current) attempt('AudioContext', () => (ctx.current = new AudioContext()))

  const notify = (extra) => {
    const { track: t, playing: p, preset: pr } = stateRef.current
    if (!t) return
    attempt('notification', () =>
      PlaybackNotificationManager?.show({
        title: t.title || 'Test',
        artist: t.artist || 'SoundHub',
        duration: t.duration,
        elapsedTime: posRef.current,
        speed: PRESETS[pr].rate,
        state: p ? 'playing' : 'paused',
        ...extra
      })
    )
  }

  useEffect(() => {
    say(`модуль: Audio=${!!Audio} AudioContext=${!!AudioContext} AudioManager=${!!AudioManager} Notif=${!!PlaybackNotificationManager}; ${Platform.OS} ${Platform.Version}`)
    attempt('setSystemOptions', () => AudioManager?.setSystemOptions({ ios: { category: 'playback', mode: 'default', options: [] } }))
    attempt('observeAudioInterruptions', () => AudioManager?.observeAudioInterruptions(true))
    if (Platform.OS === 'android' && Platform.Version >= 33) attempt('permission', () => PermissionsAndroid.request('android.permission.POST_NOTIFICATIONS'))
    const subs = []
    const on = (name, cb) => attempt(`listen ${name}`, () => subs.push(PlaybackNotificationManager?.addEventListener(name, cb)))
    on('playbackNotificationPlay', () => { say('экран блокировки: play'); audio.current?.play() })
    on('playbackNotificationPause', () => { say('экран блокировки: pause'); audio.current?.pause() })
    on('playbackNotificationSeekTo', (e) => { say(`экран блокировки: seek ${JSON.stringify(e)}`); const v = typeof e === 'number' ? e : e?.value; if (typeof v === 'number') audio.current?.seekToTime(v) })
    on('playbackNotificationNextTrack', () => say('экран блокировки: next'))
    on('playbackNotificationPreviousTrack', () => say('экран блокировки: previous'))
    attempt('interruption listener', () => subs.push(AudioManager?.addSystemEventListener('interruption', (e) => say(`прерывание: ${JSON.stringify(e)}`))))
    return () => subs.forEach((s) => s?.remove?.())
  }, [])

  // source -> 5 filters -> dry gain ----------------> out
  //                     \-> convolver -> wet gain --/
  const buildGraph = () => {
    const c = ctx.current
    const src = c.createMediaElementSource(audio.current)
    const filters = BANDS.map((b) => {
      const f = c.createBiquadFilter()
      f.type = b.type
      f.frequency.value = b.frequency
      f.Q.value = 1
      return f
    })
    let node = src
    for (const f of filters) { node.connect(f); node = f }
    const dry = c.createGain()
    const wet = c.createGain()
    wet.gain.value = 0
    node.connect(dry)
    dry.connect(c.destination)
    let conv = null
    attempt('reverb', () => {
      const len = Math.floor(c.sampleRate * 2.2)
      const buf = c.createBuffer(2, len, c.sampleRate)
      for (let ch = 0; ch < 2; ch++) {
        const d = buf.getChannelData(ch)
        for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 3)
      }
      conv = c.createConvolver()
      conv.buffer = buf
      node.connect(conv)
      conv.connect(wet)
      wet.connect(c.destination)
    })
    graph.current = { filters, dry, wet, hasReverb: !!conv }
    say(`граф собран: эквалайзер 5 полос, эхо ${conv ? 'есть' : 'НЕТ'}, частота ${c.sampleRate}`)
  }

  const applyPreset = (name) => {
    const p = PRESETS[name]
    const g = graph.current
    if (g) attempt('preset', () => {
      g.filters.forEach((f, i) => (f.gain.value = p.eq[i]))
      g.wet.gain.value = p.wet
      g.dry.gain.value = 1 - p.wet * 0.5
    })
  }
  useEffect(() => { applyPreset(preset); notify() }, [preset])

  const load = async (name, resolver) => {
    say(`ищу поток: ${name}`)
    try {
      const t0 = Date.now()
      const t = await resolver()
      say(`поток найден за ${Date.now() - t0} мс: ${t.format}, ${fmt(t.duration)}, ${t.title}`)
      graph.current = null
      posRef.current = 0
      setPos(0)
      setPlaying(false)
      setTrack({ ...t, name, key: Date.now() })
    } catch (e) {
      say(`ОШИБКА поток ${name}: ${e?.message ?? e}`)
    }
  }

  const rate = PRESETS[preset].rate
  const Btn = ({ label, onPress, active }) => (
    <Pressable onPress={onPress} style={{ backgroundColor: active ? '#a855f7' : '#2a2730', paddingVertical: 12, paddingHorizontal: 14, borderRadius: 12, margin: 4 }}>
      <Text style={{ color: active ? '#12061f' : '#f4f2f8', fontWeight: '700' }}>{label}</Text>
    </Pressable>
  )
  const input = { backgroundColor: '#1b1920', color: '#f4f2f8', borderRadius: 10, padding: 10, marginHorizontal: 4, marginTop: 6 }

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: '#0d0c10' }}>
      <ScrollView contentContainerStyle={{ padding: 12, paddingTop: 44 }} keyboardShouldPersistTaps="handled">
        <Text style={{ color: '#f4f2f8', fontSize: 22, fontWeight: '800', margin: 4 }}>SoundHub: проба движка</Text>

        <TextInput style={input} value={yt} onChangeText={setYt} autoCapitalize="none" placeholder="YouTube: ссылка или id" placeholderTextColor="#777" />
        <TextInput style={input} value={sc} onChangeText={setSc} autoCapitalize="none" placeholder="SoundCloud: ссылка на трек" placeholderTextColor="#777" />
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', marginTop: 6 }}>
          <Btn label="YouTube" onPress={() => load('YouTube', () => resolveYouTube(yt))} />
          <Btn label="SoundCloud поток HLS" onPress={() => load('SoundCloud HLS', () => resolveSoundCloud(sc.trim(), 'hls'))} />
          <Btn label="SoundCloud файл" onPress={() => load('SoundCloud файл', () => resolveSoundCloud(sc.trim(), 'progressive'))} />
        </View>

        {track && ctx.current && (
          <Audio
            key={track.key}
            ref={audio}
            context={ctx.current}
            source={{ uri: track.url, headers: track.headers }}
            playbackRate={rate}
            preservesPitch={false}
            onLoadStart={() => say('загрузка началась')}
            onLoad={() => {
              say('загружено, собираю граф')
              attempt('graph', buildGraph)
              applyPreset(stateRef.current.preset)
              attempt('session', () => AudioManager?.setAudioSessionActivity(true))
              attempt('play', () => audio.current?.play())
            }}
            onError={(e) => say(`ОШИБКА плеера: ${e?.message ?? JSON.stringify(e)}`)}
            onPlay={() => { say('играет'); setPlaying(true); stateRef.current.playing = true; notify({ state: 'playing' }) }}
            onPause={() => { say('пауза'); setPlaying(false); stateRef.current.playing = false; notify({ state: 'paused' }) }}
            onWaiting={() => say('ждёт данные (буфер)')}
            onPlaying={() => say('данные пошли')}
            onEnded={() => { say('песня кончилась'); setPlaying(false) }}
            onPositionChange={(s) => {
              // lock screen time is refreshed every 10 s; the log shows whether this keeps ticking in the background
              if (Math.floor(s / 10) !== Math.floor(posRef.current / 10)) { posRef.current = s; say(`позиция ${fmt(s)}`); notify() }
              posRef.current = s
              setPos(s)
            }}
          />
        )}

        {track && (
          <View style={{ margin: 4, marginTop: 10 }}>
            <Text style={{ color: '#f4f2f8', fontWeight: '700' }} numberOfLines={1}>{track.name}: {track.title}</Text>
            <Text style={{ color: '#b9b4c4' }}>{fmt(pos)} / {fmt(track.duration)}   скорость {rate}</Text>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap' }}>
              <Btn label="−15 с" onPress={() => attempt('seek', () => audio.current?.seekToTime(Math.max(0, posRef.current - 15)))} />
              <Btn label={playing ? 'Пауза' : 'Играть'} active onPress={() => attempt('toggle', () => (playing ? audio.current?.pause() : audio.current?.play()))} />
              <Btn label="+15 с" onPress={() => attempt('seek', () => audio.current?.seekToTime(posRef.current + 15))} />
              <Btn label="В середину" onPress={() => attempt('seek', () => audio.current?.seekToTime(track.duration / 2))} />
            </View>
          </View>
        )}

        <Text style={{ color: '#b9b4c4', margin: 4, marginTop: 10 }}>Режим звука</Text>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap' }}>
          {Object.keys(PRESETS).map((name) => <Btn key={name} label={name} active={preset === name} onPress={() => setPreset(name)} />)}
        </View>

        <Text style={{ color: '#b9b4c4', margin: 4, marginTop: 10 }}>Журнал (новое сверху)</Text>
        <Text selectable style={{ color: '#d6d2de', fontSize: 12, margin: 4, fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace' }}>{log.join('\n')}</Text>
      </ScrollView>
    </SafeAreaView>
  )
}
