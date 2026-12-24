import { create } from 'zustand'
import type { SpotifyConfigStatus, SpotifyOAuthStatus, Track } from '@shared/types'
import { useLibrary } from './library'
import { usePlayer } from './player'
import { toast, useUI } from './ui'

interface SpotifyState {
  config: SpotifyConfigStatus
  oauth: SpotifyOAuthStatus
  authorizing: boolean
  importing: boolean
  importModalOpen: boolean
  playlistsModalOpen: boolean
  matchTrack: Track | null
  loadConfig: () => Promise<void>
  saveConfig: (clientId: string, clientSecret: string) => Promise<void>
  clearConfig: () => Promise<void>
  startOAuth: (clientId: string) => Promise<boolean>
  signOutOAuth: () => Promise<void>
  setImportModalOpen: (open: boolean) => void
  setPlaylistsModalOpen: (open: boolean) => void
  openMatchPicker: (track: Track | null) => void
  importUrl: (url: string) => Promise<boolean>
  importMyPlaylist: (playlistId: string) => Promise<boolean>
  importMyLiked: () => Promise<boolean>
}

export const useSpotify = create<SpotifyState>()((set) => ({
  config: { clientId: '', hasSecret: false, configured: false },
  oauth: { signedIn: false, clientId: '' },
  authorizing: false,
  importing: false,
  importModalOpen: false,
  playlistsModalOpen: false,
  matchTrack: null,

  loadConfig: async () => {
    const [config, oauth] = await Promise.all([
      window.soundhub.spotify.getConfig(),
      window.soundhub.spotify.getOAuthStatus()
    ])
    set({ config, oauth })
  },
  saveConfig: async (clientId, clientSecret) => {
    const config = await window.soundhub.spotify.setConfig({ clientId, clientSecret })
    set({ config })
    toast(config.configured ? 'Spotify API connected' : 'Spotify settings saved', 'success')
  },
  clearConfig: async () => {
    const config = await window.soundhub.spotify.clearConfig()
    set({ config })
    toast('Spotify API keys cleared')
  },
  startOAuth: async (clientId) => {
    set({ authorizing: true })
    try {
      const oauth = await window.soundhub.spotify.startOAuth(clientId)
      set({ oauth, authorizing: false })
      toast(`Spotify connected${oauth.userName ? `: ${oauth.userName}` : ''}`, 'success')
      return true
    } catch (e) {
      set({ authorizing: false })
      toast(`Spotify login failed: ${(e as Error).message}`, 'error')
      return false
    }
  },
  signOutOAuth: async () => {
    const oauth = await window.soundhub.spotify.signOutOAuth()
    set({ oauth, playlistsModalOpen: false })
    toast('Signed out of Spotify')
  },
  setImportModalOpen: (importModalOpen) => set({ importModalOpen }),
  setPlaylistsModalOpen: (playlistsModalOpen) => set({ playlistsModalOpen }),
  openMatchPicker: (matchTrack) => set({ matchTrack }),

  importUrl: async (rawUrl) => {
    const url = rawUrl.trim()
    if (!url) return false
    set({ importing: true })
    try {
      const res = await window.soundhub.spotify.importUrl(url)
      useLibrary.getState().rememberTracks(res.tracks)
      if (res.kind === 'track' && res.tracks[0]) {
        usePlayer.getState().playQueue([res.tracks[0]], 0, { name: 'Spotify Import' })
        toast(`Playing "${res.tracks[0].title}"`, 'success')
      } else {
        const id = useLibrary.getState().createPlaylist(
          res.name,
          res.tracks.map((t) => t.id),
          { cover: res.cover, sourceUrl: res.sourceUrl }
        )
        useUI.getState().navigate({ name: 'collection', id })
        toast(`Imported "${res.name}" (${res.tracks.length} tracks)`, 'success')
      }
      set({ importing: false, importModalOpen: false })
      return true
    } catch (e) {
      set({ importing: false })
      toast(`Spotify import failed: ${(e as Error).message}`, 'error')
      return false
    }
  },

  importMyPlaylist: async (playlistId) => {
    try {
      const res = await window.soundhub.spotify.importMyPlaylist(playlistId)
      useLibrary.getState().rememberTracks(res.tracks)
      const id = useLibrary.getState().createPlaylist(
        res.name,
        res.tracks.map((t) => t.id),
        { cover: res.cover, sourceUrl: res.sourceUrl }
      )
      useUI.getState().navigate({ name: 'collection', id })
      toast(`Imported "${res.name}" (${res.tracks.length} tracks)`, 'success')
      set({ playlistsModalOpen: false })
      return true
    } catch (e) {
      toast(`Playlist import failed: ${(e as Error).message}`, 'error')
      return false
    }
  },

  importMyLiked: async () => {
    try {
      const tracks = await window.soundhub.spotify.importMyLiked()
      if (!tracks.length) {
        toast('No Liked Songs found on Spotify')
        return false
      }
      const lib = useLibrary.getState()
      lib.rememberTracks(tracks)
      let added = 0
      for (const tr of [...tracks].reverse()) {
        if (!lib.likedIds.includes(tr.id)) {
          lib.toggleLike(tr)
          added++
        }
      }
      toast(`Imported ${added} new Liked Songs from Spotify`, 'success')
      set({ playlistsModalOpen: false })
      useUI.getState().navigate({ name: 'collection', id: 'liked' })
      return true
    } catch (e) {
      toast(`Failed to import Liked Songs: ${(e as Error).message}`, 'error')
      return false
    }
  }
}))
