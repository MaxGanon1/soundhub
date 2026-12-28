import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import type { MatchCandidate, Track } from '@shared/types'
import {
  applyAudioFx,
  audio,
  clearAudioSource,
  hasAudioSource,
  rampFadeGain,
  resetFadeGain,
  resumeAudioContext,
  setAudioSource,
  setLevelTrack,
  setLeveling,
  setBaseAudioVolume,
  setFadeGainImmediate
} from '@renderer/lib/audio'
import { tr } from '@renderer/lib/i18n'
import { flushStores, safeSetItem, safeStorage } from '@renderer/lib/safeStorage'
import { useAudioFx } from './audioFx'
import { useLibrary } from './library'
import { useOffline } from './offline'
import type { WaveMode } from '@shared/waveMode'
import { allowed, forgetWave, isBlocked, nextWave, prepareWave, takeWave, useTaste } from './taste'
import { useStats } from './stats'
import { toast } from './ui'
import { useYouTube } from './youtube'

export type RepeatMode = 'off' | 'all' | 'one'

export interface PlayContext {
  id?: string
  name: string
}

interface PlayerState {
  queue: Track[]
  index: number
  original: Track[] | null
  context: PlayContext | null
  playing: boolean
  buffering: boolean
  duration: number
  volume: number
  muted: boolean
  shuffle: boolean
  repeat: RepeatMode
  autoplayRadio: boolean
  radioLoading: boolean

  playQueue: (tracks: Track[], start?: number, context?: PlayContext | null) => void
  startTrackRadio: (track: Track) => Promise<void>
  /** Endless music around the user's taste; false when nothing was found */
  playWave: () => Promise<boolean>
  /** Changes the tuning; a playing wave goes on with new songs after the current one */
  tuneWave: (mode: WaveMode) => Promise<void>
  /** Stops recommending an artist and drops their songs from what the app queued itself */
  blockArtist: (artist: string) => void
  fetchMoreRadio: (seed?: Track) => Promise<Track[]>
  toggleAutoplayRadio: () => void
  applyMatch: (track: Track, candidate: MatchCandidate) => void
  toggle: () => void
  play: () => void
  pause: () => void
  next: (auto?: boolean) => void
  prev: () => void
  seek: (t: number) => void
  setVolume: (v: number) => void
  toggleMute: () => void
  toggleShuffle: () => void
  cycleRepeat: () => void
  enqueue: (tracks: Track[]) => void
  playNext: (tracks: Track[]) => void
  removeAt: (i: number) => void
  moveInQueue: (fromIndex: number, toIndex: number) => void
  jump: (i: number) => void
  clearQueue: () => void
}

export const WAVE_ID = 'wave'
const RESUME_KEY = 'soundhub-resume'
let resumePosition = Number(localStorage.getItem(RESUME_KEY) ?? 0) || 0
/** Where a song should start; only for that song */
let pendingSeek: { id: string; pos: number } | null = null
let fallbackAttemptedKey: string | null = null
let currentLoadSeq = 0
// A new link for the same song is tried once before switching platforms; again after a minute, for long sets.
let refreshed: { id: string; at: number; pos?: number } = { id: '', at: 0 }
const PREFETCH_TTL = 3.5 * 60 * 1000 // a prepared SoundCloud link lives about 6 minutes
const UPCOMING = 3
const prefetchedAt = new Map<string, number>()
let hoverTimer: ReturnType<typeof setTimeout> | null = null
let hoverBusy = false
let prefetchTimer: ReturnType<typeof setTimeout> | null = null
let radioPromise: Promise<Track[]> | null = null
/** Grows each time another queue is started: what was asked for the previous one is then ignored */
let queueEpoch = 0
/** A press of "next" at the end of the queue that waits for the radio; one at a time */
let advancing: Promise<void> | null = null
const QUEUE_SAVED = 500

/** Another queue starts: nothing asked for the previous one may touch it. */
function newQueue(): void {
  queueEpoch++
  radioPromise = null
  advancing = null
  radioTriedForIndex = -1
}
let radioTriedForIndex = -1
let crossfadeTriggeredForIndex = -1
let fadeInOnNextPlay = false
/** The song was chosen by hand; otherwise one that cannot be opened is passed over */
let picked = true
/** Songs in a row that could not be opened */
let failed = 0
/** YouTube asked to prove this is not a bot: nothing is loaded ahead from it until then */
let calmUntil = 0
const isBotCheck = (msg: string): boolean => /requires sign-in|not a bot/i.test(msg)

