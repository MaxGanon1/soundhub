import { create } from 'zustand'
import type { CookieBrowser, MatchPreference, YouTubeAuthConfig } from '@shared/types'
import { useImporter } from './importer'
import { toast } from './ui'

interface YouTubeState {
  auth: YouTubeAuthConfig
  matchPref: MatchPreference
  signingIn: boolean
  testing: boolean
  testResult: { ok: boolean; message: string } | null
  load: () => Promise<void>
  setAuth: (patch: Partial<YouTubeAuthConfig>) => Promise<void>
  openSignIn: () => Promise<void>
  signOut: () => Promise<void>
  pickCookiesFile: () => Promise<void>
  testStream: () => Promise<void>
  setMatchPref: (pref: MatchPreference) => Promise<void>
}

export const useYouTube = create<YouTubeState>()((set, get) => ({
  auth: { mode: 'none', sessionReady: false },
  matchPref: 'auto',
  signingIn: false,
  testing: false,
  testResult: null,
  load: async () => {
    try {
      const [auth, matchPref] = await Promise.all([
        window.soundhub.youtube.getAuth(),
        window.soundhub.youtube.getMatchPref()
      ])
      set({ auth, matchPref })
    } catch {
      /* ignore */
    }
  },
  setAuth: async (patch) => {
    const auth = await window.soundhub.youtube.setAuth(patch)
    set({ auth, testResult: null })
  },
  openSignIn: async () => {
    set({ signingIn: true, testResult: null })
    try {
      const auth = await window.soundhub.youtube.openSignIn()
      set({ auth, signingIn: false })
      if (auth.sessionReady) {
        toast('YouTube Music connected!', 'success')
        void useImporter.getState().syncPlaylists(true)
      }
    } catch (e) {
      set({ signingIn: false })
      toast(`YouTube sign-in failed: ${(e as Error).message}`, 'error')
    }
  },
  signOut: async () => {
    const auth = await window.soundhub.youtube.signOut()
    set({ auth, testResult: null })
    toast('Signed out of YouTube')
  },
  pickCookiesFile: async () => {
    const file = await window.soundhub.youtube.pickCookiesFile()
    if (!file) return
    const auth = await window.soundhub.youtube.setAuth({
      ...get().auth,
      mode: 'file',
      cookiesFile: file,
      browser: get().auth.browser as CookieBrowser | undefined
    })
    set({ auth, testResult: null })
    toast('YouTube cookies.txt saved', 'success')
  },
  testStream: async () => {
    set({ testing: true, testResult: null })
    try {
      const testResult = await window.soundhub.youtube.testStream()
      set({ testResult, testing: false })
      toast(testResult.ok ? `YouTube OK: ${testResult.message}` : testResult.message, testResult.ok ? 'success' : 'error')
    } catch (e) {
      const msg = (e as Error).message
      set({ testResult: { ok: false, message: msg }, testing: false })
      toast(msg, 'error')
    }
  },
  setMatchPref: async (pref) => {
    const saved = await window.soundhub.youtube.setMatchPref(pref)
    set({ matchPref: saved })
  }
}))

export const isYouTubeReady = (auth: YouTubeAuthConfig): boolean =>
  (auth.mode === 'session' && Boolean(auth.sessionReady)) ||
  (auth.mode === 'browser' && Boolean(auth.browser)) ||
  (auth.mode === 'file' && Boolean(auth.cookiesFile))
