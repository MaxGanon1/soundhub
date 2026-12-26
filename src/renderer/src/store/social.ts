import { create } from 'zustand'
import type {
  AppBehaviorSettings,
  ChatMessage,
  FriendEntry,
  FriendRequestEntry,
  ListeningActivity,
  SharedTrackPayload,
  SocialEvent,
  SocialProfile,
  SocialStatus,
  SupportMessage,
  SyncedLibraryPayload,
  Track
} from '@shared/types'
import { playNotificationSound } from '@renderer/lib/notifySound'
import { useLibrary } from './library'
import { toast } from './ui'

export function toSharedTrack(tr: Track): SharedTrackPayload | null {
  if (tr.source !== 'youtube' && tr.source !== 'soundcloud' && tr.source !== 'spotify') return null
  return {
    id: tr.id,
    source: tr.source,
    title: tr.title,
    artist: tr.artist,
    cover: tr.cover,
    sourceUrl: tr.sourceUrl,
    duration: Math.max(0, Math.round(tr.duration || 0))
  }
}

export function activityToTrack(act: ListeningActivity): Track | null {
  if (!act.trackId || !act.trackSource || act.trackSource === 'local' || !act.trackTitle) return null
  return {
    id: act.trackId,
    source: act.trackSource,
    title: act.trackTitle,
    artist: act.trackArtist || 'Artist',
    cover: act.trackCover,
    sourceUrl: act.trackSourceUrl,
    duration: act.trackDuration || 0,
    addedAt: Date.now()
  }
}

export function sharedPayloadToTrack(payload: SharedTrackPayload): Track {
  return {
    id: payload.id,
    source: payload.source,
    title: payload.title,
    artist: payload.artist,
    cover: payload.cover,
    sourceUrl: payload.sourceUrl,
    duration: payload.duration || 0,
    addedAt: Date.now()
  }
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
  loading: boolean
  loadingMessages: boolean
  shareTrackDraft: SharedTrackPayload | null
  recoveryCodeModal: string | null
  initialized: boolean

  init: () => Promise<void>
  refreshStatus: () => Promise<SocialStatus>
  refreshFriends: () => Promise<void>
  openChat: (peerId: string | null) => Promise<void>
  loadMessages: (peerId: string) => Promise<void>
  loadSupportMessages: () => Promise<void>
  clearSupportUnread: () => void
  sendMessage: (peerId: string, payload: { text?: string; track?: SharedTrackPayload }) => Promise<ChatMessage>
  deleteMessage: (peerId: string, messageId: string) => Promise<void>
  openShareTrack: (track: Track) => void
  closeShareTrack: () => void
  setRecoveryCodeModal: (code: string | null) => void
  setStatus: (status: SocialStatus) => void
  syncLibrary: (pushOnly?: boolean) => Promise<void>
  syncAccountLikes: (firstRun?: boolean) => Promise<void>
  syncPlayerActivity: (track: Track | null | undefined, playing: boolean) => void
}

let unsubEvents: (() => void) | null = null
let activityTimer: ReturnType<typeof setTimeout> | null = null
let libSyncing = false
let likesSyncing = false
let accountLikesBootstrapped = false

