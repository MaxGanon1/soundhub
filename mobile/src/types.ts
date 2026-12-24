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
}

export interface Playlist {
  id: string
  name: string
  cover?: string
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
}

export interface ArtistProfile {
  id?: string
  name: string
  cover?: string
  fans?: number
  topTracks: Track[]
  albums: AlbumSummary[]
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
  isHls?: boolean
  headers?: Record<string, string>
  duration?: number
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

export type PreferredAudioSource = 'auto' | 'soundcloud' | 'youtube'

export type ThemePresetId = 'ambient-glass' | 'midnight-neon' | 'spotify-classic' | 'frosted-light'

export interface SocialProfile {
  id: string
  username: string
  displayName: string
  bio: string
  avatarData?: string
  publicKeyJwk: Record<string, unknown>
  shareActivity: boolean
  createdAt?: string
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
  keyUnlocking?: boolean
}

export type SocialEvent =
  | { type: 'message'; message: ChatMessage }
  | { type: 'message-deleted'; messageId: string; peerId: string }
  | { type: 'activity'; activity: ListeningActivity }
  | { type: 'friends-changed' }
  | { type: 'status-changed'; status: SocialStatus }