/** No source has this song right now: a queue that plays by itself goes on, a chosen song stays with a message. */
function giveUp(t: Track, msg = ''): void {
  const s = usePlayer.getState()
  pendingSeek = null
  if (isBotCheck(msg)) calmUntil = Date.now() + 10 * 60_000
  if (!picked && failed < 4 && s.repeat !== 'one' && s.index < s.queue.length - 1) {
    failed++
    toast(`«${t.title}» сейчас недоступна, включаю следующую`, 'info')
    s.next()
    return
  }
  failed = 0
  const only = useYouTube.getState().matchPref
  toast(
    isBotCheck(msg)
      ? `YouTube временно не отдаёт «${t.title}» без входа. Попробуй позже или войди в YouTube в настройках`
      : only !== 'auto'
        ? `«${t.title}» не нашлась в ${only === 'youtube' ? 'YouTube Music' : 'SoundCloud'}. В настройках можно включить оба источника`
        : `Не удалось запустить «${t.title}». Попробуй позже или выбери другую версию (ПКМ → Выбрать аудио)`,
    'error'
  )
}

function prefetchTrack(track: Track | undefined): Promise<void> {
  if (!track || (track.source !== 'soundcloud' && track.source !== 'spotify' && track.source !== 'youtube')) return Promise.resolve()
  const off = useOffline.getState()
  if (off.isEffectiveOffline() || off.isDownloaded(track.id)) return Promise.resolve()
  if (track.source === 'youtube' && Date.now() < calmUntil) return Promise.resolve()
  if (Date.now() - (prefetchedAt.get(track.id) ?? 0) < PREFETCH_TTL) return Promise.resolve()
  if (prefetchedAt.size > 300) prefetchedAt.clear()
  prefetchedAt.set(track.id, Date.now())

  const stored = useLibrary.getState().remoteTracks[track.id]
  const matchUrl = track.matchedSourceUrl ?? stored?.matchedSourceUrl
  const matchSource = track.matchedSource ?? stored?.matchedSource
  return window.soundhub.stream
    .resolve({
      id: track.id,
      source: track.source,
      sourceUrl: track.sourceUrl,
      title: track.title,
      artist: track.artist,
      duration: track.duration,
      matchUrl,
      matchSource
    })
    .then((res) => {
      if (res.matchedTrack) {
        useLibrary.getState().rememberTrack(track)
        useLibrary.getState().updateRemoteTrack(track.id, {
          matchedSource: res.matchedTrack.source,
          matchedSourceUrl: res.matchedTrack.sourceUrl,
          matchedTitle: res.matchedTrack.title,
          matchedArtist: res.matchedTrack.artist,
          cover: res.cover ?? track.cover
        })
      }
    })
    .catch((err: Error) => {
      if (isBotCheck(err.message)) calmUntil = Date.now() + 10 * 60_000
      prefetchedAt.delete(track.id)
    })
}

/** Prepares the song under the cursor, so a click starts it right away. One at a time. */
/** Gets the wave and its first song ready before the button is pressed. */
export async function warmWave(): Promise<void> {
  await prefetchTrack((await prepareWave())[0])
}

export function warmOnHover(track: Track | null): void {
  if (hoverTimer) clearTimeout(hoverTimer)
  hoverTimer = null
  if (!track) return
  hoverTimer = setTimeout(() => {
    if (hoverBusy) return
    hoverBusy = true
    void prefetchTrack(track).finally(() => {
      hoverBusy = false
    })
  }, 180)
}

function scheduleUpcomingPrefetch(): void {
  if (prefetchTimer) clearTimeout(prefetchTimer)
  prefetchTimer = setTimeout(() => {
    const s = usePlayer.getState()
    if (!s.queue.length) return
    const next = s.queue.slice(s.index + 1, s.index + 1 + UPCOMING)
    if (!next.length && s.repeat === 'all') next.push(s.queue[0])
    const seq = currentLoadSeq
    void (async () => {
      // Two at a time; stops when another song is started, its own list follows.
      const first = prefetchTrack(next[0])
      await new Promise((r) => setTimeout(r, 600))
      if (seq === currentLoadSeq) void prefetchTrack(next[1])
      await first
      if (seq === currentLoadSeq) void prefetchTrack(next[2])
    })()
  }, 300)
}

export const getResumePosition = (): number => resumePosition

function normTrackKey(t: Track): string {
  return `${t.artist.toLowerCase().replace(/[^a-z0-9а-яё]+/gi, '')}|${t.title.toLowerCase().replace(/[^a-z0-9а-яё]+/gi, '')}`
}

function shuffled<T>(arr: T[]): T[] {
  const a = arr.slice()
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[a[i], a[j]] = [a[j], a[i]]
  }
  return a
}

