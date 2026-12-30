import { mapReferralState, type ReferralState } from './referral'
import { mapStreaks, type FriendStreak } from './streak'
import AsyncStorage from '@react-native-async-storage/async-storage'
import { createClient, type RealtimeChannel, type SupabaseClient } from '@supabase/supabase-js'
import * as SecureStore from 'expo-secure-store'
import { Platform } from 'react-native'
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
} from '../types'
import type { FriendTaste } from './friendMix'
import { cleanSharedPlaylist, cleanSharedTracks, type SharedPlaylist } from './sharedPlaylist'
import {
  decryptDirectPayload,
  decryptPrivateKeyBackup,
  encryptDirectPayload,
  encryptPrivateKeyBackup,
  generateIdentityKeyPair,
  generateRecoveryCode,
  normalizeRecoveryCode,
  type JwkKey
} from './e2ee'

/** Public Supabase project URL & public anon key (NEVER service_role!) */
const SUPABASE_URL = 'https://api.soundhubapp.com'
const SUPABASE_ANON_KEY =
  'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJyb2xlIjoiYW5vbiIsImlzcyI6InN1cGFiYXNlIiwiaWF0IjoxNzk4MzE1ODQwLCJleHAiOjE5NTU5OTU4NDB9.0nTMcDathN7WOBVPTICINWVzUJ9E34ywrYuxushnCZ0'

const LEGACY_VAULT_KEY = 'soundhub_social_vault_v1'
const PRIV_KEY_STORAGE = 'soundhub_e2ee_priv_v1'
const SESSION_STORAGE = 'soundhub_social_session_v1'

interface SessionData {
  accessToken: string
  refreshToken: string
  expiresAt?: number
  userId: string
  email?: string
  publicKeyJwk?: JwkKey
}

interface VaultData extends SessionData {
  privateKeyJwk?: JwkKey
}

function translateAuthError(msg?: string): string {
  const m = (msg || '').toLowerCase()
  if (
    m.includes('abort') ||
    m.includes('timeout') ||
    m.includes('network request failed') ||
    m.includes('failed to fetch')
  ) {
    return 'Сервер не отвечает — проверь интернет или переключи VPN'
  }
  if (m.includes('invalid login credentials')) return 'Неверный email или пароль'
  if (m.includes('token has expired') || m.includes('otp')) return 'Неверный или просроченный код'
  if (m.includes('different from the old password')) return 'Новый пароль должен отличаться от старого'
  if (m.includes('user already registered')) {
    return 'Этот email уже зарегистрирован — перейди во вкладку «Вход»'
  }
  if (m.includes('email not confirmed')) return 'Email не подтверждён'
  if (m.includes('rate limit') || m.includes('too many requests')) {
    return 'Слишком много попыток — подожди минуту'
  }
  return msg || 'Ошибка авторизации'
}

const fetchWithTimeout: typeof fetch = (input, init) => {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), 15000)
  return fetch(input, { ...init, signal: controller.signal }).finally(() => clearTimeout(timer))
}

const VALID_BADGES = new Set<UserBadge>(['owner', 'vip', 'mod', 'boss', 'rich'])
const VALID_BANNER_PRESETS = new Set([
  'purple',
  'cyber',
  'sunset',
  'emerald',
  'sakura',
  'aurora',
  'midnight',
  'gold'
])

function normalizeBadges(raw?: any): UserBadge[] {
  if (!Array.isArray(raw)) return []
  return [
    ...new Set(
      raw
        .map((b) => String(b).toLowerCase())
        .filter((b): b is UserBadge => VALID_BADGES.has(b as UserBadge))
    )
  ]
}

function normalizeExtraUsernames(raw?: any): string[] {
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

function isValidImageData(data: string, maxLen: number): boolean {
  return (
    (data.startsWith('data:image/webp;base64,') || data.startsWith('data:image/jpeg;base64,')) &&
    data.length <= maxLen
  )
}

function mapSupportMessage(r: any): SupportMessage {
  return {
    id: r.id,
    userId: r.user_id,
    senderId: r.sender_id,
    isFromAdmin: Boolean(r.is_from_admin),
    body: r.body,
    createdAt: r.created_at
  }
}

function mapProfile(r: any): SocialProfile {
  const favs: FavoriteArtist[] = Array.isArray(r.favorite_artists)
    ? r.favorite_artists
        .filter((a: any) => a && typeof a.name === 'string' && a.name.trim().length > 0)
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
    equippedGiftId: typeof r.equipped_gift_id === 'string' ? r.equipped_gift_id : null,
    equippedGiftKey: typeof r.equipped_gift_key === 'string' ? r.equipped_gift_key : null,
    equippedGiftData: typeof r.equipped_gift_data === 'string' ? r.equipped_gift_data : null,
    equippedGiftTitle: typeof r.equipped_gift_title === 'string' ? r.equipped_gift_title : null,
    equippedGiftSerial: typeof r.equipped_gift_serial === 'number' ? r.equipped_gift_serial : null,
    pointsBalance: Number(r.points_balance ?? 0),
    pointsEarnedTotal: Number(r.points_earned_total ?? 0),
    extraUsernameSlots: Number(r.extra_username_slots ?? 0),
    chatBanUntil: r.chat_ban_until ?? null,
    chatBanReason: r.chat_ban_reason ?? '',
    profileBanUntil: r.profile_ban_until ?? null,
    profileBanReason: r.profile_ban_reason ?? '',
    publicKeyJwk: r.public_key_jwk ?? {},
    shareActivity: Boolean(r.share_activity),
    hideWall: Boolean(r.hide_wall),
    createdAt: r.created_at
  }
}

