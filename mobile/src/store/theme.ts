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
    name: 'Ambient Glass',
    tokens: {
      bg: '#0c0c12',
      surface: 'rgba(26, 26, 36, 0.78)',
      surface2: 'rgba(46, 46, 62, 0.72)',
      fg: '#f4f4f8',
      muted: '#9b9bad',
      border: 'rgba(255, 255, 255, 0.10)'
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

interface ThemeState {
  preset: ThemePresetId
  accent: string
  lang: 'ru' | 'en'
  ambientGradient: boolean
  preferredSource: PreferredAudioSource
  autoFallback: boolean
  launchEffects: boolean
  snowEffect: boolean
  friendNotifications: boolean
  notificationSound: boolean
  customSoundUri: string | null
  customSoundName: string | null
  hapticsEnabled: boolean
  autoDownloadUpdates: boolean
  setPreset: (p: ThemePresetId) => void
  setAccent: (c: string) => void
  setLang: (l: 'ru' | 'en') => void
  setAmbientGradient: (v: boolean) => void
  setPreferredSource: (s: PreferredAudioSource) => void
  setAutoFallback: (v: boolean) => void
  setLaunchEffects: (v: boolean) => void
  setSnowEffect: (v: boolean) => void
  setFriendNotifications: (v: boolean) => void
  setNotificationSound: (v: boolean) => void
  setCustomSound: (uri: string | null, name: string | null) => void
  setHapticsEnabled: (v: boolean) => void
  setAutoDownloadUpdates: (v: boolean) => void
}

export const useTheme = create<ThemeState>()(
  persist(
    (set) => ({
      preset: 'ambient-glass',
      accent: '#a855f7',
      lang: 'ru',
      ambientGradient: true,
      preferredSource: 'auto',
      autoFallback: true,
      launchEffects: true,
      snowEffect: true,
      friendNotifications: true,
      notificationSound: true,
      customSoundUri: null,
      customSoundName: null,
      hapticsEnabled: true,
      autoDownloadUpdates: true,
      setPreset: (preset) => set({ preset }),
      setAccent: (accent) => set({ accent }),
      setLang: (lang) => set({ lang }),
      setAmbientGradient: (ambientGradient) => set({ ambientGradient }),
      setPreferredSource: (preferredSource) => set({ preferredSource }),
      setAutoFallback: (autoFallback) => set({ autoFallback }),
      setLaunchEffects: (launchEffects) => set({ launchEffects }),
      setSnowEffect: (snowEffect) => set({ snowEffect }),
      setFriendNotifications: (friendNotifications) => set({ friendNotifications }),
      setNotificationSound: (notificationSound) => set({ notificationSound }),
      setCustomSound: (customSoundUri, customSoundName) => set({ customSoundUri, customSoundName }),
      setHapticsEnabled: (hapticsEnabled) => set({ hapticsEnabled }),
      setAutoDownloadUpdates: (autoDownloadUpdates) => set({ autoDownloadUpdates })
    }),
    { name: 'soundhub-mobile-theme', storage: createJSONStorage(() => AsyncStorage) }
  )
)

export function useColors(): ThemeTokens & { accent: string } {
  const preset = useTheme((s) => s.preset)
  const accent = useTheme((s) => s.accent)
  return { ...THEME_PRESETS[preset].tokens, accent }
}
