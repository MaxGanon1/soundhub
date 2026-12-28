import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import { safeStorage } from '@renderer/lib/safeStorage'
import type { Rgb } from '@renderer/lib/colors'

export type PresetId = 'soundhub' | 'classic' | 'glass' | 'neon' | 'minimal' | 'light'

export interface PresetDef {
  id: PresetId
  name: string
  description: string
  isLight?: boolean
  palette: {
    bg: string
    surface: string
    surface2: string
    text: string
    muted: string
    border: string
    borderAlpha: number
    radius: string
  }
  defaults: {
    transparency: number
    ambientBlur: boolean
    coverAmbiance: boolean
    smoothMotion: boolean
    animatedAmbient: boolean
    lyricsBlur: boolean
    coverPulse: boolean
    blurStrength: number
  }
}

export const PRESETS: PresetDef[] = [
  {
    id: 'soundhub',
    name: 'SoundHub',
    description: 'Calm neutral dark, covers do the talking',
    palette: {
      bg: '9 9 11',
      surface: '19 19 22',
      surface2: '44 44 50',
      text: '243 242 240',
      muted: '158 157 164',
      border: '255 255 255',
      borderAlpha: 0,
      radius: '10px'
    },
    defaults: {
      transparency: 0,
      ambientBlur: false,
      coverAmbiance: false,
      smoothMotion: true,
      animatedAmbient: false,
      lyricsBlur: false,
      coverPulse: false,
      blurStrength: 80
    }
  },
  {
    id: 'classic',
    name: 'Spotify Classic',
    description: 'Matte dark grey, calm and familiar',
    palette: {
      bg: '18 18 18',
      surface: '26 26 26',
      surface2: '48 48 48',
      text: '255 255 255',
      muted: '167 167 167',
      border: '255 255 255',
      borderAlpha: 0.06,
      radius: '14px'
    },
    defaults: {
      transparency: 0,
      ambientBlur: false,
      coverAmbiance: false,
      smoothMotion: true,
      animatedAmbient: false,
      lyricsBlur: true,
      coverPulse: false,
      blurStrength: 80
    }
  },
  {
    id: 'glass',
    name: 'Ambient Glass',
    description: 'Translucent acrylic with cover-art glow',
    palette: {
      bg: '10 10 16',
      surface: '26 26 36',
      surface2: '70 70 92',
      text: '255 255 255',
      muted: '196 196 212',
      border: '255 255 255',
      borderAlpha: 0.1,
      radius: '20px'
    },
    defaults: {
      transparency: 62,
      ambientBlur: true,
      coverAmbiance: true,
      smoothMotion: true,
      animatedAmbient: true,
      lyricsBlur: true,
      coverPulse: true,
      blurStrength: 90
    }
  },
  {
    id: 'neon',
    name: 'Midnight Neon',
    description: 'Deep midnight with neon outlines',
    palette: {
      bg: '5 6 16',
      surface: '11 12 28',
      surface2: '30 32 66',
      text: '240 242 255',
      muted: '150 156 205',
      border: '130 140 255',
      borderAlpha: 0.14,
      radius: '14px'
    },
    defaults: {
      transparency: 12,
      ambientBlur: false,
      coverAmbiance: true,
      smoothMotion: true,
      animatedAmbient: true,
      lyricsBlur: true,
      coverPulse: true,
      blurStrength: 90
    }
  },
  {
    id: 'minimal',
    name: 'Minimal Dark',
    description: 'Pure black, zero distractions',
    palette: {
      bg: '0 0 0',
      surface: '0 0 0',
      surface2: '26 26 26',
      text: '250 250 250',
      muted: '148 148 148',
      border: '255 255 255',
      borderAlpha: 0.1,
      radius: '8px'
    },
    defaults: {
      transparency: 0,
      ambientBlur: false,
      coverAmbiance: false,
      smoothMotion: false,
      animatedAmbient: false,
      lyricsBlur: false,
      coverPulse: false,
      blurStrength: 60
    }
  },
  {
    id: 'light',
    name: 'Frosted Light',
    description: 'Clean bright glass with crisp dark typography',
    isLight: true,
    palette: {
      bg: '242 244 248',
      surface: '255 255 255',
      surface2: '226 232 240',
      text: '16 18 24',
      muted: '90 98 116',
      border: '15 23 42',
      borderAlpha: 0.1,
      radius: '18px'
    },
    defaults: {
      transparency: 48,
      ambientBlur: true,
      coverAmbiance: true,
      smoothMotion: true,
      animatedAmbient: true,
      lyricsBlur: true,
      coverPulse: true,
      blurStrength: 90
    }
  }
]

