import { mapReferralState, type ReferralState } from '../shared/referral'
import { mapStreaks, type FriendStreak } from '../shared/streak'
import type { FriendTaste } from '../shared/friendMix'
import { cleanSharedPlaylist, cleanSharedTracks, type SharedPlaylist } from '../shared/sharedPlaylist'
import { createClient, type RealtimeChannel, type SupabaseClient } from '@supabase/supabase-js'
import { randomUUID } from 'crypto'
import WebSocket from 'ws'
import type {
  AdminUserEntry,
  ChatMessage,
  DonatorEntry,
  FavoriteArtist,
  FriendEntry,
  FriendRequestEntry,
  FriendsOverview,
  LeaderboardEntry,
  ListeningActivity,
  MarketItem,
  MarketItemKind,
  MarketOrder,
  MarketPurchaseResult,
  MarketRarity,
  DeviceCommand,
  MonthRow,
  PlaybackDevice,
  PointsClaimResult,
  ProfileComment,
  ProfileGift,
  ProfilePageData,
  LikeRow,
  SharedTrackPayload,
  SocialEvent,
  SocialProfile,
  SocialStatus,
  SupportMessage,
  SupportThreadSummary,
  SyncedLibraryPayload,
  UserBadge
} from '../shared/types'
import type { MonthStats } from '../shared/recap'
import {
  decryptDirectPayload,
  decryptPrivateKeyBackup,
  encryptDirectPayload,
  encryptPrivateKeyBackup,
  generateIdentityKeyPair,
  generateRecoveryCode,
  normalizeRecoveryCode
} from './e2ee'
import { clearVault, loadVault, saveVault, type SocialVaultData } from './socialVault'
import { dataPath, readJson, writeJson } from './store'

/**
 * Public Supabase project credentials (populated once the project is created).
 * NOTE: ONLY the public anon key is ever placed here — NEVER service_role!
 */
const DEFAULT_SUPABASE_URL = 'https://api.soundhubapp.com'
const DEFAULT_SUPABASE_ANON_KEY =
  'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJyb2xlIjoiYW5vbiIsImlzcyI6InN1cGFiYXNlIiwiaWF0IjoxNzk4MzE1ODQwLCJleHAiOjE5NTU5OTU4NDB9.0nTMcDathN7WOBVPTICINWVzUJ9E34ywrYuxushnCZ0'

interface SocialServerConfig {
  url: string
  anonKey: string
}

interface ProfileRow {
  id: string
  username: string
  extra_usernames?: string[] | null
  display_name: string
  bio: string
  avatar_data: string | null
  banner_preset?: string | null
  banner_data?: string | null
  profile_accent?: string | null
  status_text?: string | null
  favorite_artists?: FavoriteArtist[] | null
  badges?: string[] | null
  points_balance?: number | null
  points_earned_total?: number | null
  extra_username_slots?: number | null
  equipped_gift_id?: string | null
  equipped_gift_key?: string | null
  equipped_gift_data?: string | null
  equipped_gift_title?: string | null
  equipped_gift_serial?: number | null
  chat_ban_until?: string | null
  chat_ban_reason?: string | null
  profile_ban_until?: string | null
  profile_ban_reason?: string | null
  public_key_jwk: JsonWebKey
  share_activity: boolean
  hide_wall?: boolean
  created_at?: string
}

interface SupportMessageRow {
  id: string
  user_id: string
  sender_id: string
  is_from_admin: boolean
  body: string
  created_at: string
}

const VALID_BADGES = new Set<UserBadge>(['owner', 'vip', 'mod', 'boss', 'rich'])

function normalizeBadges(raw?: string[] | null): UserBadge[] {
  if (!Array.isArray(raw)) return []
  return [...new Set(raw.map((b) => String(b).toLowerCase()).filter((b): b is UserBadge => VALID_BADGES.has(b as UserBadge)))]
}

function normalizeExtraUsernames(raw?: string[] | null): string[] {
  if (!Array.isArray(raw)) return []
  return raw
    .map((u) => String(u).trim().toLowerCase().replace(/^@+/, ''))
    .filter((u) => /^[a-z0-9_]{3,24}$/.test(u))
    .slice(0, 4)
}

function formatBanDateRu(iso?: string | null): string {
  if (!iso) return ''
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return ''
  if (d.getUTCFullYear() >= 2090) return 'навсегда'
  const dd = String(d.getDate()).padStart(2, '0')
  const mm = String(d.getMonth() + 1).padStart(2, '0')
  const hh = String(d.getHours()).padStart(2, '0')
  const mi = String(d.getMinutes()).padStart(2, '0')
  return `${dd}.${mm}.${d.getFullYear()} ${hh}:${mi}`
}

function mapSupportMessage(r: SupportMessageRow): SupportMessage {
  return {
    id: r.id,
    userId: r.user_id,
    senderId: r.sender_id,
    isFromAdmin: Boolean(r.is_from_admin),
    body: r.body,
    createdAt: r.created_at
  }
}

interface ProfileCommentRow {
  id: string
  profile_id: string
  author_id: string
  body: string
  created_at: string
}

interface ActivityRow {
  user_id: string
  is_playing: boolean
  track_id: string | null
  track_source: 'youtube' | 'soundcloud' | 'spotify' | 'local' | null
  track_title: string | null
  track_artist: string | null
  track_cover: string | null
  track_source_url: string | null
  track_duration: number | null
  updated_at: string
}

interface FriendshipRow {
  id: string
  requester_id: string
  addressee_id: string
  status: 'pending' | 'accepted'
  created_at: string
  updated_at: string
}

interface MessageRow {
  id: string
  sender_id: string
  recipient_id: string
  ciphertext: string
  iv: string
  sender_pub_jwk: JsonWebKey
  created_at: string
}

interface KeyBackupRow {
  user_id: string
  encrypted_jwk: string
  iv: string
  salt: string
  iterations: number
  recovery_encrypted_jwk: string | null
  recovery_iv: string | null
  recovery_salt: string | null
}

