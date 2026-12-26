import { create } from 'zustand'
import { hapticSuccess } from '../lib/haptics'
import { notifyFriendMessage, notifyFriendRequest, notifySupportMessage } from '../lib/notifications'
import { playMobileNotifySound } from '../lib/notifySound'
import { mobileSocial } from '../lib/social'
import type {
  ChatMessage,
  FriendEntry,
  FriendRequestEntry,
  SharedTrackPayload,
  SocialProfile,
  SocialStatus,
  SupportMessage,
  SyncedLibraryPayload,
  Track
} from '../types'
import { useLibrary } from './library'
import { useTheme } from './theme'

export interface FriendBanner {
  id: string
  title: string
  body: string
  peerId?: string
  kind: 'message' | 'request'
}

interface SocialState {
  status: SocialStatus | null
  friends: FriendEntry[]
  incoming: FriendRequestEntry[]
  outgoing: FriendRequestEntry[]
  blocked: SocialProfile[]
  messagesByPeer: Record<string, ChatMessage[]>
  supportMessages: SupportMessage[]
  activePeerId: string | null
  unreadByPeer: Record<string, number>
  unreadSupport: number
  recoveryCodeModal: string | null
  shareTrackDraft: SharedTrackPayload | null
  initialized: boolean
  banner: FriendBanner | null
  pendingNavTab: {
    tab: 'social' | 'admin' | 'market'
    socialTab?: 'friends' | 'chat' | 'profile' | 'support'
    peerId?: string
    adminTab?: 'users' | 'support' | 'donators' | 'market'
    marketTab?: 'shop' | 'leaderboard' | 'orders'
  } | null

  init: () => Promise<void>
  refreshFriends: () => Promise<void>
  setStatus: (s: SocialStatus) => void
  openChat: (peerId: string | null) => Promise<void>
  loadSupportMessages: () => Promise<void>
  sendMessage: (peerId: string, payload: { text?: string; track?: SharedTrackPayload }) => Promise<void>
  deleteMessage: (peerId: string, msgId: string) => Promise<void>
  syncActivity: (isPlaying: boolean, track: SharedTrackPayload | null) => Promise<void>
  setRecoveryCodeModal: (code: string | null) => void
  openShareTrack: (track: Track) => void
  closeShareTrack: () => void
  dismissBanner: () => void
  requestNavSocial: (peerId?: string, socialTab?: 'friends' | 'chat' | 'profile' | 'support') => void
  requestNavAdmin: (adminTab?: 'users' | 'support' | 'donators' | 'market') => void
  requestNavMarket: (marketTab?: 'shop' | 'leaderboard' | 'orders') => void
  clearPendingNav: () => void
  syncLibrary: (pushOnly?: boolean) => Promise<void>
  syncAccountLikes: (firstRun?: boolean) => Promise<void>
  lastSyncedAt: string | null
}

let libSyncBusy = false
let likesSyncBusy = false
let accountLikesBootstrapped = false
let initialIncomingLoaded = false
const seenIncomingIds = new Set<string>()

