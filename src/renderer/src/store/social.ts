import { create } from 'zustand'
import type { FriendStreak } from '@shared/streak'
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
import { safeSetItem } from '@renderer/lib/safeStorage'
import { clearAccountData } from './account'
import { restoredPlaylists, useLibrary } from './library'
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
  streaks: Record<string, FriendStreak>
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
  refreshStreaks: () => void
  openChat: (peerId: string | null) => Promise<void>
  loadMessages: (peerId: string) => Promise<void>
  loadSupportMessages: () => Promise<void>
  clearSupportUnread: () => void
  sendMessage: (peerId: string, payload: { text?: string; track?: SharedTrackPayload; replyTo?: string }) => Promise<ChatMessage>
  setReaction: (messageId: string, emoji: string) => Promise<void>
  deleteMessage: (peerId: string, messageId: string) => Promise<void>
  openShareTrack: (track: Track) => void
  closeShareTrack: () => void
  setRecoveryCodeModal: (code: string | null) => void
  setStatus: (status: SocialStatus) => void
  syncLibrary: () => Promise<void>
  syncAccountLikes: (firstRun?: boolean) => Promise<void>
  syncPlayerActivity: (track: Track | null | undefined, playing: boolean) => void
}

let unsubEvents: (() => void) | null = null
let activityTimer: ReturnType<typeof setTimeout> | null = null
let streakTimer: ReturnType<typeof setTimeout> | undefined
let libSyncing = false
let likesSyncing = false
let accountLikesBootstrapped = false
/** Likes the account had at the previous check; null before the first one. */
let remoteLikeIds: Set<string> | null = null
/** Deletions the account already knows from this run: one of them gone from its list means "undo" on another device. */
const sharedDeleted = new Set<string>()
/** Account the full sync was already started for. */
let syncedFor: string | null = null

// Newest message seen in each chat, to mark the chats that got messages while the app was closed.
const SEEN_KEY = 'soundhub.chatSeen'
let seen: Record<string, string> = {}
try {
  seen = JSON.parse(localStorage.getItem(SEEN_KEY) ?? '{}') as Record<string, string>
} catch {
  /* start over */
}
const seenKey = (peerId: string): string => `${useSocial.getState().status?.profile?.id ?? ''}:${peerId}`

function markSeen(peerId: string, at?: string): void {
  const key = seenKey(peerId)
  if (!at || (seen[key] ?? '') >= at) return
  seen[key] = at
  safeSetItem(SEEN_KEY, JSON.stringify(seen))
}

/** Chats whose last message came from the friend after the chat was last looked at get a badge. */
function checkMissed(): void {
  const { friends, status } = useSocial.getState()
  const myId = status?.profile?.id
  if (!myId) return
  // ponytail: one query per friend, capped at 30, and the badge says 1: the server keeps no read state
  for (const f of friends.slice(0, 30)) {
    const id = f.profile.id
    void window.soundhub.social
      .getMessages(id, 1)
      .then(([m]) => {
        if (!m || useSocial.getState().status?.profile?.id !== myId) return
        const last = seen[seenKey(id)]
        // a chat met for the first time counts as read: old conversations are not news
        if (last === undefined || m.senderId === myId || useSocial.getState().activePeerId === id) return markSeen(id, m.createdAt)
        if (m.createdAt > last) {
          useSocial.setState((st) => ({ unreadByPeer: { ...st.unreadByPeer, [id]: Math.max(st.unreadByPeer[id] ?? 0, 1) } }))
        }
      })
      .catch(() => undefined)
  }
}

/**
 * The full sync, once per sign-in. Changes of the status of the same account (points, profile) do not repeat it.
 * Returns false when there was nothing to start.
 */
function onSignedIn(status: SocialStatus): boolean {
  const id = status.profile?.id
  if (!status.signedIn || !status.enabled || !id || syncedFor === id) return false
  syncedFor = id
  // another account's likes and playlists left on this computer must not be shown to this one or uploaded into it
  const owner = useLibrary.getState().owner
  if (owner && owner !== id) clearAccountData()
  useLibrary.setState({ owner: id })
  const s = useSocial.getState()
  void s.refreshFriends().then(checkMissed)
  void s.syncAccountLikes(true)
  void s.syncLibrary()
  return true
}

