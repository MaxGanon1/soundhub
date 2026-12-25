export type SourceId = 'spotify' | 'youtube' | 'soundcloud' | 'local'
export type SourceFilter = 'all' | SourceId

export interface Track {
  id: string
  source: SourceId
  title: string
  artist: string
  artistId?: string
  album?: string
  albumId?: string
  albumArtist?: string
  /** seconds */
  duration: number
  /** cover image URL (soundhub-media:// for local/proxied, https:// for remote) */
  cover?: string
  /** playable URL (transient for remote streams) */
  url?: string
  /** canonical SoundCloud, YouTube, Spotify, or catalog webpage URL (persisted) */
  sourceUrl?: string
  /** Matched audio source for a Spotify/catalog track */
  matchedSource?: 'soundcloud' | 'youtube'
  matchedSourceUrl?: string
  matchedTitle?: string
  matchedArtist?: string
  /** optional short codec/bitrate summary, e.g. M4A • 160 kbps */
  streamQuality?: string
  /** absolute file path (local only) */
  path?: string
  addedAt: number
  format?: string
  codec?: string
  /** kbps */
  bitrate?: number
  sampleRate?: number
  lossless?: boolean
  /** ISO release date YYYY-MM-DD (used by Release Radar / Friday Drops) */
  releaseDate?: string
  year?: number
  trackNo?: number
  discNo?: number
}

export interface Playlist {
  id: string
  name: string
  description?: string
  cover?: string
  sourceUrl?: string
  createdAt: number
  updatedAt: number
  trackIds: string[]
}

export interface LibraryFolder {
  path: string
  addedAt: number
  trackCount: number
}

export interface LibrarySnapshot {
  folders: LibraryFolder[]
  tracks: Track[]
}

export interface ScanProgress {
  phase: 'listing' | 'reading' | 'done'
  scanned: number
  total: number
  current?: string
}

export interface TitleBarOverlayOptions {
  color: string
  symbolColor: string
}

export interface YtDlpStatus {
  installed: boolean
  source: 'managed' | 'system' | 'none'
  path?: string
  version?: string
}

export interface DownloadProgress {
  phase: 'downloading' | 'verifying' | 'done'
  received: number
  total: number
  percent: number
}

export type CookieBrowser = 'chrome' | 'edge' | 'firefox' | 'brave' | 'opera' | 'vivaldi'

export interface YouTubeAuthConfig {
  mode: 'none' | 'session' | 'browser' | 'file'
  browser?: CookieBrowser
  cookiesFile?: string
  sessionReady?: boolean
}

export type MatchPreference = 'auto' | 'youtube' | 'soundcloud'

export interface SpotifyConfigStatus {
  clientId: string
  hasSecret: boolean
  configured: boolean
}

export interface SpotifyOAuthStatus {
  signedIn: boolean
  clientId: string
  userName?: string
  userAvatar?: string
}

export interface SpotifyUserPlaylist {
  id: string
  name: string
  trackCount: number
  cover?: string
  owner?: string
  isPublic?: boolean
}

export interface RemotePlaylistSummary {
  id: string
  source: 'youtube' | 'soundcloud'
  name: string
  subtitle?: string
  trackCount?: number
  cover?: string
  sourceUrl?: string
  isLiked?: boolean
}

export interface RemotePlaylistImport {
  id: string
  source: 'youtube' | 'soundcloud'
  name: string
  cover?: string
  sourceUrl?: string
  tracks: Track[]
}

export interface SoundCloudUserProfile {
  id: number
  username: string
  avatar?: string
  permalinkUrl?: string
  likesCount?: number
  playlistsCount?: number
}

export interface SoundCloudAuthStatus {
  signedIn: boolean
  user?: SoundCloudUserProfile
}

export type MixKind = 'daily' | 'discover' | 'this-is' | 'friday'

export interface MixCardData {
  id: string
  kind: MixKind
  title: string
  subtitle: string
  badge?: string
  color: string
  cover?: string
  seedArtists: string[]
  seedTrackIds?: string[]
}

export interface DiscoverMixRequest {
  kind: MixKind
  seedArtists: string[]
  seedTrackIds?: string[]
  limit?: number
  force?: boolean
}

export interface SpotifyImportResult {
  kind: 'playlist' | 'album' | 'artist' | 'track'
  id: string
  name: string
  subtitle?: string
  cover?: string
  sourceUrl: string
  tracks: Track[]
}