export const useSocial = create<SocialState>()((set, get) => ({
  status: null,
  friends: [],
  incoming: [],
  outgoing: [],
  blocked: [],
  messagesByPeer: {},
  supportMessages: [],
  activePeerId: null,
  unreadByPeer: {},
  unreadSupport: 0,
  recoveryCodeModal: null,
  shareTrackDraft: null,
  initialized: false,
  banner: null,
  pendingNavTab: null,
  lastSyncedAt: null,

  init: async () => {
    if (get().initialized) return
    set({ initialized: true })
    mobileSocial.onEvent((ev) => {
      const s = get()
      if (ev.type === 'status-changed') {
        set({ status: ev.status })
        if (ev.status.signedIn) void s.refreshFriends()
        else set({
          friends: [],
          incoming: [],
          outgoing: [],
          blocked: [],
          messagesByPeer: {},
          supportMessages: [],
          unreadByPeer: {},
          unreadSupport: 0
        })
      } else if (ev.type === 'friends-changed') {
        void s.refreshFriends()
      } else if (ev.type === 'like-added') {
        const lib = useLibrary.getState()
        const tr: Track = { ...ev.track, addedAt: Date.now() }
        lib.rememberTracks([tr])
        if (!lib.likedIds.includes(tr.id)) {
          useLibrary.setState({ likedIds: [tr.id, ...lib.likedIds] })
        }
      } else if (ev.type === 'like-removed') {
        const lib = useLibrary.getState()
        if (lib.likedIds.includes(ev.trackId)) {
          useLibrary.setState({ likedIds: lib.likedIds.filter((id) => id !== ev.trackId) })
        }
      } else if (ev.type === 'library-changed') {
        void get().syncLibrary(false)
      } else if (ev.type === 'activity') {
        set((st) => ({
          friends: st.friends.map((f) => (f.profile.id === ev.activity.userId ? { ...f, activity: ev.activity } : f))
        }))
      } else if (ev.type === 'support-message') {
        const myId = s.status?.profile?.id
        const isIncoming = ev.message.senderId !== myId
        if (!s.status?.isAdmin && ev.message.userId === myId) {
          set((st) => ({
            supportMessages: st.supportMessages.some((m) => m.id === ev.message.id)
              ? st.supportMessages
              : [...st.supportMessages, ev.message],
            unreadSupport: isIncoming ? st.unreadSupport + 1 : st.unreadSupport
          }))
        }
        if (isIncoming) {
          const title = s.status?.isAdmin ? 'Поддержка — новое обращение' : 'Поддержка SoundHub'
          set({
            banner: {
              id: `sup-${ev.message.id}`,
              title,
              body: ev.message.body,
              kind: 'message'
            }
          })
          hapticSuccess()
          const th = useTheme.getState()
          if (th.notificationSound) void playMobileNotifySound(th.customSoundUri)
          void notifySupportMessage(title, ev.message.body, Boolean(s.status?.isAdmin))
        }
      } else if (ev.type === 'message-deleted') {
        set((st) => ({
          messagesByPeer: {
            ...st.messagesByPeer,
            [ev.peerId]: (st.messagesByPeer[ev.peerId] ?? []).filter((m) => m.id !== ev.messageId)
          }
        }))
      } else if (ev.type === 'message') {
        const myId = s.status?.profile?.id
        const peerId = ev.message.senderId === myId ? ev.message.recipientId : ev.message.senderId
        const isNewIncoming =
          ev.message.senderId !== myId &&
          s.activePeerId !== peerId &&
          !(s.messagesByPeer[peerId] ?? []).some((m) => m.id === ev.message.id)

        set((st) => {
          const prev = st.messagesByPeer[peerId] ?? []
          if (prev.some((m) => m.id === ev.message.id)) return st
          return {
            messagesByPeer: { ...st.messagesByPeer, [peerId]: [...prev, ev.message] },
            unreadByPeer:
              ev.message.senderId !== myId && st.activePeerId !== peerId
                ? { ...st.unreadByPeer, [peerId]: (st.unreadByPeer[peerId] ?? 0) + 1 }
                : st.unreadByPeer
          }
        })

        if (isNewIncoming) {
          const friend = get().friends.find((f) => f.profile.id === peerId)
          const senderName = friend?.profile.displayName || 'Новое сообщение'
          const preview = ev.message.text
            ? ev.message.text
            : ev.message.track
              ? `🎵 ${ev.message.track.artist} — ${ev.message.track.title}`
              : 'Зашифрованное сообщение'
          set({
            banner: {
              id: `msg-${ev.message.id}`,
              title: senderName,
              body: preview,
              peerId,
              kind: 'message'
            }
          })
          hapticSuccess()
          const th = useTheme.getState()
          if (th.notificationSound) void playMobileNotifySound(th.customSoundUri)
          void notifyFriendMessage(senderName, preview, peerId)
        }
      }
    })
    const status = await mobileSocial.init()
    set({ status })
    if (status.signedIn) {
      await get().refreshFriends()
      void get().syncAccountLikes(true)
      void get().syncLibrary(false)
    }
  },

  refreshFriends: async () => {
    if (!get().status?.signedIn) return
    try {
      const ov = await mobileSocial.getFriends()
      if (initialIncomingLoaded) {
        for (const req of ov.incoming) {
          if (!seenIncomingIds.has(req.friendshipId)) {
            seenIncomingIds.add(req.friendshipId)
            set({
              banner: {
                id: `req-${req.friendshipId}`,
                title: 'Заявка в друзья',
                body: `${req.profile.displayName} (@${req.profile.username})`,
                kind: 'request'
              }
            })
            hapticSuccess()
            void notifyFriendRequest(req.profile.displayName, req.profile.username)
          }
        }
      } else {
        ov.incoming.forEach((r) => seenIncomingIds.add(r.friendshipId))
        initialIncomingLoaded = true
      }
      set({ friends: ov.friends, incoming: ov.incoming, outgoing: ov.outgoing, blocked: ov.blocked })
    } catch {
      /* ignore */
    }
  },

  setStatus: (status) => {
    set({ status })
    if (status.signedIn) {
      void get().refreshFriends()
      void get().syncAccountLikes(true)
      void get().syncLibrary(false)
    } else {
      accountLikesBootstrapped = false
    }
  },

  openChat: async (peerId) => {
    set((st) => ({
      activePeerId: peerId,
      unreadByPeer: peerId ? { ...st.unreadByPeer, [peerId]: 0 } : st.unreadByPeer
    }))
    if (!peerId) return
    try {
      const msgs = await mobileSocial.getMessages(peerId, 80)
      set((st) => ({ messagesByPeer: { ...st.messagesByPeer, [peerId]: msgs } }))
    } catch {
      /* ignore */
    }
  },

  loadSupportMessages: async () => {
    if (!get().status?.signedIn) return
    try {
      const msgs = await mobileSocial.getSupportMessages()
      set({ supportMessages: msgs, unreadSupport: 0 })
    } catch {
      /* ignore */
    }
  },

  sendMessage: async (peerId, payload) => {
    const msg = await mobileSocial.sendMessage(peerId, payload)
    set((st) => {
      const prev = st.messagesByPeer[peerId] ?? []
      if (prev.some((m) => m.id === msg.id)) return st
      return { messagesByPeer: { ...st.messagesByPeer, [peerId]: [...prev, msg] } }
    })
  },

  deleteMessage: async (peerId, msgId) => {
    await mobileSocial.deleteMessage(msgId)
    set((st) => ({
      messagesByPeer: {
        ...st.messagesByPeer,
        [peerId]: (st.messagesByPeer[peerId] ?? []).filter((m) => m.id !== msgId)
      }
    }))
  },

  syncActivity: async (isPlaying, track) => {
    if (!get().status?.signedIn) return
    await mobileSocial.updateActivity(isPlaying, track).catch(() => undefined)
  },

  setRecoveryCodeModal: (recoveryCodeModal) => set({ recoveryCodeModal }),
  openShareTrack: (tr) =>
    set({
      shareTrackDraft: {
        id: tr.id,
        source: tr.source,
        title: tr.title,
        artist: tr.artist,
        cover: tr.cover,
        sourceUrl: tr.sourceUrl,
        duration: Math.round(tr.duration || 0)
      }
    }),
  closeShareTrack: () => set({ shareTrackDraft: null }),
  dismissBanner: () => set({ banner: null }),
  requestNavSocial: (peerId, socialTab) => set({ pendingNavTab: { tab: 'social', peerId, socialTab } }),
  requestNavAdmin: (adminTab) => set({ pendingNavTab: { tab: 'admin', adminTab } }),
  requestNavMarket: (marketTab) => set({ pendingNavTab: { tab: 'market', marketTab } }),
  clearPendingNav: () => set({ pendingNavTab: null }),

  syncAccountLikes: async (firstRun = false) => {
    if (!get().status?.signedIn || likesSyncBusy) return
    likesSyncBusy = true
    try {
      const lib = useLibrary.getState()
      let remoteLikes = await mobileSocial.getAccountLikes(!firstRun && accountLikesBootstrapped)
      if (!remoteLikes) return
      if ((firstRun || !accountLikesBootstrapped) && remoteLikes) {
        const remoteSet = new Set(remoteLikes.map((t) => t.id))
        const localOnly = lib.likedIds
          .filter((id) => !remoteSet.has(id))
          .map((id) => lib.tracksById[id])
          .filter((tr): tr is Track => Boolean(tr))
          .map((tr) => ({
            id: tr.id,
            source: tr.source,
            title: tr.title,
            artist: tr.artist,
            cover: tr.cover,
            sourceUrl: tr.sourceUrl,
            duration: Math.round(tr.duration || 0)
          }))
        if (localOnly.length > 0) {
          await mobileSocial.bulkUpsertAccountLikes(localOnly).catch(() => undefined)
          remoteLikes = (await mobileSocial.getAccountLikes()) ?? remoteLikes
        }
        accountLikesBootstrapped = true
      }
      const tracks: Track[] = remoteLikes.map((t) => ({ ...t, addedAt: Date.now() }))
      if (tracks.length > 0) lib.rememberTracks(tracks)
      const fresh = useLibrary.getState()
      const nextIds = [...new Set(tracks.map((t) => t.id))]
      const same =
        nextIds.length === fresh.likedIds.length &&
        nextIds.every((id, i) => id === fresh.likedIds[i])
      if (!same) {
        useLibrary.setState({ likedIds: nextIds })
      }
    } catch {
      /* ignore temporary error */
    } finally {
      likesSyncBusy = false
    }
  },

  syncLibrary: async (pushOnly = false) => {
    if (!get().status?.signedIn || libSyncBusy) return
    libSyncBusy = true
    try {
      const lib = useLibrary.getState()
      if (!pushOnly) {
        const remote = await mobileSocial.pullLibrarySync().catch(() => null)
        if (remote) {
          const added: Track[] = []
          const remoteLikedIds: string[] = []
          for (const t of remote.likedTracks ?? []) {
            const tr: Track = { ...t, addedAt: Date.now() }
            added.push(tr)
            remoteLikedIds.push(tr.id)
          }
          if (added.length) lib.rememberTracks(added)
          // user_liked_tracks is the source of truth once loaded; a stale library copy must not revive removed likes.
          const newlyAddedFromRemote = accountLikesBootstrapped
            ? []
            : remoteLikedIds.filter((id) => !lib.likedIds.includes(id))
          if (newlyAddedFromRemote.length > 0) {
            useLibrary.setState({ likedIds: [...newlyAddedFromRemote, ...lib.likedIds] })
          }
          const existingPl = new Set(lib.playlists.map((p) => p.id))
          const nextPlaylists = [...lib.playlists]
          let changedPl = false
          for (const rp of remote.playlists ?? []) {
            if (existingPl.has(rp.id)) continue
            const pTracks: Track[] = (rp.tracks ?? []).map((t) => ({ ...t, addedAt: Date.now() }))
            if (pTracks.length) lib.rememberTracks(pTracks)
            nextPlaylists.push({
              id: rp.id,
              name: rp.name,
              cover: rp.cover ?? pTracks[0]?.cover,
              createdAt: rp.updatedAt || Date.now(),
              updatedAt: rp.updatedAt || Date.now(),
              trackIds: pTracks.map((t) => t.id)
            })
            changedPl = true
          }
          if (changedPl) useLibrary.setState({ playlists: nextPlaylists })
        }
      }

      const fresh = useLibrary.getState()
      const payload: SyncedLibraryPayload = {
        likedTracks: fresh.likedIds
          .map((id) => fresh.tracksById[id])
          .filter((tr): tr is Track => Boolean(tr))
          .slice(0, 1000)
          .map((tr) => ({
            id: tr.id,
            source: tr.source,
            title: tr.title,
            artist: tr.artist,
            cover: tr.cover,
            sourceUrl: tr.sourceUrl,
            duration: Math.round(tr.duration || 0)
          })),
        playlists: fresh.playlists.slice(0, 50).map((p) => ({
          id: p.id,
          name: p.name,
          cover: p.cover,
          updatedAt: p.updatedAt || Date.now(),
          tracks: p.trackIds
            .map((id) => fresh.tracksById[id])
            .filter((tr): tr is Track => Boolean(tr))
            .slice(0, 1000)
            .map((tr) => ({
              id: tr.id,
              source: tr.source,
              title: tr.title,
              artist: tr.artist,
              cover: tr.cover,
              sourceUrl: tr.sourceUrl,
              duration: Math.round(tr.duration || 0)
            }))
        }))
      }
      await mobileSocial.pushLibrarySync(payload)
      set({ lastSyncedAt: new Date().toLocaleTimeString().slice(0, 5) })
    } catch {
      /* ignore */
    } finally {
      libSyncBusy = false
    }
  }
}))