async function notifyIncoming(
  title: string,
  body: string,
  navigate: { name: string; tab?: string; peerId?: string },
  showOsAlways = false
): Promise<void> {
  let settings: AppBehaviorSettings | null = null
  try {
    settings = await window.soundhub.app.getSettings()
  } catch {
    settings = null
  }
  const soundOn = settings ? settings.notificationSound !== false : true
  const osOn = settings ? settings.desktopNotifications !== false : true
  if (soundOn) {
    playNotificationSound(settings?.customNotificationSound)
  }
  if (osOn && (showOsAlways || !document.hasFocus())) {
    void window.soundhub.app.notify({ title, body, navigate })
  }
}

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
  loading: false,
  loadingMessages: false,
  shareTrackDraft: null,
  recoveryCodeModal: null,
  initialized: false,

  init: async () => {
    if (get().initialized) return
    set({ initialized: true })
    if (!unsubEvents) {
      unsubEvents = window.soundhub.social.onEvent((ev: SocialEvent) => {
        const s = get()
        if (ev.type === 'status-changed') {
          set({ status: ev.status })
          if (ev.status.signedIn) {
            void s.refreshFriends()
          } else {
            set({
              friends: [],
              incoming: [],
              outgoing: [],
              blocked: [],
              messagesByPeer: {},
              supportMessages: [],
              unreadByPeer: {},
              unreadSupport: 0
            })
          }
          return
        }
        if (ev.type === 'friends-changed') {
          void s.refreshFriends()
          return
        }
        if (ev.type === 'like-added') {
          const lib = useLibrary.getState()
          const tr = sharedPayloadToTrack(ev.track)
          lib.rememberTrack(tr)
          if (!lib.likedIds.includes(tr.id)) {
            useLibrary.setState({ likedIds: [tr.id, ...lib.likedIds] })
          }
          return
        }
        if (ev.type === 'like-removed') {
          const lib = useLibrary.getState()
          if (lib.likedIds.includes(ev.trackId)) {
            useLibrary.setState({ likedIds: lib.likedIds.filter((id) => id !== ev.trackId) })
          }
          return
        }
        if (ev.type === 'library-changed') {
          void get().syncLibrary(false)
          return
        }
        if (ev.type === 'activity') {
          set((st) => ({
            friends: st.friends.map((f) =>
              f.profile.id === ev.activity.userId ? { ...f, activity: ev.activity } : f
            )
          }))
          return
        }
        if (ev.type === 'message-deleted') {
          set((st) => ({
            messagesByPeer: {
              ...st.messagesByPeer,
              [ev.peerId]: (st.messagesByPeer[ev.peerId] ?? []).filter((m) => m.id !== ev.messageId)
            }
          }))
          return
        }
        if (ev.type === 'support-message') {
          const myId = s.status?.profile?.id
          const isIncoming = ev.message.senderId !== myId
          if (!s.status?.isAdmin && ev.message.userId === myId) {
            set((st) => {
              if (st.supportMessages.some((m) => m.id === ev.message.id)) return st
              return {
                supportMessages: [...st.supportMessages, ev.message],
                unreadSupport: isIncoming ? st.unreadSupport + 1 : st.unreadSupport
              }
            })
          }
          if (isIncoming) {
            const title = s.status?.isAdmin ? 'Поддержка SoundHub — новое обращение' : 'Ответ поддержки SoundHub'
            const nav = s.status?.isAdmin
              ? { name: 'admin', tab: 'support' }
              : { name: 'social', tab: 'support' }
            toast(`${title}: ${ev.message.body.slice(0, 60)}`, 'info')
            void notifyIncoming(title, ev.message.body.slice(0, 120), nav, true)
          }
          return
        }
        if (ev.type === 'message') {
          const myId = s.status?.profile?.id
          const peerId = ev.message.senderId === myId ? ev.message.recipientId : ev.message.senderId
          set((st) => {
            const prev = st.messagesByPeer[peerId] ?? []
            if (prev.some((m) => m.id === ev.message.id)) return st
            const unread =
              ev.message.senderId !== myId && st.activePeerId !== peerId
                ? { ...st.unreadByPeer, [peerId]: (st.unreadByPeer[peerId] ?? 0) + 1 }
                : st.unreadByPeer
            return {
              messagesByPeer: { ...st.messagesByPeer, [peerId]: [...prev, ev.message] },
              unreadByPeer: unread
            }
          })
          if (ev.message.senderId !== myId) {
            const sender = s.friends.find((f) => f.profile.id === peerId)?.profile
            const senderName = sender?.displayName ?? 'Друг'
            const preview = ev.message.track
              ? `🎵 ${ev.message.track.artist} — ${ev.message.track.title}`
              : ev.message.text?.slice(0, 120) || 'Новое сообщение'
            const inactiveChat = s.activePeerId !== peerId || !document.hasFocus()
            if (s.activePeerId !== peerId) {
              toast(`${senderName}: ${preview.slice(0, 60)}`, 'info')
            }
            if (inactiveChat) {
              void notifyIncoming(
                senderName,
                preview,
                { name: 'social', tab: 'chat', peerId },
                s.activePeerId !== peerId
              )
            }
          }
        }
      })
    }

    try {
      const status = await window.soundhub.social.getStatus()
      set({ status })
      if (status.signedIn) {
        await get().refreshFriends()
        void get().syncAccountLikes(true)
        void get().syncLibrary(false)
      }
    } catch {
      /* offline / unconfigured */
    }
  },

  refreshStatus: async () => {
    const status = await window.soundhub.social.getStatus()
    set({ status })
    return status
  },

  loadSupportMessages: async () => {
    if (!get().status?.signedIn) return
    try {
      const msgs = await window.soundhub.social.getSupportMessages()
      set({ supportMessages: msgs, unreadSupport: 0 })
    } catch {
      /* ignore */
    }
  },

  clearSupportUnread: () => set({ unreadSupport: 0 }),

  refreshFriends: async () => {
    const st = get().status
    if (!st?.signedIn || !st.enabled) return
    set({ loading: true })
    try {
      const ov = await window.soundhub.social.getFriends()
      set({
        friends: ov.friends,
        incoming: ov.incoming,
        outgoing: ov.outgoing,
        blocked: ov.blocked
      })
    } catch {
      /* ignore temporary network errors */
    } finally {
      set({ loading: false })
    }
  },

  openChat: async (peerId) => {
    set((st) => ({
      activePeerId: peerId,
      unreadByPeer: peerId ? { ...st.unreadByPeer, [peerId]: 0 } : st.unreadByPeer
    }))
    if (peerId) {
      await get().loadMessages(peerId)
    }
  },

  loadMessages: async (peerId) => {
    if (!get().status?.signedIn) return
    set({ loadingMessages: true })
    try {
      const msgs = await window.soundhub.social.getMessages(peerId, 80)
      set((st) => ({
        messagesByPeer: { ...st.messagesByPeer, [peerId]: msgs },
        unreadByPeer: { ...st.unreadByPeer, [peerId]: 0 }
      }))
    } catch (e) {
      toast((e as Error).message, 'error')
    } finally {
      set({ loadingMessages: false })
    }
  },

  sendMessage: async (peerId, payload) => {
    const msg = await window.soundhub.social.sendMessage(peerId, payload)
    set((st) => {
      const prev = st.messagesByPeer[peerId] ?? []
      if (prev.some((m) => m.id === msg.id)) return st
      return {
        messagesByPeer: { ...st.messagesByPeer, [peerId]: [...prev, msg] }
      }
    })
    return msg
  },

  deleteMessage: async (peerId, messageId) => {
    await window.soundhub.social.deleteMessage(messageId)
    set((st) => ({
      messagesByPeer: {
        ...st.messagesByPeer,
        [peerId]: (st.messagesByPeer[peerId] ?? []).filter((m) => m.id !== messageId)
      }
    }))
  },

  openShareTrack: (track) => {
    const payload = toSharedTrack(track)
    if (!payload) {
      toast('Локальные файлы нельзя отправить в чат — только YT Music / SoundCloud / Spotify', 'info')
      return
    }
    set({ shareTrackDraft: payload })
  },

  closeShareTrack: () => set({ shareTrackDraft: null }),

  setRecoveryCodeModal: (code) => set({ recoveryCodeModal: code }),

  setStatus: (status) => {
    set({ status })
    if (status.signedIn) {
      void get().refreshFriends()
      void get().syncAccountLikes(true)
      void get().syncLibrary(false)
    } else {
      accountLikesBootstrapped = false
      set({
        friends: [],
        incoming: [],
        outgoing: [],
        blocked: [],
        messagesByPeer: {},
        supportMessages: [],
        unreadByPeer: {},
        unreadSupport: 0,
        activePeerId: null
      })
    }
  },

  syncAccountLikes: async (firstRun = false) => {
    const st = get().status
    if (!st?.signedIn || !st.enabled || likesSyncing) return
    likesSyncing = true
    try {
      const lib = useLibrary.getState()
      let remoteLikes = await window.soundhub.social.getAccountLikes(!firstRun && accountLikesBootstrapped)
      if (!remoteLikes) return
      if ((firstRun || !accountLikesBootstrapped) && remoteLikes) {
        const remoteIdSet = new Set(remoteLikes.map((t) => t.id))
        const localOnlyOnline = lib.likedIds
          .filter((id) => !remoteIdSet.has(id))
          .map((id) => lib.byId[id] ?? lib.remoteTracks[id])
          .filter((tr): tr is Track => Boolean(tr && tr.source !== 'local'))
          .map(toSharedTrack)
          .filter((t): t is SharedTrackPayload => Boolean(t))
        if (localOnlyOnline.length > 0) {
          await window.soundhub.social.bulkUpsertAccountLikes(localOnlyOnline).catch(() => undefined)
          remoteLikes = (await window.soundhub.social.getAccountLikes()) ?? remoteLikes
        }
        accountLikesBootstrapped = true
      }
      const tracks = remoteLikes.map(sharedPayloadToTrack)
      if (tracks.length > 0) lib.rememberTracks(tracks)
      const freshLib = useLibrary.getState()
      const localFiles = freshLib.likedIds.filter((id) => {
        const tr = freshLib.byId[id]
        return tr?.source === 'local'
      })
      const nextLikedIds = [...new Set([...tracks.map((t) => t.id), ...localFiles])]
      const same =
        nextLikedIds.length === freshLib.likedIds.length &&
        nextLikedIds.every((id, i) => id === freshLib.likedIds[i])
      if (!same) {
        useLibrary.setState({ likedIds: nextLikedIds })
      }
    } catch {
      /* ignore temporary network error */
    } finally {
      likesSyncing = false
    }
  },

  syncLibrary: async (pushOnly = false) => {
    const st = get().status
    if (!st?.signedIn || !st.enabled || libSyncing) return
    libSyncing = true
    try {
      const lib = useLibrary.getState()
      if (!pushOnly) {
        const remote = await window.soundhub.social.pullLibrarySync().catch(() => null)
        if (remote) {
          const addedTracks: Track[] = []
          const remoteLikedIds: string[] = []
          for (const t of remote.likedTracks ?? []) {
            const tr = sharedPayloadToTrack(t)
            addedTracks.push(tr)
            remoteLikedIds.push(tr.id)
          }
          if (addedTracks.length > 0) lib.rememberTracks(addedTracks)
          // user_liked_tracks is the source of truth once loaded; a stale library copy must not revive removed likes.
          const newlyAddedFromRemote = accountLikesBootstrapped
            ? []
            : remoteLikedIds.filter((id) => !lib.likedIds.includes(id))
          if (newlyAddedFromRemote.length > 0) {
            useLibrary.setState({ likedIds: [...newlyAddedFromRemote, ...lib.likedIds] })
          }
          const existingIds = new Set(lib.playlists.map((p) => p.id))
          const newPlaylists = [...lib.playlists]
          let changedPl = false
          for (const rp of remote.playlists ?? []) {
            if (existingIds.has(rp.id)) continue
            const pTracks = (rp.tracks ?? []).map(sharedPayloadToTrack)
            if (pTracks.length) lib.rememberTracks(pTracks)
            newPlaylists.push({
              id: rp.id,
              name: rp.name,
              cover: rp.cover ?? pTracks[0]?.cover,
              createdAt: rp.updatedAt || Date.now(),
              updatedAt: rp.updatedAt || Date.now(),
              trackIds: pTracks.map((t) => t.id)
            })
            changedPl = true
          }
          if (changedPl) useLibrary.setState({ playlists: newPlaylists })
        }
      }

      const freshLib = useLibrary.getState()
      const payload: SyncedLibraryPayload = {
        likedTracks: freshLib.likedIds
          .map((id) => freshLib.byId[id] ?? freshLib.remoteTracks[id])
          .filter((tr): tr is Track => Boolean(tr))
          .map(toSharedTrack)
          .filter((t): t is SharedTrackPayload => Boolean(t))
          .slice(0, 1000),
        playlists: freshLib.playlists.slice(0, 50).map((p) => ({
          id: p.id,
          name: p.name,
          cover: p.cover,
          updatedAt: p.updatedAt || Date.now(),
          tracks: p.trackIds
            .map((id) => freshLib.byId[id] ?? freshLib.remoteTracks[id])
            .filter((tr): tr is Track => Boolean(tr))
            .map(toSharedTrack)
            .filter((t): t is SharedTrackPayload => Boolean(t))
            .slice(0, 1000)
        }))
      }
      await window.soundhub.social.pushLibrarySync(payload)
    } catch {
      /* ignore temporary network error */
    } finally {
      libSyncing = false
    }
  },

  syncPlayerActivity: (track, playing) => {
    const st = get().status
    if (!st?.signedIn || !st.enabled || !st.profile?.shareActivity) return
    if (activityTimer) clearTimeout(activityTimer)
    activityTimer = setTimeout(() => {
      const shared = track && playing ? toSharedTrack(track) : null
      void window.soundhub.social
        .updateActivity({ isPlaying: Boolean(shared), track: shared })
        .catch(() => undefined)
    }, 600)
  }
}))