export interface ArtistSummary {
  id: string
  name: string
  cover?: string
  fans?: number
}

export interface AlbumSummary {
  id: string
  name: string
  artist: string
  cover?: string
  year?: number
  trackCount?: number
}

export interface ArtistProfile {
  id?: string
  name: string
  cover?: string
  fans?: number
  topTracks: Track[]
  albums: AlbumSummary[]
}

export interface OnlineAlbum {
  id: string
  name: string
  artist: string
  cover?: string
  year?: number
  tracks: Track[]
}

export interface RadioRequest {
  track: Pick<Track, 'id' | 'source' | 'title' | 'artist' | 'artistId' | 'sourceUrl' | 'matchedSourceUrl'>
  excludeIds?: string[]
  excludeKeys?: string[]
  limit?: number
}

export interface LyricLine {
  time: number
  text: string
}

export interface LyricsResult {
  synced: boolean
  lines: LyricLine[]
  plain: string | null
  instrumental?: boolean
  source: 'lrclib' | 'none'
}

export interface AppBehaviorSettings {
  closeToTray: boolean
  globalHotkeys: boolean
  autoCheckUpdates: boolean
  autoInstallUpdates: boolean
  updateUrl: string
}

export interface AutoUpdateState {
  phase: 'idle' | 'checking' | 'downloading' | 'verifying' | 'ready' | 'installing' | 'error'
  version?: string
  percent?: number
  filePath?: string
  manifest?: UpdateManifest
  error?: string
}

export interface UpdateHistoryEntry {
  version: string
  date: string
  notes: string[]
}

export interface UpdateManifest {
  version: string
  releaseDate?: string
  downloadUrl: string
  sha256?: string
  sizeBytes?: number
  notes?: string[]
  history?: UpdateHistoryEntry[]
  /** Remote kill-switch for social features (defaults to enabled when omitted) */
  socialEnabled?: boolean
  socialDisabledReason?: string
}

export interface UpdateCheckResult {
  currentVersion: string
  latestVersion: string
  updateAvailable: boolean
  notConfigured?: boolean
  manifest?: UpdateManifest
  error?: string
}

export interface UpdateDownloadProgress {
  phase: 'downloading' | 'verifying' | 'ready' | 'error'
  received: number
  total: number
  percent: number
  error?: string
}

export type MediaKeyAction = 'toggle' | 'next' | 'prev' | 'stop'

// ─── Social & E2EE Chat (v1.3.0) ──────────────────────────────────────────────

export interface FavoriteArtist {
  name: string
  cover?: string
  id?: string
}

export interface ProfileComment {
  id: string
  profileId: string
  authorId: string
  body: string
  createdAt: string
  author?: {
    id: string
    username: string
    displayName: string
    avatarData?: string
    profileAccent?: string
  }
}

export interface SocialProfile {
  id: string
  username: string
  displayName: string
  bio: string
  avatarData?: string
  bannerPreset?: string
  bannerData?: string
  profileAccent?: string
  statusText?: string
  favoriteArtists?: FavoriteArtist[]
  publicKeyJwk: Record<string, unknown>
  shareActivity: boolean
  createdAt?: string
}

export interface ProfilePageData {
  profile: SocialProfile
  activity?: ListeningActivity
  comments: ProfileComment[]
}

export interface ListeningActivity {
  userId: string
  isPlaying: boolean
  trackId?: string
  trackSource?: SourceId
  trackTitle?: string
  trackArtist?: string
  trackCover?: string
  trackSourceUrl?: string
  trackDuration?: number
  updatedAt: string
}

export interface FriendEntry {
  friendshipId: string
  profile: SocialProfile
  activity?: ListeningActivity
  since?: string
}

export interface FriendRequestEntry {
  friendshipId: string
  profile: SocialProfile
  createdAt: string
}

export interface FriendsOverview {
  friends: FriendEntry[]
  incoming: FriendRequestEntry[]
  outgoing: FriendRequestEntry[]
  blocked: SocialProfile[]
}

export interface SharedTrackPayload {
  id: string
  source: 'youtube' | 'soundcloud' | 'spotify'
  title: string
  artist: string
  cover?: string
  sourceUrl?: string
  duration: number
}

export interface SyncedPlaylistPayload {
  id: string
  name: string
  cover?: string
  tracks: SharedTrackPayload[]
  updatedAt: number
}