/** Starts a queue from a given second (used when playback moves here from another device). */
export function resumeQueueAt(tracks: Track[], position: number): void {
  usePlayer.getState().playQueue(tracks, 0)
  pendingSeek = position > 3 && tracks[0] ? { id: tracks[0].id, pos: position } : null
}

function applyVolume(): void {
  const { volume, muted } = usePlayer.getState()
  setBaseAudioVolume(muted ? 0 : volume * volume)
}

function formatStreamQuality(format?: string, bitrate?: number, sampleRate?: number): string | undefined {
  const parts: string[] = []
  if (format) parts.push(format)
  if (bitrate) parts.push(`${bitrate} kbps`)
  if (sampleRate) parts.push(`${(sampleRate / 1000).toFixed(sampleRate % 1000 === 0 ? 0 : 1)} kHz`)
  return parts.length ? parts.join(' • ') : undefined
}

async function load(autoplay: boolean, opts?: { tryAlternate?: boolean; fresh?: boolean }): Promise<void> {
  const seq = ++currentLoadSeq
  const { queue, index } = usePlayer.getState()
  const t = queue[index]
  if (pendingSeek && pendingSeek.id !== t?.id) pendingSeek = null
  if (!t) return

  if (!opts?.tryAlternate && !opts?.fresh) {
    fallbackAttemptedKey = null
    refreshed = { id: '', at: 0 }
    useStats.getState().recordPlay(t)
  }

  useLibrary.getState().rememberTrack(t)
  useLibrary.getState().pushRecentTrack(t.id)

  if (t.source === 'local') {
    if (!t.url) {
      toast(`"${t.title}" has no playable file`, 'error')
      return
    }
    resumePosition = 0
    usePlayer.setState({ duration: t.duration || 0, buffering: true })
    setLevelTrack(t.id)
    setAudioSource(t.url, false, autoplay)
    return
  }

  if (t.source === 'soundcloud' || t.source === 'spotify' || t.source === 'youtube') {
    const off = useOffline.getState()
    const offlineEntry = off.getEntry(t.id)
    if (!offlineEntry && off.isEffectiveOffline()) {
      clearAudioSource()
      resumePosition = 0
      usePlayer.setState({ duration: t.duration || 0, buffering: false, playing: false })
      toast(`Офлайн-режим: «${t.title}» не скачан`, 'info')
      return
    }
    if (!offlineEntry && (t.source === 'soundcloud' || t.source === 'youtube') && !t.sourceUrl && !t.title) {
      toast(`"${t.title}" has no stream URL`, 'error')
      return
    }
    clearAudioSource()
    resumePosition = 0
    usePlayer.setState({ duration: t.duration || 0, buffering: true, playing: false })

    try {
      const stored = useLibrary.getState().remoteTracks[t.id]
      const matchUrl = t.matchedSourceUrl ?? stored?.matchedSourceUrl
      const matchSource = t.matchedSource ?? stored?.matchedSource
      const res = await window.soundhub.stream.resolve({
        id: t.id,
        source: t.source,
        sourceUrl: t.sourceUrl,
        title: t.title,
        artist: t.artist,
        duration: t.duration,
        matchUrl,
        matchSource,
        tryAlternate: Boolean(opts?.tryAlternate),
        fresh: Boolean(opts?.fresh)
      })
      if (seq !== currentLoadSeq) return

      const quality = formatStreamQuality(res.format, res.bitrate, res.sampleRate)
      const enriched: Track = {
        ...t,
        duration: t.duration || res.duration || 0,
        codec: res.codec ?? t.codec,
        bitrate: res.bitrate ?? t.bitrate,
        sampleRate: res.sampleRate ?? t.sampleRate,
        format: res.format ?? t.format,
        cover: offlineEntry?.coverUrl ?? res.cover ?? t.cover,
        streamQuality: quality ?? t.streamQuality,
        matchedSource: res.matchedTrack?.source ?? matchSource ?? t.matchedSource,
        matchedSourceUrl: res.matchedTrack?.sourceUrl ?? matchUrl ?? t.matchedSourceUrl,
        matchedTitle: res.matchedTrack?.title ?? t.matchedTitle ?? stored?.matchedTitle,
        matchedArtist: res.matchedTrack?.artist ?? t.matchedArtist ?? stored?.matchedArtist
      }
      if (
        res.matchedTrack &&
        res.matchedTrack.source !== t.source &&
        res.matchedTrack.sourceUrl !== matchUrl
      ) {
        const label = res.matchedTrack.source === 'youtube' ? 'YouTube Music' : 'SoundCloud'
        toast(`Переключили «${t.title}» на ${label}`, 'info')
      }
      useLibrary.getState().rememberTrack(enriched)
      usePlayer.setState((s) => ({
        queue: s.queue.map((item, idx) => (idx === s.index && item.id === t.id ? enriched : item)),
        duration: enriched.duration || s.duration
      }))

      setLevelTrack(`${t.id}|${enriched.matchedSourceUrl ?? ''}`)
      setAudioSource(res.url, Boolean(res.isHls), autoplay)
    } catch (err) {
      if (seq !== currentLoadSeq) return
      const msg = (err as Error).message || 'Failed to resolve stream'
      usePlayer.setState({ buffering: false, playing: false })
      if (/Офлайн-режим/i.test(msg)) {
        toast(msg, 'info')
      } else if (/yt-dlp is not installed/i.test(msg)) {
        toast('Download yt-dlp in Settings to stream YouTube & SoundCloud', 'error')
      } else {
        giveUp(t, msg)
      }
    }
    return
  }

  toast(`"${t.title}" has no playable stream yet`, 'error')
}

