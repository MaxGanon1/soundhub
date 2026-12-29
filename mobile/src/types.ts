import type { MonthStats } from './lib/recap'
export type SourceId = 'youtube' | 'soundcloud' | 'spotify'
export type SourceFilter = 'all' | SourceId

export interface Track {
  id: string
  source: SourceId
  title: string
  artist: string
  artistId?: string
  album?: string
  albumId?: string
  duration: number
  cover?: string
  sourceUrl?: string
  matchedSource?: 'soundcloud' | 'youtube'
  matchedSourceUrl?: string
  matchedTitle?: string
  matchedArtist?: string
  releaseDate?: string
  year?: number
  addedAt: number
  playCount?: number
  explicit?: boolean
}

export interface Playlist {
  id: string
  name: string
  cover?: string
  /** Id of the link this playlist was shared by; sharing again refreshes the same link. Stays on this device. */
  shareId?: string
  /** Folder the playlist is shown in. A folder is only this label: it exists while some playlist carries it. */
  folder?: string
  createdAt: number
  updatedAt: number
  trackIds: string[]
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
  recordType?: 'album' | 'single' | 'ep' | 'compile' | string
}

export interface ArtistProfile {
  id?: string
  name: string
  cover?: string
  fans?: number
  topTracks: Track[]
  albums: AlbumSummary[]
  relatedArtists?: ArtistSummary[]
}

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

export interface ResolvedStream {
  url: string
  /** How much quieter to play it, in dB (0 or less), so songs sound equally loud */
  gainDb?: number
  isHls?: boolean
  headers?: Record<string, string>
  duration?: number
  cover?: string
  contentLength?: number
  hlsUrl?: string
  matchedTrack?: {
    source: 'soundcloud' | 'youtube'
    sourceUrl: string
    title: string
    artist: string
    duration: number
    cover?: string
  }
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

export type PreferredAudioSource = 'auto' | 'soundcloud' | 'youtube'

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
  audioUri: string
  coverUri?: string
  lyricsUri?: string
  sizeBytes: number
  quality: OfflineQuality
  gainDb?: number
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

export type ThemePresetId = 'ambient-glass' | 'midnight-neon' | 'spotify-classic' | 'frosted-light'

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
  note: string
  serialNumber?: number | null
  maxSupply?: number | null
  isEquipped?: boolean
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
  pointsBalance: number
  pointsEarnedTotal: number
  giftsCount: number
  equippedGiftKey?: string | null
  equippedGiftData?: string | null
  equippedGiftTitle?: string | null
  equippedGiftSerial?: number | null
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
}

export interface OnlineAlbum {
  id: string
  name: string
  artist: string
  cover?: string
  year?: number
  tracks: Track[]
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

export interface ProfilePageData {
  profile: SocialProfile
  activity?: ListeningActivity
  comments: ProfileComment[]
  gifts?: ProfileGift[]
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
  keyUnlocking?: boolean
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