export interface SyncedLibraryPayload {
  likedTracks: SharedTrackPayload[]
  playlists: SyncedPlaylistPayload[]
  updatedAt?: string
}

export interface ChatMessage {
  id: string
  senderId: string
  recipientId: string
  text?: string
  track?: SharedTrackPayload
  createdAt: string
  decrypted: boolean
}

export interface SocialStatus {
  configured: boolean
  enabled: boolean
  disabledReason?: string
  signedIn: boolean
  email?: string
  profile?: SocialProfile
  keyUnlocked: boolean
  supabaseUrl?: string
}

export type SocialEvent =
  | { type: 'message'; message: ChatMessage }
  | { type: 'message-deleted'; messageId: string; peerId: string }
  | { type: 'activity'; activity: ListeningActivity }
  | { type: 'friends-changed' }
  | { type: 'status-changed'; status: SocialStatus }

export interface MatchCandidate {
  id: string
  source: 'soundcloud' | 'youtube'
  title: string
  artist: string
  duration: number
  cover?: string
  sourceUrl: string
  score: number
}

export interface OnlineSearchRequest {
  query: string
  sources: ('soundcloud' | 'spotify' | 'youtube')[]
  limit?: number
}

export interface OnlineSearchResponse {
  tracks: Track[]
  artists?: ArtistSummary[]
  errors: Partial<Record<'soundcloud' | 'spotify' | 'youtube', string>>
  spotifyImport?: SpotifyImportResult
}

export interface StreamResolveRequest {
  id: string
  source: 'soundcloud' | 'spotify' | 'youtube'
  sourceUrl?: string
  title?: string
  artist?: string
  duration?: number
  matchUrl?: string
  matchSource?: 'soundcloud' | 'youtube'
  /** Force resolving from the alternate platform (YouTube Music <-> SoundCloud) on playback error */
  tryAlternate?: boolean
}

export interface ResolvedStream {
  url: string
  isHls?: boolean
  duration?: number
  codec?: string
  bitrate?: number
  sampleRate?: number
  format?: string
  cover?: string
  matchedTrack?: {
    source: 'soundcloud' | 'youtube'
    sourceUrl: string
    title: string
    artist: string
    duration: number
    cover?: string
  }
}

