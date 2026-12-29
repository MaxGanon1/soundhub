import { requireOptionalNativeModule } from 'expo-modules-core'
import { NativeModules, Platform } from 'react-native'

export interface SoundMode {
  id: string
  name: string
  rate: number
  /** 5 points of the curve in dB: 60 Hz, 230 Hz, 910 Hz, 3.6 kHz, 14 kHz */
  eq: number[]
  /** 0..1 */
  bass: number
  /** 0..1 */
  reverb: number
}

const FLAT = [0, 0, 0, 0, 0]
const ALL: SoundMode[] = [
  { id: 'off', name: '', rate: 1, eq: FLAT, bass: 0, reverb: 0 },
  { id: 'slowed', name: 'Slowed + Reverb', rate: 0.85, eq: [2, 0, 0, -1, -2], bass: 0.2, reverb: 0.7 },
  { id: 'speedup', name: 'Speed up', rate: 1.2, eq: [0, 0, 0, 1, 2], bass: 0, reverb: 0 },
  { id: 'bass', name: 'Bass Boost', rate: 1, eq: [6, 3, 0, 0, 0], bass: 0.7, reverb: 0 },
  { id: 'phonk', name: 'Phonk', rate: 1, eq: [7, 2, -2, 3, 4], bass: 0.6, reverb: 0.1 },
  { id: 'vocal', name: 'Vocal', rate: 1, eq: [-3, -1, 3, 5, 1], bass: 0, reverb: 0 },
  { id: 'late', name: 'Late Night', rate: 1, eq: [3, 1, -1, -3, -5], bass: 0.2, reverb: 0.3 }
]

// Android lowers the volume while effects are on. Tuned by ear: raise if modes still sound quieter than «off».
const MAKEUP_DB = 5

interface SoundFxNative {
  apply(sessionId: number, eqDb: number[], bass: number, reverb: number, gainDb: number): string
}
const fx = Platform.OS === 'android' ? requireOptionalNativeModule<SoundFxNative>('SoundFx') : null
const player = NativeModules.TrackPlayerModule as
  | { getAudioSessionId?: () => Promise<number>; setSpeedAndPitch?: (speed: number, pitch: number) => Promise<boolean> }
  | undefined

/** The equalizer is Android's own; an iPhone only gets the modes that are a change of speed. */
// Only Android has the modes; on iPhone the list is just «off», which hides the button
export const SOUND_MODES: SoundMode[] = fx ? ALL : ALL.slice(0, 1)
export const soundModeName = (m: SoundMode): string => (fx ? m.name : m.name.replace(' + Reverb', ''))

let current: SoundMode = ALL[0]
export const soundModeById = (id: string): SoundMode => ALL.find((m) => m.id === id) ?? ALL[0]

/** Pitch follows speed (the real slowed / sped up sound) where the phone allows it. */
export async function applySpeedPitch(rate: number, pitch: number): Promise<void> {
  if (Platform.OS !== 'android') return
  try {
    await player?.setSpeedAndPitch?.(rate, pitch)
  } catch {
    /* the plain rate is already set */
  }
}

/** Called on a mode change and again when a song starts: the session id exists only after the player is up. */
export async function applySoundMode(mode: SoundMode = current): Promise<void> {
  current = mode
  await applySpeedPitch(mode.rate, mode.rate)
  if (!fx) return
  try {
    const session = (await player?.getAudioSessionId?.()) ?? 0
    const effects = mode.bass > 0 || mode.reverb > 0 || mode.eq.some((d) => d !== 0)
    const res = fx.apply(session, mode.eq, mode.bass, mode.reverb, effects ? MAKEUP_DB : 0)
    if (__DEV__ || res.includes('fail') || res === 'no-session') console.log('[soundFx]', mode.id, res)
  } catch (e) {
    console.log('[soundFx] failed', String(e))
  }
}
