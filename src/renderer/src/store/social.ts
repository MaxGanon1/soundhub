import { create } from 'zustand'
import type {
  ChatMessage,
  FriendEntry,
  FriendRequestEntry,
  ListeningActivity,
  SharedTrackPayload,
  SocialEvent,
  SocialProfile,
  SocialStatus,
  Track
} from '@shared/types'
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
  activePeerId: string | null
  unreadByPeer: Record<string, number>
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
  sendMessage: (peerId: string, payload: { text?: string; track?: SharedTrackPayload }) => Promise<ChatMessage>
  deleteMessage: (peerId: string, messageId: string) => Promise<void>
  openShareTrack: (track: Track) => void
  closeShareTrack: () => void
  setRecoveryCodeModal: (code: string | null) => void
  setStatus: (status: SocialStatus) => void
  syncPlayerActivity: (track: Track | null | undefined, playing: boolean) => void
}

let unsubEvents: (() => void) | null = null
let activityTimer: ReturnType<typeof setTimeout> | null = null

export const useSocial = create<SocialState>()((set, get) => ({
  status: null,
  friends: [],
  incoming: [],
  outgoing: [],
  blocked: [],
  messagesByPeer: {},
  activePeerId: null,
  unreadByPeer: {},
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
            set({ friends: [], incoming: [], outgoing: [], blocked: [], messagesByPeer: {}, unreadByPeer: {} })
          }
          return
        }
        if (ev.type === 'friends-changed') {
          void s.refreshFriends()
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
          if (ev.message.senderId !== myId && s.activePeerId !== peerId) {
            const sender = s.friends.find((f) => f.profile.id === peerId)?.profile
            const preview = ev.message.track
              ? `🎵 ${ev.message.track.artist} — ${ev.message.track.title}`
              : ev.message.text?.slice(0, 60) || 'Новое сообщение'
            toast(`${sender?.displayName ?? 'Друг'}: ${preview}`, 'info')
          }
        }
      })
    }

    try {
      const status = await window.soundhub.social.getStatus()
      set({ status })
      if (status.signedIn) {
        await get().refreshFriends()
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
    } else {
      set({ friends: [], incoming: [], outgoing: [], blocked: [], messagesByPeer: {}, unreadByPeer: {}, activePeerId: null })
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