function unwrapMediaUrl(raw?: string | null): string | undefined {
  if (!raw) return undefined
  if (/^https:\/\//i.test(raw)) return raw.slice(0, 500)
  if (raw.startsWith('soundhub-media://image')) {
    try {
      const u = new URL(raw)
      const inner = u.searchParams.get('u')
      if (inner && /^https:\/\//i.test(inner)) return inner.slice(0, 500)
    } catch {
      return undefined
    }
  }
  return undefined
}

interface DeviceRow {
  device_id: string
  platform: PlaybackDevice['platform']
  is_playing: boolean
  position_sec: number
  tracks: SharedTrackPayload[]
  paused_by: string | null
  command: DeviceCommand | null
  updated_at: string
}

/** Covers go out as plain links: the local image proxy address means nothing on another device. */
function publicMonth(m: MonthStats): MonthStats {
  return {
    ...m,
    artists: Object.fromEntries(Object.entries(m.artists).map(([k, a]) => [k, { ...a, cover: unwrapMediaUrl(a.cover) }])),
    tracks: Object.fromEntries(
      Object.entries(m.tracks).map(([k, x]) => [
        k,
        { ...x, track: { ...x.track, cover: unwrapMediaUrl(x.track.cover), sourceUrl: unwrapMediaUrl(x.track.sourceUrl) } }
      ])
    )
  }
}

function mapDevice(r: DeviceRow): PlaybackDevice {
  return {
    deviceId: r.device_id,
    platform: r.platform,
    isPlaying: Boolean(r.is_playing),
    positionSec: Number(r.position_sec) || 0,
    tracks: Array.isArray(r.tracks) ? r.tracks : [],
    pausedBy: r.paused_by ?? undefined,
    command: r.command ?? undefined,
    updatedAt: r.updated_at
  }
}

function loadDeviceId(): string {
  const saved = readJson<{ id?: string }>(dataPath('device.json'), {})
  if (saved.id) return saved.id
  const id = randomUUID()
  writeJson(dataPath('device.json'), { id })
  return id
}

function mapProfile(r: ProfileRow): SocialProfile {
  const favs = Array.isArray(r.favorite_artists)
    ? r.favorite_artists
        .filter((a) => a && typeof a.name === 'string' && a.name.trim().length > 0)
        .slice(0, 8)
    : []
  return {
    id: r.id,
    username: r.username,
    extraUsernames: normalizeExtraUsernames(r.extra_usernames),
    displayName: r.display_name,
    bio: r.bio ?? '',
    avatarData: r.avatar_data ?? undefined,
    bannerPreset: r.banner_preset ?? 'purple',
    bannerData: r.banner_data ?? undefined,
    profileAccent: r.profile_accent ?? undefined,
    statusText: r.status_text ?? '',
    favoriteArtists: favs,
    badges: normalizeBadges(r.badges),
    equippedGiftId: r.equipped_gift_id ?? null,
    equippedGiftKey: r.equipped_gift_key ?? null,
    equippedGiftData: r.equipped_gift_data ?? null,
    equippedGiftTitle: r.equipped_gift_title ?? null,
    equippedGiftSerial: typeof r.equipped_gift_serial === 'number' ? r.equipped_gift_serial : null,
    pointsBalance: Number(r.points_balance ?? 0),
    pointsEarnedTotal: Number(r.points_earned_total ?? 0),
    extraUsernameSlots: Number(r.extra_username_slots ?? 0),
    chatBanUntil: r.chat_ban_until ?? null,
    chatBanReason: r.chat_ban_reason ?? '',
    profileBanUntil: r.profile_ban_until ?? null,
    profileBanReason: r.profile_ban_reason ?? '',
    publicKeyJwk: (r.public_key_jwk ?? {}) as Record<string, unknown>,
    shareActivity: Boolean(r.share_activity),
    hideWall: Boolean(r.hide_wall),
    createdAt: r.created_at
  }
}

function mapActivity(r: ActivityRow): ListeningActivity {
  return {
    userId: r.user_id,
    isPlaying: Boolean(r.is_playing),
    trackId: r.track_id ?? undefined,
    trackSource: r.track_source ?? undefined,
    trackTitle: r.track_title ?? undefined,
    trackArtist: r.track_artist ?? undefined,
    trackCover: r.track_cover ?? undefined,
    trackSourceUrl: r.track_source_url ?? undefined,
    trackDuration: r.track_duration ?? undefined,
    updatedAt: r.updated_at
  }
}

function normalizeUsername(raw: string): string {
  return raw.trim().toLowerCase().replace(/^@/, '')
}

function translateAuthError(msg?: string): string {
  const m = (msg || '').toLowerCase()
  if (m.includes('invalid login credentials')) return 'Неверный email или пароль'
  if (m.includes('user already registered')) {
    return 'Этот email уже зарегистрирован — перейди во вкладку «Вход»'
  }
  if (m.includes('email not confirmed')) return 'Email не подтверждён'
  if (m.includes('token has expired') || m.includes('otp')) return 'Неверный или просроченный код'
  if (m.includes('different from the old password')) return 'Новый пароль должен отличаться от старого'
  if (m.includes('rate limit') || m.includes('too many requests')) {
    return 'Слишком много попыток — подожди минуту'
  }
  return msg || 'Ошибка авторизации'
}

function isValidAvatar(data: string): boolean {
  return data.startsWith('data:image/webp;base64,') && Buffer.byteLength(data, 'utf8') <= 120_000
}

function isValidBanner(data: string): boolean {
  return data.startsWith('data:image/webp;base64,') && Buffer.byteLength(data, 'utf8') <= 220_000
}

const BANNER_PRESET_IDS = new Set(['purple', 'cyber', 'sunset', 'emerald', 'sakura', 'aurora', 'midnight', 'gold'])

export class SocialService {
  private client: SupabaseClient | null = null
  private cfg: SocialServerConfig = { url: '', anonKey: '' }
  private enabled = true
  private disabledReason: string | undefined
  private vault: SocialVaultData | null = null
  private profile: SocialProfile | null = null
  private isAdminFlag = false
  private channel: RealtimeChannel | null = null
  private listeners = new Set<(ev: SocialEvent) => void>()
  private profileCache = new Map<string, ProfileRow>()
  private initPromise: Promise<void> | null = null
  private lastActivityKey = ''
  private readonly deviceId = loadDeviceId()

  constructor() {
    this.cfg = this.loadServerConfig()
    this.vault = loadVault()
    if (this.isConfigured()) {
      this.buildClient()
    }
  }

  private loadServerConfig(): SocialServerConfig {
    const saved = readJson<Partial<SocialServerConfig>>(dataPath('social-config.json'), {})
    // The old cloud project was replaced by our own server; drop a saved copy of its address.
    if (saved.url?.includes('.supabase.co')) {
      delete saved.url
      delete saved.anonKey
    }
    const url = (
      process.env.SOUNDHUB_SUPABASE_URL ||
      saved.url ||
      DEFAULT_SUPABASE_URL ||
      ''
    )
      .trim()
      .replace(/\/+$/, '')
    const anonKey = (
      process.env.SOUNDHUB_SUPABASE_ANON_KEY ||
      saved.anonKey ||
      DEFAULT_SUPABASE_ANON_KEY ||
      ''
    ).trim()
    return { url, anonKey }
  }

  private isConfigured(): boolean {
    return /^https:\/\//i.test(this.cfg.url) && this.cfg.anonKey.length >= 20
  }

  private buildClient(): void {
    this.teardownRealtime()
    if (!this.isConfigured()) {
      this.client = null
      return
    }
    this.client = createClient(this.cfg.url, this.cfg.anonKey, {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
        detectSessionInUrl: false
      },
      realtime: {
        transport: WebSocket as unknown as typeof globalThis.WebSocket
      }
    })
  }

  private emit(ev: SocialEvent): void {
    for (const cb of this.listeners) {
      try {
        cb(ev)
      } catch {
        /* ignore listener errors */
      }
    }
  }

  onEvent(cb: (ev: SocialEvent) => void): () => void {
    this.listeners.add(cb)
    return () => {
      this.listeners.delete(cb)
    }
  }

  applyRemoteFlags(enabled?: boolean, reason?: string): void {
    const nextEnabled = enabled !== false
    const changed = nextEnabled !== this.enabled || reason !== this.disabledReason
    this.enabled = nextEnabled
    this.disabledReason = nextEnabled ? undefined : reason
    if (!nextEnabled) {
      this.teardownRealtime()
    } else if (changed && this.vault && this.client) {
      this.setupRealtime()
    }
    if (changed) {
      this.emit({ type: 'status-changed', status: this.snapshotStatus() })
    }
  }

  private snapshotStatus(): SocialStatus {
    return {
      configured: this.isConfigured(),
      enabled: this.enabled,
      disabledReason: this.disabledReason,
      signedIn: Boolean(this.vault && this.profile),
      isAdmin: Boolean(this.vault && this.profile && this.isAdminFlag),
      email: this.vault?.email,
      profile: this.profile ?? undefined,
      keyUnlocked: Boolean(this.vault?.privateKeyJwk),
      supabaseUrl: this.cfg.url || undefined
    }
  }

  private async ensureReady(): Promise<void> {
    if (this.initPromise) return this.initPromise
    this.initPromise = this.restoreSession().catch(() => {
      this.initPromise = null
    })
    return this.initPromise
  }

  private async restoreSession(): Promise<void> {
    if (!this.client || !this.vault || !this.enabled) return
    try {
      let { data, error } = await this.client.auth.setSession({
        access_token: this.vault.accessToken,
        refresh_token: this.vault.refreshToken
      })
      // A token issued by the old server is not valid here, but its refresh token was moved over.
      if (error && error.status && error.status < 500) {
        ;({ data, error } = await this.client.auth.refreshSession({ refresh_token: this.vault.refreshToken }))
      }
      // No answer from the server is not a refusal: the saved sign-in stays and is tried again a minute later.
      const rejected = Boolean(error?.status && error.status >= 400 && error.status < 500 && error.status !== 408 && error.status !== 429)
      if (!rejected && (error || !data.session || !data.user)) {
        setTimeout(() => {
          this.initPromise = null
        }, 60_000)
        return
      }
      if (error || !data.session || !data.user) {
        clearVault()
        this.vault = null
        this.profile = null
        this.isAdminFlag = false
        this.emit({ type: 'status-changed', status: this.snapshotStatus() })
        return
      }
      this.vault = {
        ...this.vault,
        accessToken: data.session.access_token,
        refreshToken: data.session.refresh_token,
        expiresAt: data.session.expires_at,
        userId: data.user.id,
        email: data.user.email ?? this.vault.email
      }
      saveVault(this.vault)
      await this.loadMyProfile()
      if (this.profile) {
        this.setupRealtime()
      }
      this.emit({ type: 'status-changed', status: this.snapshotStatus() })
    } catch {
      /* keep offline state */
    }
  }

  private async requireClient(): Promise<SupabaseClient> {
    await this.ensureReady()
    if (!this.enabled) {
      throw new Error(this.disabledReason || 'Social features are temporarily disabled for maintenance.')
    }
    if (!this.client || !this.isConfigured()) {
      throw new Error('Supabase server is not configured yet.')
    }
    if (this.vault?.expiresAt && this.vault.expiresAt * 1000 - Date.now() < 5 * 60 * 1000) {
      const { data } = await this.client.auth.refreshSession()
      if (data.session) {
        this.vault = {
          ...this.vault,
          accessToken: data.session.access_token,
          refreshToken: data.session.refresh_token,
          expiresAt: data.session.expires_at
        }
        saveVault(this.vault)
      }
    }
    return this.client
  }

  private async requireAuth(): Promise<{ client: SupabaseClient; userId: string }> {
    const client = await this.requireClient()
    if (!this.vault?.userId) throw new Error('Please sign in to SoundHub Social first.')
    return { client, userId: this.vault.userId }
  }

  /** With `strict`, a failed request throws instead of looking like "no profile yet". */
  private async loadMyProfile(strict = false): Promise<SocialProfile | null> {
    if (!this.client || !this.vault?.userId) return null
    const [profRes, adminRes] = await Promise.all([
      this.client.from('profiles').select('*').eq('id', this.vault.userId).maybeSingle(),
      this.client.from('app_admins').select('role').eq('user_id', this.vault.userId).maybeSingle()
    ])
    if (strict && profRes.error) throw new Error(profRes.error.message)
    this.isAdminFlag = Boolean(adminRes.data)
    if (profRes.data) {
      const row = profRes.data as ProfileRow
      this.profileCache.set(row.id, row)
      this.profile = mapProfile(row)
      return this.profile
    }
    return null
  }

  /** `fresh` skips the cache: a peer's key can change while the app is open. */
  private async fetchProfilesByIds(ids: string[], fresh = false): Promise<Map<string, ProfileRow>> {
    const unique = [...new Set(ids.filter(Boolean))]
    const out = new Map<string, ProfileRow>()
    const missing: string[] = []
    for (const id of unique) {
      const hit = this.profileCache.get(id)
      if (hit) out.set(id, hit)
      if (!hit || fresh) missing.push(id)
    }
    if (missing.length > 0 && this.client) {
      const { data } = await this.client.from('profiles').select('*').in('id', missing)
      for (const row of (data ?? []) as ProfileRow[]) {
        this.profileCache.set(row.id, row)
        out.set(row.id, row)
      }
    }
    return out
  }

  /** With `retry`, a message that does not open is tried once more with the peer's key taken from the server. */
  private async decryptMessageRow(row: MessageRow, retry = true): Promise<ChatMessage> {
    const myId = this.vault?.userId
    const myPriv = this.vault?.privateKeyJwk
    const peerId = row.sender_id === myId ? row.recipient_id : row.sender_id
    if (!myPriv) {
      return {
        id: row.id,
        senderId: row.sender_id,
        recipientId: row.recipient_id,
        createdAt: row.created_at,
        decrypted: false
      }
    }

    let peerPubJwk: JsonWebKey | undefined
    let cached = false
    if (row.sender_id === myId) {
      const profiles = await this.fetchProfilesByIds([peerId])
      peerPubJwk = profiles.get(peerId)?.public_key_jwk
      cached = true
    } else {
      peerPubJwk = row.sender_pub_jwk
      if (!peerPubJwk?.x) {
        const profiles = await this.fetchProfilesByIds([row.sender_id])
        peerPubJwk = profiles.get(row.sender_id)?.public_key_jwk
        cached = true
      }
    }

    if (!peerPubJwk) {
      return {
        id: row.id,
        senderId: row.sender_id,
        recipientId: row.recipient_id,
        createdAt: row.created_at,
        decrypted: false
      }
    }

    let payload = await decryptDirectPayload(myPriv, peerPubJwk, row.ciphertext, row.iv)
    if (!payload && cached && retry) {
      const fresh = (await this.fetchProfilesByIds([peerId], true)).get(peerId)?.public_key_jwk
      if (fresh?.x && fresh.x !== peerPubJwk.x) {
        payload = await decryptDirectPayload(myPriv, fresh, row.ciphertext, row.iv)
      }
    }
    return {
      id: row.id,
      senderId: row.sender_id,
      recipientId: row.recipient_id,
      text: payload?.text,
      track: payload?.track,
      replyTo: payload?.replyTo,
      createdAt: row.created_at,
      decrypted: Boolean(payload)
    }
  }

  // Traffic guards: skip downloads/uploads when nothing changed since the last sync.
  private libSeenAt = ''
  private libPushedKey = ''
  private likesSeenKey = ''

  private teardownRealtime(): void {
    if (this.channel && this.client) {
      void this.client.removeChannel(this.channel)
    }
    this.channel = null
    this.libSeenAt = ''
    this.libPushedKey = ''
    this.likesSeenKey = ''
  }

  private setupRealtime(): void {
    this.teardownRealtime()
    if (!this.client || !this.vault?.userId || !this.enabled) return
    const myId = this.vault.userId
    this.client.realtime.setAuth(this.vault.accessToken)

    const ch = this.client
      .channel(`social:${myId}`)
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'messages', filter: `recipient_id=eq.${myId}` },
        async (payload) => {
          const msg = await this.decryptMessageRow(payload.new as MessageRow)
          this.emit({ type: 'message', message: msg })
        }
      )
      .on(
        'postgres_changes',
        { event: 'DELETE', schema: 'public', table: 'messages' },
        (payload) => {
          const old = payload.old as Partial<MessageRow>
          if (!old?.id) return
          const peerId = old.sender_id === myId ? old.recipient_id : old.sender_id
          this.emit({ type: 'message-deleted', messageId: old.id, peerId: peerId ?? '' })
        }
      )
      .on('postgres_changes', { event: '*', schema: 'public', table: 'message_reactions' }, (payload) => {
        const row = payload.new as { message_id?: string; user_id?: string; emoji?: string } | undefined
        // my own change is already on the screen
        if (!row?.message_id || !row.user_id || row.user_id === myId) return
        this.emit({ type: 'reaction', messageId: row.message_id, userId: row.user_id, emoji: row.emoji ?? '' })
      })
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'listening_activity' },
        (payload) => {
          const row = payload.new as ActivityRow | undefined
          if (!row?.user_id || row.user_id === myId) return
          this.emit({ type: 'activity', activity: mapActivity(row) })
        }
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'friendships' },
        () => {
          this.emit({ type: 'friends-changed' })
        }
      )
      .on(
        'postgres_changes',
        this.isAdminFlag
          ? { event: 'INSERT', schema: 'public', table: 'support_messages' }
          : { event: 'INSERT', schema: 'public', table: 'support_messages', filter: `user_id=eq.${myId}` },
        (payload) => {
          const row = payload.new as SupportMessageRow | undefined
          if (!row?.id) return
          this.emit({ type: 'support-message', message: mapSupportMessage(row) })
        }
      )
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'user_liked_tracks', filter: `user_id=eq.${myId}` },
        (payload) => {
          const row = payload.new as { track_id?: string; track_data?: SharedTrackPayload } | undefined
          if (!row?.track_data?.id) return
          this.emit({ type: 'like-added', track: row.track_data })
        }
      )
      .on(
        'postgres_changes',
        { event: 'UPDATE', schema: 'public', table: 'user_liked_tracks', filter: `user_id=eq.${myId}` },
        (payload) => {
          const row = payload.new as { track_id?: string; track_data?: SharedTrackPayload } | undefined
          if (!row?.track_data?.id) return
          this.emit({ type: 'like-added', track: row.track_data })
        }
      )
      .on(
        'postgres_changes',
        { event: 'DELETE', schema: 'public', table: 'user_liked_tracks' },
        (payload) => {
          const old = payload.old as { user_id?: string; track_id?: string } | undefined
          if (!old?.track_id || (old.user_id && old.user_id !== myId)) return
          this.emit({ type: 'like-removed', trackId: old.track_id })
        }
      )
      // Only tables from the supabase_realtime publication may be listed here:
      // a single missing one (e.g. user_library_sync) makes the server reject the whole subscription.
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'playback_devices', filter: `user_id=eq.${myId}` },
        (payload) => {
          const row = payload.new as DeviceRow | undefined
          if (!row?.device_id) return
          this.emit({ type: 'device', device: mapDevice(row), self: row.device_id === this.deviceId })
        }
      )

    ch.subscribe()
    this.channel = ch
  }

  async getStatus(): Promise<SocialStatus> {
    await this.ensureReady()
    return this.snapshotStatus()
  }

  async setServerConfig(cfg: { url: string; anonKey: string }): Promise<SocialStatus> {
    const url = cfg.url.trim().replace(/\/+$/, '')
    const anonKey = cfg.anonKey.trim()
    if (url && !/^https:\/\//i.test(url)) {
      throw new Error('Supabase URL must start with https://')
    }
    this.cfg = { url, anonKey }
    writeJson(dataPath('social-config.json'), this.cfg)
    this.teardownRealtime()
    clearVault()
    this.vault = null
    this.profile = null
    this.isAdminFlag = false
    this.profileCache.clear()
    this.initPromise = null
    this.buildClient()
    const status = this.snapshotStatus()
    this.emit({ type: 'status-changed', status })
    return status
  }

  private async buildUniqueUsername(client: SupabaseClient, email: string): Promise<string> {
    let base = email.split('@')[0].toLowerCase().replace(/[^a-z0-9_]/g, '').slice(0, 18)
    if (base.length < 3) base = `${base}user`.slice(0, 8)
    const { data: avail } = await client.rpc('is_username_available', { uname: base })
    if (avail !== false) return base
    for (let i = 0; i < 6; i++) {
      const suffix = Math.floor(1000 + Math.random() * 9000)
      const cand = `${base.slice(0, 19)}_${suffix}`
      const { data: ok } = await client.rpc('is_username_available', { uname: cand })
      if (ok !== false) return cand
    }
    return `user_${Date.now().toString(36).slice(-8)}`
  }

  async signUp(req: {
    email: string
    password: string
    username: string
    displayName: string
  }): Promise<{ status: SocialStatus; recoveryCode: string }> {
    const client = await this.requireClient()
    const email = req.email.trim().toLowerCase()
    const username = normalizeUsername(req.username)
    const displayName = req.displayName.trim() || username
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new Error('Enter a valid email address')
    if (req.password.length < 8) throw new Error('Password must be at least 8 characters')
    if (!/^[a-z0-9_]{3,24}$/.test(username)) {
      throw new Error('Username must be 3–24 lowercase letters, digits, or _')
    }
    if (!displayName || displayName.length > 40) throw new Error('Display name must be 1–40 characters')

    const { data: available, error: availErr } = await client.rpc('is_username_available', { uname: username })
    if (!availErr && available === false) throw new Error('This @username is already taken')

    const { data, error } = await client.auth.signUp({ email, password: req.password })
    if (error) throw new Error(translateAuthError(error.message))
    if (!data.session || !data.user) {
      throw new Error(
        'Check your email to confirm your account, or disable "Confirm email" in Supabase Auth settings for instant sign-up.'
      )
    }

    const keys = await generateIdentityKeyPair()
    const recoveryCode = generateRecoveryCode()
    const [pwBackup, recBackup] = await Promise.all([
      encryptPrivateKeyBackup(keys.privateKeyJwk, req.password),
      encryptPrivateKeyBackup(keys.privateKeyJwk, normalizeRecoveryCode(recoveryCode))
    ])

    const { data: profData, error: profErr } = await client
      .from('profiles')
      .upsert(
        {
          id: data.user.id,
          username,
          display_name: displayName,
          bio: '',
          public_key_jwk: keys.publicKeyJwk,
          share_activity: true
        },
        { onConflict: 'id' }
      )
      .select('*')
      .single()
    if (profErr) throw new Error(profErr.message)

    const { error: bkErr } = await client.from('user_key_backups').upsert({
      user_id: data.user.id,
      encrypted_jwk: pwBackup.encryptedJwk,
      iv: pwBackup.iv,
      salt: pwBackup.salt,
      iterations: pwBackup.iterations,
      recovery_encrypted_jwk: recBackup.encryptedJwk,
      recovery_iv: recBackup.iv,
      recovery_salt: recBackup.salt
    })
    if (bkErr) throw new Error(bkErr.message)

    const row = profData as ProfileRow
    this.profileCache.set(row.id, row)
    this.profile = mapProfile(row)
    this.vault = {
      accessToken: data.session.access_token,
      refreshToken: data.session.refresh_token,
      expiresAt: data.session.expires_at,
      userId: data.user.id,
      email: data.user.email ?? email,
      privateKeyJwk: keys.privateKeyJwk,
      publicKeyJwk: keys.publicKeyJwk
    }
    saveVault(this.vault)
    this.setupRealtime()
    const status = this.snapshotStatus()
    this.emit({ type: 'status-changed', status })
    return { status, recoveryCode }
  }

  private rewrapPassword: string | null = null

  async signIn(req: { email: string; password: string }): Promise<SocialStatus> {
    const client = await this.requireClient()
    const email = req.email.trim().toLowerCase()
    const { data, error } = await client.auth.signInWithPassword({ email, password: req.password })
    if (error || !data.session || !data.user) {
      throw new Error(translateAuthError(error?.message || 'Sign in failed'))
    }

    let privateKeyJwk: JsonWebKey | undefined
    const { data: backupRow, error: backupErr } = await client
      .from('user_key_backups')
      .select('*')
      .eq('user_id', data.user.id)
      .maybeSingle()
    // Only a clear "no row" may lead to new keys below; a failed request must not overwrite anything.
    if (backupErr) throw new Error('Could not load your account data. Check the connection and try again.')

    if (backupRow) {
      const b = backupRow as KeyBackupRow
      const restored = await decryptPrivateKeyBackup(
        {
          encryptedJwk: b.encrypted_jwk,
          iv: b.iv,
          salt: b.salt,
          iterations: b.iterations
        },
        req.password
      )
      if (restored) privateKeyJwk = restored
      // after a password reset the password copy of the key no longer opens: keep the password until the recovery code is entered
      else this.rewrapPassword = req.password
    }

    this.vault = {
      accessToken: data.session.access_token,
      refreshToken: data.session.refresh_token,
      expiresAt: data.session.expires_at,
      userId: data.user.id,
      email: data.user.email ?? email,
      privateKeyJwk
    }
    try {
      this.profile = await this.loadMyProfile(true)
    } catch {
      this.vault = null
      this.profile = null
      throw new Error('Could not load your account data. Check the connection and try again.')
    }
    let loadedProfile = this.profile

    // Auto-heal orphaned accounts missing profile or key backup
    if (!loadedProfile) {
      const keys = await generateIdentityKeyPair()
      const recCode = generateRecoveryCode()
      const [pwBackup, recBackup] = await Promise.all([
        encryptPrivateKeyBackup(keys.privateKeyJwk, req.password),
        encryptPrivateKeyBackup(keys.privateKeyJwk, normalizeRecoveryCode(recCode))
      ])
      const username = await this.buildUniqueUsername(client, email)
      const { data: createdProf, error: healErr } = await client
        .from('profiles')
        .upsert(
          {
            id: data.user.id,
            username,
            display_name: username,
            bio: '',
            public_key_jwk: keys.publicKeyJwk,
            share_activity: true
          },
          { onConflict: 'id' }
        )
        .select('*')
        .single()
      if (healErr || !createdProf) {
        throw new Error(healErr?.message || 'Could not restore account profile')
      }
      await client.from('user_key_backups').upsert({
        user_id: data.user.id,
        encrypted_jwk: pwBackup.encryptedJwk,
        iv: pwBackup.iv,
        salt: pwBackup.salt,
        iterations: pwBackup.iterations,
        recovery_encrypted_jwk: recBackup.encryptedJwk,
        recovery_iv: recBackup.iv,
        recovery_salt: recBackup.salt
      })
      const row = createdProf as ProfileRow
      this.profileCache.set(row.id, row)
      loadedProfile = mapProfile(row)
      this.profile = loadedProfile
      this.vault.privateKeyJwk = keys.privateKeyJwk
      this.vault.publicKeyJwk = keys.publicKeyJwk
    } else if (!backupRow) {
      const keys = await generateIdentityKeyPair()
      const recCode = generateRecoveryCode()
      const [pwBackup, recBackup] = await Promise.all([
        encryptPrivateKeyBackup(keys.privateKeyJwk, req.password),
        encryptPrivateKeyBackup(keys.privateKeyJwk, normalizeRecoveryCode(recCode))
      ])
      await client.from('user_key_backups').upsert({
        user_id: data.user.id,
        encrypted_jwk: pwBackup.encryptedJwk,
        iv: pwBackup.iv,
        salt: pwBackup.salt,
        iterations: pwBackup.iterations,
        recovery_encrypted_jwk: recBackup.encryptedJwk,
        recovery_iv: recBackup.iv,
        recovery_salt: recBackup.salt
      })
      await client.from('profiles').update({ public_key_jwk: keys.publicKeyJwk }).eq('id', data.user.id)
      loadedProfile = { ...loadedProfile, publicKeyJwk: keys.publicKeyJwk as Record<string, unknown> }
      this.profile = loadedProfile
      this.vault.privateKeyJwk = keys.privateKeyJwk
      this.vault.publicKeyJwk = keys.publicKeyJwk
    } else {
      this.vault.publicKeyJwk = loadedProfile.publicKeyJwk as JsonWebKey
    }

    if (!loadedProfile) {
      throw new Error('Could not load account profile')
    }

    saveVault(this.vault)
    this.setupRealtime()
    const status = this.snapshotStatus()
    this.emit({ type: 'status-changed', status })
    return status
  }

  /** Step 1 of "forgot password": mails a 6-digit code. Says so plainly when no account uses the address. */
  async requestPasswordReset(emailRaw: string): Promise<void> {
    const client = await this.requireClient()
    const email = emailRaw.trim().toLowerCase()
    if (!/^\S+@\S+\.\S+$/.test(email)) throw new Error('Введи почту')
    const { data: exists, error: checkErr } = await client.rpc('email_registered', { p_email: email })
    if (checkErr) throw new Error('Не удалось связаться с сервером. Проверь интернет и попробуй ещё раз.')
    if (!exists) throw new Error('Аккаунта с такой почтой нет')
    const { error } = await client.auth.resetPasswordForEmail(email)
    if (error) throw new Error(translateAuthError(error.message))
  }

  /** Step 2: the code from the mail plus the new password. Signs every device out afterwards. */
  async confirmPasswordReset(req: { email: string; code: string; password: string }): Promise<void> {
    const client = await this.requireClient()
    if (req.password.length < 8) throw new Error('Пароль должен быть не короче 8 символов')
    const { error } = await client.auth.verifyOtp({
      email: req.email.trim().toLowerCase(),
      token: req.code.replace(/\D/g, ''),
      type: 'recovery'
    })
    if (error) throw new Error(translateAuthError(error.message))
    const { error: updErr } = await client.auth.updateUser({ password: req.password })
    await client.auth.signOut().catch(() => undefined)
    if (updErr) throw new Error(translateAuthError(updErr.message))
  }

  /** Account settings ask for the current password again: an unlocked device alone must not be enough. */
  private async checkPassword(password: string): Promise<void> {
    const email = this.vault?.email
    if (!email) throw new Error('Сначала войди в аккаунт')
    // A separate client: signing in on the main one would replace the live session
    const probe = createClient(this.cfg.url, this.cfg.anonKey, {
      auth: { persistSession: false, autoRefreshToken: false }
    })
    const { error } = await probe.auth.signInWithPassword({ email, password })
    if (error) throw new Error(/invalid/i.test(error.message) ? 'Текущий пароль не подходит' : translateAuthError(error.message))
    await probe.auth.signOut({ scope: 'local' }).catch(() => undefined)
  }

  /** New password. The chat key copy on the server is locked with the password, so it is locked again with the new one. */
  async changePassword(current: string, next: string): Promise<void> {
    const { client, userId } = await this.requireAuth()
    if (next.length < 8) throw new Error('Пароль должен быть не короче 8 символов')
    await this.checkPassword(current)
    const key = this.vault?.privateKeyJwk
    // Lock the key first: if this fails the old password still works everywhere
    const backup = key ? await encryptPrivateKeyBackup(key, next) : null
    const { error } = await client.auth.updateUser({ password: next })
    if (error) throw new Error(translateAuthError(error.message))
    if (backup) {
      const { error: bkErr } = await client
        .from('user_key_backups')
        .update({ encrypted_jwk: backup.encryptedJwk, iv: backup.iv, salt: backup.salt, iterations: backup.iterations })
        .eq('user_id', userId)
      if (bkErr) throw new Error('Пароль сменён, но ключ переписки не сохранился. Создай новый код восстановления в настройках.')
    }
  }

  /** New sign-in e-mail, step 1: after the password check the server mails a 6-digit code to the new address. */
  async requestEmailChange(password: string, emailRaw: string): Promise<string> {
    const { client } = await this.requireAuth()
    const email = emailRaw.trim().toLowerCase()
    if (!/^\S+@\S+\.\S+$/.test(email)) throw new Error('Введи почту')
    if (email === this.vault?.email) throw new Error('Это уже твоя почта')
    await this.checkPassword(password)
    const { data: taken } = await client.rpc('email_registered', { p_email: email })
    if (taken) throw new Error('Эта почта уже занята')
    const { error } = await client.auth.updateUser({ email })
    if (error) throw new Error(translateAuthError(error.message))
    return email
  }

  /** Step 2: the code from that mail. Only now the address changes. */
  async confirmEmailChange(emailRaw: string, code: string): Promise<string> {
    const { client } = await this.requireAuth()
    const email = emailRaw.trim().toLowerCase()
    const { data, error } = await client.auth.verifyOtp({ email, token: code.replace(/\D/g, ''), type: 'email_change' })
    if (error) throw new Error(/expired|invalid/i.test(error.message) ? 'Код не подошёл или устарел' : translateAuthError(error.message))
    // The server answers with a fresh session; keep it, the old tokens may stop working
    const tokens = data.session
      ? { accessToken: data.session.access_token, refreshToken: data.session.refresh_token, expiresAt: data.session.expires_at }
      : {}
    if (this.vault) {
      this.vault = { ...this.vault, ...tokens, email }
      saveVault(this.vault)
    }
    this.emit({ type: 'status-changed', status: this.snapshotStatus() })
    return email
  }

  /** The old recovery code is not kept anywhere, so "show it again" means making a new one. The old one stops working. */
  async newRecoveryCode(password: string): Promise<string> {
    const { client, userId } = await this.requireAuth()
    const key = this.vault?.privateKeyJwk
    if (!key) throw new Error('Сначала открой переписку: введи старый код восстановления')
    await this.checkPassword(password)
    const code = generateRecoveryCode()
    const rec = await encryptPrivateKeyBackup(key, normalizeRecoveryCode(code))
    const { error } = await client
      .from('user_key_backups')
      .update({ recovery_encrypted_jwk: rec.encryptedJwk, recovery_iv: rec.iv, recovery_salt: rec.salt })
      .eq('user_id', userId)
    if (error) throw new Error('Не удалось сохранить новый код. Старый код всё ещё работает.')
    return code
  }

  async unlockWithRecoveryCode(code: string): Promise<SocialStatus> {
    const { client, userId } = await this.requireAuth()
    const { data: backupRow, error } = await client
      .from('user_key_backups')
      .select('*')
      .eq('user_id', userId)
      .maybeSingle()
    if (error || !backupRow) throw new Error('Key backup not found')
    const b = backupRow as KeyBackupRow
    if (!b.recovery_encrypted_jwk || !b.recovery_iv || !b.recovery_salt) {
      throw new Error('Recovery code backup is not available for this account')
    }
    const restored = await decryptPrivateKeyBackup(
      {
        encryptedJwk: b.recovery_encrypted_jwk,
        iv: b.recovery_iv,
        salt: b.recovery_salt,
        iterations: b.iterations
      },
      normalizeRecoveryCode(code)
    )
    if (!restored) throw new Error('Invalid recovery code')
    if (this.rewrapPassword) {
      const [pw, rec] = await Promise.all([
        encryptPrivateKeyBackup(restored, this.rewrapPassword),
        encryptPrivateKeyBackup(restored, normalizeRecoveryCode(code))
      ])
      const { error: rwErr } = await client
        .from('user_key_backups')
        .update({
          encrypted_jwk: pw.encryptedJwk,
          iv: pw.iv,
          salt: pw.salt,
          iterations: pw.iterations,
          recovery_encrypted_jwk: rec.encryptedJwk,
          recovery_iv: rec.iv,
          recovery_salt: rec.salt
        })
        .eq('user_id', userId)
      if (!rwErr) this.rewrapPassword = null
    }
    if (this.vault) {
      this.vault = { ...this.vault, privateKeyJwk: restored }
      saveVault(this.vault)
    }
    const status = this.snapshotStatus()
    this.emit({ type: 'status-changed', status })
    return status
  }

  async signOut(): Promise<SocialStatus> {
    if (this.client && this.vault?.userId) {
      await this.updateActivity({ isPlaying: false, track: null }).catch(() => undefined)
      await this.client.auth.signOut().catch(() => undefined)
    }
    this.teardownRealtime()
    clearVault()
    this.vault = null
    this.profile = null
    this.isAdminFlag = false
    this.profileCache.clear()
    this.lastActivityKey = ''
    const status = this.snapshotStatus()
    this.emit({ type: 'status-changed', status })
    return status
  }

  async updateProfile(patch: {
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
  }): Promise<SocialProfile> {
    const { client, userId } = await this.requireAuth()
    const update: Record<string, unknown> = {}
    if (typeof patch.displayName === 'string') {
      const name = patch.displayName.trim()
      if (!name || name.length > 40) throw new Error('Display name must be 1–40 characters')
      update.display_name = name
    }
    if (typeof patch.bio === 'string') {
      update.bio = patch.bio.trim().slice(0, 160)
    }
    if (patch.avatarData === null) {
      update.avatar_data = null
    } else if (typeof patch.avatarData === 'string') {
      if (!isValidAvatar(patch.avatarData)) throw new Error('Avatar must be a compressed WebP image under 120 KB')
      update.avatar_data = patch.avatarData
    }
    if (typeof patch.bannerPreset === 'string' && BANNER_PRESET_IDS.has(patch.bannerPreset)) {
      update.banner_preset = patch.bannerPreset
    }
    if (patch.bannerData === null) {
      update.banner_data = null
    } else if (typeof patch.bannerData === 'string') {
      if (!isValidBanner(patch.bannerData)) throw new Error('Banner must be a compressed WebP image under 220 KB')
      update.banner_data = patch.bannerData
    }
    if (patch.profileAccent === null) {
      update.profile_accent = null
    } else if (typeof patch.profileAccent === 'string') {
      if (!/^#[0-9a-fA-F]{6}$/.test(patch.profileAccent)) throw new Error('Invalid profile accent color')
      update.profile_accent = patch.profileAccent
    }
    if (typeof patch.statusText === 'string') {
      update.status_text = patch.statusText.trim().slice(0, 80)
    }
    if (Array.isArray(patch.favoriteArtists)) {
      update.favorite_artists = patch.favoriteArtists
        .filter((a) => a && typeof a.name === 'string' && a.name.trim().length > 0)
        .slice(0, 8)
        .map((a) => ({
          name: a.name.trim().slice(0, 80),
          cover: unwrapMediaUrl(a.cover),
          id: typeof a.id === 'string' ? a.id.slice(0, 80) : undefined
        }))
    }
    if (typeof patch.hideWall === 'boolean') update.hide_wall = patch.hideWall
    if (typeof patch.shareActivity === 'boolean') {
      update.share_activity = patch.shareActivity
      if (!patch.shareActivity) {
        await this.updateActivity({ isPlaying: false, track: null }).catch(() => undefined)
      }
    }

    const { data, error } = await client
      .from('profiles')
      .update(update)
      .eq('id', userId)
      .select('*')
      .single()
    if (error || !data) throw new Error(error?.message || 'Could not update profile')
    const row = data as ProfileRow
    this.profileCache.set(row.id, row)
    this.profile = mapProfile(row)
    this.emit({ type: 'status-changed', status: this.snapshotStatus() })
    return this.profile
  }

  async getUserProfile(targetUserId: string): Promise<ProfilePageData> {
    const { client } = await this.requireAuth()
    const [profRes, actRes, comRes] = await Promise.all([
      client.from('profiles').select('*').eq('id', targetUserId).maybeSingle(),
      client.from('listening_activity').select('*').eq('user_id', targetUserId).maybeSingle(),
      client
        .from('profile_comments')
        .select('*')
        .eq('profile_id', targetUserId)
        .order('created_at', { ascending: false })
        .limit(50)
    ])
    if (profRes.error) throw new Error(profRes.error.message)
    if (!profRes.data) throw new Error('Профиль не найден')

    const pRow = profRes.data as ProfileRow
    this.profileCache.set(pRow.id, pRow)
    const profile = mapProfile(pRow)
    if (this.vault?.userId === pRow.id) this.profile = profile

    const activity = actRes.data ? mapActivity(actRes.data as ActivityRow) : undefined
    const rawComments = (comRes.data ?? []) as ProfileCommentRow[]
    const authorMap = await this.fetchProfilesByIds(rawComments.map((c) => c.author_id))
    const comments: ProfileComment[] = rawComments.map((c) => {
      const a = authorMap.get(c.author_id)
      return {
        id: c.id,
        profileId: c.profile_id,
        authorId: c.author_id,
        body: c.body,
        createdAt: c.created_at,
        author: a
          ? {
              id: a.id,
              username: a.username,
              displayName: a.display_name,
              avatarData: a.avatar_data ?? undefined,
              profileAccent: a.profile_accent ?? undefined,
              badges: normalizeBadges(a.badges)
            }
          : undefined
      }
    })
    const gifts = await this.getProfileGifts(targetUserId).catch(() => [])
    return { profile, activity, comments, gifts }
  }

  async addProfileComment(profileId: string, body: string): Promise<ProfileComment> {
    const { client, userId } = await this.requireAuth()
    const text = body.trim()
    if (!text) throw new Error('Введи текст комментария')
    if (text.length > 500) throw new Error('Комментарий максимум 500 символов')

    const { data, error } = await client
      .from('profile_comments')
      .insert({ profile_id: profileId, author_id: userId, body: text })
      .select('*')
      .single()
    if (error || !data) {
      if (this.profile?.profileBanUntil && new Date(this.profile.profileBanUntil).getTime() > Date.now()) {
        const until = formatBanDateRu(this.profile.profileBanUntil)
        const r = this.profile.profileBanReason ? ` Причина: ${this.profile.profileBanReason}` : ''
        throw new Error(`Комментарии и профиль ограничены до ${until}.${r}`)
      }
      throw new Error(error?.message || 'Не удалось отправить комментарий')
    }
    const r = data as ProfileCommentRow
    return {
      id: r.id,
      profileId: r.profile_id,
      authorId: r.author_id,
      body: r.body,
      createdAt: r.created_at,
      author: this.profile
        ? {
            id: this.profile.id,
            username: this.profile.username,
            displayName: this.profile.displayName,
            avatarData: this.profile.avatarData,
            profileAccent: this.profile.profileAccent,
            badges: this.profile.badges
          }
        : undefined
    }
  }

  async deleteProfileComment(commentId: string): Promise<void> {
    const { client } = await this.requireAuth()
    const { error } = await client.from('profile_comments').delete().eq('id', commentId)
    if (error) throw new Error(error.message)
  }

  async searchUsers(query: string): Promise<SocialProfile[]> {
    const { client, userId } = await this.requireAuth()
    const clean = normalizeUsername(query).replace(/[^a-z0-9_]/g, '')
    if (clean.length < 2) return []
    const rpcRes = await client.rpc('search_profiles_by_username', { q: clean })
    if (!rpcRes.error && Array.isArray(rpcRes.data)) {
      const rows = rpcRes.data as ProfileRow[]
      rows.forEach((r) => this.profileCache.set(r.id, r))
      return rows.map(mapProfile)
    }
    const { data, error } = await client
      .from('profiles')
      .select('*')
      .ilike('username', `%${clean}%`)
      .neq('id', userId)
      .limit(15)
    if (error) throw new Error(error.message)
    const rows = (data ?? []) as ProfileRow[]
    rows.forEach((r) => this.profileCache.set(r.id, r))
    return rows.map(mapProfile)
  }

  async getFriends(): Promise<FriendsOverview> {
    const { client, userId } = await this.requireAuth()
    const [fsRes, blocksRes] = await Promise.all([
      client
        .from('friendships')
        .select('*')
        .or(`requester_id.eq.${userId},addressee_id.eq.${userId}`),
      client.from('blocks').select('blocked_id').eq('blocker_id', userId)
    ])
    if (fsRes.error) throw new Error(fsRes.error.message)

    const friendships = (fsRes.data ?? []) as FriendshipRow[]
    const blockedIds = ((blocksRes.data ?? []) as { blocked_id: string }[]).map((b) => b.blocked_id)
    const otherIds = [
      ...friendships.map((f) => (f.requester_id === userId ? f.addressee_id : f.requester_id)),
      ...blockedIds
    ]
    const profilesMap = await this.fetchProfilesByIds(otherIds)

    const acceptedFriendIds = friendships
      .filter((f) => f.status === 'accepted')
      .map((f) => (f.requester_id === userId ? f.addressee_id : f.requester_id))

    const activityMap = new Map<string, ListeningActivity>()
    if (acceptedFriendIds.length > 0) {
      const { data: acts } = await client
        .from('listening_activity')
        .select('*')
        .in('user_id', acceptedFriendIds)
      for (const a of (acts ?? []) as ActivityRow[]) {
        activityMap.set(a.user_id, mapActivity(a))
      }
    }

    const friends: FriendEntry[] = []
    const incoming: FriendRequestEntry[] = []
    const outgoing: FriendRequestEntry[] = []

    for (const f of friendships) {
      const otherId = f.requester_id === userId ? f.addressee_id : f.requester_id
      const profRow = profilesMap.get(otherId)
      if (!profRow) continue
      const profile = mapProfile(profRow)
      if (f.status === 'accepted') {
        friends.push({
          friendshipId: f.id,
          profile,
          activity: activityMap.get(otherId),
          since: f.updated_at
        })
      } else if (f.addressee_id === userId) {
        incoming.push({ friendshipId: f.id, profile, createdAt: f.created_at })
      } else {
        outgoing.push({ friendshipId: f.id, profile, createdAt: f.created_at })
      }
    }

    const blocked = blockedIds
      .map((id) => profilesMap.get(id))
      .filter((r): r is ProfileRow => Boolean(r))
      .map(mapProfile)

    return { friends, incoming, outgoing, blocked }
  }

  async sendFriendRequest(targetUserId: string): Promise<void> {
    const { client, userId } = await this.requireAuth()
    if (!targetUserId || targetUserId === userId) throw new Error('Invalid user')
    const { error } = await client.from('friendships').insert({
      requester_id: userId,
      addressee_id: targetUserId,
      status: 'pending'
    })
    if (error) throw new Error(error.message)
    this.emit({ type: 'friends-changed' })
  }

  async acceptFriendRequest(friendshipId: string): Promise<void> {
    const { client, userId } = await this.requireAuth()
    const { error } = await client
      .from('friendships')
      .update({ status: 'accepted' })
      .eq('id', friendshipId)
      .eq('addressee_id', userId)
    if (error) throw new Error(error.message)
    this.emit({ type: 'friends-changed' })
  }

  async removeFriendship(friendshipId: string): Promise<void> {
    const { client } = await this.requireAuth()
    const { error } = await client.from('friendships').delete().eq('id', friendshipId)
    if (error) throw new Error(error.message)
    this.emit({ type: 'friends-changed' })
  }

  async blockUser(targetUserId: string): Promise<void> {
    const { client, userId } = await this.requireAuth()
    if (!targetUserId || targetUserId === userId) throw new Error('Invalid user')
    await client.from('blocks').upsert({ blocker_id: userId, blocked_id: targetUserId })
    await client
      .from('friendships')
      .delete()
      .or(
        `and(requester_id.eq.${userId},addressee_id.eq.${targetUserId}),and(requester_id.eq.${targetUserId},addressee_id.eq.${userId})`
      )
    this.emit({ type: 'friends-changed' })
  }

  async unblockUser(targetUserId: string): Promise<void> {
    const { client, userId } = await this.requireAuth()
    await client.from('blocks').delete().eq('blocker_id', userId).eq('blocked_id', targetUserId)
    this.emit({ type: 'friends-changed' })
  }

  async updateActivity(act: { isPlaying: boolean; track?: SharedTrackPayload | null }): Promise<void> {
    if (!this.enabled || !this.client || !this.vault?.userId || !this.profile) return
    const allowed = this.profile.shareActivity && act.isPlaying && act.track
    const track = allowed ? act.track : null
    const cover = track ? unwrapMediaUrl(track.cover) : undefined
    const sourceUrl = track ? unwrapMediaUrl(track.sourceUrl) : undefined
    const key = track ? `1:${track.id}:${track.title}` : '0'
    if (key === this.lastActivityKey) return
    this.lastActivityKey = key

    await this.client.from('listening_activity').upsert({
      user_id: this.vault.userId,
      is_playing: Boolean(track),
      track_id: track ? track.id.slice(0, 120) : null,
      track_source: track ? track.source : null,
      track_title: track ? track.title.slice(0, 160) : null,
      track_artist: track ? track.artist.slice(0, 160) : null,
      track_cover: cover ?? null,
      track_source_url: sourceUrl ?? null,
      track_duration: track ? Math.max(0, Math.round(track.duration || 0)) : 0
    })
  }

  async publishPlayback(state: {
    isPlaying: boolean
    positionSec: number
    tracks: SharedTrackPayload[]
  }): Promise<void> {
    if (!this.enabled || !this.client || !this.vault?.userId || !this.profile) return
    const { client, userId } = await this.requireAuth()
    await client.from('playback_devices').upsert({
      user_id: userId,
      device_id: this.deviceId,
      platform: 'desktop',
      is_playing: state.isPlaying,
      position_sec: Math.min(86400, Math.max(0, Math.round(state.positionSec || 0))),
      tracks: state.tracks.slice(0, 20).map((t) => ({
        id: t.id.slice(0, 120),
        source: t.source,
        title: t.title.slice(0, 160),
        artist: t.artist.slice(0, 160),
        cover: unwrapMediaUrl(t.cover),
        sourceUrl: unwrapMediaUrl(t.sourceUrl),
        duration: Math.round(t.duration || 0)
      })),
      paused_by: null,
      command: null
    })
  }

  async listDevices(): Promise<PlaybackDevice[]> {
    const { client, userId } = await this.requireAuth()
    const { data } = await client
      .from('playback_devices')
      .select('*')
      .eq('user_id', userId)
      .neq('device_id', this.deviceId)
    return ((data ?? []) as DeviceRow[]).map(mapDevice)
  }

  /** Saves this device's months and returns the months of all devices of the account. */
  async syncMonths(rows: MonthRow[], reset: boolean): Promise<(MonthRow & { own: boolean })[]> {
    const { client, userId } = await this.requireAuth()
    if (reset) {
      const { error } = await client.from('listening_months').delete().eq('user_id', userId).eq('device_id', this.deviceId)
      if (error) throw new Error(error.message)
    }
    if (rows.length) {
      const { error } = await client
        .from('listening_months')
        .upsert(rows.map(({ month, data }) => ({ user_id: userId, device_id: this.deviceId, month, data: publicMonth(data) })))
      if (error) throw new Error(error.message)
    }
    const { data, error } = await client.from('listening_months').select('device_id, month, data').eq('user_id', userId)
    if (error) throw new Error(error.message)
    return (data ?? []).map((r) => ({ month: r.month, data: r.data, own: r.device_id === this.deviceId }))
  }

  async pauseDevice(deviceId: string): Promise<void> {
    const { client, userId } = await this.requireAuth()
    await client
      .from('playback_devices')
      .update({ is_playing: false, paused_by: this.deviceId, command: null })
      .eq('user_id', userId)
      .eq('device_id', deviceId)
  }

  /** The update refreshes updated_at, so the current position goes along with it. */
  async commandDevice(deviceId: string, command: DeviceCommand, positionSec: number): Promise<void> {
    const { client, userId } = await this.requireAuth()
    const { error } = await client
      .from('playback_devices')
      .update({ command, position_sec: Math.min(86400, Math.max(0, Math.round(positionSec || 0))) })
      .eq('user_id', userId)
      .eq('device_id', deviceId)
    if (error) throw new Error(error.message)
  }

  async getMessages(peerUserId: string, limit = 80): Promise<ChatMessage[]> {
    const { client, userId } = await this.requireAuth()
    const capped = Math.min(Math.max(limit, 1), 150)
    const { data, error } = await client
      .from('messages')
      .select('*')
      .or(
        `and(sender_id.eq.${userId},recipient_id.eq.${peerUserId}),and(sender_id.eq.${peerUserId},recipient_id.eq.${userId})`
      )
      .order('created_at', { ascending: false })
      .limit(capped)
    if (error) throw new Error(error.message)

    const rows = ((data ?? []) as MessageRow[]).reverse()
    const out = await this.attachReactions(await Promise.all(rows.map((r) => this.decryptMessageRow(r, false))))
    // One request for the whole chat, not one for every message that did not open
    if (out.some((m) => !m.decrypted) && this.vault?.privateKeyJwk) {
      const before = this.profileCache.get(peerUserId)?.public_key_jwk?.x
      const after = (await this.fetchProfilesByIds([peerUserId], true)).get(peerUserId)?.public_key_jwk?.x
      if (after && after !== before) {
        return this.attachReactions(await Promise.all(rows.map((r, i) => (out[i].decrypted ? out[i] : this.decryptMessageRow(r, false)))))
      }
    }
    return out
  }

  async sendMessage(
    peerUserId: string,
    payload: { text?: string; track?: SharedTrackPayload; replyTo?: string }
  ): Promise<ChatMessage> {
    const { client, userId } = await this.requireAuth()
    if (!this.vault?.privateKeyJwk || !this.profile?.publicKeyJwk) {
      throw new Error('Encryption key is locked. Enter your recovery code to send encrypted messages.')
    }
    const text = payload.text?.trim()
    const track: SharedTrackPayload | undefined = payload.track
      ? {
          id: payload.track.id.slice(0, 120),
          source: payload.track.source,
          title: payload.track.title.slice(0, 160),
          artist: payload.track.artist.slice(0, 160),
          cover: unwrapMediaUrl(payload.track.cover),
          sourceUrl: unwrapMediaUrl(payload.track.sourceUrl),
          duration: Math.max(0, Math.round(payload.track.duration || 0))
        }
      : undefined

    if (!text && !track) throw new Error('Enter a message or attach a track')
    if (text && text.length > 2000) throw new Error('Message is too long (max 2000 characters)')

    const profiles = await this.fetchProfilesByIds([peerUserId], true)
    const peerProfile = profiles.get(peerUserId)
    if (!peerProfile?.public_key_jwk) throw new Error('Recipient encryption key not found')

    const encrypted = await encryptDirectPayload(
      this.vault.privateKeyJwk,
      peerProfile.public_key_jwk,
      { text, track, replyTo: payload.replyTo }
    )

    const { data, error } = await client
      .from('messages')
      .insert({
        sender_id: userId,
        recipient_id: peerUserId,
        ciphertext: encrypted.ciphertext,
        iv: encrypted.iv,
        sender_pub_jwk: this.profile.publicKeyJwk
      })
      .select('*')
      .single()
    if (error || !data) {
      if (this.profile?.chatBanUntil && new Date(this.profile.chatBanUntil).getTime() > Date.now()) {
        const until = formatBanDateRu(this.profile.chatBanUntil)
        const r = this.profile.chatBanReason ? ` Причина: ${this.profile.chatBanReason}` : ''
        throw new Error(`Отправка сообщений ограничена до ${until}.${r}`)
      }
      throw new Error(error?.message || 'Failed to send message')
    }
    const row = data as MessageRow
    const msg: ChatMessage = {
      id: row.id,
      senderId: row.sender_id,
      recipientId: row.recipient_id,
      text,
      track,
      replyTo: payload.replyTo,
      createdAt: row.created_at,
      decrypted: true
    }
    return msg
  }

  /** Reactions of the given messages, attached in place. A failure only means no reactions are shown. */
  private async attachReactions(msgs: ChatMessage[]): Promise<ChatMessage[]> {
    if (!msgs.length) return msgs
    const { data } = await (await this.requireClient())
      .from('message_reactions')
      .select('message_id, user_id, emoji')
      .in('message_id', msgs.map((x) => x.id))
    const byId = new Map(msgs.map((x) => [x.id, x]))
    for (const r of (data ?? []) as { message_id: string; user_id: string; emoji: string }[]) {
      const msg = byId.get(r.message_id)
      if (msg && r.emoji) msg.reactions = { ...msg.reactions, [r.user_id]: r.emoji }
    }
    return msgs
  }

  /** One reaction per person per message; an empty emoji takes it back. */
  async setReaction(messageId: string, emoji: string): Promise<void> {
    const { client, userId } = await this.requireAuth()
    const { error } = await client
      .from('message_reactions')
      .upsert({ message_id: messageId, user_id: userId, emoji }, { onConflict: 'message_id,user_id' })
    if (error) throw new Error(error.message)
  }

  async deleteMessage(messageId: string): Promise<void> {
    const { client, userId } = await this.requireAuth()
    const { error } = await client
      .from('messages')
      .delete()
      .eq('id', messageId)
      .eq('sender_id', userId)
    if (error) throw new Error(error.message)
  }

  async pullLibrarySync(): Promise<SyncedLibraryPayload | null> {
    const { client, userId } = await this.requireAuth()
    // Tiny check first: the full library can weigh hundreds of KB.
    const { data: head } = await client
      .from('user_library_sync')
      .select('updated_at')
      .eq('user_id', userId)
      .maybeSingle()
    if (head?.updated_at && head.updated_at === this.libSeenAt) return null
    const { data, error } = await client
      .from('user_library_sync')
      .select('liked_tracks, playlists, deleted_playlists, updated_at')
      .eq('user_id', userId)
      .maybeSingle()
    if (error || !data) return null
    this.libSeenAt = data.updated_at ?? ''
    return {
      likedTracks: Array.isArray(data.liked_tracks) ? (data.liked_tracks as SyncedLibraryPayload['likedTracks']) : [],
      playlists: Array.isArray(data.playlists) ? (data.playlists as SyncedLibraryPayload['playlists']) : [],
      deletedPlaylists: Array.isArray(data.deleted_playlists) ? (data.deleted_playlists as string[]) : [],
      updatedAt: typeof data.updated_at === 'string' ? data.updated_at : undefined
    }
  }

  async pushLibrarySync(payload: SyncedLibraryPayload): Promise<void> {
    const key = JSON.stringify(payload, (k, v) => (k === 'updatedAt' ? undefined : v))
    if (key === this.libPushedKey) return
    const { client, userId } = await this.requireAuth()
    const cleanTrack = (tr: SharedTrackPayload): SharedTrackPayload => ({
      id: tr.id.slice(0, 120),
      source: tr.source,
      title: tr.title.slice(0, 160),
      artist: tr.artist.slice(0, 160),
      cover: unwrapMediaUrl(tr.cover),
      sourceUrl: unwrapMediaUrl(tr.sourceUrl),
      duration: Math.max(0, Math.round(tr.duration || 0))
    })
    const likedTracks = payload.likedTracks.slice(0, 1000).map(cleanTrack)
    const playlists = payload.playlists.slice(0, 50).map((pl) => ({
      id: pl.id.slice(0, 120),
      name: pl.name.slice(0, 100),
      cover: unwrapMediaUrl(pl.cover),
      ...(typeof pl.folder === 'string' ? { folder: pl.folder.slice(0, 60) } : {}),
      tracks: pl.tracks.slice(0, 1000).map(cleanTrack),
      updatedAt: pl.updatedAt || Date.now()
    }))
    const { data: saved, error } = await client
      .from('user_library_sync')
      .upsert({
        user_id: userId,
        liked_tracks: likedTracks,
        playlists,
        deleted_playlists: (Array.isArray(payload.deletedPlaylists) ? payload.deletedPlaylists : []).filter((x) => typeof x === 'string').map((x) => x.slice(0, 120)).slice(-300)
      })
      .select('updated_at')
      .single()
    if (error) throw new Error(error.message)
    this.libPushedKey = key
    this.libSeenAt = saved?.updated_at ?? ''
  }

  /** Playlist by link: makes a link, or refreshes this user's own one. Returns the link id. */
  async sharePlaylist(req: { shareId?: string; name: string; cover?: string; tracks: SharedTrackPayload[] }): Promise<string> {
    const { client } = await this.requireAuth()
    const tracks = cleanSharedTracks((Array.isArray(req.tracks) ? req.tracks : []).map((tr) => ({ ...tr, cover: unwrapMediaUrl(tr.cover), sourceUrl: unwrapMediaUrl(tr.sourceUrl) })))
    if (!tracks.length) throw new Error('В плейлисте нет песен, которыми можно поделиться')
    const { data, error } = await client.rpc('share_playlist', {
      p_id: typeof req.shareId === 'string' ? req.shareId : null,
      p_name: String(req.name || '').slice(0, 120),
      p_cover: unwrapMediaUrl(req.cover) ?? tracks.find((t) => t.cover)?.cover ?? null,
      p_tracks: tracks
    })
    if (error || typeof data !== 'string') throw new Error(error?.message || 'Не удалось создать ссылку')
    return data
  }

  /** Anyone with the link may read it, signed in or not. */
  async getSharedPlaylist(id: string): Promise<SharedPlaylist | null> {
    const { data, error } = await this.getPublicClient().rpc('get_shared_playlist', { p_id: String(id).slice(0, 40) })
    if (error) throw new Error('Не удалось открыть плейлист. Проверь интернет и попробуй ещё раз.')
    return cleanSharedPlaylist(data)
  }

  /** With onlyIfChanged, returns null when likes are the same as on the previous check. */
  async getAccountLikes(onlyIfChanged = false): Promise<SharedTrackPayload[] | null> {
    const { client, userId } = await this.requireAuth()
    let seenKey = ''
    if (onlyIfChanged) {
      const { data: head, count, error: headErr } = await client
        .from('user_liked_tracks')
        .select('liked_at', { count: 'exact' })
        .eq('user_id', userId)
        .order('liked_at', { ascending: false })
        .limit(1)
      if (headErr) throw new Error(headErr.message)
      seenKey = `${count}|${head?.[0]?.liked_at ?? ''}`
      if (seenKey === this.likesSeenKey) return null
    }
    const PAGE = 1000
    const rows: { track_data: unknown }[] = []
    for (let from = 0; from < 100 * PAGE; from += PAGE) {
      const { data, error } = await client
        .from('user_liked_tracks')
        .select('track_id, track_data, liked_at')
        .eq('user_id', userId)
        .order('liked_at', { ascending: false })
        .order('track_id')
        .range(from, from + PAGE - 1)
      if (error) throw new Error(error.message)
      rows.push(...(data ?? []))
      if ((data ?? []).length < PAGE) break
    }
    if (seenKey) this.likesSeenKey = seenKey
    return rows
      .map((r) => r.track_data as SharedTrackPayload)
      .filter((t): t is SharedTrackPayload => Boolean(t?.id && t?.source))
  }

  async setAccountLike(track: SharedTrackPayload, liked: boolean): Promise<void> {
    const { client, userId } = await this.requireAuth()
    if (liked) {
      const clean: SharedTrackPayload = {
        id: track.id.slice(0, 120),
        source: track.source,
        title: track.title.slice(0, 160),
        artist: track.artist.slice(0, 160),
        cover: unwrapMediaUrl(track.cover),
        sourceUrl: unwrapMediaUrl(track.sourceUrl),
        duration: Math.max(0, Math.round(track.duration || 0))
      }
      const { error } = await client.from('user_liked_tracks').upsert({
        user_id: userId,
        track_id: clean.id,
        track_data: clean,
        liked_at: new Date().toISOString()
      })
      if (error) throw new Error(error.message)
    } else {
      const { error } = await client
        .from('user_liked_tracks')
        .delete()
        .eq('user_id', userId)
        .eq('track_id', track.id.slice(0, 120))
      if (error) throw new Error(error.message)
    }
  }

  async friendMix(peerId: string): Promise<FriendTaste | null> {
    const { client } = await this.requireAuth()
    const { data, error } = await client.rpc('friend_mix', { friend: peerId })
    if (error) throw new Error(error.message)
    return (data as FriendTaste | null) ?? null
  }

  /** Removes likes and returns what was removed, so that it can be put back with the same dates. */
  async removeAccountLikes(ids: string[]): Promise<LikeRow[]> {
    const { client, userId } = await this.requireAuth()
    const removed: LikeRow[] = []
    for (let i = 0; i < ids.length; i += 50) {
      const { data, error } = await client
        .from('user_liked_tracks')
        .delete()
        .eq('user_id', userId)
        .in('track_id', ids.slice(i, i + 50).map((id) => id.slice(0, 120)))
        .select('track_id, track_data, liked_at')
      if (error) throw new Error(error.message)
      removed.push(...((data ?? []) as LikeRow[]))
    }
    return removed
  }

  async restoreAccountLikes(rows: LikeRow[]): Promise<void> {
    if (!rows.length) return
    const { client, userId } = await this.requireAuth()
    const { error } = await client.from('user_liked_tracks').upsert(rows.map((r) => ({ user_id: userId, track_id: r.track_id, track_data: r.track_data, liked_at: r.liked_at })))
    if (error) throw new Error(error.message)
  }

  async bulkUpsertAccountLikes(tracks: SharedTrackPayload[]): Promise<void> {
    if (!tracks.length) return
    const { client, userId } = await this.requireAuth()
    const baseMs = Date.now()
    const rows = tracks.map((track, idx) => ({
      user_id: userId,
      track_id: track.id.slice(0, 120),
      track_data: {
        id: track.id.slice(0, 120),
        source: track.source,
        title: track.title.slice(0, 160),
        artist: track.artist.slice(0, 160),
        cover: unwrapMediaUrl(track.cover),
        sourceUrl: unwrapMediaUrl(track.sourceUrl),
        duration: Math.max(0, Math.round(track.duration || 0))
      },
      liked_at: new Date(baseMs - idx * 1000).toISOString()
    }))
    for (let i = 0; i < rows.length; i += 100) {
      const chunk = rows.slice(i, i + 100)
      const { error } = await client
        .from('user_liked_tracks')
        .upsert(chunk, { onConflict: 'user_id,track_id', ignoreDuplicates: true })
      if (error) throw new Error(error.message)
    }
  }

  // ─── Donators Wall (public read) ─────────────────────────────────────────────
  async getDonatorsWall(): Promise<DonatorEntry[]> {
    await this.ensureReady()
    if (!this.client || !this.isConfigured()) return []
    const { data, error } = await this.client.rpc('get_donators_wall')
    if (error || !Array.isArray(data)) return []
    return data.map((r: Record<string, unknown>) => ({
      id: String(r.id),
      userId: String(r.user_id),
      username: String(r.username || ''),
      displayName: String(r.display_name || r.username || 'User'),
      avatarData: typeof r.avatar_data === 'string' ? r.avatar_data : undefined,
      profileAccent: typeof r.profile_accent === 'string' ? r.profile_accent : undefined,
      badges: normalizeBadges(r.badges as string[] | null),
      tier: (r.tier === 'boss' || r.tier === 'vip' || r.tier === 'supporter' ? r.tier : 'vip'),
      amountLabel: String(r.amount_label || ''),
      note: String(r.note || ''),
      createdAt: String(r.created_at || '')
    }))
  }

  // ─── Support Chat (user <-> @crow admin) ─────────────────────────────────────
  async getSupportMessages(targetUserId?: string): Promise<SupportMessage[]> {
    const { client, userId } = await this.requireAuth()
    const threadUserId = targetUserId && this.isAdminFlag ? targetUserId : userId
    const { data, error } = await client
      .from('support_messages')
      .select('*')
      .eq('user_id', threadUserId)
      .order('created_at', { ascending: true })
      .limit(150)
    if (error) throw new Error(error.message)
    return ((data ?? []) as SupportMessageRow[]).map(mapSupportMessage)
  }

  async sendSupportMessage(body: string, targetUserId?: string): Promise<SupportMessage> {
    const { client, userId } = await this.requireAuth()
    const text = body.trim()
    if (!text) throw new Error('Введи текст сообщения')
    if (text.length > 2000) throw new Error('Сообщение максимум 2000 символов')

    const isAdminReply = Boolean(this.isAdminFlag && targetUserId && targetUserId !== userId)
    const threadUserId = isAdminReply ? targetUserId! : userId

    const { data, error } = await client
      .from('support_messages')
      .insert({
        user_id: threadUserId,
        sender_id: userId,
        is_from_admin: isAdminReply,
        body: text
      })
      .select('*')
      .single()
    if (error || !data) {
      if (!isAdminReply && this.profile?.chatBanUntil && new Date(this.profile.chatBanUntil).getTime() > Date.now()) {
        const until = formatBanDateRu(this.profile.chatBanUntil)
        const r = this.profile.chatBanReason ? ` Причина: ${this.profile.chatBanReason}` : ''
        throw new Error(`Отправка сообщений ограничена до ${until}.${r}`)
      }
      throw new Error(error?.message || 'Не удалось отправить сообщение в поддержку')
    }
    return mapSupportMessage(data as SupportMessageRow)
  }

  // ─── Admin RPCs (strictly enforced server-side in Supabase) ──────────────────
  async adminListUsers(query = ''): Promise<AdminUserEntry[]> {
    const { client } = await this.requireAuth()
    const { data, error } = await client.rpc('admin_list_users', { search_query: query, lim: 150 })
    if (error) throw new Error(error.message)
    if (!Array.isArray(data)) return []
    return data.map((r: Record<string, unknown>) => ({
      id: String(r.id),
      username: String(r.username || ''),
      extraUsernames: normalizeExtraUsernames(r.extra_usernames as string[] | null),
      displayName: String(r.display_name || r.username || 'User'),
      bio: String(r.bio || ''),
      statusText: typeof r.status_text === 'string' ? r.status_text : '',
      avatarData: typeof r.avatar_data === 'string' ? r.avatar_data : undefined,
      bannerData: typeof r.banner_data === 'string' ? r.banner_data : undefined,
      profileAccent: typeof r.profile_accent === 'string' ? r.profile_accent : undefined,
      badges: normalizeBadges(r.badges as string[] | null),
      equippedGiftKey: typeof r.equipped_gift_key === 'string' ? r.equipped_gift_key : null,
      equippedGiftData: typeof r.equipped_gift_data === 'string' ? r.equipped_gift_data : null,
      equippedGiftTitle: typeof r.equipped_gift_title === 'string' ? r.equipped_gift_title : null,
      equippedGiftSerial: typeof r.equipped_gift_serial === 'number' ? r.equipped_gift_serial : null,
      pointsBalance: Number(r.points_balance ?? 0),
      pointsEarnedTotal: Number(r.points_earned_total ?? 0),
      extraUsernameSlots: Number(r.extra_username_slots ?? 0),
      chatBanUntil: typeof r.chat_ban_until === 'string' ? r.chat_ban_until : null,
      chatBanReason: typeof r.chat_ban_reason === 'string' ? r.chat_ban_reason : '',
      profileBanUntil: typeof r.profile_ban_until === 'string' ? r.profile_ban_until : null,
      profileBanReason: typeof r.profile_ban_reason === 'string' ? r.profile_ban_reason : '',
      createdAt: typeof r.created_at === 'string' ? r.created_at : undefined,
      isPlaying: Boolean(r.is_playing),
      trackTitle: typeof r.track_title === 'string' ? r.track_title : null,
      trackArtist: typeof r.track_artist === 'string' ? r.track_artist : null
    }))
  }

  async adminSetBadges(targetUserId: string, badges: UserBadge[]): Promise<void> {
    const { client } = await this.requireAuth()
    const { error } = await client.rpc('admin_set_badges', {
      target_user_id: targetUserId,
      new_badges: badges
    })
    if (error) throw new Error(error.message)
    this.profileCache.delete(targetUserId)
    if (targetUserId === this.vault?.userId) {
      await this.loadMyProfile()
      this.emit({ type: 'status-changed', status: this.snapshotStatus() })
    }
  }

  async adminSetExtraUsernames(targetUserId: string, extraUsernames: string[]): Promise<string[]> {
    const { client } = await this.requireAuth()
    const { data, error } = await client.rpc('admin_set_extra_usernames', {
      target_user_id: targetUserId,
      new_extras: extraUsernames
    })
    if (error) throw new Error(error.message)
    const cleaned = normalizeExtraUsernames(data as string[] | null)
    this.profileCache.delete(targetUserId)
    if (targetUserId === this.vault?.userId) {
      await this.loadMyProfile()
      this.emit({ type: 'status-changed', status: this.snapshotStatus() })
    }
    return cleaned
  }

  async adminSetBan(req: {
    userId: string
    scope: 'chat' | 'profile'
    durationMinutes: number
    reason?: string
  }): Promise<void> {
    const { client } = await this.requireAuth()
    const { error } = await client.rpc('admin_set_ban', {
      target_user_id: req.userId,
      scope: req.scope,
      duration_minutes: req.durationMinutes,
      reason: req.reason ?? ''
    })
    if (error) throw new Error(error.message)
    this.profileCache.delete(req.userId)
  }

  async adminResetProfile(req: {
    userId: string
    resetAvatar?: boolean
    resetBanner?: boolean
    resetBio?: boolean
  }): Promise<void> {
    const { client } = await this.requireAuth()
    const { error } = await client.rpc('admin_reset_profile_fields', {
      target_user_id: req.userId,
      reset_avatar: Boolean(req.resetAvatar),
      reset_banner: Boolean(req.resetBanner),
      reset_bio: Boolean(req.resetBio)
    })
    if (error) throw new Error(error.message)
    this.profileCache.delete(req.userId)
  }

  async adminUpsertDonator(req: {
    userId: string
    tier: 'vip' | 'boss' | 'supporter'
    amountLabel?: string
    note?: string
  }): Promise<void> {
    const { client } = await this.requireAuth()
    const { error } = await client.rpc('admin_upsert_donator', {
      target_user_id: req.userId,
      p_tier: req.tier,
      p_amount_label: req.amountLabel ?? '',
      p_note: req.note ?? ''
    })
    if (error) throw new Error(error.message)
  }

  async adminRemoveDonator(userId: string): Promise<void> {
    const { client } = await this.requireAuth()
    const { error } = await client.rpc('admin_remove_donator', {
      target_user_id: userId
    })
    if (error) throw new Error(error.message)
  }

  async adminListSupportThreads(): Promise<SupportThreadSummary[]> {
    const { client } = await this.requireAuth()
    const { data, error } = await client.rpc('admin_list_support_threads')
    if (error) throw new Error(error.message)
    if (!Array.isArray(data)) return []
    return data.map((r: Record<string, unknown>) => ({
      userId: String(r.user_id),
      username: String(r.username || ''),
      displayName: String(r.display_name || r.username || 'User'),
      avatarData: typeof r.avatar_data === 'string' ? r.avatar_data : undefined,
      profileAccent: typeof r.profile_accent === 'string' ? r.profile_accent : undefined,
      badges: normalizeBadges(r.badges as string[] | null),
      lastBody: String(r.last_body || ''),
      lastFromAdmin: Boolean(r.last_from_admin),
      lastAt: String(r.last_at || ''),
      messageCount: Number(r.message_count || 0)
    }))
  }

  // ─── Points, Market, Gifts & Leaderboard (v1.5.0) ───────────────────────────
  private mapMarketItem(r: Record<string, unknown>): MarketItem {
    return {
      id: String(r.id),
      slug: String(r.slug || ''),
      kind: (String(r.kind || 'gift') as MarketItemKind),
      title: String(r.title || ''),
      description: String(r.description || ''),
      price: Number(r.price ?? 0),
      imageKey: typeof r.image_key === 'string' ? r.image_key : null,
      imageData: typeof r.image_data === 'string' ? r.image_data : null,
      rarity: (String(r.rarity || 'common') as MarketRarity),
      isActive: Boolean(r.is_active),
      sortOrder: Number(r.sort_order ?? 100),
      maxSupply: typeof r.max_supply === 'number' ? r.max_supply : null,
      mintedCount: Number(r.minted_count ?? 0),
      createdAt: typeof r.created_at === 'string' ? r.created_at : undefined
    }
  }

  private mapMarketOrder(r: Record<string, unknown>): MarketOrder {
    return {
      id: String(r.id),
      userId: String(r.user_id),
      buyerUsername: typeof r.buyer_username === 'string' ? r.buyer_username : undefined,
      buyerDisplayName: typeof r.buyer_display_name === 'string' ? r.buyer_display_name : undefined,
      itemId: typeof r.item_id === 'string' ? r.item_id : null,
      itemKind: String(r.item_kind || 'gift') as MarketItemKind,
      itemTitle: String(r.item_title || ''),
      pricePaid: Number(r.price_paid ?? 0),
      status: (String(r.status || 'pending') as 'pending' | 'fulfilled' | 'refunded'),
      details: String(r.details || ''),
      adminNote: String(r.admin_note || ''),
      recipientId: typeof r.recipient_id === 'string' ? r.recipient_id : null,
      recipientUsername: typeof r.recipient_username === 'string' ? r.recipient_username : null,
      createdAt: String(r.created_at || ''),
      updatedAt: String(r.updated_at || r.created_at || '')
    }
  }

  async claimListeningPoints(): Promise<PointsClaimResult> {
    const { client } = await this.requireAuth()
    const { data, error } = await client.rpc('claim_listening_points')
    if (error) throw new Error(error.message)
    const obj = (data ?? {}) as Record<string, unknown>
    const res: PointsClaimResult = {
      granted: Boolean(obj.granted),
      balance: Number(obj.balance ?? 0),
      earnedTotal: Number(obj.earned_total ?? 0),
      today: Number(obj.today ?? 0),
      dailyCap: Number(obj.daily_cap ?? 1800)
    }
    if (this.profile) {
      this.profile = { ...this.profile, pointsBalance: res.balance, pointsEarnedTotal: res.earnedTotal }
    }
    return res
  }

  async getMarketCatalog(): Promise<MarketItem[]> {
    const client = this.getPublicClient()
    const { data, error } = await client.rpc('get_market_catalog')
    if (error) throw new Error(error.message)
    if (!Array.isArray(data)) return []
    return data.map((r) => this.mapMarketItem(r as Record<string, unknown>))
  }

  async getPointsLeaderboard(limit = 50): Promise<LeaderboardEntry[]> {
    const client = this.getPublicClient()
    const { data, error } = await client.rpc('get_points_leaderboard', { lim: limit })
    if (error) throw new Error(error.message)
    if (!Array.isArray(data)) return []
    return data.map((r: Record<string, unknown>) => ({
      userId: String(r.user_id),
      username: String(r.username || ''),
      displayName: String(r.display_name || r.username || 'User'),
      avatarData: typeof r.avatar_data === 'string' ? r.avatar_data : undefined,
      profileAccent: typeof r.profile_accent === 'string' ? r.profile_accent : undefined,
      badges: normalizeBadges(r.badges as string[] | null),
      equippedGiftKey: typeof r.equipped_gift_key === 'string' ? r.equipped_gift_key : null,
      equippedGiftData: typeof r.equipped_gift_data === 'string' ? r.equipped_gift_data : null,
      equippedGiftTitle: typeof r.equipped_gift_title === 'string' ? r.equipped_gift_title : null,
      equippedGiftSerial: typeof r.equipped_gift_serial === 'number' ? r.equipped_gift_serial : null,
      pointsBalance: Number(r.points_balance ?? 0),
      pointsEarnedTotal: Number(r.points_earned_total ?? 0),
      giftsCount: Number(r.gifts_count ?? 0)
    }))
  }

  async getProfileGifts(userId: string): Promise<ProfileGift[]> {
    const client = this.getPublicClient()
    const { data, error } = await client.rpc('get_profile_gifts', { target_user_id: userId })
    if (error) throw new Error(error.message)
    if (!Array.isArray(data)) return []
    return data.map((r: Record<string, unknown>) => ({
      id: String(r.id),
      ownerId: String(r.owner_id),
      senderId: typeof r.sender_id === 'string' ? r.sender_id : null,
      senderUsername: typeof r.sender_username === 'string' ? r.sender_username : null,
      senderDisplayName: typeof r.sender_display_name === 'string' ? r.sender_display_name : null,
      senderAvatarData: typeof r.sender_avatar_data === 'string' ? r.sender_avatar_data : null,
      senderBadges: normalizeBadges(r.sender_badges as string[] | null),
      itemId: String(r.item_id),
      itemTitle: String(r.item_title || ''),
      imageKey: typeof r.image_key === 'string' ? r.image_key : null,
      imageData: typeof r.image_data === 'string' ? r.image_data : null,
      rarity: String(r.rarity || 'common') as MarketRarity,
      serialNumber: typeof r.serial_number === 'number' ? r.serial_number : 1,
      maxSupply: typeof r.max_supply === 'number' ? r.max_supply : null,
      mintedCount: Number(r.minted_count ?? 0),
      isEquipped: Boolean(r.is_equipped),
      note: String(r.note || ''),
      createdAt: String(r.created_at || '')
    }))
  }

  async equipProfileGift(giftId: string | null): Promise<{
    equipped: boolean
    id?: string
    imageKey?: string | null
    imageData?: string | null
    title?: string | null
    serialNumber?: number | null
  }> {
    const { client } = await this.requireAuth()
    const { data, error } = await client.rpc('equip_profile_gift', {
      target_gift_id: giftId ?? null
    })
    if (error) throw new Error(error.message)
    const obj = (data ?? {}) as Record<string, unknown>
    const equipped = Boolean(obj.equipped)
    if (this.profile) {
      this.profile = {
        ...this.profile,
        equippedGiftId: equipped ? String(obj.id || '') : null,
        equippedGiftKey: equipped && typeof obj.image_key === 'string' ? obj.image_key : null,
        equippedGiftData: equipped && typeof obj.image_data === 'string' ? obj.image_data : null,
        equippedGiftTitle: equipped && typeof obj.title === 'string' ? obj.title : null,
        equippedGiftSerial: equipped && typeof obj.serial_number === 'number' ? obj.serial_number : null
      }
      this.emit({ type: 'status-changed', status: await this.getStatus() })
    }
    return {
      equipped,
      id: typeof obj.id === 'string' ? obj.id : undefined,
      imageKey: typeof obj.image_key === 'string' ? obj.image_key : null,
      imageData: typeof obj.image_data === 'string' ? obj.image_data : null,
      title: typeof obj.title === 'string' ? obj.title : null,
      serialNumber: typeof obj.serial_number === 'number' ? obj.serial_number : null
    }
  }

  async purchaseMarketItem(req: {
    itemId: string
    recipientId?: string
    note?: string
  }): Promise<MarketPurchaseResult> {
    const { client } = await this.requireAuth()
    const { data, error } = await client.rpc('purchase_market_item', {
      target_item_id: req.itemId,
      recipient_user_id: req.recipientId ?? null,
      note_text: req.note ?? ''
    })
    if (error) throw new Error(error.message)
    const obj = (data ?? {}) as Record<string, unknown>
    const res: MarketPurchaseResult = {
      balance: Number(obj.balance ?? 0),
      orderId: String(obj.order_id || ''),
      status: String(obj.status || 'fulfilled') as 'pending' | 'fulfilled' | 'refunded',
      extraUsernameSlots: Number(obj.extra_username_slots ?? 0),
      badges: normalizeBadges(obj.badges as string[] | null),
      serialNumber: typeof obj.serial_number === 'number' ? obj.serial_number : null,
      maxSupply: typeof obj.max_supply === 'number' ? obj.max_supply : null
    }
    if (this.profile) {
      this.profile = {
        ...this.profile,
        pointsBalance: res.balance,
        extraUsernameSlots: res.extraUsernameSlots,
        badges: res.badges
      }
      this.emit({ type: 'status-changed', status: await this.getStatus() })
    }
    return res
  }

  async setMyExtraUsernames(extraUsernames: string[]): Promise<string[]> {
    const { client } = await this.requireAuth()
    const { data, error } = await client.rpc('set_my_extra_usernames', { new_extras: extraUsernames })
    if (error) throw new Error(error.message)
    const cleaned = normalizeExtraUsernames(data as string[] | null)
    if (this.profile) {
      this.profile = { ...this.profile, extraUsernames: cleaned }
      this.emit({ type: 'status-changed', status: await this.getStatus() })
    }
    return cleaned
  }

  async getFriendStreaks(): Promise<FriendStreak[]> {
    const { client } = await this.requireAuth()
    const { data, error } = await client.rpc('get_friend_streaks')
    if (error) throw new Error(error.message)
    return mapStreaks(data)
  }

  // Referrals and the "invite a friend" contest
  async getReferralState(): Promise<ReferralState> {
    const client = await this.requireAuth().then((r) => r.client).catch(() => this.getPublicClient())
    const { data, error } = await client.rpc('get_referral_state')
    if (error) throw new Error(error.message)
    return mapReferralState(data)
  }

  async setInviter(username: string): Promise<void> {
    const { client } = await this.requireAuth()
    const { error } = await client.rpc('set_inviter', { p_username: username })
    if (error) throw new Error(error.message)
  }

  async setContestTelegram(telegram: string): Promise<void> {
    const { client } = await this.requireAuth()
    const { error } = await client.rpc('set_contest_telegram', { p_telegram: telegram })
    if (error) throw new Error(error.message)
  }

  async getMyMarketOrders(): Promise<MarketOrder[]> {
    const { client } = await this.requireAuth()
    const { data, error } = await client.rpc('get_my_market_orders')
    if (error) throw new Error(error.message)
    if (!Array.isArray(data)) return []
    return data.map((r) => this.mapMarketOrder(r as Record<string, unknown>))
  }

  async adminUpsertMarketItem(req: {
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
  }): Promise<MarketItem> {
    const { client } = await this.requireAuth()
    const { data, error } = await client.rpc('admin_upsert_market_item', {
      item_id: req.id ?? null,
      item_slug: req.slug ?? null,
      item_kind: req.kind,
      item_title: req.title,
      item_description: req.description ?? '',
      item_price: Math.max(1, Math.round(req.price)),
      item_image_key: req.imageKey ?? null,
      item_image_data: req.imageData ?? null,
      item_rarity: req.rarity ?? 'common',
      item_is_active: req.isActive ?? true,
      item_sort_order: req.sortOrder ?? 100,
      item_max_supply: req.maxSupply && req.maxSupply > 0 ? Math.round(req.maxSupply) : null,
      clear_max_supply: Boolean(req.clearMaxSupply)
    })
    if (error) throw new Error(error.message)
    return this.mapMarketItem((data ?? {}) as Record<string, unknown>)
  }

  async adminDeleteMarketItem(itemId: string): Promise<void> {
    const { client } = await this.requireAuth()
    const { error } = await client.rpc('admin_delete_market_item', { target_item_id: itemId })
    if (error) throw new Error(error.message)
  }

  async adminListMarketOrders(statusFilter = 'all'): Promise<MarketOrder[]> {
    const { client } = await this.requireAuth()
    const { data, error } = await client.rpc('admin_list_market_orders', { status_filter: statusFilter })
    if (error) throw new Error(error.message)
    if (!Array.isArray(data)) return []
    return data.map((r) => this.mapMarketOrder(r as Record<string, unknown>))
  }

  async adminUpdateMarketOrder(req: {
    orderId: string
    status: 'pending' | 'fulfilled' | 'refunded'
    adminNote?: string
  }): Promise<void> {
    const { client } = await this.requireAuth()
    const { error } = await client.rpc('admin_update_market_order', {
      target_order_id: req.orderId,
      new_status: req.status,
      note: req.adminNote ?? ''
    })
    if (error) throw new Error(error.message)
  }

  async adminAdjustUserPoints(userId: string, delta: number): Promise<number> {
    const { client } = await this.requireAuth()
    const { data, error } = await client.rpc('admin_adjust_user_points', {
      target_user_id: userId,
      delta: Math.round(delta)
    })
    if (error) throw new Error(error.message)
    const bal = Number(data ?? 0)
    if (this.profile && userId === this.profile.id) {
      this.profile = { ...this.profile, pointsBalance: bal }
      this.emit({ type: 'status-changed', status: await this.getStatus() })
    }
    return bal
  }

  private getPublicClient(): SupabaseClient {
    if (this.client) return this.client
    return createClient(this.cfg.url || DEFAULT_SUPABASE_URL, this.cfg.anonKey || DEFAULT_SUPABASE_ANON_KEY, {
      auth: { persistSession: false, autoRefreshToken: false }
    })
  }

  async dispose(): Promise<void> {
    if (this.client && this.vault?.userId) {
      await Promise.all([
        this.updateActivity({ isPlaying: false, track: null }),
        this.client
          .from('playback_devices')
          .update({ is_playing: false, command: null })
          .eq('user_id', this.vault.userId)
          .eq('device_id', this.deviceId)
      ]).catch(() => undefined)
    }
    this.teardownRealtime()
  }
}
