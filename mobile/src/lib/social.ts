import { createClient, type RealtimeChannel, type SupabaseClient } from '@supabase/supabase-js'
import * as SecureStore from 'expo-secure-store'
import type {
  ChatMessage,
  FriendEntry,
  FriendRequestEntry,
  FriendsOverview,
  ListeningActivity,
  SharedTrackPayload,
  SocialEvent,
  SocialProfile,
  SocialStatus,
  SyncedLibraryPayload
} from '../types'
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
const SUPABASE_URL = 'https://xvnghwzpybkhiicktlvt.supabase.co'
const SUPABASE_ANON_KEY =
  'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Inh2bmdod3pweWJraGlpY2t0bHZ0Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTgxMTkxMjMsImV4cCI6MjExMzY5NTEyM30.4_zikCYTlQjgwRIOq__AS3Jz8w8lTvHVpHEKkdMtyRc'

const VAULT_KEY = 'soundhub_social_vault_v1'

interface VaultData {
  accessToken: string
  refreshToken: string
  expiresAt?: number
  userId: string
  email?: string
  privateKeyJwk?: JwkKey
  publicKeyJwk?: JwkKey
}

function mapProfile(r: any): SocialProfile {
  return {
    id: r.id,
    username: r.username,
    displayName: r.display_name,
    bio: r.bio ?? '',
    avatarData: r.avatar_data ?? undefined,
    publicKeyJwk: r.public_key_jwk ?? {},
    shareActivity: Boolean(r.share_activity),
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

class MobileSocialService {
  private client: SupabaseClient
  private vault: VaultData | null = null
  private profile: SocialProfile | null = null
  private profileCache = new Map<string, any>()
  private channel: RealtimeChannel | null = null
  private listeners = new Set<(ev: SocialEvent) => void>()
  private initialized = false
  private lastActivityKey = ''

  constructor() {
    this.client = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
        detectSessionInUrl: false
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
    await SecureStore.setItemAsync(VAULT_KEY, JSON.stringify(data))
  }

  private async clearVault(): Promise<void> {
    this.vault = null
    this.profile = null
    await SecureStore.deleteItemAsync(VAULT_KEY).catch(() => undefined)
  }

  private snapshotStatus(): SocialStatus {
    return {
      configured: true,
      enabled: true,
      signedIn: Boolean(this.vault && this.profile),
      email: this.vault?.email,
      profile: this.profile ?? undefined,
      keyUnlocked: Boolean(this.vault?.privateKeyJwk)
    }
  }

  async init(): Promise<SocialStatus> {
    if (this.initialized) return this.snapshotStatus()
    this.initialized = true
    try {
      const raw = await SecureStore.getItemAsync(VAULT_KEY)
      if (!raw) return this.snapshotStatus()
      const parsed = JSON.parse(raw) as VaultData
      if (!parsed?.accessToken || !parsed.refreshToken) return this.snapshotStatus()
      const { data, error } = await this.client.auth.setSession({
        access_token: parsed.accessToken,
        refresh_token: parsed.refreshToken
      })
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
      /* stay signed out */
    }
    const status = this.snapshotStatus()
    this.emit({ type: 'status-changed', status })
    return status
  }

  private async loadMyProfile(): Promise<void> {
    if (!this.vault?.userId) return
    const { data } = await this.client.from('profiles').select('*').eq('id', this.vault.userId).maybeSingle()
    if (data) {
      this.profileCache.set(data.id, data)
      this.profile = mapProfile(data)
    }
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

  private teardownRealtime(): void {
    if (this.channel) void this.client.removeChannel(this.channel)
    this.channel = null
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
      .on('postgres_changes', { event: '*', schema: 'public', table: 'listening_activity' }, (payload) => {
        const row = payload.new as any
        if (!row?.user_id || row.user_id === myId) return
        this.emit({ type: 'activity', activity: mapActivity(row) })
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'friendships' }, () => {
        this.emit({ type: 'friends-changed' })
      })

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
      createdAt: row.created_at,
      decrypted: Boolean(dec)
    }
  }

  async signUp(req: {
    email: string
    password: string
    username: string
    displayName: string
  }): Promise<{ status: SocialStatus; recoveryCode: string }> {
    const email = req.email.trim().toLowerCase()
    const username = req.username.trim().toLowerCase().replace(/^@/, '')
    const displayName = req.displayName.trim()
    if (!/^[a-z0-9_]{3,24}$/.test(username)) {
      throw new Error('Username: 3–24 символов (a-z, 0-9, _)')
    }
    if (req.password.length < 8) throw new Error('Пароль минимум 8 символов')

    const { data: available, error: availErr } = await this.client.rpc('is_username_available', { uname: username })
    if (!availErr && available === false) throw new Error('Этот @username уже занят')

    const { data, error } = await this.client.auth.signUp({ email, password: req.password })
    if (error || !data.session || !data.user) {
      throw new Error(error?.message || 'Ошибка регистрации')
    }

    const keys = await generateIdentityKeyPair()
    const recoveryCode = generateRecoveryCode()
    const [pwBk, recBk] = await Promise.all([
      encryptPrivateKeyBackup(keys.privateKeyJwk, req.password),
      encryptPrivateKeyBackup(keys.privateKeyJwk, normalizeRecoveryCode(recoveryCode))
    ])

    const { data: profData, error: profErr } = await this.client
      .from('profiles')
      .insert({
        id: data.user.id,
        username,
        display_name: displayName || username,
        bio: '',
        public_key_jwk: keys.publicKeyJwk,
        share_activity: true
      })
      .select('*')
      .single()
    if (profErr) throw new Error(profErr.message)

    await this.client.from('user_key_backups').upsert({
      user_id: data.user.id,
      encrypted_jwk: pwBk.encryptedJwk,
      iv: pwBk.iv,
      salt: pwBk.salt,
      iterations: pwBk.iterations,
      recovery_encrypted_jwk: recBk.encryptedJwk,
      recovery_iv: recBk.iv,
      recovery_salt: recBk.salt
    })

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
    return { status, recoveryCode }
  }

  async signIn(email: string, password: string): Promise<SocialStatus> {
    const { data, error } = await this.client.auth.signInWithPassword({
      email: email.trim().toLowerCase(),
      password
    })
    if (error || !data.session || !data.user) {
      throw new Error(error?.message || 'Неверный email или пароль')
    }
    let privateKeyJwk: JwkKey | undefined
    const { data: bk } = await this.client
      .from('user_key_backups')
      .select('*')
      .eq('user_id', data.user.id)
      .maybeSingle()
    if (bk) {
      const restored = await decryptPrivateKeyBackup(
        { encryptedJwk: bk.encrypted_jwk, iv: bk.iv, salt: bk.salt, iterations: bk.iterations },
        password
      )
      if (restored) privateKeyJwk = restored
    }
    this.vault = {
      accessToken: data.session.access_token,
      refreshToken: data.session.refresh_token,
      expiresAt: data.session.expires_at,
      userId: data.user.id,
      email: data.user.email ?? email,
      privateKeyJwk
    }
    await this.loadMyProfile()
    if (this.profile) this.vault.publicKeyJwk = this.profile.publicKeyJwk as unknown as JwkKey
    await this.saveVault(this.vault)
    this.setupRealtime()
    const status = this.snapshotStatus()
    this.emit({ type: 'status-changed', status })
    return status
  }

  async unlockWithRecoveryCode(code: string): Promise<SocialStatus> {
    if (!this.vault?.userId) throw new Error('Сначала войди в аккаунт')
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

  async updateProfile(patch: { displayName?: string; bio?: string; shareActivity?: boolean }): Promise<SocialProfile> {
    if (!this.vault?.userId) throw new Error('Not signed in')
    const update: Record<string, unknown> = {}
    if (patch.displayName !== undefined) update.display_name = patch.displayName.trim().slice(0, 40)
    if (patch.bio !== undefined) update.bio = patch.bio.trim().slice(0, 160)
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

  async searchUsers(query: string): Promise<SocialProfile[]> {
    if (!this.vault?.userId) return []
    const clean = query.trim().toLowerCase().replace(/^@/, '').replace(/[^a-z0-9_]/g, '')
    if (clean.length < 2) return []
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
    const { error } = await this.client
      .from('friendships')
      .insert({ requester_id: this.vault.userId, addressee_id: targetUserId, status: 'pending' })
    if (error) throw new Error(error.message)
    this.emit({ type: 'friends-changed' })
  }

  async acceptFriendRequest(friendshipId: string): Promise<void> {
    if (!this.vault?.userId) return
    await this.client
      .from('friendships')
      .update({ status: 'accepted' })
      .eq('id', friendshipId)
      .eq('addressee_id', this.vault.userId)
    this.emit({ type: 'friends-changed' })
  }

  async removeFriendship(friendshipId: string): Promise<void> {
    await this.client.from('friendships').delete().eq('id', friendshipId)
    this.emit({ type: 'friends-changed' })
  }

  async blockUser(targetUserId: string): Promise<void> {
    const userId = this.vault?.userId
    if (!userId) return
    await this.client.from('blocks').upsert({ blocker_id: userId, blocked_id: targetUserId })
    await this.client
      .from('friendships')
      .delete()
      .or(`and(requester_id.eq.${userId},addressee_id.eq.${targetUserId}),and(requester_id.eq.${targetUserId},addressee_id.eq.${userId})`)
    this.emit({ type: 'friends-changed' })
  }

  async unblockUser(targetUserId: string): Promise<void> {
    if (!this.vault?.userId) return
    await this.client.from('blocks').delete().eq('blocker_id', this.vault.userId).eq('blocked_id', targetUserId)
    this.emit({ type: 'friends-changed' })
  }

  async updateActivity(isPlaying: boolean, track: SharedTrackPayload | null): Promise<void> {
    if (!this.vault?.userId || !this.profile) return
    const active = this.profile.shareActivity && isPlaying && track ? track : null
    const key = active ? `1:${active.id}` : '0'
    if (key === this.lastActivityKey) return
    this.lastActivityKey = key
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

  async getMessages(peerUserId: string, limit = 80): Promise<ChatMessage[]> {
    const userId = this.vault?.userId
    if (!userId) return []
    const { data, error } = await this.client
      .from('messages')
      .select('*')
      .or(`and(sender_id.eq.${userId},recipient_id.eq.${peerUserId}),and(sender_id.eq.${peerUserId},recipient_id.eq.${userId})`)
      .order('created_at', { ascending: false })
      .limit(limit)
    if (error) throw new Error(error.message)
    const rows = (data ?? []).reverse()
    return Promise.all(rows.map((r: any) => this.decryptRow(r)))
  }

  async sendMessage(
    peerUserId: string,
    payload: { text?: string; track?: SharedTrackPayload }
  ): Promise<ChatMessage> {
    const userId = this.vault?.userId
    if (!userId || !this.vault?.privateKeyJwk || !this.profile?.publicKeyJwk) {
      throw new Error('Ключ E2EE заблокирован — введи код восстановления')
    }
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
    if (error || !data) throw new Error(error?.message || 'Ошибка отправки')
    return {
      id: data.id,
      senderId: userId,
      recipientId: peerUserId,
      text: payload.text?.trim(),
      track: payload.track,
      createdAt: data.created_at,
      decrypted: true
    }
  }

  async deleteMessage(messageId: string): Promise<void> {
    if (!this.vault?.userId) return
    await this.client.from('messages').delete().eq('id', messageId).eq('sender_id', this.vault.userId)
  }

  async pullLibrarySync(): Promise<SyncedLibraryPayload | null> {
    if (!this.vault?.userId) return null
    const { data, error } = await this.client
      .from('user_library_sync')
      .select('liked_tracks, playlists, updated_at')
      .eq('user_id', this.vault.userId)
      .maybeSingle()
    if (error || !data) return null
    return {
      likedTracks: Array.isArray(data.liked_tracks) ? data.liked_tracks : [],
      playlists: Array.isArray(data.playlists) ? data.playlists : [],
      updatedAt: typeof data.updated_at === 'string' ? data.updated_at : undefined
    }
  }

  async pushLibrarySync(payload: SyncedLibraryPayload): Promise<void> {
    if (!this.vault?.userId) return
    await this.client.from('user_library_sync').upsert({
      user_id: this.vault.userId,
      liked_tracks: payload.likedTracks.slice(0, 500),
      playlists: payload.playlists.slice(0, 50)
    })
  }
}

export const mobileSocial = new MobileSocialService()
