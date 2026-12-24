/// <reference types="vite/client" />
import type { SoundHubApi } from '../../shared/types'

declare global {
  interface Window {
    soundhub: SoundHubApi
    __soundhubReload?: () => Promise<void>
    __soundhubSmokePlay?: () => string
    __soundhubSmokePlayQuery?: (query: string) => Promise<Record<string, unknown>>
    __soundhubSmokePlayYouTube?: (query: string) => Promise<Record<string, unknown>>
  }
}

export {}
