import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import { safeStorage } from '@renderer/lib/safeStorage'
import type { RemotePlaylistSummary, SoundCloudAuthStatus, SoundCloudUserProfile } from '@shared/types'
import { toast } from './ui'
import { isYouTubeReady, useYouTube } from './youtube'

export type ImportTab = 'youtube' | 'soundcloud' | 'list'

interface ImporterState {
  open: boolean
  tab: ImportTab
  scAuth: SoundCloudAuthStatus
  scSigningIn: boolean
  scSavedProfile: SoundCloudUserProfile | null
  syncedPlaylists: RemotePlaylistSummary[]
  syncing: boolean
  lastSyncedAt: number | null
  openModal: (tab?: ImportTab) => void
  closeModal: () => void
  setTab: (tab: ImportTab) => void
  setScSavedProfile: (profile: SoundCloudUserProfile | null) => void
  loadScAuth: () => Promise<void>
  signInSc: () => Promise<SoundCloudAuthStatus>
  signOutSc: () => Promise<void>
  syncPlaylists: (silent?: boolean) => Promise<void>
}

export const useImporter = create<ImporterState>()(
  persist(
    (set, get) => ({
      open: false,
      tab: 'youtube',
      scAuth: { signedIn: false },
      scSigningIn: false,
      scSavedProfile: null,
      syncedPlaylists: [],
      syncing: false,
      lastSyncedAt: null,

      openModal: (tab = 'youtube') => set({ open: true, tab }),
      closeModal: () => set({ open: false }),
      setTab: (tab) => set({ tab }),
      setScSavedProfile: (scSavedProfile) => set({ scSavedProfile }),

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
            void get().syncPlaylists(true)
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
        void get().syncPlaylists(true)
        toast('Signed out of SoundCloud')
      },

      syncPlaylists: async (silent = false) => {
        if (get().syncing) return
        set({ syncing: true })
        try {
          const ytReady = isYouTubeReady(useYouTube.getState().auth)
          const { scAuth, scSavedProfile } = get()

          const tasks: Promise<RemotePlaylistSummary[]>[] = []
          if (ytReady) {
            tasks.push(
              window.soundhub.youtube
                .listMyPlaylists()
                .then((list) => list.filter((p) => !p.isLiked))
                .catch(() => [])
            )
          }
          if (scAuth.signedIn) {
            tasks.push(window.soundhub.soundcloud.listMyPlaylists().catch(() => []))
          } else if (scSavedProfile) {
            const target = scSavedProfile.permalinkUrl || scSavedProfile.username
            tasks.push(
              window.soundhub.soundcloud
                .resolveProfile(target)
                .then((res) => res.playlists)
                .catch(() => [])
            )
          }

          const results = await Promise.all(tasks)
          const merged = results.flat()
          set({ syncedPlaylists: merged, lastSyncedAt: Date.now() })
          if (!silent) {
            toast(`Синхронизировано плейлистов: ${merged.length}`, 'success')
          }
        } catch (e) {
          if (!silent) toast((e as Error).message, 'error')
        } finally {
          set({ syncing: false })
        }
      }
    }),
    {
      name: 'soundhub-importer',
      storage: safeStorage(),
      partialize: (s) => ({ scSavedProfile: s.scSavedProfile })
    }
  )
)