export const usePlayer = create<PlayerState>()(
  persist(
    (set, get) => ({
      queue: [],
      index: 0,
      original: null,
      context: null,
      playing: false,
      buffering: false,
      duration: 0,
      volume: 0.8,
      muted: false,
      shuffle: false,
      repeat: 'off',
      autoplayRadio: true,
      radioLoading: false,

      playQueue: (tracks, start = 0, context = null) => {
        if (!tracks.length) return
        newQueue()
        picked = context?.id !== WAVE_ID && !context?.id?.startsWith('mix:')
        failed = 0
        const s = Math.min(Math.max(0, start), tracks.length - 1)
        if (get().shuffle) {
          set({
            original: tracks.slice(),
            queue: [tracks[s], ...shuffled(tracks.filter((_, i) => i !== s))],
            index: 0,
            context,
            radioLoading: false
          })
        } else {
          set({ queue: tracks.slice(), original: null, index: s, context, radioLoading: false })
        }
        if (context?.id) useLibrary.getState().pushRecentCollection(context.id)
        void load(true)
      },

      startTrackRadio: async (track) => {
        newQueue()
        set({
          radioLoading: false,
          queue: [track],
          original: null,
          index: 0,
          shuffle: false,
          context: { name: `Radio • ${track.title}` },
          autoplayRadio: true
        })
        toast(tr('toast.radioStarted', { name: track.title }), 'success')
        void load(true)
        await get().fetchMoreRadio(track)
      },

      playWave: async () => {
        const first = await takeWave()
        if (!first.length) return false
        useLibrary.getState().rememberTracks(first)
        set({ shuffle: false, autoplayRadio: true })
        get().playQueue(first, 0, { id: WAVE_ID, name: tr('wave.title') })
        setTimeout(() => void prepareWave(get().queue), 20_000) // the one after this
        return true
      },

      tuneWave: async (mode) => {
        useTaste.setState({ waveMode: mode })
        forgetWave()
        if (get().context?.id !== WAVE_ID) return warmWave()
        const more = await nextWave(get().queue.slice(0, get().index + 1)).catch(() => [])
        const { queue, index, context } = get()
        if (!more.length || context?.id !== WAVE_ID || useTaste.getState().waveMode !== mode) return
        useLibrary.getState().rememberTracks(more)
        const played = queue.slice(0, index + 1)
        set({ queue: [...played, ...more.filter((t) => !played.some((p) => p.id === t.id))] })
        void prepareWave(get().queue)
      },

      blockArtist: (artist) => {
        useTaste.getState().block(artist)
        const { queue, index, context } = get()
        // own playlists stay as they are; only automatic queues are cleaned
        if (context?.id !== WAVE_ID && !context?.id?.startsWith('mix:') && context?.id) return
        const current = queue[index]
        set({ queue: [...queue.slice(0, index + 1), ...queue.slice(index + 1).filter((t) => !isBlocked(t))] })
        if (current && isBlocked(current)) get().next()
      },

      fetchMoreRadio: (seed) => {
        if (radioPromise) return radioPromise
        const { queue, index } = get()
        const target = seed ?? queue[index]
        if (!target) return Promise.resolve([])

        const recentWindow = queue.slice(-50)
        const excludeIds = recentWindow.map((t) => t.id)
        const excludeKeys = recentWindow.map(normTrackKey)
        const stored = useLibrary.getState().remoteTracks[target.id]

        set({ radioLoading: true })
        const epoch = queueEpoch
        const mine: Promise<Track[]> = (get().context?.id === WAVE_ID ? nextWave(queue) : window.soundhub.catalog
          .getRadio({
            track: {
              id: target.id,
              source: target.source,
              title: target.title,
              artist: target.artist,
              artistId: target.artistId,
              sourceUrl: target.sourceUrl,
              matchedSourceUrl: target.matchedSourceUrl ?? stored?.matchedSourceUrl
            },
            excludeIds,
            excludeKeys,
            limit: 12
          }).then(allowed))
          .then((added) => {
            if (epoch !== queueEpoch) return [] // another queue plays now: these songs were for the previous one
            if (added.length > 0) {
              useLibrary.getState().rememberTracks(added)
              set((s) => ({
                queue: [...s.queue, ...added],
                original: s.original ? [...s.original, ...added] : null
              }))
              prefetchTrack(added[0])
            }
            return added
          })
          .catch(() => [] as Track[])
          .finally(() => {
            if (radioPromise !== mine) return
            radioPromise = null
            set({ radioLoading: false })
          })
        radioPromise = mine
        return mine
      },

      toggleAutoplayRadio: () => {
        const next = !get().autoplayRadio
        radioTriedForIndex = -1
        set({ autoplayRadio: next })
        toast(tr(next ? 'toast.radioOn' : 'toast.radioOff'))
      },

      applyMatch: (track, candidate) => {
        const patch: Partial<Track> = {
          matchedSource: candidate.source,
          matchedSourceUrl: candidate.sourceUrl,
          matchedTitle: candidate.title,
          matchedArtist: candidate.artist
        }
        useLibrary.getState().updateRemoteTrack(track.id, patch)
        const patchItem = (item: Track): Track => (item.id === track.id ? { ...item, ...patch } : item)
        set((s) => ({
          queue: s.queue.map(patchItem),
          original: s.original ? s.original.map(patchItem) : null
        }))
        const cur = get().queue[get().index]
        if (cur?.id === track.id) {
          void load(true)
        }
      },

      toggle: () => {
        if (!hasAudioSource()) {
          if (get().queue[get().index]) {
            pendingSeek = resumePosition > 0 ? { id: get().queue[get().index].id, pos: resumePosition } : null
            void load(true)
          }
          return
        }
        if (audio.paused) audio.play().catch(() => undefined)
        else audio.pause()
      },
      play: () => {
        if (!hasAudioSource()) get().toggle()
        else audio.play().catch(() => undefined)
      },
      pause: () => audio.pause(),

      next: (auto = false) => {
        const { queue, index, repeat, autoplayRadio } = get()
        if (!queue.length) return
        picked = false
        if (index < queue.length - 1) {
          set({ index: index + 1 })
          void load(true)
        } else if (repeat === 'all') {
          set({ index: 0 })
          void load(true)
        } else if (autoplayRadio) {
          if (advancing) return // already waiting for the radio: a second press must not skip its first song
          const seed = queue[index]
          const epoch = queueEpoch
          const mine: Promise<void> = get()
            .fetchMoreRadio(seed)
            .then((added) => {
              if (epoch !== queueEpoch) return
              if (added.length > 0) {
                const cur = get()
                if (cur.index < cur.queue.length - 1) {
                  set({ index: cur.index + 1 })
                  void load(true)
                }
              } else if (auto) {
                audio.pause()
                audio.currentTime = 0
              }
            })
            .finally(() => {
              if (advancing === mine) advancing = null
            })
          advancing = mine
        } else if (auto) {
          audio.pause()
          audio.currentTime = 0
        }
      },

      prev: () => {
        const { index } = get()
        if (audio.currentTime > 3 || index === 0) {
          if (hasAudioSource()) audio.currentTime = 0
          return
        }
        picked = true
        set({ index: index - 1 })
        void load(true)
      },
      seek: (t) => {
        crossfadeTriggeredForIndex = -1
        fadeInOnNextPlay = false
        resetFadeGain()
        if (!hasAudioSource()) {
          resumePosition = t
          return
        }
        audio.currentTime = t
      },
      setVolume: (v) => {
        set({ volume: Math.min(1, Math.max(0, v)), muted: false })
        applyVolume()
      },
      toggleMute: () => {
        set({ muted: !get().muted })
        applyVolume()
      },
      toggleShuffle: () => {
        const { shuffle, queue, index, original } = get()
        const cur = queue[index]
        if (!shuffle) {
          if (!cur) return set({ shuffle: true })
          set({
            shuffle: true,
            original: queue.slice(),
            queue: [cur, ...shuffled(queue.filter((_, i) => i !== index))],
            index: 0
          })
        } else {
          const base = original ?? queue
          const ni = cur ? Math.max(0, base.findIndex((t) => t.id === cur.id)) : 0
          set({ shuffle: false, original: null, queue: base, index: ni })
        }
      },
      cycleRepeat: () => {
        const r = get().repeat
        set({ repeat: r === 'off' ? 'all' : r === 'all' ? 'one' : 'off' })
      },
      enqueue: (tracks) =>
        set((s) => ({ queue: [...s.queue, ...tracks], original: s.original ? [...s.original, ...tracks] : null })),
      playNext: (tracks) =>
        set((s) => {
          const q = s.queue.slice()
          q.splice(s.queue.length ? s.index + 1 : 0, 0, ...tracks)
          return { queue: q, original: s.original ? [...s.original, ...tracks] : null }
        }),
      removeAt: (i) =>
        set((s) => {
          if (i === s.index || i < 0 || i >= s.queue.length) return {}
          const q = s.queue.filter((_, k) => k !== i)
          // also from the order kept for turning shuffle off, or the song would come back
          const at = s.original ? s.original.findIndex((t) => t.id === s.queue[i].id) : -1
          return {
            queue: q,
            index: i < s.index ? s.index - 1 : s.index,
            original: s.original && at >= 0 ? s.original.filter((_, k) => k !== at) : s.original
          }
        }),
      moveInQueue: (fromIndex, toIndex) =>
        set((s) => {
          if (
            fromIndex === toIndex ||
            fromIndex < 0 ||
            toIndex < 0 ||
            fromIndex >= s.queue.length ||
            toIndex >= s.queue.length
          ) {
            return {}
          }
          const q = s.queue.slice()
          const curTrackId = q[s.index]?.id
          const [moved] = q.splice(fromIndex, 1)
          q.splice(toIndex, 0, moved)
          let nextIdx = s.index
          if (fromIndex === s.index) nextIdx = toIndex
          else if (fromIndex < s.index && toIndex >= s.index) nextIdx = s.index - 1
          else if (fromIndex > s.index && toIndex <= s.index) nextIdx = s.index + 1
          if (q[nextIdx]?.id !== curTrackId && curTrackId) {
            const found = q.findIndex((x) => x.id === curTrackId)
            if (found >= 0) nextIdx = found
          }
          return { queue: q, index: nextIdx }
        }),
      jump: (i) => {
        if (i < 0 || i >= get().queue.length) return
        picked = true
        set({ index: i })
        void load(true)
      },
      clearQueue: () =>
        set((s) => {
          radioTriedForIndex = -1
          const cur = s.queue[s.index]
          return cur ? { queue: [cur], index: 0, original: null } : { queue: [], index: 0, original: null }
        })
    }),
    {
      name: 'soundhub-player',
      storage: safeStorage(),
      partialize: (s) => {
        // a long queue is saved as the part around the current song, so the same song is current after a restart
        const from = Math.max(0, Math.min(s.index - QUEUE_SAVED / 2, s.queue.length - QUEUE_SAVED))
        const whole = s.queue.length <= QUEUE_SAVED
        return {
          volume: s.volume,
          muted: s.muted,
          // ponytail: the order before shuffle is kept only for queues saved whole; a cut one comes back unshuffled
          shuffle: s.shuffle && (whole || !s.original),
          order: whole && s.original?.length === s.queue.length ? s.original.map((t) => t.id) : null,
          repeat: s.repeat,
          autoplayRadio: s.autoplayRadio,
          queue: s.queue.slice(from, from + QUEUE_SAVED),
          index: s.index - from,
          context: s.context
        }
      },
      merge: (saved, current) => {
        const { order, ...rest } = (saved ?? {}) as Partial<PlayerState> & { order?: string[] | null }
        // the order before shuffle comes back as the same songs, found by id
        const pool = (rest.queue ?? []).slice()
        const original: Track[] = []
        for (const id of order ?? []) {
          const at = pool.findIndex((t) => t.id === id)
          if (at >= 0) original.push(...pool.splice(at, 1))
        }
        const ok = Boolean(order) && pool.length === 0
        return { ...current, ...rest, original: ok ? original : null, shuffle: Boolean(rest.shuffle) && (ok || !order) }
      },
      onRehydrateStorage: () => (state) => {
        if (!state) return
        const valid = (t: Track): boolean =>
          t.source === 'local' || t.source === 'soundcloud' || t.source === 'spotify' || t.source === 'youtube'
        if (state.queue.some((t) => !valid(t))) state.original = null
        state.queue = state.queue.filter(valid)
        if (state.index >= state.queue.length) state.index = Math.max(0, state.queue.length - 1)
        if (typeof state.autoplayRadio !== 'boolean') state.autoplayRadio = true
      }
    }
  )
)

