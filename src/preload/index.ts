import { contextBridge, ipcRenderer, type IpcRendererEvent } from 'electron'
import type { DownloadProgress, MediaKeyAction, ScanProgress, SoundHubApi, UpdateDownloadProgress } from '../shared/types'

const api: SoundHubApi = {
  platform: process.platform,
  library: {
    get: () => ipcRenderer.invoke('library:get'),
    addFolder: () => ipcRenderer.invoke('library:add-folder'),
    removeFolder: (p) => ipcRenderer.invoke('library:remove-folder', p),
    rescan: () => ipcRenderer.invoke('library:rescan'),
    onScanProgress: (cb) => {
      const handler = (_e: IpcRendererEvent, p: ScanProgress): void => cb(p)
      ipcRenderer.on('library:scan-progress', handler)
      return () => {
        ipcRenderer.removeListener('library:scan-progress', handler)
      }
    }
  },
  ytdlp: {
    status: () => ipcRenderer.invoke('ytdlp:status'),
    download: () => ipcRenderer.invoke('ytdlp:download'),
    onDownloadProgress: (cb) => {
      const handler = (_e: IpcRendererEvent, p: DownloadProgress): void => cb(p)
      ipcRenderer.on('ytdlp:download-progress', handler)
      return () => {
        ipcRenderer.removeListener('ytdlp:download-progress', handler)
      }
    }
  },
  youtube: {
    getAuth: () => ipcRenderer.invoke('youtube:get-auth'),
    setAuth: (cfg) => ipcRenderer.invoke('youtube:set-auth', cfg),
    openSignIn: () => ipcRenderer.invoke('youtube:open-signin'),
    signOut: () => ipcRenderer.invoke('youtube:sign-out'),
    pickCookiesFile: () => ipcRenderer.invoke('youtube:pick-cookies'),
    testStream: () => ipcRenderer.invoke('youtube:test-stream'),
    getMatchPref: () => ipcRenderer.invoke('youtube:get-match-pref'),
    setMatchPref: (pref) => ipcRenderer.invoke('youtube:set-match-pref', pref),
    listMyPlaylists: () => ipcRenderer.invoke('youtube:my-playlists'),
    importPlaylist: (idOrUrl) => ipcRenderer.invoke('youtube:import-playlist', idOrUrl),
    importLiked: () => ipcRenderer.invoke('youtube:import-liked')
  },
  soundcloud: {
    getAuth: () => ipcRenderer.invoke('soundcloud:get-auth'),
    openSignIn: () => ipcRenderer.invoke('soundcloud:open-signin'),
    signOut: () => ipcRenderer.invoke('soundcloud:sign-out'),
    resolveProfile: (input) => ipcRenderer.invoke('soundcloud:resolve-profile', input),
    listMyPlaylists: () => ipcRenderer.invoke('soundcloud:my-playlists'),
    importLiked: (userId) => ipcRenderer.invoke('soundcloud:import-liked', userId),
    importPlaylist: (idOrUrl) => ipcRenderer.invoke('soundcloud:import-playlist', idOrUrl)
  },
  spotify: {
    importUrl: (url) => ipcRenderer.invoke('spotify:import-url', url),
    getConfig: () => ipcRenderer.invoke('spotify:get-config'),
    setConfig: (cfg) => ipcRenderer.invoke('spotify:set-config', cfg),
    clearConfig: () => ipcRenderer.invoke('spotify:clear-config'),
    getOAuthStatus: () => ipcRenderer.invoke('spotify:oauth-status'),
    startOAuth: (clientId) => ipcRenderer.invoke('spotify:oauth-start', clientId),
    signOutOAuth: () => ipcRenderer.invoke('spotify:oauth-signout'),
    listMyPlaylists: () => ipcRenderer.invoke('spotify:my-playlists'),
    importMyPlaylist: (playlistId) => ipcRenderer.invoke('spotify:import-my-playlist', playlistId),
    importMyLiked: () => ipcRenderer.invoke('spotify:import-my-liked'),
    findMatches: (req) => ipcRenderer.invoke('spotify:find-matches', req)
  },
  catalog: {
    getArtist: (req) => ipcRenderer.invoke('catalog:artist', req),
    getAlbum: (albumId) => ipcRenderer.invoke('catalog:album', albumId),
    getRadio: (req) => ipcRenderer.invoke('catalog:radio', req)
  },
  discover: {
    getMixTracks: (req) => ipcRenderer.invoke('discover:mix', req),
    getFridayDrops: (limit) => ipcRenderer.invoke('discover:friday-drops', limit)
  },
  lyrics: {
    get: (req) => ipcRenderer.invoke('lyrics:get', req)
  },
  app: {
    getSettings: () => ipcRenderer.invoke('app:get-settings'),
    setSettings: (patch) => ipcRenderer.invoke('app:set-settings', patch),
    onMediaKey: (cb) => {
      const handler = (_e: IpcRendererEvent, action: MediaKeyAction): void => cb(action)
      ipcRenderer.on('player:media-key', handler)
      return () => {
        ipcRenderer.removeListener('player:media-key', handler)
      }
    }
  },
  updater: {
    getVersion: () => ipcRenderer.invoke('updater:version'),
    check: (customUrl) => ipcRenderer.invoke('updater:check', customUrl),
    downloadAndInstall: (manifest) => ipcRenderer.invoke('updater:download-install', manifest),
    onProgress: (cb) => {
      const handler = (_e: IpcRendererEvent, p: UpdateDownloadProgress): void => cb(p)
      ipcRenderer.on('updater:progress', handler)
      return () => {
        ipcRenderer.removeListener('updater:progress', handler)
      }
    }
  },
  search: {
    online: (req) => ipcRenderer.invoke('search:online', req)
  },
  stream: {
    resolve: (req) => ipcRenderer.invoke('stream:resolve', req)
  },
  window: {
    setTitleBarOverlay: (o) => ipcRenderer.invoke('window:set-titlebar', o)
  },
  shell: {
    showItemInFolder: (p) => ipcRenderer.invoke('shell:show-item', p),
    openExternal: (url) => ipcRenderer.invoke('shell:open-external', url)
  }
}

contextBridge.exposeInMainWorld('soundhub', api)