/** API exposed from preload as window.soundhub */
export interface SoundHubApi {
  platform: string
  library: {
    get(): Promise<LibrarySnapshot>
    addFolder(): Promise<LibrarySnapshot>
    removeFolder(path: string): Promise<LibrarySnapshot>
    rescan(): Promise<LibrarySnapshot>
    onScanProgress(cb: (p: ScanProgress) => void): () => void
  }
  ytdlp: {
    status(): Promise<YtDlpStatus>
    download(): Promise<YtDlpStatus>
    onDownloadProgress(cb: (p: DownloadProgress) => void): () => void
  }
  youtube: {
    getAuth(): Promise<YouTubeAuthConfig>
    setAuth(cfg: Partial<YouTubeAuthConfig>): Promise<YouTubeAuthConfig>
    openSignIn(): Promise<YouTubeAuthConfig>
    signOut(): Promise<YouTubeAuthConfig>
    pickCookiesFile(): Promise<string | null>
    testStream(): Promise<{ ok: boolean; message: string }>
    getMatchPref(): Promise<MatchPreference>
    setMatchPref(pref: MatchPreference): Promise<MatchPreference>
    listMyPlaylists(): Promise<RemotePlaylistSummary[]>
    importPlaylist(idOrUrl: string): Promise<RemotePlaylistImport>
    importLiked(): Promise<Track[]>
  }
  soundcloud: {
    getAuth(): Promise<SoundCloudAuthStatus>
    openSignIn(): Promise<SoundCloudAuthStatus>
    signOut(): Promise<SoundCloudAuthStatus>
    resolveProfile(input: string): Promise<{ user: SoundCloudUserProfile; playlists: RemotePlaylistSummary[] }>
    listMyPlaylists(): Promise<RemotePlaylistSummary[]>
    importLiked(userId?: number): Promise<Track[]>
    importPlaylist(idOrUrl: string): Promise<RemotePlaylistImport>
  }
  spotify: {
    importUrl(url: string): Promise<SpotifyImportResult>
    getConfig(): Promise<SpotifyConfigStatus>
    setConfig(cfg: { clientId: string; clientSecret: string }): Promise<SpotifyConfigStatus>
    clearConfig(): Promise<SpotifyConfigStatus>
    getOAuthStatus(): Promise<SpotifyOAuthStatus>
    startOAuth(clientId: string): Promise<SpotifyOAuthStatus>
    signOutOAuth(): Promise<SpotifyOAuthStatus>
    listMyPlaylists(): Promise<SpotifyUserPlaylist[]>
    importMyPlaylist(playlistId: string): Promise<SpotifyImportResult>
    importMyLiked(): Promise<Track[]>
    findMatches(req: {
      title: string
      artist: string
      duration?: number
      source?: 'all' | 'youtube' | 'soundcloud'
    }): Promise<MatchCandidate[]>
  }
  catalog: {
    getArtist(req: { id?: string; name: string }): Promise<ArtistProfile>
    getAlbum(albumId: string): Promise<OnlineAlbum>
    getRadio(req: RadioRequest): Promise<Track[]>
  }
  discover: {
    getMixTracks(req: DiscoverMixRequest): Promise<Track[]>
    getFridayDrops(limit?: number): Promise<Track[]>
  }
  lyrics: {
    get(req: { artist: string; title: string; album?: string; duration?: number }): Promise<LyricsResult>
  }
  app: {
    getSettings(): Promise<AppBehaviorSettings>
    setSettings(patch: Partial<AppBehaviorSettings>): Promise<AppBehaviorSettings>
    onMediaKey(cb: (action: MediaKeyAction) => void): () => void
  }
  updater: {
    getVersion(): Promise<string>
    check(customUrl?: string): Promise<UpdateCheckResult>
    downloadAndInstall(manifest: UpdateManifest): Promise<{ ok: boolean; filePath?: string; error?: string }>
    onProgress(cb: (p: UpdateDownloadProgress) => void): () => void
    getState(): Promise<AutoUpdateState>
    installNow(): Promise<{ ok: boolean; error?: string }>
    onState(cb: (s: AutoUpdateState) => void): () => void
  }
  social: {
    getStatus(): Promise<SocialStatus>
    setServerConfig(cfg: { url: string; anonKey: string }): Promise<SocialStatus>
    signUp(req: { email: string; password: string; username: string; displayName: string }): Promise<{
      status: SocialStatus
      recoveryCode: string
    }>
    signIn(req: { email: string; password: string }): Promise<SocialStatus>
    unlockWithRecoveryCode(code: string): Promise<SocialStatus>
    signOut(): Promise<SocialStatus>
    updateProfile(patch: {
      displayName?: string
      bio?: string
      avatarData?: string | null
      bannerPreset?: string
      bannerData?: string | null
      profileAccent?: string | null
      statusText?: string
      favoriteArtists?: FavoriteArtist[]
      shareActivity?: boolean
    }): Promise<SocialProfile>
    getUserProfile(userId: string): Promise<ProfilePageData>
    addProfileComment(profileId: string, body: string): Promise<ProfileComment>
    deleteProfileComment(commentId: string): Promise<void>
    searchUsers(query: string): Promise<SocialProfile[]>
    getFriends(): Promise<FriendsOverview>
    sendFriendRequest(userId: string): Promise<void>
    acceptFriendRequest(friendshipId: string): Promise<void>
    removeFriendship(friendshipId: string): Promise<void>
    blockUser(userId: string): Promise<void>
    unblockUser(userId: string): Promise<void>
    updateActivity(act: { isPlaying: boolean; track?: SharedTrackPayload | null }): Promise<void>
    getMessages(peerUserId: string, limit?: number): Promise<ChatMessage[]>
    sendMessage(peerUserId: string, payload: { text?: string; track?: SharedTrackPayload }): Promise<ChatMessage>
    deleteMessage(messageId: string): Promise<void>
    pullLibrarySync(): Promise<SyncedLibraryPayload | null>
    pushLibrarySync(payload: SyncedLibraryPayload): Promise<void>
    onEvent(cb: (ev: SocialEvent) => void): () => void
  }
  search: {
    online(req: OnlineSearchRequest): Promise<OnlineSearchResponse>
  }
  stream: {
    resolve(req: StreamResolveRequest): Promise<ResolvedStream>
  }
  window: {
    setTitleBarOverlay(o: TitleBarOverlayOptions): Promise<void>
  }
  shell: {
    showItemInFolder(path: string): Promise<void>
    openExternal(url: string): Promise<void>
  }
}
