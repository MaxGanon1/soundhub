import { contextBridge, ipcRenderer, type IpcRendererEvent } from 'electron'
import type {
  AutoUpdateState,
  DownloadProgress,
  MediaKeyAction,
  MiniPlayerAction,
  MiniPlayerState,
  OfflineSnapshot,
  ScanProgress,
  SocialEvent,
  SoundHubApi,
  UpdateDownloadProgress
} from '../shared/types'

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
    startOAuth: () => ipcRenderer.invoke('spotify:oauth-start'),
    signOutOAuth: () => ipcRenderer.invoke('spotify:oauth-signout'),
    listMyPlaylists: () => ipcRenderer.invoke('spotify:my-playlists'),
    importMyPlaylist: (playlistId) => ipcRenderer.invoke('spotify:import-my-playlist', playlistId),
    importMyLiked: () => ipcRenderer.invoke('spotify:import-my-liked'),
    findMatches: (req) => ipcRenderer.invoke('spotify:find-matches', req)
  },
  catalog: {
    getArtist: (req) => ipcRenderer.invoke('catalog:artist', req),
    getArtistTop: (name) => ipcRenderer.invoke('catalog:artist-top', name),
    getAlbum: (albumId) => ipcRenderer.invoke('catalog:album', albumId),
    getRadio: (req) => ipcRenderer.invoke('catalog:radio', req),
    loadSongList: (text) => ipcRenderer.invoke('catalog:song-list', text),
    getMood: (id, lang) => ipcRenderer.invoke('catalog:mood', id, lang)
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
    notify: (payload) => ipcRenderer.invoke('app:notify', payload),
    onNavigate: (cb) => {
      const handler = (_e: IpcRendererEvent, target: { name: string; tab?: string; peerId?: string }): void =>
        cb(target)
      ipcRenderer.on('app:navigate', handler)
      return () => {
        ipcRenderer.removeListener('app:navigate', handler)
      }
    },
    onOpenLink: (cb) => {
      const handler = (_e: IpcRendererEvent, url: string): void => cb(url)
      ipcRenderer.on('app:open-link', handler)
      return () => {
        ipcRenderer.removeListener('app:open-link', handler)
      }
    },
    takePendingLink: () => ipcRenderer.invoke('app:take-pending-link'),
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
    },
    getState: () => ipcRenderer.invoke('updater:state'),
    installNow: () => ipcRenderer.invoke('updater:install-now'),
    onState: (cb) => {
      const handler = (_e: IpcRendererEvent, s: AutoUpdateState): void => cb(s)
      ipcRenderer.on('updater:state', handler)
      return () => {
        ipcRenderer.removeListener('updater:state', handler)
      }
    }
  },
  social: {
    getStatus: () => ipcRenderer.invoke('social:status'),
    setServerConfig: (cfg) => ipcRenderer.invoke('social:set-config', cfg),
    signUp: (req) => ipcRenderer.invoke('social:sign-up', req),
    signIn: (req) => ipcRenderer.invoke('social:sign-in', req),
    requestPasswordReset: (email) => ipcRenderer.invoke('social:reset-request', email),
    confirmPasswordReset: (req) => ipcRenderer.invoke('social:reset-confirm', req),
    changePassword: (current, next) => ipcRenderer.invoke('social:change-password', current, next),
    requestEmailChange: (password, email) => ipcRenderer.invoke('social:email-change-request', password, email),
    confirmEmailChange: (email, code) => ipcRenderer.invoke('social:email-change-confirm', email, code),
    newRecoveryCode: (password) => ipcRenderer.invoke('social:new-recovery-code', password),
    unlockWithRecoveryCode: (code) => ipcRenderer.invoke('social:unlock-recovery', code),
    signOut: () => ipcRenderer.invoke('social:sign-out'),
    updateProfile: (patch) => ipcRenderer.invoke('social:update-profile', patch),
    getUserProfile: (userId) => ipcRenderer.invoke('social:get-profile', userId),
    addProfileComment: (profileId, body) => ipcRenderer.invoke('social:add-comment', profileId, body),
    deleteProfileComment: (commentId) => ipcRenderer.invoke('social:delete-comment', commentId),
    searchUsers: (query) => ipcRenderer.invoke('social:search-users', query),
    getFriends: () => ipcRenderer.invoke('social:friends'),
    sendFriendRequest: (userId) => ipcRenderer.invoke('social:friend-request', userId),
    acceptFriendRequest: (friendshipId) => ipcRenderer.invoke('social:friend-accept', friendshipId),
    removeFriendship: (friendshipId) => ipcRenderer.invoke('social:friend-remove', friendshipId),
    blockUser: (userId) => ipcRenderer.invoke('social:block', userId),
    unblockUser: (userId) => ipcRenderer.invoke('social:unblock', userId),
    updateActivity: (act) => ipcRenderer.invoke('social:activity', act),
    publishPlayback: (state) => ipcRenderer.invoke('social:publish-playback', state),
    listDevices: () => ipcRenderer.invoke('social:devices'),
    syncMonths: (rows, reset) => ipcRenderer.invoke('social:sync-months', rows, reset),
    pauseDevice: (deviceId) => ipcRenderer.invoke('social:pause-device', deviceId),
    commandDevice: (deviceId, command, positionSec) =>
      ipcRenderer.invoke('social:command-device', deviceId, command, positionSec),
    getMessages: (peerUserId, limit) => ipcRenderer.invoke('social:messages', peerUserId, limit),
    sendMessage: (peerUserId, payload) => ipcRenderer.invoke('social:send-message', peerUserId, payload),
    deleteMessage: (messageId) => ipcRenderer.invoke('social:delete-message', messageId),
    setReaction: (messageId, emoji) => ipcRenderer.invoke('social:set-reaction', messageId, emoji),
    pullLibrarySync: () => ipcRenderer.invoke('social:library-pull'),
    pushLibrarySync: (payload) => ipcRenderer.invoke('social:library-push', payload),
    sharePlaylist: (req) => ipcRenderer.invoke('social:share-playlist', req),
    getSharedPlaylist: (id) => ipcRenderer.invoke('social:shared-playlist', id),
    getAccountLikes: (onlyIfChanged) => ipcRenderer.invoke('social:likes-get', onlyIfChanged),
    setAccountLike: (track, liked) => ipcRenderer.invoke('social:likes-set', track, liked),
    bulkUpsertAccountLikes: (tracks) => ipcRenderer.invoke('social:likes-bulk', tracks),
    friendMix: (peerId) => ipcRenderer.invoke('social:friend-mix', peerId),
    removeAccountLikes: (ids) => ipcRenderer.invoke('social:likes-remove', ids),
    restoreAccountLikes: (rows) => ipcRenderer.invoke('social:likes-restore', rows),
    getDonatorsWall: () => ipcRenderer.invoke('social:donators-wall'),
    getSupportMessages: (userId) => ipcRenderer.invoke('social:support-messages', userId),
    sendSupportMessage: (body, targetUserId) => ipcRenderer.invoke('social:support-send', body, targetUserId),
    adminListUsers: (query) => ipcRenderer.invoke('social:admin-list-users', query),
    adminSetBadges: (userId, badges) => ipcRenderer.invoke('social:admin-set-badges', userId, badges),
    adminSetExtraUsernames: (userId, extraUsernames) =>
      ipcRenderer.invoke('social:admin-set-extra-usernames', userId, extraUsernames),
    adminSetBan: (req) => ipcRenderer.invoke('social:admin-set-ban', req),
    adminResetProfile: (req) => ipcRenderer.invoke('social:admin-reset-profile', req),
    adminUpsertDonator: (req) => ipcRenderer.invoke('social:admin-upsert-donator', req),
    adminRemoveDonator: (userId) => ipcRenderer.invoke('social:admin-remove-donator', userId),
    adminListSupportThreads: () => ipcRenderer.invoke('social:admin-support-threads'),
    claimListeningPoints: () => ipcRenderer.invoke('social:points-claim'),
    getMarketCatalog: () => ipcRenderer.invoke('social:market-catalog'),
    getPointsLeaderboard: (limit) => ipcRenderer.invoke('social:market-leaderboard', limit),
    getReferralState: () => ipcRenderer.invoke('social:referral-state'),
    getFriendStreaks: () => ipcRenderer.invoke('social:friend-streaks'),
    setInviter: (username) => ipcRenderer.invoke('social:set-inviter', username),
    setContestTelegram: (tg) => ipcRenderer.invoke('social:set-contest-telegram', tg),
    getProfileGifts: (userId) => ipcRenderer.invoke('social:profile-gifts', userId),
    equipProfileGift: (giftId) => ipcRenderer.invoke('social:equip-gift', giftId),
    purchaseMarketItem: (req) => ipcRenderer.invoke('social:market-purchase', req),
    setMyExtraUsernames: (extraUsernames) => ipcRenderer.invoke('social:set-my-extra-usernames', extraUsernames),
    getMyMarketOrders: () => ipcRenderer.invoke('social:market-my-orders'),
    adminUpsertMarketItem: (req) => ipcRenderer.invoke('social:admin-market-upsert', req),
    adminDeleteMarketItem: (itemId) => ipcRenderer.invoke('social:admin-market-delete', itemId),
    adminListMarketOrders: (statusFilter) => ipcRenderer.invoke('social:admin-market-orders', statusFilter),
    adminUpdateMarketOrder: (req) => ipcRenderer.invoke('social:admin-market-order-update', req),
    adminAdjustUserPoints: (userId, delta) => ipcRenderer.invoke('social:admin-adjust-points', userId, delta),
    onEvent: (cb) => {
      const handler = (_e: IpcRendererEvent, ev: SocialEvent): void => cb(ev)
      ipcRenderer.on('social:event', handler)
      return () => {
        ipcRenderer.removeListener('social:event', handler)
      }
    }
  },
  search: {
    online: (req) => ipcRenderer.invoke('search:online', req)
  },
  stream: {
    resolve: (req) => ipcRenderer.invoke('stream:resolve', req)
  },
  offline: {
    getSnapshot: () => ipcRenderer.invoke('offline:get-snapshot'),
    downloadTracks: (tracks) => ipcRenderer.invoke('offline:download-tracks', tracks),
    removeTrack: (id) => ipcRenderer.invoke('offline:remove-track', id),
    removeTracks: (ids) => ipcRenderer.invoke('offline:remove-tracks', ids),
    retryFailed: () => ipcRenderer.invoke('offline:retry-failed'),
    cancelAll: () => ipcRenderer.invoke('offline:cancel-all'),
    clearAll: () => ipcRenderer.invoke('offline:clear-all'),
    setSettings: (patch) => ipcRenderer.invoke('offline:set-settings', patch),
    onUpdated: (cb) => {
      const handler = (_e: IpcRendererEvent, snap: OfflineSnapshot): void => cb(snap)
      ipcRenderer.on('offline:updated', handler)
      return () => {
        ipcRenderer.removeListener('offline:updated', handler)
      }
    }
  },
  window: {
    setTitleBarOverlay: (o) => ipcRenderer.invoke('window:set-titlebar', o)
  },
  shell: {
    showItemInFolder: (p) => ipcRenderer.invoke('shell:show-item', p),
    openExternal: (url) => ipcRenderer.invoke('shell:open-external', url)
  },
  discord: {
    update: (payload) => ipcRenderer.invoke('discord:update', payload),
    getStatus: () => ipcRenderer.invoke('discord:status')
  },
  mini: {
    toggle: () => ipcRenderer.invoke('mini:toggle'),
    close: () => ipcRenderer.invoke('mini:close'),
    pushState: (state: MiniPlayerState) => ipcRenderer.send('mini:push-state', state),
    sendAction: (action: MiniPlayerAction) => ipcRenderer.send('mini:action', action),
    onState: (cb) => {
      const handler = (_e: IpcRendererEvent, state: MiniPlayerState): void => cb(state)
      ipcRenderer.on('mini:state', handler)
      return () => {
        ipcRenderer.removeListener('mini:state', handler)
      }
    },
    onAction: (cb) => {
      const handler = (_e: IpcRendererEvent, action: MiniPlayerAction): void => cb(action)
      ipcRenderer.on('mini:action', handler)
      return () => {
        ipcRenderer.removeListener('mini:action', handler)
      }
    }
  }
}

contextBridge.exposeInMainWorld('soundhub', api)
