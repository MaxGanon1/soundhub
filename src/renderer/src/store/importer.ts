import { create } from 'zustand'
import type { SoundCloudAuthStatus } from '@shared/types'
import { toast } from './ui'

export type ImportTab = 'youtube' | 'soundcloud'

interface ImporterState {
  open: boolean
  tab: ImportTab
  scAuth: SoundCloudAuthStatus
  scSigningIn: boolean
  openModal: (tab?: ImportTab) => void
  closeModal: () => void
  setTab: (tab: ImportTab) => void
  loadScAuth: () => Promise<void>
  signInSc: () => Promise<SoundCloudAuthStatus>
  signOutSc: () => Promise<void>
}

export const useImporter = create<ImporterState>()((set) => ({
  open: false,
  tab: 'youtube',
  scAuth: { signedIn: false },
  scSigningIn: false,

  openModal: (tab = 'youtube') => set({ open: true, tab }),
  closeModal: () => set({ open: false }),
  setTab: (tab) => set({ tab }),

  loadScAuth: async () => {
    try {
      const scAuth = await window.soundhub.soundcloud.getAuth()
      set({ scAuth })
    } catch {
      set({ scAuth: { signedIn: false } })
    }
  },

  signInSc: async () => {
    set({ scSigningIn: true })
    try {
      const scAuth = await window.soundhub.soundcloud.openSignIn()
      set({ scAuth, scSigningIn: false })
      if (scAuth.signedIn) {
        toast(`SoundCloud connected${scAuth.user?.username ? `: ${scAuth.user.username}` : ''}!`, 'success')
      }
      return scAuth
    } catch (e) {
      set({ scSigningIn: false })
      toast(`SoundCloud sign-in failed: ${(e as Error).message}`, 'error')
      return { signedIn: false }
    }
  },

  signOutSc: async () => {
    const scAuth = await window.soundhub.soundcloud.signOut()
    set({ scAuth })
    toast('Signed out of SoundCloud')
  }
}))