export const ACCENTS = [
  { id: 'green', name: 'Green', hex: '#1ed760' },
  { id: 'orange', name: 'Orange', hex: '#ff7a1a' },
  { id: 'purple', name: 'Purple', hex: '#a855f7' },
  { id: 'cyan', name: 'Cyan', hex: '#22d3ee' },
  { id: 'pink', name: 'Pink', hex: '#f472b6' },
  { id: 'yellow', name: 'Yellow', hex: '#facc15' }
]

interface ThemeState {
  preset: PresetId
  accent: string
  transparency: number
  ambientBlur: boolean
  coverAmbiance: boolean
  smoothMotion: boolean
  animatedAmbient: boolean
  lyricsBlur: boolean
  coverPulse: boolean
  snowEffect: boolean
  launchEffects: boolean
  /** Living orb behind My wave */
  waveEffect: boolean
  blurStrength: number
  panelOpen: boolean
  /** colors extracted from the current cover (runtime only) */
  ambient: Rgb[] | null
  setPreset: (id: PresetId) => void
  setAccent: (hex: string) => void
  setTransparency: (v: number) => void
  setAmbientBlur: (v: boolean) => void
  setCoverAmbiance: (v: boolean) => void
  setSmoothMotion: (v: boolean) => void
  setAnimatedAmbient: (v: boolean) => void
  setLyricsBlur: (v: boolean) => void
  setCoverPulse: (v: boolean) => void
  setSnowEffect: (v: boolean) => void
  setLaunchEffects: (v: boolean) => void
  setWaveEffect: (v: boolean) => void
  setBlurStrength: (v: number) => void
  togglePanel: (open?: boolean) => void
  setAmbient: (c: Rgb[] | null) => void
  resetEffects: () => void
}

export const getPreset = (id: PresetId): PresetDef => PRESETS.find((p) => p.id === id) ?? PRESETS[0]

export const useTheme = create<ThemeState>()(
  persist(
    (set, get) => ({
      preset: 'soundhub',
      accent: '#a855f7',
      transparency: 0,
      ambientBlur: false,
      coverAmbiance: false,
      smoothMotion: true,
      animatedAmbient: false,
      lyricsBlur: false,
      coverPulse: false,
      snowEffect: false,
      launchEffects: true,
      waveEffect: true,
      blurStrength: 90,
      panelOpen: false,
      ambient: null,
      setPreset: (id) => set({ preset: id, ...getPreset(id).defaults }),
      setAccent: (hex) => set({ accent: hex }),
      setTransparency: (v) => set({ transparency: Math.round(Math.min(100, Math.max(0, v))) }),
      setAmbientBlur: (v) => set({ ambientBlur: v }),
      setCoverAmbiance: (v) => set({ coverAmbiance: v }),
      setSmoothMotion: (v) => set({ smoothMotion: v }),
      setAnimatedAmbient: (v) => set({ animatedAmbient: v }),
      setLyricsBlur: (v) => set({ lyricsBlur: v }),
      setCoverPulse: (v) => set({ coverPulse: v }),
      setSnowEffect: (v) => set({ snowEffect: v }),
      setLaunchEffects: (v) => set({ launchEffects: v }),
      setWaveEffect: (v) => set({ waveEffect: v }),
      setBlurStrength: (v) => set({ blurStrength: Math.round(Math.min(140, Math.max(20, v))) }),
      togglePanel: (open) => set({ panelOpen: open ?? !get().panelOpen }),
      setAmbient: (c) => set({ ambient: c }),
      resetEffects: () => set({ ...getPreset(get().preset).defaults })
    }),
    {
      name: 'soundhub-theme-v4',
      storage: safeStorage(),
      partialize: (s) => ({
        preset: s.preset,
        accent: s.accent,
        transparency: s.transparency,
        ambientBlur: s.ambientBlur,
        coverAmbiance: s.coverAmbiance,
        smoothMotion: s.smoothMotion,
        animatedAmbient: s.animatedAmbient,
        lyricsBlur: s.lyricsBlur,
        coverPulse: s.coverPulse,
        snowEffect: s.snowEffect,
        launchEffects: s.launchEffects,
        waveEffect: s.waveEffect,
        blurStrength: s.blurStrength
      })
    }
  )
)
