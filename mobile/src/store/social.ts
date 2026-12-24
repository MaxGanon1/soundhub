import { create } from 'zustand'
import { mobileSocial } from '../lib/social'
import type {
  ChatMessage,
  FriendEntry,
  FriendRequestEntry,
  SharedTrackPayload,
  SocialProfile,
  SocialStatus,
  SyncedLibraryPayload,
  Track
} from '../types'
import { useLibrary } from './library'

interface SocialState {
  status: SocialStatus | null
  friends: FriendEntry[]
  incoming: FriendRequestEntry[]
  outgoing: FriendRequestEntry[]
  blocked: SocialProfile[]
  messagesByPeer: Record<string, ChatMessage[]>
  activePeerId: string | null
  unreadByPeer: Record<string, number>
  recoveryCodeModal: string | null
  shareTrackDraft: SharedTrackPayload | null
  initialized: boolean

  init: () => Promise<void>
  refreshFriends: () => Promise<void>
  setStatus: (s: SocialStatus) => void
  openChat: (peerId: string | null) => Promise<void>
  sendMessage: (peerId: string, payload: { text?: string; track?: SharedTrackPayload }) => Promise<void>
  deleteMessage: (peerId: string, msgId: string) => Promise<void>
  syncActivity: (isPlaying: boolean, track: SharedTrackPayload | null) => Promise<void>
  setRecoveryCodeModal: (code: string | null) => void
  openShareTrack: (track: Track) => void
  closeShareTrack: () => void
  syncLibrary: (pushOnly?: boolean) => Promise<void>
  lastSyncedAt: string | null
}

let libSyncBusy = false

export const useSocial = create<SocialState>()((set, get) => ({
  status: null,
  friends: [],
  incoming: [],
  outgoing: [],
  blocked: [],
  messagesByPeer: {},
  activePeerId: null,
  unreadByPeer: {},
  recoveryCodeModal: null,
  shareTrackDraft: null,
  initialized: false,
  lastSyncedAt: null,

  init: async () => {
    if (get().initialized) return
    set({ initialized: true })
    mobileSocial.onEvent((ev) => {
      const s = get()
      if (ev.type === 'status-changed') {
        set({ status: ev.status })
        if (ev.status.signedIn) void s.refreshFriends()
        else set({ friends: [], incoming: [], outgoing: [], blocked: [], messagesByPeer: {}, unreadByPeer: {} })
      } else if (ev.type === 'friends-changed') {
        void s.refreshFriends()
      } else if (ev.type === 'activity') {
        set((st) => ({
          friends: st.friends.map((f) => (f.profile.id === ev.activity.userId ? { ...f, activity: ev.activity } : f))
        }))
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
      }
    })
    const status = await mobileSocial.init()
    set({ status })
    if (status.signedIn) {
      await get().refreshFriends()
      void get().syncLibrary(false)
    }
  },

  refreshFriends: async () => {
    if (!get().status?.signedIn) return
    try {
      const ov = await mobileSocial.getFriends()
      set({ friends: ov.friends, incoming: ov.incoming, outgoing: ov.outgoing, blocked: ov.blocked })
    } catch {
      /* ignore */
    }
  },

  setStatus: (status) => {
    set({ status })
    if (status.signedIn) {
      void get().refreshFriends()
      void get().syncLibrary(false)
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
          const mergedLikes = [...new Set([...lib.likedIds, ...remoteLikedIds])]
          if (mergedLikes.length !== lib.likedIds.length) {
            useLibrary.setState({ likedIds: mergedLikes })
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
          .slice(0, 500)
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
            .slice(0, 200)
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