function onSignedOut(): void {
  syncedFor = null
  accountLikesBootstrapped = false
  remoteLikeIds = null
  restoredPlaylists.clear()
  sharedDeleted.clear()
  useSocial.setState({
    friends: [],
    streaks: {},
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

/** Sets or clears one person's reaction in whichever loaded chat holds the message */
function withReaction(all: Record<string, ChatMessage[]>, messageId: string, userId: string, emoji: string): Record<string, ChatMessage[]> {
  for (const [peer, list] of Object.entries(all)) {
    const i = list.findIndex((m) => m.id === messageId)
    if (i < 0) continue
    const reactions = { ...list[i].reactions }
    if (emoji) reactions[userId] = emoji
    else delete reactions[userId]
    const next = list.slice()
    next[i] = { ...list[i], reactions }
    return { ...all, [peer]: next }
  }
  return all
}

export const useSocial = create<SocialState>()((set, get) => ({
  status: null,
  friends: [],
  streaks: {},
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
          if (!ev.status.signedIn) onSignedOut()
          else if (!onSignedIn(ev.status)) void s.refreshFriends()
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
        if (ev.type === 'activity') {
          set((st) => ({
            friends: st.friends.map((f) =>
              f.profile.id === ev.activity.userId ? { ...f, activity: ev.activity } : f
            )
          }))
          return
        }
        if (ev.type === 'reaction') {
          set((st) => ({ messagesByPeer: withReaction(st.messagesByPeer, ev.messageId, ev.userId, ev.emoji) }))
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
          get().refreshStreaks()
          if (ev.message.senderId === myId || get().activePeerId === peerId) markSeen(peerId, ev.message.createdAt)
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
      onSignedIn(status)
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

  // A streak changes only when a message is sent or arrives, so one delayed call covers a burst.
  refreshStreaks: () => {
    clearTimeout(streakTimer)
    streakTimer = setTimeout(() => {
      const st = get().status
      if (!st?.signedIn || !st.enabled) return
      window.soundhub.social
        .getFriendStreaks()
        .then((list) => set({ streaks: Object.fromEntries(list.map((s) => [s.peerId, s])) }))
        .catch(() => {})
    }, 800)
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
      get().refreshStreaks()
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
      markSeen(peerId, msgs.at(-1)?.createdAt)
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
    get().refreshStreaks()
    markSeen(peerId, msg.createdAt)
    return msg
  },

  setReaction: async (messageId, emoji) => {
    const me = get().status?.profile?.id
    if (!me) return
    const before = Object.values(get().messagesByPeer).flat().find((m) => m.id === messageId)?.reactions?.[me] ?? ''
    // tapping the same emoji again takes it back
    const next = before === emoji ? '' : emoji
    set((st) => ({ messagesByPeer: withReaction(st.messagesByPeer, messageId, me, next) }))
    try {
      await window.soundhub.social.setReaction(messageId, next)
    } catch (e) {
      set((st) => ({ messagesByPeer: withReaction(st.messagesByPeer, messageId, me, before) }))
      throw e
    }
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
    if (status.signedIn) onSignedIn(status)
    else onSignedOut()
  },

  syncAccountLikes: async (firstRun = false) => {
    const st = get().status
    if (!st?.signedIn || !st.enabled || likesSyncing) return
    likesSyncing = true
    const user = st.profile?.id
    try {
      let remoteLikes = await window.soundhub.social.getAccountLikes(!firstRun && accountLikesBootstrapped)
      if (!remoteLikes) return
      if (firstRun || !accountLikesBootstrapped) {
        const lib = useLibrary.getState()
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
      if (get().status?.profile?.id !== user) return // signed out meanwhile
      const tracks = remoteLikes.map(sharedPayloadToTrack)
      const remoteIds = new Set(tracks.map((t) => t.id))
      const before = remoteLikeIds
      remoteLikeIds = remoteIds
      if (tracks.length > 0) useLibrary.getState().rememberTracks(tracks)
      // A like goes away here only when the account had it at the previous check and has it no more: it was removed
      // on another device. A like the account never listed (a cut or failed answer, one just made here) stays.
      useLibrary.setState((s) => {
        const have = new Set(s.likedIds)
        const added = [...remoteIds].filter((id) => !have.has(id))
        const kept = s.likedIds.filter((id) => remoteIds.has(id) || !before?.has(id))
        return added.length || kept.length !== s.likedIds.length ? { likedIds: [...added, ...kept] } : {}
      })
    } catch {
      /* ignore temporary network error */
    } finally {
      likesSyncing = false
    }
  },

  syncLibrary: async () => {
    const st = get().status
    if (!st?.signedIn || !st.enabled || libSyncing) return
    libSyncing = true
    const user = st.profile?.id
    try {
      const remote = await window.soundhub.social.pullLibrarySync().catch(() => null)
      if (get().status?.profile?.id !== user) return // signed out meanwhile
      if (remote) {
        const likedTracks = (remote.likedTracks ?? []).map(sharedPayloadToTrack)
        const remotePl = remote.playlists ?? []
        const plTracks = remotePl.map((rp) => (rp.tracks ?? []).map(sharedPayloadToTrack))
        // the songs first, the playlists that refer to them in the next line
        useLibrary.getState().rememberTracks([...likedTracks, ...plTracks.flat()])
        const deleted = new Set(remote.deletedPlaylists ?? [])
        // Everything is read from the library as it is now: what the user did during the request stays.
        useLibrary.setState((s) => {
          const mine = new Set(s.playlists.map((p) => p.id))
          // a playlist goes away only when a device of the account said it was deleted, never because the server copy
          // lacks it; one put back here with "undo" stays, and the upload below takes it off the account's list
          // ponytail: "undo" on another device is noticed only within one run of the app; after a restart the playlist stays deleted here
          const known = new Set(s.deletedPlaylists.filter((id) => !(sharedDeleted.has(id) && !deleted.has(id) && remotePl.some((rp) => rp.id === id))))
          let changed = false
          const playlists = s.playlists.flatMap((p) => {
            if (deleted.has(p.id) && !restoredPlaylists.has(p.id)) {
              changed = true
              return []
            }
            const at = remotePl.findIndex((rp) => rp.id === p.id)
            const rp = remotePl[at]
            if (!rp || (rp.updatedAt || 0) <= p.updatedAt) return [p]
            // edited on another device later than here; files from this computer are not in the account's copy
            const ids = plTracks[at].map((t) => t.id)
            const files = p.trackIds.filter((id) => !s.remoteTracks[id] && !ids.includes(id))
            changed = true
            return [{ ...p, name: rp.name, cover: rp.cover ?? p.cover, folder: rp.folder === undefined ? p.folder : rp.folder || undefined, trackIds: [...ids, ...files], updatedAt: rp.updatedAt }]
          })
          remotePl.forEach((rp, at) => {
            if (mine.has(rp.id) || deleted.has(rp.id) || known.has(rp.id)) return
            changed = true
            playlists.push({
              id: rp.id,
              name: rp.name,
              cover: rp.cover ?? plTracks[at][0]?.cover,
              folder: rp.folder || undefined,
              createdAt: rp.updatedAt || Date.now(),
              updatedAt: rp.updatedAt || Date.now(),
              trackIds: plTracks[at].map((t) => t.id)
            })
          })
          const left = new Set(playlists.map((p) => p.id))
          // user_liked_tracks is the source of truth once loaded; a stale library copy must not revive removed likes.
          const liked = accountLikesBootstrapped ? [] : likedTracks.map((t) => t.id).filter((id) => !s.likedIds.includes(id))
          return {
            deletedPlaylists: [...new Set([...known, ...[...deleted].filter((id) => !left.has(id))])].slice(-300),
            ...(changed
              ? { playlists, pinned: s.pinned.filter((x) => !mine.has(x) || left.has(x)), recentCollections: s.recentCollections.filter((x) => !mine.has(x) || left.has(x)) }
              : {}),
            ...(liked.length ? { likedIds: [...new Set(liked), ...s.likedIds] } : {})
          }
        })
        sharedDeleted.clear()
        for (const id of deleted) sharedDeleted.add(id)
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
          folder: p.folder ?? '',
          updatedAt: p.updatedAt || Date.now(),
          tracks: p.trackIds
            .map((id) => freshLib.byId[id] ?? freshLib.remoteTracks[id])
            .filter((tr): tr is Track => Boolean(tr))
            .map(toSharedTrack)
            .filter((t): t is SharedTrackPayload => Boolean(t))
            .slice(0, 1000)
        })),
        deletedPlaylists: freshLib.deletedPlaylists.filter((id) => !freshLib.playlists.some((p) => p.id === id)).slice(-300)
      }
      await window.soundhub.social.pushLibrarySync(payload)
      restoredPlaylists.clear()
      for (const id of payload.deletedPlaylists ?? []) sharedDeleted.add(id)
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
