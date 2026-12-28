import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import { safeStorage } from '@renderer/lib/safeStorage'

export const EQ_BANDS = [32, 64, 125, 250, 500, 1000, 2000, 4000, 8000, 16000] as const

export type AudioFxPresetId = 'flat' | 'slowed' | 'nightcore' | 'bass' | 'phonk' | 'vocal' | 'night' | 'custom'

export interface AudioFxPreset {
  id: Exclude<AudioFxPresetId, 'custom'>
  labelRu: string
  labelEn: string
  bands: number[]
  bassBoost: number
  reverb: number
  speed: number
  preservesPitch: boolean
}

export const AUDIO_FX_PRESETS: AudioFxPreset[] = [
  {
    id: 'flat',
    labelRu: 'Обычный',
    labelEn: 'Flat',
    bands: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
    bassBoost: 0,
    reverb: 0,
    speed: 1,
    preservesPitch: true
  },
  {
    id: 'slowed',
    labelRu: 'Slowed + Reverb',
    labelEn: 'Slowed + Reverb',
    bands: [2, 3, 2, 1, 0, -1, -1, -2, -2, -3],
    bassBoost: 3,
    reverb: 0.42,
    speed: 0.85,
    preservesPitch: false
  },
  {
    id: 'nightcore',
    labelRu: 'Sped Up / Nightcore',
    labelEn: 'Sped Up / Nightcore',
    bands: [0, 1, 1, 0, 1, 2, 2, 3, 2, 2],
    bassBoost: 1,
    reverb: 0.08,
    speed: 1.22,
    preservesPitch: false
  },
  {
    id: 'bass',
    labelRu: 'Bass Boost',
    labelEn: 'Bass Boost',
    bands: [6, 7, 5, 2, 0, 0, 0, 1, 1, 1],
    bassBoost: 7,
    reverb: 0,
    speed: 1,
    preservesPitch: true
  },
  {
    id: 'phonk',
    labelRu: 'Phonk',
    labelEn: 'Phonk',
    bands: [5, 6, 4, 1, -1, 0, 2, 3, 3, 2],
    bassBoost: 5,
    reverb: 0.14,
    speed: 1,
    preservesPitch: true
  },
  {
    id: 'vocal',
    labelRu: 'Vocal',
    labelEn: 'Vocal',
    bands: [-2, -1, 0, 1, 3, 4, 4, 3, 1, 0],
    bassBoost: 0,
    reverb: 0,
    speed: 1,
    preservesPitch: true
  },
  {
    id: 'night',
    labelRu: 'Late Night',
    labelEn: 'Late Night',
    bands: [2, 2, 1, 0, -1, -1, -2, -3, -4, -4],
    bassBoost: 2,
    reverb: 0.18,
    speed: 0.96,
    preservesPitch: true
  }
]

export interface AudioFxSnapshot {
  enabled: boolean
  bands: number[]
  bassBoost: number
  reverb: number
  speed: number
  preservesPitch: boolean
}

interface AudioFxState extends AudioFxSnapshot {
  preset: AudioFxPresetId
  crossfadeSec: number
  /** Same loudness for every song */
  leveling: boolean
  panelOpen: boolean
  sleepTimerEndAt: number | null
  sleepAfterTrack: boolean

  setEnabled: (enabled: boolean) => void
  applyPreset: (id: Exclude<AudioFxPresetId, 'custom'>) => void
  setBand: (index: number, db: number) => void
  setBassBoost: (db: number) => void
  setReverb: (wet: number) => void
  setSpeed: (speed: number) => void
  setPreservesPitch: (v: boolean) => void
  setCrossfadeSec: (sec: number) => void
  setLeveling: (on: boolean) => void
  resetAll: () => void
  togglePanel: (open?: boolean) => void
  setSleepMinutes: (min: number | null) => void
  setSleepAfterTrack: (v: boolean) => void
  clearSleepTimer: () => void
}

const clamp = (v: number, min: number, max: number): number => Math.min(max, Math.max(min, v))

export const useAudioFx = create<AudioFxState>()(
  persist(
    (set) => ({
      enabled: false,
      preset: 'flat',
      bands: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
      bassBoost: 0,
      reverb: 0,
      speed: 1,
      preservesPitch: true,
      crossfadeSec: 0,
      leveling: true,
      panelOpen: false,
      sleepTimerEndAt: null,
      sleepAfterTrack: false,

      setEnabled: (enabled) => set({ enabled }),
      applyPreset: (id) => {
        const p = AUDIO_FX_PRESETS.find((x) => x.id === id) ?? AUDIO_FX_PRESETS[0]
        set({
          enabled: id !== 'flat',
          preset: id,
          bands: [...p.bands],
          bassBoost: p.bassBoost,
          reverb: p.reverb,
          speed: p.speed,
          preservesPitch: p.preservesPitch
        })
      },
      setBand: (index, db) =>
        set((s) => {
          const next = s.bands.slice()
          next[index] = clamp(db, -12, 12)
          return { enabled: true, preset: 'custom', bands: next }
        }),
      setBassBoost: (db) => set({ enabled: true, preset: 'custom', bassBoost: clamp(db, 0, 12) }),
      setReverb: (wet) => set({ enabled: true, preset: 'custom', reverb: clamp(wet, 0, 1) }),
      setSpeed: (speed) => set({ enabled: true, preset: 'custom', speed: clamp(Number(speed.toFixed(2)), 0.65, 1.4) }),
      setPreservesPitch: (preservesPitch) => set({ enabled: true, preset: 'custom', preservesPitch }),
      setCrossfadeSec: (sec) => set({ crossfadeSec: Math.round(clamp(sec, 0, 12)) }),
      setLeveling: (leveling) => set({ leveling }),
      resetAll: () =>
        set({
          enabled: false,
          preset: 'flat',
          bands: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
          bassBoost: 0,
          reverb: 0,
          speed: 1,
          preservesPitch: true
        }),
      togglePanel: (open) => set((s) => ({ panelOpen: open ?? !s.panelOpen })),
      setSleepMinutes: (min) =>
        set({
          sleepTimerEndAt: min && min > 0 ? Date.now() + min * 60_000 : null,
          sleepAfterTrack: false
        }),
      setSleepAfterTrack: (v) =>
        set((s) => ({
          sleepAfterTrack: v,
          sleepTimerEndAt: v ? null : s.sleepTimerEndAt
        })),
      clearSleepTimer: () => set({ sleepTimerEndAt: null, sleepAfterTrack: false })
    }),
    {
      name: 'soundhub-audio-fx',
      storage: safeStorage(),
      partialize: (s) => ({
        enabled: s.enabled,
        preset: s.preset,
        bands: s.bands,
        bassBoost: s.bassBoost,
        reverb: s.reverb,
        speed: s.speed,
        preservesPitch: s.preservesPitch,
        crossfadeSec: s.crossfadeSec,
        leveling: s.leveling
      })
    }
  )
)
