import type { SharedPlaylist } from './sharedPlaylist'
export type { SharedPlaylist }
import type { FriendTaste } from './friendMix'
import type { MonthStats } from './recap'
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
  /** Public play count from the source, rounded by YouTube Music (e.g. 20M) */
  playCount?: number
  explicit?: boolean
}

/** Most played songs of an artist on YouTube Music, in the order shown there. */
export interface ArtistTopTracks {
  tracks: Track[]
  monthlyListeners?: number
  videos?: Track[]
  related?: { name: string; cover?: string }[]
  about?: string
  /** Wide photo for the about block. */
  photo?: string
}

export interface Playlist {
  id: string
  name: string
  description?: string
  cover?: string
  sourceUrl?: string
  /** Id of the link this playlist was shared by; sharing again refreshes the same link. Stays on this device. */
  shareId?: string
  /** Folder the playlist is shown in. A folder is only this label: it exists while some playlist carries it. */
  folder?: string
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
}

export interface SpotifyUserPlaylist {
  id: string
  name: string
  cover?: string
  owner?: string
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

export type MixKind = 'daily' | 'discover' | 'this-is' | 'friday' | 'mood' | 'radio' | 'friend'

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
  /** Mood id from shared/moods, for kind 'mood' */
  mood?: string
  /** For kind 'friend' */
  peerId?: string
}

export interface DiscoverMixRequest {
  kind: MixKind
  seedArtists: string[]
  seedTrackIds?: string[]
  mood?: string
  /** For kind 'radio': YouTube's playlist around the seed song */
  list?: string
  limit?: number
  force?: boolean
  /** Interface language: picks the charts for popular new releases */
  lang?: string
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
  releaseDate?: string
  kind?: 'album' | 'single' | 'ep'
  fans?: number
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
  desktopNotifications: boolean
  notificationSound: boolean
  customNotificationSound?: string | null
  customNotificationSoundName?: string | null
  discordRpc?: boolean
  discordClientId?: string
}

export interface DiscordActivityPayload {
  title: string
  artist: string
  album?: string
  coverUrl?: string
  playing: boolean
  elapsedSec?: number
  durationSec?: number
}

export interface DiscordRpcStatus {
  connected: boolean
  enabled: boolean
  clientId: string
}

export interface MiniPlayerState {
  track: {
    id: string
    title: string
    artist: string
    cover?: string
    source: SourceId
  } | null
  playing: boolean
  time: number
  duration: number
  liked: boolean
}

export type MiniPlayerAction =
  | { type: 'toggle' }
  | { type: 'next' }
  | { type: 'prev' }
  | { type: 'like' }
  | { type: 'seek'; time: number }
  | { type: 'focus-main' }
  | { type: 'close' }

