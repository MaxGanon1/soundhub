import { Audio } from 'expo-av'
import * as DocumentPicker from 'expo-document-picker'
import * as FileSystem from 'expo-file-system'

let cachedPingUri: string | null = null
let activeSound: Audio.Sound | null = null

const BASE64_CHARS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/'

function bytesToBase64(bytes: Uint8Array): string {
  let out = ''
  for (let i = 0; i < bytes.length; i += 3) {
    const a = bytes[i]
    const b = i + 1 < bytes.length ? bytes[i + 1] : 0
    const c = i + 2 < bytes.length ? bytes[i + 2] : 0
    const triple = (a << 16) | (b << 8) | c
    out += BASE64_CHARS[(triple >> 18) & 63]
    out += BASE64_CHARS[(triple >> 12) & 63]
    out += i + 1 < bytes.length ? BASE64_CHARS[(triple >> 6) & 63] : '='
    out += i + 2 < bytes.length ? BASE64_CHARS[triple & 63] : '='
  }
  return out
}

function writeAscii(view: DataView, offset: number, str: string): void {
  for (let i = 0; i < str.length; i++) {
    view.setUint8(offset + i, str.charCodeAt(i))
  }
}

/**
 * Generates a crisp, short (~0.24s) Discord-inspired two-tone PCM WAV ping (D5 -> A5).
 */
function buildPingWavBase64(): string {
  const sampleRate = 22050
  const duration = 0.25
  const numSamples = Math.floor(sampleRate * duration)
  const buf = new ArrayBuffer(44 + numSamples * 2)
  const view = new DataView(buf)

  writeAscii(view, 0, 'RIFF')
  view.setUint32(4, 36 + numSamples * 2, true)
  writeAscii(view, 8, 'WAVE')
  writeAscii(view, 12, 'fmt ')
  view.setUint32(16, 16, true) // PCM chunk size
  view.setUint16(20, 1, true) // PCM format
  view.setUint16(22, 1, true) // Mono
  view.setUint32(24, sampleRate, true)
  view.setUint32(28, sampleRate * 2, true)
  view.setUint16(32, 2, true)
  view.setUint16(34, 16, true)
  writeAscii(view, 36, 'data')
  view.setUint32(40, numSamples * 2, true)

  for (let i = 0; i < numSamples; i++) {
    const t = i / sampleRate
    let s = 0
    if (t < 0.115) {
      const env = Math.min(1, t / 0.008) * Math.exp(-t * 28)
      const freq = 587.33 + (620 - 587.33) * Math.min(1, t / 0.05)
      s += Math.sin(2 * Math.PI * freq * t) * 0.42 * env
    }
    if (t >= 0.07) {
      const t2 = t - 0.07
      const env2 = Math.min(1, t2 / 0.01) * Math.exp(-t2 * 20)
      s += Math.sin(2 * Math.PI * 880 * t2) * 0.52 * env2
    }
    const clamped = Math.max(-1, Math.min(1, s))
    view.setInt16(44 + i * 2, Math.round(clamped * 32767), true)
  }

  return bytesToBase64(new Uint8Array(buf))
}

async function ensureDefaultPingUri(): Promise<string | null> {
  if (cachedPingUri) {
    const info = await FileSystem.getInfoAsync(cachedPingUri).catch(() => null)
    if (info?.exists) return cachedPingUri
  }
  if (!FileSystem.cacheDirectory) return null
  const uri = `${FileSystem.cacheDirectory}soundhub-ping.wav`
  try {
    await FileSystem.writeAsStringAsync(uri, buildPingWavBase64(), {
      encoding: FileSystem.EncodingType.Base64
    })
    cachedPingUri = uri
    return uri
  } catch {
    return null
  }
}

export async function playMobileNotifySound(customUri?: string | null): Promise<void> {
  try {
    if (activeSound) {
      await activeSound.unloadAsync().catch(() => undefined)
      activeSound = null
    }
    let uri = customUri || null
    if (uri) {
      const info = await FileSystem.getInfoAsync(uri).catch(() => null)
      if (!info?.exists) uri = null
    }
    if (!uri) uri = await ensureDefaultPingUri()
    if (!uri) return

    const { sound } = await Audio.Sound.createAsync(
      { uri },
      { shouldPlay: true, volume: 0.8 }
    )
    activeSound = sound
    const timer = setTimeout(() => {
      void sound.unloadAsync().catch(() => undefined)
      if (activeSound === sound) activeSound = null
    }, 3150)
    sound.setOnPlaybackStatusUpdate((st) => {
      if (st.isLoaded && st.didJustFinish) {
        clearTimeout(timer)
        void sound.unloadAsync().catch(() => undefined)
        if (activeSound === sound) activeSound = null
      }
    })
  } catch {
    /* ignore audio ping errors so playback is never disrupted */
  }
}

export async function pickCustomNotifySound(): Promise<{
  uri: string
  name: string
  duration: number
} | null> {
  const res = await DocumentPicker.getDocumentAsync({
    type: ['audio/*'],
    copyToCacheDirectory: true
  })
  if (res.canceled || !res.assets?.[0]) return null
  const asset = res.assets[0]
  if (asset.size && asset.size > 1_500_000) {
    throw new Error('Файл слишком большой (максимум 1.5 МБ)')
  }

  // Validate duration <= 3.05s
  const { sound, status } = await Audio.Sound.createAsync(
    { uri: asset.uri },
    { shouldPlay: false }
  )
  let durationSec = 0
  try {
    if (status.isLoaded && typeof status.durationMillis === 'number') {
      durationSec = status.durationMillis / 1000
    }
  } finally {
    await sound.unloadAsync().catch(() => undefined)
  }

  if (durationSec <= 0 || durationSec > 3.05) {
    throw new Error(
      `Звук должен быть не длиннее 3 секунд (сейчас ${durationSec.toFixed(1)} сек)`
    )
  }

  const ext = (asset.name.split('.').pop() || 'mp3').replace(/[^a-z0-9]/gi, '').slice(0, 6)
  const dest = `${FileSystem.documentDirectory}soundhub-custom-notify.${ext}`
  await FileSystem.copyAsync({ from: asset.uri, to: dest })
  return { uri: dest, name: asset.name.slice(0, 80), duration: durationSec }
}