/** Stops and empties the player: on sign-out the queue belongs to the account that left. */
export function resetPlayer(): void {
  newQueue()
  pendingSeek = null
  resumePosition = 0
  clearAudioSource()
  usePlayer.setState({ queue: [], index: 0, original: null, context: null, playing: false, buffering: false, duration: 0, radioLoading: false })
}

export const useCurrentTrack = (): Track | null => usePlayer((s) => s.queue[s.index] ?? null)

function updateMediaSession(t: Track | null): void {
  const ms = navigator.mediaSession
  if (!ms) return
  const safeCover = t?.cover && /^(https?:|data:|blob:)/i.test(t.cover) ? t.cover : undefined
  ms.metadata = t
    ? new MediaMetadata({
        title: t.title,
        artist: t.artist,
        album: t.album ?? '',
        artwork: safeCover ? [{ src: safeCover, sizes: '512x512' }] : []
      })
    : null
}

let initialized = false

/** Wires the audio element to the store. Call once on app start. */
export function initPlayer(): void {
  if (initialized) return
  initialized = true
  applyVolume()
  setLeveling(useAudioFx.getState().leveling)
  applyAudioFx(useAudioFx.getState())
  useAudioFx.subscribe((fx, prev) => {
    if (fx.leveling !== prev.leveling) setLeveling(fx.leveling)
    if (
      fx.enabled !== prev.enabled ||
      fx.bands !== prev.bands ||
      fx.bassBoost !== prev.bassBoost ||
      fx.reverb !== prev.reverb ||
      fx.speed !== prev.speed ||
      fx.preservesPitch !== prev.preservesPitch
    ) {
      applyAudioFx(fx)
    }
    if (fx.crossfadeSec === 0 && prev.crossfadeSec > 0) {
      crossfadeTriggeredForIndex = -1
      fadeInOnNextPlay = false
      resetFadeGain()
    }
  })

  const st = usePlayer.getState
  if (st().queue[st().index]) usePlayer.setState({ duration: st().queue[st().index].duration })

  audio.addEventListener('play', () => {
    usePlayer.setState({ playing: true })
    resumeAudioContext()
    applyAudioFx(useAudioFx.getState())
  })
  audio.addEventListener('pause', () => {
    usePlayer.setState({ playing: false })
    resetFadeGain()
    flushStores()
  })
  audio.addEventListener('waiting', () => usePlayer.setState({ buffering: true }))
  audio.addEventListener('playing', () => {
    failed = 0
    usePlayer.setState({ buffering: false })
    scheduleUpcomingPrefetch()
    if (fadeInOnNextPlay) {
      fadeInOnNextPlay = false
      const cf = useAudioFx.getState().crossfadeSec
      if (cf > 0) {
        setFadeGainImmediate(0.05)
        rampFadeGain(1, Math.min(cf, 2.2))
      } else {
        resetFadeGain()
      }
    } else {
      resetFadeGain()
    }
  })
  audio.addEventListener('canplay', () => usePlayer.setState({ buffering: false }))
  audio.addEventListener('loadedmetadata', () => {
    crossfadeTriggeredForIndex = -1
    if (Number.isFinite(audio.duration)) usePlayer.setState({ duration: audio.duration })
    if (pendingSeek) {
      if (pendingSeek.id === st().queue[st().index]?.id) audio.currentTime = Math.min(pendingSeek.pos, audio.duration || pendingSeek.pos)
      pendingSeek = null
    }
    if (refreshed.pos != null && refreshed.id === st().queue[st().index]?.id) audio.currentTime = refreshed.pos
    refreshed.pos = undefined
  })
  audio.addEventListener('timeupdate', () => {
    const s = st()
    if (!s.playing || !Number.isFinite(audio.duration) || audio.duration <= 10) return

    const remaining = audio.duration - audio.currentTime

    // 0. Smooth crossfade near end of track
    const fx = useAudioFx.getState()
    const hasNextTrack = s.index < s.queue.length - 1 || s.repeat === 'all' || s.autoplayRadio
    if (
      fx.crossfadeSec > 0 &&
      !fx.sleepAfterTrack &&
      s.repeat !== 'one' &&
      hasNextTrack &&
      audio.duration > fx.crossfadeSec * 2 + 4
    ) {
      if (remaining <= fx.crossfadeSec && remaining > 0.35 && crossfadeTriggeredForIndex !== s.index) {
        crossfadeTriggeredForIndex = s.index
        rampFadeGain(0.03, remaining)
      } else if (remaining <= 0.35 && crossfadeTriggeredForIndex === s.index) {
        crossfadeTriggeredForIndex = -1
        fadeInOnNextPlay = true
        s.next(true)
        return
      }
    }

    // 1. Auto-append similar Radio tracks when reaching the end of the queue
    if (s.autoplayRadio && s.repeat === 'off' && s.index >= s.queue.length - 1 && radioTriedForIndex !== s.index) {
      if (remaining <= 25 || (s.queue.length === 1 && audio.currentTime > 3)) {
        radioTriedForIndex = s.index
        void s.fetchMoreRadio(s.queue[s.index])
      }
    }

    // 2. Fallback pre-fetch the next track stream 18s before current ends
    if (audio.duration <= 20 || remaining > 18) return
    const nextIdx = s.index < s.queue.length - 1 ? s.index + 1 : s.repeat === 'all' ? 0 : -1
    if (nextIdx < 0 || nextIdx === s.index) return
    prefetchTrack(s.queue[nextIdx])
  })
  audio.addEventListener('ended', () => {
    const fx = useAudioFx.getState()
    if (fx.sleepAfterTrack) {
      fx.clearSleepTimer()
      resetFadeGain()
      audio.pause()
      audio.currentTime = 0
      toast('Таймер сна: воспроизведение остановлено', 'info')
      return
    }
    if (fx.crossfadeSec > 0 && st().repeat !== 'one') {
      fadeInOnNextPlay = true
    } else {
      resetFadeGain()
    }
    if (st().repeat === 'one') {
      audio.currentTime = 0
      audio.play().catch(() => undefined)
    } else st().next(true)
  })
  audio.addEventListener('error', () => {
    const t = st().queue[st().index]
    usePlayer.setState({ buffering: false, playing: false })
    if (!hasAudioSource() || !t) return
    if (t.source === 'local') {
      toast(`Can't play "${t.title}" — file missing or unsupported`, 'error')
      return
    }
    if (useOffline.getState().isEffectiveOffline()) {
      toast(`Офлайн-режим: не удалось открыть «${t.title}»`, 'error')
      return
    }
    // The link may simply have expired (long pause, long set): get a new one and continue from the same second.
    if (refreshed.id !== t.id || Date.now() - refreshed.at > 60_000) {
      refreshed = { id: t.id, at: Date.now(), pos: audio.currentTime > 1 ? audio.currentTime : undefined }
      prefetchedAt.delete(t.id)
      void load(true, { fresh: true })
      return
    }
    // First the same song from the other platform
    if (useYouTube.getState().matchPref === 'auto' && fallbackAttemptedKey !== t.id) {
      fallbackAttemptedKey = t.id
      const activeSrc = t.matchedSource ?? (t.source === 'youtube' ? 'youtube' : 'soundcloud')
      const altLabel = activeSrc === 'youtube' ? 'SoundCloud' : 'YouTube Music'
      toast(`Поток недоступен — пробуем «${t.title}» на ${altLabel}…`, 'info')
      void load(true, { tryAlternate: true })
      return
    }
    giveUp(t)
  })

  const saveResume = (): void => {
    if (hasAudioSource()) safeSetItem(RESUME_KEY, String(audio.currentTime || 0))
  }
  setInterval(saveResume, 5000)
  // Sleep timer checker (1s interval)
  let sleepFading = false
  setInterval(() => {
    const fx = useAudioFx.getState()
    if (!fx.sleepTimerEndAt) {
      sleepFading = false
      return
    }
    const left = fx.sleepTimerEndAt - Date.now()
    if (left <= 1500 && left > 0 && !sleepFading && !audio.paused) {
      sleepFading = true
      rampFadeGain(0.02, left / 1000)
    }
    if (left <= 0) {
      sleepFading = false
      fx.clearSleepTimer()
      audio.pause()
      resetFadeGain()
      toast('Таймер сна: воспроизведение остановлено', 'info')
    }
  }, 1000)
  window.addEventListener('beforeunload', saveResume)

  const ms = navigator.mediaSession
  if (ms) {
    const handlers: [MediaSessionAction, MediaSessionActionHandler][] = [
      ['play', () => st().play()],
      ['pause', () => st().pause()],
      ['previoustrack', () => st().prev()],
      ['nexttrack', () => st().next()],
      ['seekto', (d) => st().seek(d.seekTime ?? 0)],
      ['seekbackward', (d) => st().seek(Math.max(0, audio.currentTime - (d.seekOffset ?? 10)))],
      ['seekforward', (d) => st().seek(audio.currentTime + (d.seekOffset ?? 10))]
    ]
    for (const [action, h] of handlers) {
      try {
        ms.setActionHandler(action, h)
      } catch {
        /* unsupported action */
      }
    }
  }
  updateMediaSession(st().queue[st().index] ?? null)
  usePlayer.subscribe((s, prev) => {
    const cur = s.queue[s.index] ?? null
    if (cur !== (prev.queue[prev.index] ?? null)) updateMediaSession(cur)
    if (ms && s.playing !== prev.playing) ms.playbackState = s.playing ? 'playing' : 'paused'
  })
}