export interface DesktopNotificationPayload {
  title: string
  body: string
  navigate?: { name: string; tab?: string; peerId?: string }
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
  /** Mac: the page to open when the app cannot replace itself */
  pageUrl?: string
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

// ─── Offline Mode ────────────────────────────────────────────────────────────

export type OfflineQuality = 'economy' | 'high'

export interface OfflineSettings {
  offlineMode: boolean
  quality: OfflineQuality
  autoDownloadLikes: boolean
}

export interface OfflineEntry {
  id: string
  track: Track
  audioPath: string
  coverPath?: string
  coverUrl?: string
  lyricsPath?: string
  sizeBytes: number
  quality: OfflineQuality
  format?: string
  codec?: string
  bitrate?: number
  sampleRate?: number
  duration?: number
  downloadedAt: number
}

export interface OfflineJob {
  id: string
  title: string
  artist: string
  cover?: string
  status: 'queued' | 'downloading' | 'error'
  error?: string
  queuedAt: number
}

export interface OfflineSnapshot {
  entries: OfflineEntry[]
  queue: OfflineJob[]
  settings: OfflineSettings
  totalBytes: number
}

// ─── Social & E2EE Chat (v1.3.0) ──────────────────────────────────────────────

export type UserBadge = 'owner' | 'vip' | 'mod' | 'boss' | 'rich'

export type MarketItemKind =
  | 'gift'
  | 'extra_username'
  | 'badge_rich'
  | 'tg_bear'
  | 'custom_badge'
  | 'tg_nft'

export type MarketRarity = 'common' | 'rare' | 'epic' | 'legendary'

export interface MarketItem {
  id: string
  slug: string
  kind: MarketItemKind
  title: string
  description: string
  price: number
  imageKey?: string | null
  imageData?: string | null
  rarity: MarketRarity
  isActive: boolean
  sortOrder: number
  maxSupply?: number | null
  mintedCount?: number
  createdAt?: string
}

export interface ProfileGift {
  id: string
  ownerId: string
  senderId?: string | null
  senderUsername?: string | null
  senderDisplayName?: string | null
  senderAvatarData?: string | null
  senderBadges?: UserBadge[]
  itemId: string
  itemTitle: string
  imageKey?: string | null
  imageData?: string | null
  rarity: MarketRarity
  serialNumber?: number
  maxSupply?: number | null
  mintedCount?: number
  isEquipped?: boolean
  note: string
  createdAt: string
}

export interface MarketOrder {
  id: string
  userId: string
  buyerUsername?: string
  buyerDisplayName?: string
  itemId?: string | null
  itemKind: MarketItemKind
  itemTitle: string
  pricePaid: number
  status: 'pending' | 'fulfilled' | 'refunded'
  details: string
  adminNote: string
  recipientId?: string | null
  recipientUsername?: string | null
  createdAt: string
  updatedAt: string
}

export interface LeaderboardEntry {
  userId: string
  username: string
  displayName: string
  avatarData?: string
  profileAccent?: string
  badges?: UserBadge[]
  equippedGiftKey?: string | null
  equippedGiftData?: string | null
  equippedGiftTitle?: string | null
  equippedGiftSerial?: number | null
  pointsBalance: number
  pointsEarnedTotal: number
  giftsCount: number
}

export interface PointsClaimResult {
  granted: boolean
  balance: number
  earnedTotal: number
  today: number
  dailyCap: number
}

export interface MarketPurchaseResult {
  balance: number
  orderId: string
  status: 'pending' | 'fulfilled' | 'refunded'
  extraUsernameSlots: number
  badges: UserBadge[]
  serialNumber?: number | null
  maxSupply?: number | null
}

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
    badges?: UserBadge[]
  }
}

export interface SocialProfile {
  id: string
  username: string
  extraUsernames?: string[]
  displayName: string
  bio: string
  avatarData?: string
  bannerPreset?: string
  bannerData?: string
  profileAccent?: string
  statusText?: string
  favoriteArtists?: FavoriteArtist[]
  badges?: UserBadge[]
  equippedGiftId?: string | null
  equippedGiftKey?: string | null
  equippedGiftData?: string | null
  equippedGiftTitle?: string | null
  equippedGiftSerial?: number | null
  pointsBalance?: number
  pointsEarnedTotal?: number
  extraUsernameSlots?: number
  chatBanUntil?: string | null
  chatBanReason?: string
  profileBanUntil?: string | null
  profileBanReason?: string
  publicKeyJwk: Record<string, unknown>
  shareActivity: boolean
  hideWall?: boolean
  createdAt?: string
}

export interface DonatorEntry {
  id: string
  userId: string
  username: string
  displayName: string
  avatarData?: string
  profileAccent?: string
  badges?: UserBadge[]
  tier: 'vip' | 'boss' | 'supporter'
  amountLabel: string
  note: string
  createdAt: string
}

export interface SupportMessage {
  id: string
  userId: string
  senderId: string
  isFromAdmin: boolean
  body: string
  createdAt: string
}