function mapActivity(r: any): ListeningActivity {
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

function mapDevice(r: any): PlaybackDevice {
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

async function loadDeviceId(): Promise<string> {
  const saved = await AsyncStorage.getItem('soundhub_device_id').catch(() => null)
  if (saved) return saved
  const id = globalThis.crypto.getRandomValues(new Uint8Array(16)).reduce((s, b) => s + b.toString(16).padStart(2, '0'), '')
  await AsyncStorage.setItem('soundhub_device_id', id).catch(() => undefined)
  return id
}

class MobileSocialService {
  private client: SupabaseClient
  private vault: VaultData | null = null
  private profile: SocialProfile | null = null
  private isAdminFlag = false
  private profileCache = new Map<string, any>()
  private channel: RealtimeChannel | null = null
  private listeners = new Set<(ev: SocialEvent) => void>()
  private initialized = false
  private keyUnlocking = false
  private lastActivityKey = ''
  private deviceId = ''

  constructor() {
    this.client = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
        detectSessionInUrl: false
      },
      global: {
        fetch: fetchWithTimeout
      }
    })
  }

  onEvent(cb: (ev: SocialEvent) => void): () => void {
    this.listeners.add(cb)
    return () => {
      this.listeners.delete(cb)
    }
  }

  private emit(ev: SocialEvent): void {
    this.listeners.forEach((cb) => {
      try {
        cb(ev)
      } catch {
        /* ignore */
      }
    })
  }

  private async saveVault(data: VaultData): Promise<void> {
    this.vault = data
    const session: SessionData = {
      accessToken: data.accessToken,
      refreshToken: data.refreshToken,
      expiresAt: data.expiresAt,
      userId: data.userId,
      email: data.email,
      publicKeyJwk: data.publicKeyJwk
    }
    await AsyncStorage.setItem(SESSION_STORAGE, JSON.stringify(session))
    if (data.privateKeyJwk) {
      await SecureStore.setItemAsync(PRIV_KEY_STORAGE, JSON.stringify(data.privateKeyJwk))
    } else {
      await SecureStore.deleteItemAsync(PRIV_KEY_STORAGE).catch(() => undefined)
    }
  }

  private async loadStoredVault(): Promise<VaultData | null> {
    // 1. Try new split storage first
    try {
      const rawSession = await AsyncStorage.getItem(SESSION_STORAGE)
      if (rawSession) {
        const session = JSON.parse(rawSession) as SessionData
        if (session?.accessToken && session.refreshToken) {
          let privateKeyJwk: JwkKey | undefined
          const rawPriv = await SecureStore.getItemAsync(PRIV_KEY_STORAGE).catch(() => null)
          if (rawPriv) {
            try {
              privateKeyJwk = JSON.parse(rawPriv) as JwkKey
            } catch {
              privateKeyJwk = undefined
            }
          }
          return { ...session, privateKeyJwk }
        }
      }
    } catch {
      /* fall through to legacy migration */
    }

    // 2. Migrate legacy combined SecureStore key
    try {
      const rawLegacy = await SecureStore.getItemAsync(LEGACY_VAULT_KEY).catch(() => null)
      if (rawLegacy) {
        const parsed = JSON.parse(rawLegacy) as VaultData
        if (parsed?.accessToken && parsed.refreshToken) {
          await this.saveVault(parsed)
          await SecureStore.deleteItemAsync(LEGACY_VAULT_KEY).catch(() => undefined)
          return parsed
        }
      }
    } catch {
      /* ignore */
    }
    return null
  }

  private async clearVault(): Promise<void> {
    this.vault = null
    this.profile = null
    this.isAdminFlag = false
    await Promise.all([
      AsyncStorage.removeItem(SESSION_STORAGE).catch(() => undefined),
      SecureStore.deleteItemAsync(PRIV_KEY_STORAGE).catch(() => undefined),
      SecureStore.deleteItemAsync(LEGACY_VAULT_KEY).catch(() => undefined)
    ])
  }

  private async ensureFreshSession(): Promise<void> {
    if (!this.vault?.refreshToken) return
    if (this.vault.expiresAt && this.vault.expiresAt * 1000 - Date.now() > 5 * 60 * 1000) return
    try {
      const { data, error } = await this.client.auth.refreshSession({
        refresh_token: this.vault.refreshToken
      })
      if (!error && data.session) {
        await this.saveVault({
          ...this.vault,
          accessToken: data.session.access_token,
          refreshToken: data.session.refresh_token,
          expiresAt: data.session.expires_at
        })
        this.client.realtime.setAuth(data.session.access_token)
      }
    } catch {
      /* keep current session */
    }
  }

  private snapshotStatus(): SocialStatus {
    return {
      configured: true,
      enabled: true,
      signedIn: Boolean(this.vault && this.profile),
      isAdmin: Boolean(this.vault && this.profile && this.isAdminFlag),
      email: this.vault?.email,
      profile: this.profile ?? undefined,
      keyUnlocked: Boolean(this.vault?.privateKeyJwk),
      keyUnlocking: this.keyUnlocking
    }
  }

  async init(): Promise<SocialStatus> {
    if (this.initialized) return this.snapshotStatus()
    this.initialized = true
    try {
      this.deviceId = await loadDeviceId()
      const parsed = await this.loadStoredVault()
      if (!parsed?.accessToken || !parsed.refreshToken) return this.snapshotStatus()
      let { data, error } = await this.client.auth.setSession({
        access_token: parsed.accessToken,
        refresh_token: parsed.refreshToken
      })
      // Only a clear "no" from the server ends the session. No network, a timeout or a server error do not.
      const refused = (e: { status?: number } | null): boolean => Boolean(e?.status && e.status >= 400 && e.status < 500 && e.status !== 429)
      // A token issued by the old server is not valid here, but its refresh token was moved over.
      if (refused(error)) {
        ;({ data, error } = await this.client.auth.refreshSession({ refresh_token: parsed.refreshToken }))
      }
      if (error && !refused(error)) {
        this.initialized = false // the session and the key stay stored: the next call tries again
        return this.snapshotStatus()
      }
      if (error || !data.session || !data.user) {
        await this.clearVault()
        return this.snapshotStatus()
      }
      await this.saveVault({
        ...parsed,
        accessToken: data.session.access_token,
        refreshToken: data.session.refresh_token,
        expiresAt: data.session.expires_at,
        userId: data.user.id,
        email: data.user.email ?? parsed.email
      })
      await this.loadMyProfile()
      if (this.profile) this.setupRealtime()
    } catch {
      // offline: signed out for now, the stored session is tried again on the next call
      this.vault = null
      this.profile = null
      this.initialized = false
    }
    const status = this.snapshotStatus()
    this.emit({ type: 'status-changed', status })
    return status
  }

  private async loadMyProfile(): Promise<SocialProfile | null> {
    if (!this.vault?.userId) return null
    const [profRes, adminRes] = await Promise.all([
      this.client.from('profiles').select('*').eq('id', this.vault.userId).maybeSingle(),
      this.client.from('app_admins').select('role').eq('user_id', this.vault.userId).maybeSingle()
    ])
    // a request that failed is not "no profile"
    if (profRes.error) throw new Error(profRes.error.message)
    this.isAdminFlag = Boolean(adminRes.data)
    if (profRes.data) {
      this.profileCache.set(profRes.data.id, profRes.data)
      this.profile = mapProfile(profRes.data)
      return this.profile
    }
    return null
  }

  private async buildUniqueUsername(email: string): Promise<string> {
    let base = email.split('@')[0].toLowerCase().replace(/[^a-z0-9_]/g, '').slice(0, 18)
    if (base.length < 3) base = `${base}user`.slice(0, 8)
    const { data: avail } = await this.client.rpc('is_username_available', { uname: base })
    if (avail !== false) return base
    for (let i = 0; i < 6; i++) {
      const suffix = Math.floor(1000 + Math.random() * 9000)
      const cand = `${base.slice(0, 19)}_${suffix}`
      const { data: ok } = await this.client.rpc('is_username_available', { uname: cand })
      if (ok !== false) return cand
    }
    return `user_${Date.now().toString(36).slice(-8)}`
  }

  private async fetchProfiles(ids: string[]): Promise<Map<string, any>> {
    const out = new Map<string, any>()
    const missing: string[] = []
    for (const id of new Set(ids.filter(Boolean))) {
      const hit = this.profileCache.get(id)
      if (hit) out.set(id, hit)
      else missing.push(id)
    }
    if (missing.length > 0) {
      const { data } = await this.client.from('profiles').select('*').in('id', missing)
      for (const row of data ?? []) {
        this.profileCache.set(row.id, row)
        out.set(row.id, row)
      }
    }
    return out
  }

  // Traffic guards: skip downloads/uploads when nothing changed since the last sync.
  private libSeenAt = ''
  private libPushedKey = ''
  private likesSeenKey = ''

  private teardownRealtime(): void {
    if (this.channel) void this.client.removeChannel(this.channel)
    this.channel = null
    this.libSeenAt = ''
    this.libPushedKey = ''
    this.likesSeenKey = ''
  }

  private setupRealtime(): void {
    this.teardownRealtime()
    if (!this.vault?.userId) return
    const myId = this.vault.userId
    this.client.realtime.setAuth(this.vault.accessToken)

    const ch = this.client
      .channel(`social-mobile:${myId}`)
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'messages', filter: `recipient_id=eq.${myId}` },
        async (payload) => {
          const msg = await this.decryptRow(payload.new)
          this.emit({ type: 'message', message: msg })
        }
      )
      .on('postgres_changes', { event: 'DELETE', schema: 'public', table: 'messages' }, (payload) => {
        const old = payload.old as any
        if (!old?.id) return
        const peerId = old.sender_id === myId ? old.recipient_id : old.sender_id
        this.emit({ type: 'message-deleted', messageId: old.id, peerId: peerId ?? '' })
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'message_reactions' }, (payload) => {
        const row = payload.new as { message_id?: string; user_id?: string; emoji?: string } | undefined
        // my own change is already on the screen
        if (!row?.message_id || !row.user_id || row.user_id === myId) return
        this.emit({ type: 'reaction', messageId: row.message_id, userId: row.user_id, emoji: row.emoji ?? '' })
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'listening_activity' }, (payload) => {
        const row = payload.new as any
        if (!row?.user_id || row.user_id === myId) return
        this.emit({ type: 'activity', activity: mapActivity(row) })
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'friendships' }, () => {
        this.emit({ type: 'friends-changed' })
      })
      .on(
        'postgres_changes',
        this.isAdminFlag
          ? { event: 'INSERT', schema: 'public', table: 'support_messages' }
          : { event: 'INSERT', schema: 'public', table: 'support_messages', filter: `user_id=eq.${myId}` },
        (payload) => {
          const row = payload.new as any
          if (!row?.id) return
          this.emit({ type: 'support-message', message: mapSupportMessage(row) })
        }
      )
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'user_liked_tracks', filter: `user_id=eq.${myId}` },
        (payload) => {
          const row = payload.new as any
          if (!row?.track_data?.id) return
          this.emit({ type: 'like-added', track: row.track_data as SharedTrackPayload })
        }
      )
      .on(
        'postgres_changes',
        { event: 'UPDATE', schema: 'public', table: 'user_liked_tracks', filter: `user_id=eq.${myId}` },
        (payload) => {
          const row = payload.new as any
          if (!row?.track_data?.id) return
          this.emit({ type: 'like-added', track: row.track_data as SharedTrackPayload })
        }
      )
      .on(
        'postgres_changes',
        { event: 'DELETE', schema: 'public', table: 'user_liked_tracks' },
        (payload) => {
          const old = payload.old as any
          if (!old?.track_id || (old.user_id && old.user_id !== myId)) return
          this.emit({ type: 'like-removed', trackId: String(old.track_id) })
        }
      )
      // Only tables from the supabase_realtime publication may be listed here:
      // a single missing one (e.g. user_library_sync) makes the server reject the whole subscription.
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'playback_devices', filter: `user_id=eq.${myId}` },
        (payload) => {
          const row = payload.new as any
          if (!row?.device_id) return
          this.emit({ type: 'device', device: mapDevice(row), self: row.device_id === this.deviceId })
        }
      )

    ch.subscribe()
    this.channel = ch
  }

  private async decryptRow(row: any): Promise<ChatMessage> {
    const myId = this.vault?.userId
    const myPriv = this.vault?.privateKeyJwk
    if (!myPriv) {
      return {
        id: row.id,
        senderId: row.sender_id,
        recipientId: row.recipient_id,
        createdAt: row.created_at,
        decrypted: false
      }
    }
    const peerId = row.sender_id === myId ? row.recipient_id : row.sender_id
    let peerPub: JwkKey | undefined = row.sender_id === myId ? undefined : row.sender_pub_jwk
    if (!peerPub?.x) {
      const profs = await this.fetchProfiles([peerId])
      peerPub = profs.get(peerId)?.public_key_jwk
    }
    if (!peerPub) {
      return {
        id: row.id,
        senderId: row.sender_id,
        recipientId: row.recipient_id,
        createdAt: row.created_at,
        decrypted: false
      }
    }
    const dec = await decryptDirectPayload(myPriv, peerPub, row.ciphertext, row.iv)
    return {
      id: row.id,
      senderId: row.sender_id,
      recipientId: row.recipient_id,
      text: dec?.text,
      track: dec?.track,
      replyTo: dec?.replyTo,
      createdAt: row.created_at,
      decrypted: Boolean(dec)
    }
  }

  private async uploadKeyBackupAsync(
    userId: string,
    privateKeyJwk: JwkKey,
    password: string,
    recoveryCode: string
  ): Promise<void> {
    await new Promise((r) => setTimeout(r, 150))
    try {
      const pwBk = await encryptPrivateKeyBackup(privateKeyJwk, password)
      const recBk = await encryptPrivateKeyBackup(privateKeyJwk, normalizeRecoveryCode(recoveryCode))
      await this.ensureFreshSession()
      await this.client.from('user_key_backups').upsert({
        user_id: userId,
        encrypted_jwk: pwBk.encryptedJwk,
        iv: pwBk.iv,
        salt: pwBk.salt,
        iterations: pwBk.iterations,
        recovery_encrypted_jwk: recBk.encryptedJwk,
        recovery_iv: recBk.iv,
        recovery_salt: recBk.salt
      })
    } catch {
      /* backup retry happens on next signIn if needed */
    }
  }

  private async unlockBackupInBackground(
    userId: string,
    password: string,
    profile: SocialProfile,
    /** The backup row, or null when the server answered that there is none. */
    bk: any
  ): Promise<void> {
    await new Promise((r) => setTimeout(r, 120))
    try {
      if (bk) {
        const restored = await decryptPrivateKeyBackup(
          {
            encryptedJwk: bk.encrypted_jwk,
            iv: bk.iv,
            salt: bk.salt,
            iterations: bk.iterations
          },
          password
        )
        // after a password reset the password copy no longer opens: keep the password until the recovery code is entered
        if (!restored) this.rewrapPassword = password
        if (restored && this.vault?.userId === userId) {
          this.keyUnlocking = false
          await this.saveVault({ ...this.vault, privateKeyJwk: restored })
          this.emit({ type: 'status-changed', status: this.snapshotStatus() })
          return
        }
      } else if (this.vault?.userId === userId) {
        const keys = await generateIdentityKeyPair()
        const recCode = generateRecoveryCode()
        const { error } = await this.client
          .from('profiles')
          .update({ public_key_jwk: keys.publicKeyJwk })
          .eq('id', userId)
        if (error) throw new Error(error.message) // nobody knows the new key: stay locked, the next sign-in tries again
        this.profile = {
          ...profile,
          publicKeyJwk: keys.publicKeyJwk as unknown as Record<string, unknown>
        }
        this.keyUnlocking = false
        await this.saveVault({
          ...this.vault,
          privateKeyJwk: keys.privateKeyJwk,
          publicKeyJwk: keys.publicKeyJwk
        })
        this.emit({ type: 'status-changed', status: this.snapshotStatus() })
        void this.uploadKeyBackupAsync(userId, keys.privateKeyJwk, password, recCode)
        return
      }
    } catch {
      /* fall through to clearing unlocking spinner */
    }
    this.keyUnlocking = false
    this.emit({ type: 'status-changed', status: this.snapshotStatus() })
  }

  async signUp(req: {
    email: string
    password: string
    username: string
    displayName: string
  }): Promise<{ status: SocialStatus; recoveryCode: string }> {
    const email = req.email.trim().toLowerCase()
    const username = req.username.trim().toLowerCase().replace(/^@/, '')
    const displayName = req.displayName.trim() || username
    if (!email) throw new Error('Введи email')
    if (!/^[a-z0-9_]{3,24}$/.test(username)) {
      throw new Error('Username: 3–24 символов (a-z, 0-9, _)')
    }
    if (req.password.length < 8) throw new Error('Пароль минимум 8 символов')

    const { data: available, error: availErr } = await this.client.rpc('is_username_available', { uname: username })
    if (!availErr && available === false) throw new Error('Этот @username уже занят')

    const { data, error } = await this.client.auth.signUp({ email, password: req.password })
    if (error || !data.session || !data.user) {
      throw new Error(translateAuthError(error?.message || 'Ошибка регистрации'))
    }

    const keys = await generateIdentityKeyPair()
    const recoveryCode = generateRecoveryCode()

    const { data: profData, error: profErr } = await this.client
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
    if (profErr || !profData) throw new Error(profErr?.message || 'Не удалось создать профиль')

    this.keyUnlocking = false
    this.profileCache.set(profData.id, profData)
    this.profile = mapProfile(profData)
    await this.saveVault({
      accessToken: data.session.access_token,
      refreshToken: data.session.refresh_token,
      expiresAt: data.session.expires_at,
      userId: data.user.id,
      email,
      privateKeyJwk: keys.privateKeyJwk,
      publicKeyJwk: keys.publicKeyJwk
    })
    this.setupRealtime()
    const status = this.snapshotStatus()
    this.emit({ type: 'status-changed', status })

    // Derive PBKDF2 backups strictly in background so signup returns in < 1s
    void this.uploadKeyBackupAsync(data.user.id, keys.privateKeyJwk, req.password, recoveryCode)
    return { status, recoveryCode }
  }

  private rewrapPassword: string | null = null

  /** Step 1 of "forgot password": mails a 6-digit code. Says so plainly when no account uses the address. */
  async requestPasswordReset(emailRaw: string): Promise<void> {
    const email = emailRaw.trim().toLowerCase()
    if (!/^\S+@\S+\.\S+$/.test(email)) throw new Error('Введи почту')
    const { data: exists, error: checkErr } = await this.client.rpc('email_registered', { p_email: email })
    if (checkErr) throw new Error(translateAuthError('timeout'))
    if (!exists) throw new Error('Аккаунта с такой почтой нет')
    const { error } = await this.client.auth.resetPasswordForEmail(email)
    if (error) throw new Error(translateAuthError(error.message))
  }

  /** Step 2: the code from the mail plus the new password. Signs every device out afterwards. */
  async confirmPasswordReset(email: string, code: string, password: string): Promise<void> {
    if (password.length < 8) throw new Error('Пароль должен быть не короче 8 символов')
    const { error } = await this.client.auth.verifyOtp({
      email: email.trim().toLowerCase(),
      token: code.replace(/\D/g, ''),
      type: 'recovery'
    })
    if (error) throw new Error(translateAuthError(error.message))
    const { error: updErr } = await this.client.auth.updateUser({ password })
    await this.client.auth.signOut().catch(() => undefined)
    if (updErr) throw new Error(translateAuthError(updErr.message))
  }

  async signIn(email: string, password: string): Promise<SocialStatus> {
    const cleanEmail = email.trim().toLowerCase()
    if (!cleanEmail || !password) {
      throw new Error('Введи email и пароль')
    }
    const { data, error } = await this.client.auth.signInWithPassword({
      email: cleanEmail,
      password
    })
    if (error || !data.session || !data.user) {
      throw new Error(translateAuthError(error?.message || 'Неверный email или пароль'))
    }

    // Check if we already have a matching private key stored locally (0ms PBKDF2!)
    let localPriv: JwkKey | undefined
    try {
      const rawPriv = await SecureStore.getItemAsync(PRIV_KEY_STORAGE).catch(() => null)
      if (rawPriv) localPriv = JSON.parse(rawPriv) as JwkKey
    } catch {
      localPriv = undefined
    }

    this.vault = {
      accessToken: data.session.access_token,
      refreshToken: data.session.refresh_token,
      expiresAt: data.session.expires_at,
      userId: data.user.id,
      email: data.user.email ?? cleanEmail,
      privateKeyJwk: undefined
    }
    try {
      this.profile = await this.loadMyProfile()
    } catch (e) {
      this.vault = null
      throw new Error(translateAuthError((e as Error).message))
    }
    const loadedProfile = this.profile

    // Auto-heal orphaned accounts (registered in auth.users without profile)
    if (!loadedProfile) {
      const keys = await generateIdentityKeyPair()
      const recCode = generateRecoveryCode()
      const username = await this.buildUniqueUsername(cleanEmail)
      const { data: createdProf, error: healErr } = await this.client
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
        throw new Error(healErr?.message || 'Не удалось восстановить профиль аккаунта')
      }
      this.keyUnlocking = false
      this.profileCache.set(createdProf.id, createdProf)
      this.profile = mapProfile(createdProf)
      this.vault.privateKeyJwk = keys.privateKeyJwk
      this.vault.publicKeyJwk = keys.publicKeyJwk
      await this.saveVault(this.vault)
      this.setupRealtime()
      const status = this.snapshotStatus()
      this.emit({ type: 'status-changed', status })
      void this.uploadKeyBackupAsync(data.user.id, keys.privateKeyJwk, password, recCode)
      return status
    }

    const pub = loadedProfile.publicKeyJwk as unknown as JwkKey | undefined
    const localMatches = Boolean(localPriv?.d && pub?.x && localPriv.x === pub.x && localPriv.y === pub.y)

    this.vault.publicKeyJwk = pub
    if (localMatches) {
      this.vault.privateKeyJwk = localPriv
      this.keyUnlocking = false
      await this.saveVault(this.vault)
      this.setupRealtime()
      const status = this.snapshotStatus()
      this.emit({ type: 'status-changed', status })
      return status
    }

    // Read before entering: a request that failed must not be taken for "no backup", or new keys replace the real ones.
    const { data: bk, error: bkErr } = await this.client
      .from('user_key_backups')
      .select('*')
      .eq('user_id', data.user.id)
      .maybeSingle()
    if (bkErr) {
      this.vault = null
      this.profile = null
      throw new Error(translateAuthError(bkErr.message))
    }

    // Enter the app immediately; unlock/decrypt E2EE backup asynchronously
    this.keyUnlocking = true
    await this.saveVault(this.vault)
    this.setupRealtime()
    const status = this.snapshotStatus()
    this.emit({ type: 'status-changed', status })
    void this.unlockBackupInBackground(data.user.id, password, loadedProfile, bk)
    return status
  }

  /** Account settings ask for the current password again: an unlocked device alone must not be enough. */
  private async checkPassword(password: string): Promise<void> {
    const email = this.vault?.email
    if (!email) throw new Error('Сначала войди в аккаунт')
    // A separate client: signing in on the main one would replace the live session
    const probe = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
      auth: { persistSession: false, autoRefreshToken: false }
    })
    const { error } = await probe.auth.signInWithPassword({ email, password })
    if (error) throw new Error(/invalid/i.test(error.message) ? 'Текущий пароль не подходит' : translateAuthError(error.message))
    await probe.auth.signOut({ scope: 'local' }).catch(() => undefined)
  }

  /** New password. The chat key copy on the server is locked with the password, so it is locked again with the new one. */
  async changePassword(current: string, next: string): Promise<void> {
    await this.ensureFreshSession()
    const client = this.client
    const userId = this.vault?.userId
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
    await this.ensureFreshSession()
    const client = this.client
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
    await this.ensureFreshSession()
    const client = this.client
    const email = emailRaw.trim().toLowerCase()
    const { data, error } = await client.auth.verifyOtp({ email, token: code.replace(/\D/g, ''), type: 'email_change' })
    if (error) throw new Error(/expired|invalid/i.test(error.message) ? 'Код не подошёл или устарел' : translateAuthError(error.message))
    // The server answers with a fresh session; keep it, the old tokens may stop working
    const tokens = data.session
      ? { accessToken: data.session.access_token, refreshToken: data.session.refresh_token, expiresAt: data.session.expires_at }
      : {}
    if (this.vault) await this.saveVault({ ...this.vault, ...tokens, email })
    this.emit({ type: 'status-changed', status: this.snapshotStatus() })
    return email
  }

  /** The old recovery code is not kept anywhere, so "show it again" means making a new one. The old one stops working. */
  async newRecoveryCode(password: string): Promise<string> {
    await this.ensureFreshSession()
    const client = this.client
    const userId = this.vault?.userId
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
    if (!this.vault?.userId) throw new Error('Сначала войди в аккаунт')
    await this.ensureFreshSession()
    const { data: bk, error } = await this.client
      .from('user_key_backups')
      .select('*')
      .eq('user_id', this.vault.userId)
      .maybeSingle()
    if (error || !bk?.recovery_encrypted_jwk) throw new Error('Бэкап ключа не найден')
    const restored = await decryptPrivateKeyBackup(
      {
        encryptedJwk: bk.recovery_encrypted_jwk,
        iv: bk.recovery_iv,
        salt: bk.recovery_salt,
        iterations: bk.iterations
      },
      normalizeRecoveryCode(code)
    )
    if (!restored) throw new Error('Неверный код восстановления')
    if (this.rewrapPassword) {
      // both copies share one `iterations` column, so rewrite both together
      const pw = await encryptPrivateKeyBackup(restored, this.rewrapPassword)
      const rec = await encryptPrivateKeyBackup(restored, normalizeRecoveryCode(code))
      const { error: rwErr } = await this.client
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
        .eq('user_id', this.vault.userId)
      if (!rwErr) this.rewrapPassword = null
    }
    await this.saveVault({ ...this.vault, privateKeyJwk: restored })
    const status = this.snapshotStatus()
    this.emit({ type: 'status-changed', status })
    return status
  }

  async signOut(): Promise<SocialStatus> {
    await this.updateActivity(false, null).catch(() => undefined)
    await this.client.auth.signOut().catch(() => undefined)
    this.teardownRealtime()
    await this.clearVault()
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
    if (!this.vault?.userId) throw new Error('Not signed in')
    await this.ensureFreshSession()
    const update: Record<string, unknown> = {}
    if (patch.displayName !== undefined) update.display_name = patch.displayName.trim().slice(0, 40)
    if (patch.bio !== undefined) update.bio = patch.bio.trim().slice(0, 160)
    if (patch.statusText !== undefined) update.status_text = patch.statusText.trim().slice(0, 80)
    if (patch.bannerPreset !== undefined && VALID_BANNER_PRESETS.has(patch.bannerPreset)) {
      update.banner_preset = patch.bannerPreset
    }
    if (patch.avatarData === null) {
      update.avatar_data = null
    } else if (typeof patch.avatarData === 'string') {
      if (!isValidImageData(patch.avatarData, 120_000)) {
        throw new Error('Аватарка слишком большая (до 120 КБ)')
      }
      update.avatar_data = patch.avatarData
    }
    if (patch.bannerData === null) {
      update.banner_data = null
    } else if (typeof patch.bannerData === 'string') {
      if (!isValidImageData(patch.bannerData, 220_000)) {
        throw new Error('Баннер слишком большой (до 220 КБ)')
      }
      update.banner_data = patch.bannerData
    }
    if (patch.profileAccent === null) {
      update.profile_accent = null
    } else if (typeof patch.profileAccent === 'string' && /^#[0-9a-fA-F]{6}$/.test(patch.profileAccent)) {
      update.profile_accent = patch.profileAccent
    }
    if (Array.isArray(patch.favoriteArtists)) {
      update.favorite_artists = patch.favoriteArtists
        .filter((a) => a && typeof a.name === 'string' && a.name.trim().length > 0)
        .slice(0, 8)
        .map((a) => ({
          name: a.name.trim().slice(0, 80),
          cover: a.cover?.startsWith('https://') ? a.cover.slice(0, 500) : undefined,
          id: typeof a.id === 'string' ? a.id.slice(0, 80) : undefined
        }))
    }
    if (patch.hideWall !== undefined) update.hide_wall = patch.hideWall
    if (patch.shareActivity !== undefined) update.share_activity = patch.shareActivity
    const { data, error } = await this.client
      .from('profiles')
      .update(update)
      .eq('id', this.vault.userId)
      .select('*')
      .single()
    if (error || !data) throw new Error(error?.message || 'Could not update profile')
    this.profileCache.set(data.id, data)
    this.profile = mapProfile(data)
    this.emit({ type: 'status-changed', status: this.snapshotStatus() })
    return this.profile
  }

  async getUserProfile(targetUserId: string): Promise<ProfilePageData> {
    if (!this.vault?.userId) throw new Error('Сначала войди в аккаунт')
    await this.ensureFreshSession()
    const [profRes, actRes, comRes] = await Promise.all([
      this.client.from('profiles').select('*').eq('id', targetUserId).maybeSingle(),
      this.client.from('listening_activity').select('*').eq('user_id', targetUserId).maybeSingle(),
      this.client
        .from('profile_comments')
        .select('*')
        .eq('profile_id', targetUserId)
        .order('created_at', { ascending: false })
        .limit(50)
    ])
    if (profRes.error) throw new Error(profRes.error.message)
    if (!profRes.data) throw new Error('Профиль не найден')
    this.profileCache.set(profRes.data.id, profRes.data)
    const profile = mapProfile(profRes.data)
    if (this.vault.userId === profRes.data.id) this.profile = profile
    const activity = actRes.data ? mapActivity(actRes.data) : undefined
    const rawComments: any[] = comRes.data ?? []
    const authorMap = await this.fetchProfiles(rawComments.map((c) => c.author_id))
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
    if (!this.vault?.userId) throw new Error('Сначала войди в аккаунт')
    const text = body.trim()
    if (!text) throw new Error('Введи текст комментария')
    await this.ensureFreshSession()
    const { data, error } = await this.client
      .from('profile_comments')
      .insert({ profile_id: profileId, author_id: this.vault.userId, body: text })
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
    return {
      id: data.id,
      profileId: data.profile_id,
      authorId: data.author_id,
      body: data.body,
      createdAt: data.created_at,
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
    if (!this.vault?.userId) return
    await this.ensureFreshSession()
    const { error } = await this.client.from('profile_comments').delete().eq('id', commentId)
    if (error) throw new Error(error.message)
  }

  async searchUsers(query: string): Promise<SocialProfile[]> {
    if (!this.vault?.userId) return []
    await this.ensureFreshSession()
    const clean = query.trim().toLowerCase().replace(/^@/, '').replace(/[^a-z0-9_]/g, '')
    if (clean.length < 2) return []
    const rpcRes = await this.client.rpc('search_profiles_by_username', { q: clean })
    if (!rpcRes.error && Array.isArray(rpcRes.data)) {
      return rpcRes.data.map((r: any) => {
        this.profileCache.set(r.id, r)
        return mapProfile(r)
      })
    }
    const { data } = await this.client
      .from('profiles')
      .select('*')
      .ilike('username', `%${clean}%`)
      .neq('id', this.vault.userId)
      .limit(15)
    return (data ?? []).map((r: any) => {
      this.profileCache.set(r.id, r)
      return mapProfile(r)
    })
  }

  async getFriends(): Promise<FriendsOverview> {
    const userId = this.vault?.userId
    if (!userId) return { friends: [], incoming: [], outgoing: [], blocked: [] }
    await this.ensureFreshSession()
    const [fsRes, blkRes] = await Promise.all([
      this.client.from('friendships').select('*').or(`requester_id.eq.${userId},addressee_id.eq.${userId}`),
      this.client.from('blocks').select('blocked_id').eq('blocker_id', userId)
    ])
    const rows: any[] = fsRes.data ?? []
    const blockedIds: string[] = (blkRes.data ?? []).map((b: any) => b.blocked_id)
    const otherIds = [...rows.map((f) => (f.requester_id === userId ? f.addressee_id : f.requester_id)), ...blockedIds]
    const profMap = await this.fetchProfiles(otherIds)
    const acceptedIds = rows
      .filter((f) => f.status === 'accepted')
      .map((f) => (f.requester_id === userId ? f.addressee_id : f.requester_id))
    const actMap = new Map<string, ListeningActivity>()
    if (acceptedIds.length > 0) {
      const { data: acts } = await this.client.from('listening_activity').select('*').in('user_id', acceptedIds)
      for (const a of acts ?? []) actMap.set(a.user_id, mapActivity(a))
    }

    const friends: FriendEntry[] = []
    const incoming: FriendRequestEntry[] = []
    const outgoing: FriendRequestEntry[] = []
    for (const f of rows) {
      const otherId = f.requester_id === userId ? f.addressee_id : f.requester_id
      const pr = profMap.get(otherId)
      if (!pr) continue
      if (f.status === 'accepted') {
        friends.push({ friendshipId: f.id, profile: mapProfile(pr), activity: actMap.get(otherId), since: f.updated_at })
      } else if (f.addressee_id === userId) {
        incoming.push({ friendshipId: f.id, profile: mapProfile(pr), createdAt: f.created_at })
      } else {
        outgoing.push({ friendshipId: f.id, profile: mapProfile(pr), createdAt: f.created_at })
      }
    }
    const blocked = blockedIds.map((id) => profMap.get(id)).filter(Boolean).map(mapProfile)
    return { friends, incoming, outgoing, blocked }
  }

  async sendFriendRequest(targetUserId: string): Promise<void> {
    if (!this.vault?.userId) throw new Error('Not signed in')
    await this.ensureFreshSession()
    const { error } = await this.client
      .from('friendships')
      .insert({ requester_id: this.vault.userId, addressee_id: targetUserId, status: 'pending' })
    if (error) throw new Error(error.message)
    this.emit({ type: 'friends-changed' })
  }

  async acceptFriendRequest(friendshipId: string): Promise<void> {
    if (!this.vault?.userId) return
    await this.ensureFreshSession()
    await this.client
      .from('friendships')
      .update({ status: 'accepted' })
      .eq('id', friendshipId)
      .eq('addressee_id', this.vault.userId)
    this.emit({ type: 'friends-changed' })
  }

  async removeFriendship(friendshipId: string): Promise<void> {
    await this.ensureFreshSession()
    await this.client.from('friendships').delete().eq('id', friendshipId)
    this.emit({ type: 'friends-changed' })
  }

  async blockUser(targetUserId: string): Promise<void> {
    const userId = this.vault?.userId
    if (!userId) return
    await this.ensureFreshSession()
    await this.client.from('blocks').upsert({ blocker_id: userId, blocked_id: targetUserId })
    await this.client
      .from('friendships')
      .delete()
      .or(`and(requester_id.eq.${userId},addressee_id.eq.${targetUserId}),and(requester_id.eq.${targetUserId},addressee_id.eq.${userId})`)
    this.emit({ type: 'friends-changed' })
  }

  async unblockUser(targetUserId: string): Promise<void> {
    if (!this.vault?.userId) return
    await this.ensureFreshSession()
    await this.client.from('blocks').delete().eq('blocker_id', this.vault.userId).eq('blocked_id', targetUserId)
    this.emit({ type: 'friends-changed' })
  }

  async updateActivity(isPlaying: boolean, track: SharedTrackPayload | null): Promise<void> {
    if (!this.vault?.userId || !this.profile) return
    const active = this.profile.shareActivity && isPlaying && track ? track : null
    const key = active ? `1:${active.id}` : '0'
    if (key === this.lastActivityKey) return
    this.lastActivityKey = key
    await this.ensureFreshSession()
    await this.client.from('listening_activity').upsert({
      user_id: this.vault.userId,
      is_playing: Boolean(active),
      track_id: active?.id ?? null,
      track_source: active?.source ?? null,
      track_title: active?.title.slice(0, 160) ?? null,
      track_artist: active?.artist.slice(0, 160) ?? null,
      track_cover: active?.cover?.startsWith('https://') ? active.cover.slice(0, 500) : null,
      track_source_url: active?.sourceUrl?.startsWith('https://') ? active.sourceUrl.slice(0, 500) : null,
      track_duration: active ? Math.round(active.duration || 0) : 0
    })
  }

  async publishPlayback(state: {
    isPlaying: boolean
    positionSec: number
    tracks: SharedTrackPayload[]
  }): Promise<void> {
    if (!this.vault?.userId || !this.profile || !this.deviceId) return
    await this.ensureFreshSession()
    await this.client.from('playback_devices').upsert({
      user_id: this.vault.userId,
      device_id: this.deviceId,
      platform: Platform.OS === 'ios' ? 'ios' : 'android',
      is_playing: state.isPlaying,
      position_sec: Math.min(86400, Math.max(0, Math.round(state.positionSec || 0))),
      tracks: state.tracks.slice(0, 20).map((t) => ({
        id: t.id.slice(0, 120),
        source: t.source,
        title: t.title.slice(0, 160),
        artist: t.artist.slice(0, 160),
        cover: t.cover?.startsWith('https://') ? t.cover.slice(0, 500) : undefined,
        sourceUrl: t.sourceUrl?.startsWith('https://') ? t.sourceUrl.slice(0, 500) : undefined,
        duration: Math.round(t.duration || 0)
      })),
      paused_by: null,
      command: null
    })
  }

  async listDevices(): Promise<PlaybackDevice[]> {
    if (!this.vault?.userId) return []
    await this.ensureFreshSession()
    const { data } = await this.client
      .from('playback_devices')
      .select('*')
      .eq('user_id', this.vault.userId)
      .neq('device_id', this.deviceId)
    return (data ?? []).map(mapDevice)
  }

  /** Saves this device's months and returns the months of all devices of the account. */
  async syncMonths(rows: MonthRow[], reset: boolean): Promise<(MonthRow & { own: boolean })[]> {
    const userId = this.vault?.userId
    const deviceId = this.deviceId
    if (!userId || !deviceId) return []
    await this.ensureFreshSession()
    const client = this.client
    if (reset) {
      const { error } = await client.from('listening_months').delete().eq('user_id', userId).eq('device_id', deviceId)
      if (error) throw new Error(error.message)
    }
    if (rows.length) {
      const { error } = await client
        .from('listening_months')
        .upsert(rows.map(({ month, data }) => ({ user_id: userId, device_id: deviceId, month, data: data })))
      if (error) throw new Error(error.message)
    }
    const { data, error } = await client.from('listening_months').select('device_id, month, data').eq('user_id', userId)
    if (error) throw new Error(error.message)
    return (data ?? []).map((r) => ({ month: r.month, data: r.data, own: r.device_id === deviceId }))
  }

  async pauseDevice(deviceId: string): Promise<void> {
    if (!this.vault?.userId) return
    await this.ensureFreshSession()
    await this.client
      .from('playback_devices')
      .update({ is_playing: false, paused_by: this.deviceId, command: null })
      .eq('user_id', this.vault.userId)
      .eq('device_id', deviceId)
  }

  /** The update refreshes updated_at, so the current position goes along with it. */
  async commandDevice(deviceId: string, command: DeviceCommand, positionSec: number): Promise<void> {
    if (!this.vault?.userId) return
    await this.ensureFreshSession()
    const { error } = await this.client
      .from('playback_devices')
      .update({ command, position_sec: Math.min(86400, Math.max(0, Math.round(positionSec || 0))) })
      .eq('user_id', this.vault.userId)
      .eq('device_id', deviceId)
    if (error) throw new Error(error.message)
  }

  async getMessages(peerUserId: string, limit = 80): Promise<ChatMessage[]> {
    const userId = this.vault?.userId
    if (!userId) return []
    await this.ensureFreshSession()
    const { data, error } = await this.client
      .from('messages')
      .select('*')
      .or(`and(sender_id.eq.${userId},recipient_id.eq.${peerUserId}),and(sender_id.eq.${peerUserId},recipient_id.eq.${userId})`)
      .order('created_at', { ascending: false })
      .limit(limit)
    if (error) throw new Error(error.message)
    const rows = (data ?? []).reverse()
    return this.attachReactions(await Promise.all(rows.map((r: any) => this.decryptRow(r))))
  }

  async sendMessage(
    peerUserId: string,
    payload: { text?: string; track?: SharedTrackPayload; replyTo?: string }
  ): Promise<ChatMessage> {
    const userId = this.vault?.userId
    if (!userId || !this.vault?.privateKeyJwk || !this.profile?.publicKeyJwk) {
      throw new Error('Ключ E2EE заблокирован — введи код восстановления')
    }
    await this.ensureFreshSession()
    const profs = await this.fetchProfiles([peerUserId])
    const peerPub = profs.get(peerUserId)?.public_key_jwk
    if (!peerPub) throw new Error('Ключ получателя не найден')
    const enc = await encryptDirectPayload(this.vault.privateKeyJwk, peerPub, payload)
    const { data, error } = await this.client
      .from('messages')
      .insert({
        sender_id: userId,
        recipient_id: peerUserId,
        ciphertext: enc.ciphertext,
        iv: enc.iv,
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
      throw new Error(error?.message || 'Ошибка отправки')
    }
    return {
      id: data.id,
      senderId: userId,
      recipientId: peerUserId,
      text: payload.text?.trim(),
      track: payload.track,
      replyTo: payload.replyTo,
      createdAt: data.created_at,
      decrypted: true
    }
  }

  /** Reactions of the given messages, attached in place. A failure only means no reactions are shown. */
  private async attachReactions(msgs: ChatMessage[]): Promise<ChatMessage[]> {
    if (!msgs.length) return msgs
    const { data } = await this.client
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
    const userId = this.vault?.userId
    if (!userId) return
    await this.ensureFreshSession()
    const client = this.client
    const { error } = await client
      .from('message_reactions')
      .upsert({ message_id: messageId, user_id: userId, emoji }, { onConflict: 'message_id,user_id' })
    if (error) throw new Error(error.message)
  }

  async deleteMessage(messageId: string): Promise<void> {
    if (!this.vault?.userId) return
    await this.ensureFreshSession()
    await this.client.from('messages').delete().eq('id', messageId).eq('sender_id', this.vault.userId)
  }

  async pullLibrarySync(): Promise<SyncedLibraryPayload | null> {
    if (!this.vault?.userId) return null
    await this.ensureFreshSession()
    // Tiny check first: the full library can weigh hundreds of KB.
    const { data: head } = await this.client
      .from('user_library_sync')
      .select('updated_at')
      .eq('user_id', this.vault.userId)
      .maybeSingle()
    if (head?.updated_at && head.updated_at === this.libSeenAt) return null
    const { data, error } = await this.client
      .from('user_library_sync')
      .select('liked_tracks, playlists, deleted_playlists, updated_at')
      .eq('user_id', this.vault.userId)
      .maybeSingle()
    if (error) throw new Error(error.message) // not the same as "nothing new": the caller must not upload over it
    if (!data) return null
    this.libSeenAt = data.updated_at ?? ''
    return {
      likedTracks: Array.isArray(data.liked_tracks) ? data.liked_tracks : [],
      playlists: Array.isArray(data.playlists) ? data.playlists : [],
      deletedPlaylists: Array.isArray(data.deleted_playlists) ? data.deleted_playlists : [],
      updatedAt: typeof data.updated_at === 'string' ? data.updated_at : undefined
    }
  }

  async pushLibrarySync(payload: SyncedLibraryPayload): Promise<void> {
    if (!this.vault?.userId) return
    const key = JSON.stringify(payload, (k, v) => (k === 'updatedAt' ? undefined : v))
    if (key === this.libPushedKey) return
    await this.ensureFreshSession()
    const { data: saved, error } = await this.client
      .from('user_library_sync')
      .upsert({
        user_id: this.vault.userId,
        liked_tracks: payload.likedTracks.slice(0, 1000),
        playlists: payload.playlists.slice(0, 50),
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
    if (!this.vault?.userId) throw new Error('Сначала войди в аккаунт')
    await this.ensureFreshSession()
    const tracks = cleanSharedTracks(req.tracks)
    if (!tracks.length) throw new Error('В плейлисте нет песен, которыми можно поделиться')
    const cover = req.cover && /^https:\/\//i.test(req.cover) ? req.cover : tracks.find((t) => t.cover)?.cover
    const { data, error } = await this.client.rpc('share_playlist', {
      p_id: req.shareId ?? null,
      p_name: req.name.slice(0, 120),
      p_cover: cover ?? null,
      p_tracks: tracks
    })
    if (error || typeof data !== 'string') throw new Error(error?.message || 'Не удалось создать ссылку')
    return data
  }

  /** Anyone with the link may read it, signed in or not. */
  async getSharedPlaylist(id: string): Promise<SharedPlaylist | null> {
    const { data, error } = await this.client.rpc('get_shared_playlist', { p_id: id.slice(0, 40) })
    if (error) throw new Error('Не удалось открыть плейлист. Проверь интернет и попробуй ещё раз.')
    return cleanSharedPlaylist(data)
  }

  /** With onlyIfChanged, returns null when likes are the same as on the previous check. */
  async getAccountLikes(onlyIfChanged = false): Promise<SharedTrackPayload[] | null> {
    if (!this.vault?.userId) return []
    await this.ensureFreshSession()
    let seenKey = ''
    if (onlyIfChanged) {
      const { data: head, count, error: headErr } = await this.client
        .from('user_liked_tracks')
        .select('liked_at', { count: 'exact' })
        .eq('user_id', this.vault.userId)
        .order('liked_at', { ascending: false })
        .limit(1)
      if (headErr) throw new Error(headErr.message)
      seenKey = `${count}|${head?.[0]?.liked_at ?? ''}`
      if (seenKey === this.likesSeenKey) return null
    }
    const userId = this.vault.userId
    const rows: any[] = []
    // in pages: the server gives 1000 rows at most per request
    for (;;) {
      const { data, error } = await this.client
        .from('user_liked_tracks')
        .select('track_id, track_data, liked_at')
        .eq('user_id', userId)
        .order('liked_at', { ascending: false })
        .order('track_id')
        .range(rows.length, rows.length + 999)
      if (error) throw new Error(error.message)
      if (!data?.length) break
      rows.push(...data)
    }
    if (seenKey) this.likesSeenKey = seenKey
    return rows
      .map((r: any) => r.track_data as SharedTrackPayload)
      .filter((t): t is SharedTrackPayload => Boolean(t?.id && t?.source))
  }

  async setAccountLike(track: SharedTrackPayload, liked: boolean): Promise<void> {
    if (!this.vault?.userId) return
    await this.ensureFreshSession()
    if (liked) {
      const clean: SharedTrackPayload = {
        id: track.id.slice(0, 120),
        source: track.source,
        title: track.title.slice(0, 160),
        artist: track.artist.slice(0, 160),
        cover: track.cover,
        sourceUrl: track.sourceUrl,
        duration: Math.max(0, Math.round(track.duration || 0))
      }
      const { error } = await this.client.from('user_liked_tracks').upsert({
        user_id: this.vault.userId,
        track_id: clean.id,
        track_data: clean,
        liked_at: new Date().toISOString()
      })
      if (error) throw new Error(error.message)
    } else {
      const { error } = await this.client
        .from('user_liked_tracks')
        .delete()
        .eq('user_id', this.vault.userId)
        .eq('track_id', track.id.slice(0, 120))
      if (error) throw new Error(error.message)
    }
  }

  async friendMix(peerId: string): Promise<FriendTaste | null> {
    if (!this.vault?.userId) return null
    await this.ensureFreshSession()
    const { data, error } = await this.client.rpc('friend_mix', { friend: peerId })
    if (error) throw new Error(error.message)
    return (data as FriendTaste | null) ?? null
  }

  /** Removes likes and returns what was removed, so that it can be put back with the same dates. */
  async removeAccountLikes(ids: string[]): Promise<LikeRow[]> {
    if (!this.vault?.userId) return []
    await this.ensureFreshSession()
    const userId = this.vault.userId
    const removed: LikeRow[] = []
    for (let i = 0; i < ids.length; i += 50) {
      const { data, error } = await this.client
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
    if (!this.vault?.userId || !rows.length) return
    await this.ensureFreshSession()
    const userId = this.vault.userId
    const { error } = await this.client.from('user_liked_tracks').upsert(rows.map((r) => ({ user_id: userId, track_id: r.track_id, track_data: r.track_data, liked_at: r.liked_at })))
    if (error) throw new Error(error.message)
  }

  async bulkUpsertAccountLikes(tracks: SharedTrackPayload[]): Promise<void> {
    if (!this.vault?.userId || !tracks.length) return
    await this.ensureFreshSession()
    const baseMs = Date.now()
    const userId = this.vault.userId
    const rows = tracks.map((track, idx) => ({
      user_id: userId,
      track_id: track.id.slice(0, 120),
      track_data: {
        id: track.id.slice(0, 120),
        source: track.source,
        title: track.title.slice(0, 160),
        artist: track.artist.slice(0, 160),
        cover: track.cover,
        sourceUrl: track.sourceUrl,
        duration: Math.max(0, Math.round(track.duration || 0))
      },
      liked_at: new Date(baseMs - idx * 1000).toISOString()
    }))
    for (let i = 0; i < rows.length; i += 100) {
      const chunk = rows.slice(i, i + 100)
      const { error } = await this.client
        .from('user_liked_tracks')
        .upsert(chunk, { onConflict: 'user_id,track_id', ignoreDuplicates: true })
      if (error) throw new Error(error.message)
    }
  }

  async getDonatorsWall(): Promise<DonatorEntry[]> {
    const { data, error } = await this.client.rpc('get_donators_wall')
    if (error || !Array.isArray(data)) return []
    return data.map((r: any) => ({
      id: String(r.id),
      userId: String(r.user_id),
      username: String(r.username || ''),
      displayName: String(r.display_name || r.username || 'User'),
      avatarData: typeof r.avatar_data === 'string' ? r.avatar_data : undefined,
      profileAccent: typeof r.profile_accent === 'string' ? r.profile_accent : undefined,
      badges: normalizeBadges(r.badges),
      tier: r.tier === 'boss' || r.tier === 'vip' || r.tier === 'supporter' ? r.tier : 'vip',
      amountLabel: String(r.amount_label || ''),
      note: String(r.note || ''),
      createdAt: String(r.created_at || '')
    }))
  }

  async getSupportMessages(targetUserId?: string): Promise<SupportMessage[]> {
    if (!this.vault?.userId) return []
    await this.ensureFreshSession()
    const threadUserId = targetUserId && this.isAdminFlag ? targetUserId : this.vault.userId
    const { data, error } = await this.client
      .from('support_messages')
      .select('*')
      .eq('user_id', threadUserId)
      .order('created_at', { ascending: true })
      .limit(150)
    if (error) throw new Error(error.message)
    return (data ?? []).map(mapSupportMessage)
  }

  async sendSupportMessage(body: string, targetUserId?: string): Promise<SupportMessage> {
    if (!this.vault?.userId) throw new Error('Сначала войди в аккаунт')
    const text = body.trim()
    if (!text) throw new Error('Введи текст сообщения')
    await this.ensureFreshSession()
    const isAdminReply = Boolean(this.isAdminFlag && targetUserId && targetUserId !== this.vault.userId)
    const threadUserId = isAdminReply ? targetUserId! : this.vault.userId
    const { data, error } = await this.client
      .from('support_messages')
      .insert({
        user_id: threadUserId,
        sender_id: this.vault.userId,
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
      throw new Error(error?.message || 'Ошибка отправки')
    }
    return mapSupportMessage(data)
  }

  async adminListUsers(query = ''): Promise<AdminUserEntry[]> {
    await this.ensureFreshSession()
    const { data, error } = await this.client.rpc('admin_list_users', { search_query: query, lim: 150 })
    if (error) throw new Error(error.message)
    if (!Array.isArray(data)) return []
    return data.map((r: any) => ({
      id: String(r.id),
      username: String(r.username || ''),
      extraUsernames: normalizeExtraUsernames(r.extra_usernames),
      displayName: String(r.display_name || r.username || 'User'),
      bio: String(r.bio || ''),
      statusText: typeof r.status_text === 'string' ? r.status_text : '',
      avatarData: typeof r.avatar_data === 'string' ? r.avatar_data : undefined,
      bannerData: typeof r.banner_data === 'string' ? r.banner_data : undefined,
      profileAccent: typeof r.profile_accent === 'string' ? r.profile_accent : undefined,
      badges: normalizeBadges(r.badges),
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
    await this.ensureFreshSession()
    const { error } = await this.client.rpc('admin_set_badges', {
      target_user_id: targetUserId,
      new_badges: badges
    })
    if (error) throw new Error(error.message)
    this.profileCache.delete(targetUserId)
    if (targetUserId === this.vault?.userId) {
      await this.loadMyProfile().catch(() => null)
      this.emit({ type: 'status-changed', status: this.snapshotStatus() })
    }
  }

  async adminSetExtraUsernames(targetUserId: string, extraUsernames: string[]): Promise<string[]> {
    await this.ensureFreshSession()
    const { data, error } = await this.client.rpc('admin_set_extra_usernames', {
      target_user_id: targetUserId,
      new_extras: extraUsernames
    })
    if (error) throw new Error(error.message)
    const cleaned = normalizeExtraUsernames(data)
    this.profileCache.delete(targetUserId)
    if (targetUserId === this.vault?.userId) {
      await this.loadMyProfile().catch(() => null)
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
    await this.ensureFreshSession()
    const { error } = await this.client.rpc('admin_set_ban', {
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
    await this.ensureFreshSession()
    const { error } = await this.client.rpc('admin_reset_profile_fields', {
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
    await this.ensureFreshSession()
    const { error } = await this.client.rpc('admin_upsert_donator', {
      target_user_id: req.userId,
      p_tier: req.tier,
      p_amount_label: req.amountLabel ?? '',
      p_note: req.note ?? ''
    })
    if (error) throw new Error(error.message)
  }

  async adminRemoveDonator(userId: string): Promise<void> {
    await this.ensureFreshSession()
    const { error } = await this.client.rpc('admin_remove_donator', { target_user_id: userId })
    if (error) throw new Error(error.message)
  }

  async adminListSupportThreads(): Promise<SupportThreadSummary[]> {
    await this.ensureFreshSession()
    const { data, error } = await this.client.rpc('admin_list_support_threads')
    if (error) throw new Error(error.message)
    if (!Array.isArray(data)) return []
    return data.map((r: any) => ({
      userId: String(r.user_id),
      username: String(r.username || ''),
      displayName: String(r.display_name || r.username || 'User'),
      avatarData: typeof r.avatar_data === 'string' ? r.avatar_data : undefined,
      profileAccent: typeof r.profile_accent === 'string' ? r.profile_accent : undefined,
      badges: normalizeBadges(r.badges),
      lastBody: String(r.last_body || ''),
      lastFromAdmin: Boolean(r.last_from_admin),
      lastAt: String(r.last_at || ''),
      messageCount: Number(r.message_count || 0)
    }))
  }

  // ─── Points, Market, Gifts & Leaderboard (v1.4.0) ───────────────────────────
  private getPublicClient(): SupabaseClient {
    if (this.client) return this.client
    return createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
      auth: { persistSession: false, autoRefreshToken: false }
    })
  }

  private mapMarketItem(r: any): MarketItem {
    return {
      id: String(r.id),
      slug: String(r.slug || ''),
      kind: String(r.kind || 'gift') as MarketItemKind,
      title: String(r.title || ''),
      description: String(r.description || ''),
      price: Number(r.price ?? 0),
      imageKey: typeof r.image_key === 'string' ? r.image_key : null,
      imageData: typeof r.image_data === 'string' ? r.image_data : null,
      rarity: String(r.rarity || 'common') as MarketRarity,
      isActive: Boolean(r.is_active),
      sortOrder: Number(r.sort_order ?? 100),
      maxSupply: typeof r.max_supply === 'number' ? r.max_supply : null,
      mintedCount: Number(r.minted_count ?? 0),
      createdAt: typeof r.created_at === 'string' ? r.created_at : undefined
    }
  }

  private mapMarketOrder(r: any): MarketOrder {
    return {
      id: String(r.id),
      userId: String(r.user_id),
      buyerUsername: typeof r.buyer_username === 'string' ? r.buyer_username : undefined,
      buyerDisplayName: typeof r.buyer_display_name === 'string' ? r.buyer_display_name : undefined,
      itemId: typeof r.item_id === 'string' ? r.item_id : null,
      itemKind: String(r.item_kind || 'gift') as MarketItemKind,
      itemTitle: String(r.item_title || ''),
      pricePaid: Number(r.price_paid ?? 0),
      status: String(r.status || 'pending') as 'pending' | 'fulfilled' | 'refunded',
      details: String(r.details || ''),
      adminNote: String(r.admin_note || ''),
      recipientId: typeof r.recipient_id === 'string' ? r.recipient_id : null,
      recipientUsername: typeof r.recipient_username === 'string' ? r.recipient_username : null,
      createdAt: String(r.created_at || ''),
      updatedAt: String(r.updated_at || r.created_at || '')
    }
  }

  async claimListeningPoints(): Promise<PointsClaimResult> {
    if (!this.vault?.userId) throw new Error('Сначала войди в аккаунт')
    await this.ensureFreshSession()
    const { data, error } = await this.client.rpc('claim_listening_points')
    if (error) throw new Error(error.message)
    const obj: any = data ?? {}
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
    return data.map((r: any) => this.mapMarketItem(r))
  }

  async getPointsLeaderboard(limit = 50): Promise<LeaderboardEntry[]> {
    const client = this.getPublicClient()
    const { data, error } = await client.rpc('get_points_leaderboard', { lim: limit })
    if (error) throw new Error(error.message)
    if (!Array.isArray(data)) return []
    return data.map((r: any) => ({
      userId: String(r.user_id),
      username: String(r.username || ''),
      displayName: String(r.display_name || r.username || 'User'),
      avatarData: typeof r.avatar_data === 'string' ? r.avatar_data : undefined,
      profileAccent: typeof r.profile_accent === 'string' ? r.profile_accent : undefined,
      badges: normalizeBadges(r.badges),
      pointsBalance: Number(r.points_balance ?? 0),
      pointsEarnedTotal: Number(r.points_earned_total ?? 0),
      giftsCount: Number(r.gifts_count ?? 0),
      equippedGiftKey: typeof r.equipped_gift_key === 'string' ? r.equipped_gift_key : null,
      equippedGiftData: typeof r.equipped_gift_data === 'string' ? r.equipped_gift_data : null,
      equippedGiftTitle: typeof r.equipped_gift_title === 'string' ? r.equipped_gift_title : null,
      equippedGiftSerial: typeof r.equipped_gift_serial === 'number' ? r.equipped_gift_serial : null
    }))
  }

  async getProfileGifts(userId: string): Promise<ProfileGift[]> {
    const client = this.getPublicClient()
    const { data, error } = await client.rpc('get_profile_gifts', { target_user_id: userId })
    if (error) throw new Error(error.message)
    if (!Array.isArray(data)) return []
    return data.map((r: any) => ({
      id: String(r.id),
      ownerId: String(r.owner_id),
      senderId: typeof r.sender_id === 'string' ? r.sender_id : null,
      senderUsername: typeof r.sender_username === 'string' ? r.sender_username : null,
      senderDisplayName: typeof r.sender_display_name === 'string' ? r.sender_display_name : null,
      senderAvatarData: typeof r.sender_avatar_data === 'string' ? r.sender_avatar_data : null,
      senderBadges: normalizeBadges(r.sender_badges),
      itemId: String(r.item_id),
      itemTitle: String(r.item_title || ''),
      imageKey: typeof r.image_key === 'string' ? r.image_key : null,
      imageData: typeof r.image_data === 'string' ? r.image_data : null,
      rarity: String(r.rarity || 'common') as MarketRarity,
      note: String(r.note || ''),
      serialNumber: typeof r.serial_number === 'number' ? r.serial_number : null,
      maxSupply: typeof r.max_supply === 'number' ? r.max_supply : null,
      isEquipped: Boolean(r.is_equipped),
      createdAt: String(r.created_at || '')
    }))
  }

  async purchaseMarketItem(req: {
    itemId: string
    recipientId?: string
    note?: string
  }): Promise<MarketPurchaseResult> {
    if (!this.vault?.userId) throw new Error('Сначала войди в аккаунт')
    await this.ensureFreshSession()
    const { data, error } = await this.client.rpc('purchase_market_item', {
      target_item_id: req.itemId,
      recipient_user_id: req.recipientId ?? null,
      note_text: req.note ?? ''
    })
    if (error) throw new Error(error.message)
    const obj: any = data ?? {}
    const res: MarketPurchaseResult = {
      balance: Number(obj.balance ?? 0),
      orderId: String(obj.order_id || ''),
      status: String(obj.status || 'fulfilled') as 'pending' | 'fulfilled' | 'refunded',
      extraUsernameSlots: Number(obj.extra_username_slots ?? 0),
      badges: normalizeBadges(obj.badges),
      serialNumber: typeof obj.serial_number === 'number' ? obj.serial_number : null
    }
    if (this.profile) {
      this.profile = {
        ...this.profile,
        pointsBalance: res.balance,
        extraUsernameSlots: res.extraUsernameSlots,
        badges: res.badges
      }
      this.emit({ type: 'status-changed', status: this.snapshotStatus() })
    }
    return res
  }

  async equipProfileGift(giftId: string | null): Promise<SocialProfile | null> {
    if (!this.vault?.userId) throw new Error('Сначала войди в аккаунт')
    await this.ensureFreshSession()
    const { data, error } = await this.client.rpc('equip_profile_gift', { target_gift_id: giftId })
    if (error) throw new Error(error.message)
    const obj: any = data ?? {}
    if (this.profile) {
      this.profile = {
        ...this.profile,
        equippedGiftId: typeof obj.equipped_gift_id === 'string' ? obj.equipped_gift_id : null,
        equippedGiftKey: typeof obj.equipped_gift_key === 'string' ? obj.equipped_gift_key : null,
        equippedGiftData: typeof obj.equipped_gift_data === 'string' ? obj.equipped_gift_data : null,
        equippedGiftTitle: typeof obj.equipped_gift_title === 'string' ? obj.equipped_gift_title : null,
        equippedGiftSerial: typeof obj.equipped_gift_serial === 'number' ? obj.equipped_gift_serial : null
      }
      this.profileCache.delete(this.profile.id)
      this.emit({ type: 'status-changed', status: this.snapshotStatus() })
    }
    return this.profile
  }

  async setMyExtraUsernames(extraUsernames: string[]): Promise<string[]> {
    if (!this.vault?.userId) throw new Error('Сначала войди в аккаунт')
    await this.ensureFreshSession()
    const { data, error } = await this.client.rpc('set_my_extra_usernames', { new_extras: extraUsernames })
    if (error) throw new Error(error.message)
    const cleaned = normalizeExtraUsernames(data)
    if (this.profile) {
      this.profile = { ...this.profile, extraUsernames: cleaned }
      this.emit({ type: 'status-changed', status: this.snapshotStatus() })
    }
    return cleaned
  }

  async getFriendStreaks(): Promise<FriendStreak[]> {
    await this.ensureFreshSession()
    const { data, error } = await this.client.rpc('get_friend_streaks')
    if (error) throw new Error(error.message)
    return mapStreaks(data)
  }

  // Referrals and the "invite a friend" contest
  async getReferralState(): Promise<ReferralState> {
    if (this.vault?.userId) await this.ensureFreshSession().catch(() => {})
    const { data, error } = await this.client.rpc('get_referral_state')
    if (error) throw new Error(error.message)
    return mapReferralState(data)
  }

  async setInviter(username: string): Promise<void> {
    await this.ensureFreshSession()
    const { error } = await this.client.rpc('set_inviter', { p_username: username })
    if (error) throw new Error(error.message)
  }

  async setContestTelegram(telegram: string): Promise<void> {
    await this.ensureFreshSession()
    const { error } = await this.client.rpc('set_contest_telegram', { p_telegram: telegram })
    if (error) throw new Error(error.message)
  }

  async getMyMarketOrders(): Promise<MarketOrder[]> {
    if (!this.vault?.userId) throw new Error('Сначала войди в аккаунт')
    await this.ensureFreshSession()
    const { data, error } = await this.client.rpc('get_my_market_orders')
    if (error) throw new Error(error.message)
    if (!Array.isArray(data)) return []
    return data.map((r: any) => this.mapMarketOrder(r))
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
    await this.ensureFreshSession()
    const { data, error } = await this.client.rpc('admin_upsert_market_item', {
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
      item_max_supply: req.maxSupply != null && req.maxSupply > 0 ? Math.round(req.maxSupply) : null,
      clear_max_supply: Boolean(req.clearMaxSupply)
    })
    if (error) throw new Error(error.message)
    return this.mapMarketItem(data ?? {})
  }

  async adminDeleteMarketItem(itemId: string): Promise<void> {
    await this.ensureFreshSession()
    const { error } = await this.client.rpc('admin_delete_market_item', { target_item_id: itemId })
    if (error) throw new Error(error.message)
  }

  async adminListMarketOrders(statusFilter = 'all'): Promise<MarketOrder[]> {
    await this.ensureFreshSession()
    const { data, error } = await this.client.rpc('admin_list_market_orders', { status_filter: statusFilter })
    if (error) throw new Error(error.message)
    if (!Array.isArray(data)) return []
    return data.map((r: any) => this.mapMarketOrder(r))
  }

  async adminUpdateMarketOrder(req: {
    orderId: string
    status: 'pending' | 'fulfilled' | 'refunded'
    adminNote?: string
  }): Promise<void> {
    await this.ensureFreshSession()
    const { error } = await this.client.rpc('admin_update_market_order', {
      target_order_id: req.orderId,
      new_status: req.status,
      note: req.adminNote ?? ''
    })
    if (error) throw new Error(error.message)
  }

  async adminAdjustUserPoints(userId: string, delta: number): Promise<number> {
    await this.ensureFreshSession()
    const { data, error } = await this.client.rpc('admin_adjust_user_points', {
      target_user_id: userId,
      delta: Math.round(delta)
    })
    if (error) throw new Error(error.message)
    const bal = Number(data ?? 0)
    if (this.profile && userId === this.profile.id) {
      this.profile = { ...this.profile, pointsBalance: bal }
      this.emit({ type: 'status-changed', status: this.snapshotStatus() })
    }
    return bal
  }
}

export const mobileSocial = new MobileSocialService()
