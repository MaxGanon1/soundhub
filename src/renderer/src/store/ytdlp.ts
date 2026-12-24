import { create } from 'zustand'
import type { DownloadProgress, YtDlpStatus } from '@shared/types'
import { toast } from './ui'

interface YtDlpState {
  status: YtDlpStatus | null
  checking: boolean
  downloading: boolean
  progress: DownloadProgress | null
  error: string | null
  check: () => Promise<YtDlpStatus>
  download: () => Promise<boolean>
  setProgress: (p: DownloadProgress | null) => void
}

export const useYtDlp = create<YtDlpState>()((set) => ({
  status: null,
  checking: false,
  downloading: false,
  progress: null,
  error: null,
  check: async () => {
    set({ checking: true, error: null })
    try {
      const status = await window.soundhub.ytdlp.status()
      set({ status, checking: false })
      return status
    } catch (e) {
      const msg = (e as Error).message
      set({ checking: false, error: msg })
      return { installed: false, source: 'none' }
    }
  },
  download: async () => {
    set({ downloading: true, error: null, progress: { phase: 'downloading', received: 0, total: 0, percent: 0 } })
    try {
      const status = await window.soundhub.ytdlp.download()
      set({ status, downloading: false, progress: null })
      toast(`yt-dlp ${status.version ?? ''} is ready`, 'success')
      return true
    } catch (e) {
      const msg = (e as Error).message
      set({ downloading: false, progress: null, error: msg })
      toast(`yt-dlp download failed: ${msg}`, 'error')
      return false
    }
  },
  setProgress: (progress) => set({ progress })
}))