export interface SupportThreadSummary {
  userId: string
  username: string
  displayName: string
  avatarData?: string
  profileAccent?: string
  badges?: UserBadge[]
  lastBody: string
  lastFromAdmin: boolean
  lastAt: string
  messageCount: number
}

export interface AdminUserEntry {
  id: string
  username: string
  extraUsernames?: string[]
  displayName: string
  bio: string
  statusText?: string
  avatarData?: string
  bannerData?: string
  profileAccent?: string
  badges: UserBadge[]
  pointsBalance?: number
  pointsEarnedTotal?: number
  extraUsernameSlots?: number
  chatBanUntil?: string | null
  chatBanReason?: string
  profileBanUntil?: string | null
  profileBanReason?: string
  createdAt?: string
  isPlaying?: boolean
  trackTitle?: string | null
  trackArtist?: string | null
}

export interface ProfilePageData {
  profile: SocialProfile
  activity?: ListeningActivity
  comments: ProfileComment[]
  gifts?: ProfileGift[]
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

/** A like as the account stores it */
export interface LikeRow {
  track_id: string
  track_data: SharedTrackPayload
  liked_at: string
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
  /** '' means "in no folder"; a device that does not know folders sends nothing, and then the folder is kept */
  folder?: string
  tracks: SharedTrackPayload[]
  updatedAt: number
}

export interface SyncedLibraryPayload {
  likedTracks: SharedTrackPayload[]
  playlists: SyncedPlaylistPayload[]
  /** Ids of playlists the user deleted on some device: they must not come back from another one. */
  deletedPlaylists?: string[]
  updatedAt?: string
}

export interface ChatMessage {
  id: string
  senderId: string
  recipientId: string
  text?: string
  track?: SharedTrackPayload
  /** Id of the message this one answers */
  replyTo?: string
  /** Who reacted with what: user id -> emoji */
  reactions?: Record<string, string>
  createdAt: string
  decrypted: boolean
}

/** The only reactions the server accepts */
export const REACTIONS = ['❤️', '🔥', '😂', '😮', '😢', '👍'] as const

export interface SocialStatus {
  configured: boolean
  enabled: boolean
  disabledReason?: string
  signedIn: boolean
  isAdmin?: boolean
  email?: string
  profile?: SocialProfile
  keyUnlocked: boolean
  supabaseUrl?: string
}

/** Another device of the same account and what it is playing. */
export interface MonthRow {
  month: string
  data: MonthStats
}

export interface PlaybackDevice {
  deviceId: string
  platform: 'desktop' | 'ios' | 'android'
  isPlaying: boolean
  positionSec: number
  /** Current track first, then what is up next. */
  tracks: SharedTrackPayload[]
  pausedBy?: string
  /** Set while a remote-control request waits for this device. */
  command?: DeviceCommand
  updatedAt: string
}

export type DeviceCommand = 'play' | 'pause' | 'next' | 'prev'

export type SocialEvent =
  | { type: 'device'; device: PlaybackDevice; self: boolean }
  | { type: 'message'; message: ChatMessage }
  | { type: 'message-deleted'; messageId: string; peerId: string }
  /** An empty emoji means the reaction was taken back */
  | { type: 'reaction'; messageId: string; userId: string; emoji: string }
  | { type: 'support-message'; message: SupportMessage }
  | { type: 'activity'; activity: ListeningActivity }
  | { type: 'friends-changed' }
  | { type: 'status-changed'; status: SocialStatus }
  | { type: 'like-added'; track: SharedTrackPayload }
  | { type: 'like-removed'; trackId: string }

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
  albums?: AlbumSummary[]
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
  /** The last link or cached file failed to play: drop it and get a new one */
  fresh?: boolean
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
    startOAuth(): Promise<SpotifyOAuthStatus>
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
    getArtistTop(name: string): Promise<ArtistTopTracks>
    getAlbum(albumId: string): Promise<OnlineAlbum>
    getRadio(req: RadioRequest): Promise<Track[]>
    /** Songs from a pasted list or a public Telegram channel */
    loadSongList(text: string): Promise<{ name: string; tracks: Track[] }>
    getMood(id: string, lang: 'ru' | 'en'): Promise<import('./moods').MoodSection[]>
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
    notify(payload: DesktopNotificationPayload): Promise<void>
    onNavigate(cb: (target: { name: string; tab?: string; peerId?: string }) => void): () => void
    /** A soundhub:// link the app was opened with (now or before the window was ready) */
    onOpenLink(cb: (url: string) => void): () => void
    takePendingLink(): Promise<string | null>
    onMediaKey(cb: (action: MediaKeyAction) => void): () => void
  }
  updater: {
    getVersion(): Promise<string>
    check(customUrl?: string): Promise<UpdateCheckResult>
    downloadAndInstall(manifest: UpdateManifest): Promise<{ ok: boolean; filePath?: string; error?: string; opened?: boolean }>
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
    requestPasswordReset(email: string): Promise<void>
    confirmPasswordReset(req: { email: string; code: string; password: string }): Promise<void>
    changePassword(current: string, next: string): Promise<void>
    /** Mails a 6-digit code to the new address; returns the address as saved */
    requestEmailChange(password: string, email: string): Promise<string>
    confirmEmailChange(email: string, code: string): Promise<string>
    /** Makes a new recovery code; the old one stops working */
    newRecoveryCode(password: string): Promise<string>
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
      hideWall?: boolean
    }): Promise<SocialProfile>
    publishPlayback(state: { isPlaying: boolean; positionSec: number; tracks: SharedTrackPayload[] }): Promise<void>
    listDevices(): Promise<PlaybackDevice[]>
    syncMonths(rows: MonthRow[], reset: boolean): Promise<(MonthRow & { own: boolean })[]>
    pauseDevice(deviceId: string): Promise<void>
    commandDevice(deviceId: string, command: DeviceCommand, positionSec: number): Promise<void>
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
    sendMessage(peerUserId: string, payload: { text?: string; track?: SharedTrackPayload; replyTo?: string }): Promise<ChatMessage>
    /** Pass an empty string to take the reaction back */
    setReaction(messageId: string, emoji: string): Promise<void>
    deleteMessage(messageId: string): Promise<void>
    pullLibrarySync(): Promise<SyncedLibraryPayload | null>
    pushLibrarySync(payload: SyncedLibraryPayload): Promise<void>
    /** Makes or refreshes the link of a playlist; returns the link id */
    sharePlaylist(req: { shareId?: string; name: string; cover?: string; tracks: SharedTrackPayload[] }): Promise<string>
    /** null when no playlist has this link */
    getSharedPlaylist(id: string): Promise<SharedPlaylist | null>
    getAccountLikes(onlyIfChanged?: boolean): Promise<SharedTrackPayload[] | null>
    setAccountLike(track: SharedTrackPayload, liked: boolean): Promise<void>
    bulkUpsertAccountLikes(tracks: SharedTrackPayload[]): Promise<void>
    /** Shared taste with one friend; null when they are not a friend */
    friendMix(peerId: string): Promise<FriendTaste | null>
    removeAccountLikes(ids: string[]): Promise<LikeRow[]>
    restoreAccountLikes(rows: LikeRow[]): Promise<void>
    getDonatorsWall(): Promise<DonatorEntry[]>
    getSupportMessages(userId?: string): Promise<SupportMessage[]>
    sendSupportMessage(body: string, targetUserId?: string): Promise<SupportMessage>
    adminListUsers(query?: string): Promise<AdminUserEntry[]>
    adminSetBadges(userId: string, badges: UserBadge[]): Promise<void>
    adminSetExtraUsernames(userId: string, extraUsernames: string[]): Promise<string[]>
    adminSetBan(req: { userId: string; scope: 'chat' | 'profile'; durationMinutes: number; reason?: string }): Promise<void>
    adminResetProfile(req: { userId: string; resetAvatar?: boolean; resetBanner?: boolean; resetBio?: boolean }): Promise<void>
    adminUpsertDonator(req: { userId: string; tier: 'vip' | 'boss' | 'supporter'; amountLabel?: string; note?: string }): Promise<void>
    adminRemoveDonator(userId: string): Promise<void>
    adminListSupportThreads(): Promise<SupportThreadSummary[]>
    claimListeningPoints(): Promise<PointsClaimResult>
    getMarketCatalog(): Promise<MarketItem[]>
    getPointsLeaderboard(limit?: number): Promise<LeaderboardEntry[]>
    getReferralState(): Promise<import('./referral').ReferralState>
    getFriendStreaks(): Promise<import('./streak').FriendStreak[]>
    setInviter(username: string): Promise<void>
    setContestTelegram(telegram: string): Promise<void>
    getProfileGifts(userId: string): Promise<ProfileGift[]>
    equipProfileGift(giftId: string | null): Promise<{
      equipped: boolean
      id?: string
      imageKey?: string | null
      imageData?: string | null
      title?: string | null
      serialNumber?: number | null
    }>
    purchaseMarketItem(req: { itemId: string; recipientId?: string; note?: string }): Promise<MarketPurchaseResult>
    setMyExtraUsernames(extraUsernames: string[]): Promise<string[]>
    getMyMarketOrders(): Promise<MarketOrder[]>
    adminUpsertMarketItem(req: {
      id?: string
      slug?: string
      kind: MarketItemKind
      title: string
      description?: string
      price: number
      imageKey?: string | null
      imageData?: string | null
      rarity?: MarketRarity
      isActive?: boolean
      sortOrder?: number
      maxSupply?: number | null
      clearMaxSupply?: boolean
    }): Promise<MarketItem>
    adminDeleteMarketItem(itemId: string): Promise<void>
    adminListMarketOrders(statusFilter?: string): Promise<MarketOrder[]>
    adminUpdateMarketOrder(req: {
      orderId: string
      status: 'pending' | 'fulfilled' | 'refunded'
      adminNote?: string
    }): Promise<void>
    adminAdjustUserPoints(userId: string, delta: number): Promise<number>
    onEvent(cb: (ev: SocialEvent) => void): () => void
  }
  search: {
    online(req: OnlineSearchRequest): Promise<OnlineSearchResponse>
  }
  stream: {
    resolve(req: StreamResolveRequest): Promise<ResolvedStream>
  }
  offline: {
    getSnapshot(): Promise<OfflineSnapshot>
    downloadTracks(tracks: Track[]): Promise<OfflineSnapshot>
    removeTrack(id: string): Promise<OfflineSnapshot>
    removeTracks(ids: string[]): Promise<OfflineSnapshot>
    retryFailed(): Promise<OfflineSnapshot>
    cancelAll(): Promise<OfflineSnapshot>
    clearAll(): Promise<OfflineSnapshot>
    setSettings(patch: Partial<OfflineSettings>): Promise<OfflineSnapshot>
    onUpdated(cb: (snapshot: OfflineSnapshot) => void): () => void
  }
  window: {
    setTitleBarOverlay(o: TitleBarOverlayOptions): Promise<void>
  }
  shell: {
    showItemInFolder(path: string): Promise<void>
    openExternal(url: string): Promise<void>
  }
  discord: {
    update(payload: DiscordActivityPayload | null): Promise<void>
    getStatus(): Promise<DiscordRpcStatus>
  }
  mini: {
    toggle(): Promise<boolean>
    close(): Promise<void>
    pushState(state: MiniPlayerState): void
    sendAction(action: MiniPlayerAction): void
    onState(cb: (state: MiniPlayerState) => void): () => void
    onAction(cb: (action: MiniPlayerAction) => void): () => void
  }
}
