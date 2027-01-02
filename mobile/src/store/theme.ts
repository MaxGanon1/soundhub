import AsyncStorage from '@react-native-async-storage/async-storage'
import { create } from 'zustand'
import { createJSONStorage, persist } from 'zustand/middleware'
import type { PreferredAudioSource, ThemePresetId } from '../types'

export interface ThemeTokens {
  bg: string
  surface: string
  surface2: string
  fg: string
  muted: string
  border: string
  isLight?: boolean
}

export const THEME_PRESETS: Record<ThemePresetId, { name: string; tokens: ThemeTokens }> = {
  'ambient-glass': {
    name: 'SoundHub',
    tokens: {
      bg: '#09090b',
      surface: '#17171a',
      surface2: '#26262b',
      fg: '#f3f2f0',
      muted: '#9e9da4',
      border: 'rgba(255, 255, 255, 0.07)'
    }
  },
  'midnight-neon': {
    name: 'Midnight Neon',
    tokens: {
      bg: '#05050a',
      surface: 'rgba(14, 14, 24, 0.92)',
      surface2: 'rgba(28, 28, 44, 0.88)',
      fg: '#f7f7ff',
      muted: '#8d8eaa',
      border: 'rgba(168, 85, 247, 0.28)'
    }
  },
  'spotify-classic': {
    name: 'Spotify Classic',
    tokens: {
      bg: '#0b0b0b',
      surface: '#161616',
      surface2: '#242424',
      fg: '#ffffff',
      muted: '#a7a7a7',
      border: 'rgba(255, 255, 255, 0.08)'
    }
  },
  'frosted-light': {
    name: 'Frosted Light',
    tokens: {
      bg: '#f2f3f7',
      surface: 'rgba(255, 255, 255, 0.88)',
      surface2: 'rgba(232, 235, 243, 0.92)',
      fg: '#12131a',
      muted: '#5d6073',
      border: 'rgba(18, 19, 26, 0.10)',
      isLight: true
    }
  }
}

export const ACCENT_COLORS = ['#1ed760', '#ff7a1a', '#a855f7', '#22d3ee', '#f472b6', '#facc15']

export type Lang = 'ru' | 'en' | 'uk' | 'pl' | 'zh'
const LANG_CODES: Lang[] = ['ru', 'en', 'uk', 'pl', 'zh']
/** The phone's language if the app has it, otherwise English. Only for a fresh install: a saved choice wins. */
function systemLang(): Lang {
  try {
    const sys = Intl.DateTimeFormat().resolvedOptions().locale.toLowerCase().slice(0, 2) as Lang
    return LANG_CODES.includes(sys) ? sys : 'en'
  } catch {
    return 'en'
  }
}


interface ThemeState {
  preset: ThemePresetId
  accent: string
  lang: Lang
  ambientGradient: boolean
  preferredSource: PreferredAudioSource
  autoFallback: boolean
  launchEffects: boolean
  snowEffect: boolean
  /** Living orb behind My wave */
  waveEffect: boolean
  friendNotifications: boolean
  notificationSound: boolean
  customSoundUri: string | null
  customSoundName: string | null
  hapticsEnabled: boolean
  pauseOnOtherAudio: boolean
  autoDownloadUpdates: boolean
  /** Same loudness for every song */
  leveling: boolean
  /** Smooth change of songs, seconds; 0 is off */
  crossfadeSec: number
  setPreset: (p: ThemePresetId) => void
  setAccent: (c: string) => void
  setLang: (l: Lang) => void
  setAmbientGradient: (v: boolean) => void
  setPreferredSource: (s: PreferredAudioSource) => void
  setAutoFallback: (v: boolean) => void
  setLaunchEffects: (v: boolean) => void
  setSnowEffect: (v: boolean) => void
  setWaveEffect: (v: boolean) => void
  setFriendNotifications: (v: boolean) => void
  setNotificationSound: (v: boolean) => void
  setCustomSound: (uri: string | null, name: string | null) => void
  setHapticsEnabled: (v: boolean) => void
  setPauseOnOtherAudio: (v: boolean) => void
  setAutoDownloadUpdates: (v: boolean) => void
  setLeveling: (v: boolean) => void
  setCrossfadeSec: (v: number) => void
}

export const useTheme = create<ThemeState>()(
  persist(
    (set) => ({
      preset: 'ambient-glass',
      accent: '#a855f7',
      lang: systemLang(),
      ambientGradient: true,
      preferredSource: 'auto',
      autoFallback: true,
      launchEffects: true,
      snowEffect: false,
      waveEffect: true,
      friendNotifications: true,
      notificationSound: true,
      customSoundUri: null,
      customSoundName: null,
      hapticsEnabled: true,
      pauseOnOtherAudio: true,
      autoDownloadUpdates: true,
      leveling: true,
      crossfadeSec: 0,
      setPreset: (preset) => set({ preset }),
      setAccent: (accent) => set({ accent }),
      setLang: (lang) => set({ lang }),
      setAmbientGradient: (ambientGradient) => set({ ambientGradient }),
      setPreferredSource: (preferredSource) => set({ preferredSource }),
      setAutoFallback: (autoFallback) => set({ autoFallback }),
      setLaunchEffects: (launchEffects) => set({ launchEffects }),
      setSnowEffect: (snowEffect) => set({ snowEffect }),
      setWaveEffect: (waveEffect) => set({ waveEffect }),
      setFriendNotifications: (friendNotifications) => set({ friendNotifications }),
      setNotificationSound: (notificationSound) => set({ notificationSound }),
      setCustomSound: (customSoundUri, customSoundName) => set({ customSoundUri, customSoundName }),
      setHapticsEnabled: (hapticsEnabled) => set({ hapticsEnabled }),
      setPauseOnOtherAudio: (pauseOnOtherAudio) => set({ pauseOnOtherAudio }),
      setAutoDownloadUpdates: (autoDownloadUpdates) => set({ autoDownloadUpdates }),
      setLeveling: (leveling) => set({ leveling }),
      setCrossfadeSec: (crossfadeSec) => set({ crossfadeSec })
    }),
    {
      name: 'soundhub-mobile-theme',
      storage: createJSONStorage(() => AsyncStorage),
      // v1: snow used to be on for everyone and kept every screen redrawing; it is opt-in now
      version: 1,
      migrate: (saved) => ({ ...(saved as ThemeState), snowEffect: false })
    }
  )
)

/** Black or white, whichever reads better on the given colour. */
export function contrastOn(hex: string): string {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const v = parseInt(hex.slice(i, i + 2), 16) / 255
    return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4)
  })
  return 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.3 ? '#0b0b0b' : '#ffffff'
}

export function useColors(): ThemeTokens & { accent: string; onAccent: string } {
  const preset = useTheme((s) => s.preset)
  const accent = useTheme((s) => s.accent)
  return { ...THEME_PRESETS[preset].tokens, accent, onAccent: contrastOn(accent) }
}
