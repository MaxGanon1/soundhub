import { create } from 'zustand'
import { applySoundMode, applySpeedPitch, soundModeById } from '../lib/soundFx'
import { fadeTo, loadAndPlayAudio, seekAudio, setAudioPlaying, setAudioRate, unloadAudio } from '../lib/audio'
import { prefetchNext, takePrefetched } from '../lib/prefetch'
import { loadQueue, savePlace, saveQueue } from '../lib/resume'
import type { WaveMode } from '../lib/waveMode'
import { forgetWave, nextWave, prepareWave, takeWave, relatedTo } from '../lib/wave'
import { resolveMobileStream } from '../lib/ytmusic'
import type { MatchCandidate, SharedTrackPayload, Track } from '../types'
import { useLibrary } from './library'
import { useOffline } from './offline'
import { showSnack } from './snack'
import { useSocial } from './social'
import { flushStats, useStats } from './stats'
import { allowed, isBlocked, useTaste } from './taste'
import { useTheme } from './theme'

export type RepeatMode = 'off' | 'all' | 'one'

export type DetailTarget =
  | { kind: 'artist'; name: string; cover?: string }
  | { kind: 'mood'; id: string; title: string; cover?: undefined }
  | { kind: 'album'; id: string; title: string; artist?: string; cover?: string }
  | {
      kind: 'collection'
      collectionType: 'liked' | 'playlist' | 'friday' | 'mix' | 'station' | 'custom'
      id: string
      title: string
      subtitle?: string
      cover?: string
      accent?: string
      tracks?: Track[]
      seedArtists?: string[]
      /** Playlist on YouTube Music to load the songs from */
      youtubeId?: string
      /** Shared mix with this friend */
      friendId?: string
      /** Mix of the user's own artists for this mood */
      moodId?: string
      badge?: string
    }

interface PlayerState {
  queue: Track[]
  index: number
  playing: boolean
  buffering: boolean
  position: number
  duration: number
  shuffle: boolean
  repeat: RepeatMode
  autoplayRadio: boolean
  /** The queue is the endless wave */
  wave: boolean
  /** The queue was put together by the app (mix, radio, wave), not a playlist of the user */
  auto: boolean
  /** The feed of new songs is open and owns the queue */
  feed: boolean
  error: string | null
  fullPlayerOpen: boolean
  actionTrack: Track | null
  /** Song whose story card is open */
  storyTrack: Track | null
  detailTarget: DetailTarget | null
  sleepTimerEndsAt: number | null
  sleepAfterTrack: boolean
  playbackRate: number
  /** id from lib/soundFx */
  soundMode: string

  /** Brings back the queue of the last launch, paused where it stopped */
  restore: () => Promise<void>
  playQueue: (tracks: Track[], startIndex?: number, auto?: boolean, from?: number) => Promise<void>
  openFeed: () => void
  /** Goes back to what was playing before; with `keep` the song from the feed plays on from its start */
  closeFeed: (keep?: boolean) => Promise<void>
  /** False when nothing was found */
  playWave: () => Promise<boolean>
  /** Changes the tuning; a playing wave goes on with new songs after the current one */
  tuneWave: (mode: WaveMode) => Promise<void>
  blockArtist: (artist: string) => void
  toggle: () => Promise<void>
  next: (auto?: boolean) => Promise<void>
  prev: () => Promise<void>
  seek: (seconds: number) => Promise<void>
  setPlaybackRate: (rate: number) => Promise<void>
  setSoundMode: (id: string) => Promise<void>
  toggleShuffle: () => void
  cycleRepeat: () => void
  toggleRadio: () => void
  setSleepTimer: (value: number | 'track' | null) => void
  playNext: (track: Track) => void
  switchTrackMatch: (track: Track, cand: MatchCandidate) => Promise<void>
  setFullPlayerOpen: (open: boolean) => void
  setActionTrack: (track: Track | null) => void
  openDetail: (target: DetailTarget | null) => void
  setNotice: (msg: string | null) => void
}

let loadSeq = 0
/** The song is on screen, but nothing has been loaded yet: set after the queue was restored */
let asleep = false
/** The song was chosen by hand; otherwise one that cannot be opened is passed over */
let picked = true
/** Songs in a row that could not be opened */
let failed = 0
/** What was playing before the feed opened */
let beforeFeed: Pick<PlayerState, 'queue' | 'index' | 'position' | 'duration' | 'wave' | 'auto' | 'shuffle' | 'repeat' | 'playing'> | null = null
let prefetchedSeq = 0
/** Shuffle picks the next track in advance, so the buffered one is the one that plays. */
let plannedShuffle: { from: string; index: number; id: string } | null = null
let fallbackTriedForId: string | null = null
let refreshed: { id: string; at: number } = { id: '', at: 0 }
let radioLoading = false
let radioRetryAt = 0
let fadeOutSeq = 0
let fadeInNext = false
let sleepTimeout: ReturnType<typeof setTimeout> | null = null

function toShared(track: Track | undefined): SharedTrackPayload | null {
  if (!track) return null
  return {
    id: track.id,
    source: track.source,
    title: track.title,
    artist: track.artist,
    cover: track.cover,
    sourceUrl: track.sourceUrl,
    duration: Math.round(track.duration || 0)
  }
}

function nextIndex(s: PlayerState): number | null {
  if (!s.queue.length) return null
  if (s.shuffle && s.queue.length > 1) {
    const from = s.queue[s.index]?.id ?? ''
    if (plannedShuffle?.from !== from || s.queue[plannedShuffle.index]?.id !== plannedShuffle.id) {
      let index = Math.floor(Math.random() * (s.queue.length - 1))
      if (index >= s.index) index++
      plannedShuffle = { from, index, id: s.queue[index].id }
    }
    return plannedShuffle.index
  }
  if (s.index + 1 < s.queue.length) return s.index + 1
  return s.repeat === 'all' ? 0 : null
}

export const usePlayer = create<PlayerState>()((set, get) => {
  /** No source has this song right now: a queue that plays by itself goes on, a chosen song stays with a message. */
  const giveUp = (track: Track): void => {
    const s = get()
    const ni = nextIndex(s)
    if (!picked && !s.feed && ni !== null && ni !== s.index && failed < 4) {
      failed++
      showSnack(`«${track.title}» сейчас недоступна, включаю следующую`)
      void s.next()
      return
    }
    failed = 0
    const only = useTheme.getState().preferredSource
    const error =
      only === 'auto'
        ? 'Песня сейчас недоступна. Попробуй позже или выбери другую версию'
        : `Этой песни нет в ${only === 'youtube' ? 'YT Music' : 'SoundCloud'}. В настройках можно включить оба источника`
    set({ buffering: false, playing: false, error })
    void useSocial.getState().syncActivity(false, null)
  }

  const startTrackAt = async (track: Track, forceAlternate = false, noPrefetch = false, resumeAt = 0): Promise<void> => {
    const seq = ++loadSeq
    asleep = false
    let fadeIn = fadeInNext
    fadeInNext = false
    if (!forceAlternate && !noPrefetch) {
      fallbackTriedForId = null
      refreshed = { id: '', at: 0 }
      if (!get().feed) useStats.getState().recordPlay(track)
    }
    if (!get().feed) useLibrary.getState().pushRecent(track)
    set({ buffering: true, playing: false, position: resumeAt, duration: track.duration || 0, error: null })
    await unloadAudio()

    const { preferredSource, autoFallback } = useTheme.getState()
    const offlineState = useOffline.getState()
    const offlineMode = offlineState.settings.offlineMode
    let playedLocal = false

    try {
      const localStream =
        !forceAlternate && offlineState.entries[track.id]
          ? await offlineState.getLocalStream(track.id)
          : null
      if (seq !== loadSeq) return
      if (!localStream && offlineMode) {
        set({ buffering: false, playing: false, error: 'Офлайн-режим: трек не скачан' })
        showSnack('Офлайн-режим: трек не скачан')
        return
      }
      playedLocal = Boolean(localStream)
      const buffered =
        localStream || forceAlternate || noPrefetch ? null : await takePrefetched(track, preferredSource)
      if (seq !== loadSeq) return
      const resolved = localStream ?? buffered ?? (await resolveMobileStream(track, forceAlternate, preferredSource))
      if (seq !== loadSeq) return

      const enriched: Track = {
        ...track,
        duration: track.duration || resolved.duration || 0,
        cover: localStream?.cover ?? track.cover ?? resolved.cover,
        matchedSource: resolved.matchedTrack?.source ?? track.matchedSource,
        matchedSourceUrl: resolved.matchedTrack?.sourceUrl ?? track.matchedSourceUrl,
        matchedTitle: resolved.matchedTrack?.title ?? track.matchedTitle,
        matchedArtist: resolved.matchedTrack?.artist ?? track.matchedArtist
      }
      set((s) => ({
        queue: s.queue.map((it, idx) => (idx === s.index && it.id === track.id ? enriched : it)),
        duration: enriched.duration || s.duration
      }))
      if (resolved.matchedTrack && resolved.matchedTrack.source !== track.source) {
        const label = resolved.matchedTrack.source === 'youtube' ? 'YouTube Music' : 'SoundCloud'
        set({ error: `Переключили на ${label}` })
        setTimeout(() => {
          if (get().error === `Переключили на ${label}`) set({ error: null })
        }, 2500)
      }

      await loadAndPlayAudio(
        resolved.url,
        {
          onStatus: (info) => {
            if (seq !== loadSeq) return
            if (info.playing) failed = 0
            if (fadeIn && info.playing) {
              fadeIn = false
              fadeTo(1, 2)
            }
            if (resumeAt > 0 && info.playing) {
              const at = resumeAt
              resumeAt = 0
              void seekAudio(at).then(() => fadeTo(1, 0.4))
            }
            set({
              playing: info.playing,
              buffering: info.buffering,
              position: resumeAt > 0 ? resumeAt : info.position,
              duration: info.duration || get().duration
            })
            const st = get()
            if (info.playing && info.position > 1 && prefetchedSeq !== seq && st.repeat !== 'one') {
              const ni = nextIndex(st)
              const offNow = useOffline.getState()
              if (ni !== null && ni !== st.index && !offNow.settings.offlineMode && !offNow.isDownloaded(st.queue[ni].id)) {
                prefetchedSeq = seq
                void prefetchNext(st.queue[ni], preferredSource)
              }
            }
            // Smooth change of songs: quieter towards the end, the next one starts quiet
            const cf = useTheme.getState().crossfadeSec
            const left = info.duration - info.position
            if (cf > 0 && fadeOutSeq !== seq && info.playing && info.duration > cf * 2 + 4 && left <= cf && left > 0.3 && st.repeat !== 'one' && !st.sleepAfterTrack && nextIndex(st) !== null) {
              fadeOutSeq = seq
              fadeTo(0.05, left)
            }
            // Auto-load radio when nearing end of queue
            if (
              !useOffline.getState().settings.offlineMode &&
              (st.wave
                ? info.playing && st.index >= st.queue.length - 3
                : st.autoplayRadio && st.index >= st.queue.length - 1 && info.duration > 15 && info.duration - info.position < 20) &&
              !radioLoading &&
              Date.now() > radioRetryAt
            ) {
              radioLoading = true
              const seed = st.queue[st.index]
              radioRetryAt = Date.now() + 15_000
              void (st.wave ? nextWave(st.queue) : relatedTo(seed, 10).then(allowed))
                .then((more) => {
                  if (more.length) {
                    const seen = new Set(get().queue.map((x) => x.id))
                    const fresh = more.filter((x) => !seen.has(x.id))
                    if (fresh.length) set((s) => ({ queue: [...s.queue, ...fresh] }))
                  }
                })
                .catch(() => undefined)
                .finally(() => {
                  radioLoading = false
                })
            }
          },
          onEnded: () => {
            if (seq !== loadSeq) return
            if (get().sleepAfterTrack) {
              set({ sleepAfterTrack: false, sleepTimerEndsAt: null, playing: false, error: 'Таймер сна: воспроизведение остановлено' })
              void setAudioPlaying(false)
              setTimeout(() => {
                if (get().error === 'Таймер сна: воспроизведение остановлено') set({ error: null })
              }, 3500)
              return
            }
            fadeInNext = useTheme.getState().crossfadeSec > 0 && get().repeat !== 'one'
            if (get().repeat === 'one') {
              void seekAudio(0).then(() => setAudioPlaying(true))
            } else {
              void get().next(true)
            }
          },
          onError: () => {
            if (seq !== loadSeq) return
            if (useOffline.getState().settings.offlineMode || playedLocal) {
              set({ buffering: false, playing: false, error: 'Не удалось открыть скачанный файл' })
              showSnack(`Не удалось открыть «${track.title}»`)
              return
            }
            // The buffered copy may be broken or the link expired: try the same source again first, from the same second.
            if (refreshed.id !== track.id || Date.now() - refreshed.at > 60_000) {
              refreshed = { id: track.id, at: Date.now() }
              void startTrackAt(enriched, false, true, resumeAt || (get().position > 1 ? get().position : 0))
              return
            }
            // First the same song from the other platform
            if (autoFallback && preferredSource === 'auto' && fallbackTriedForId !== track.id) {
              fallbackTriedForId = track.id
              void startTrackAt(enriched, true)
              return
            }
            giveUp(track)
          }
        },
        {
          isHls: resolved.isHls,
          headers: resolved.headers,
          title: enriched.title,
          artist: enriched.artist,
          artwork: enriched.cover,
          duration: enriched.duration || undefined,
          gainDb: useTheme.getState().leveling ? resolved.gainDb : 0,
          fadeInSec: fadeIn || resumeAt > 0 ? 2 : 0
        }
      )
      if (seq !== loadSeq) return
      if (!get().feed && !useOffline.getState().settings.offlineMode) {
        void useSocial.getState().syncActivity(true, toShared(enriched))
      }
    } catch {
      if (seq !== loadSeq) return
      giveUp(track)
    }
  }

  return {
    queue: [],
    index: 0,
    playing: false,
    buffering: false,
    position: 0,
    duration: 0,
    shuffle: false,
    repeat: 'off',
    autoplayRadio: true,
    wave: false,
    auto: false,
    feed: false,
    error: null,
    fullPlayerOpen: false,
    actionTrack: null,
    storyTrack: null,
    detailTarget: null,
    sleepTimerEndsAt: null,
    sleepAfterTrack: false,
    playbackRate: 1,
    soundMode: 'off',

    playWave: async () => {
      const first = await takeWave()
      if (!first.length) return false
      useLibrary.getState().rememberTracks(first)
      set({ shuffle: false, repeat: 'off' })
      void get().playQueue(first, 0, true)
      set({ wave: true })
      setTimeout(() => void prepareWave(get().queue), 20_000) // the one after this
      return true
    },

    tuneWave: async (mode) => {
      useTaste.setState({ waveMode: mode })
      forgetWave()
      if (!get().wave) return warmWave()
      const more = await nextWave(get().queue.slice(0, get().index + 1)).catch(() => [])
      const { queue, index, wave } = get()
      if (!more.length || !wave || useTaste.getState().waveMode !== mode) return
      useLibrary.getState().rememberTracks(more)
      const played = queue.slice(0, index + 1)
      set({ queue: [...played, ...more.filter((t) => !played.some((p) => p.id === t.id))] })
      void prepareWave(get().queue)
    },

    blockArtist: (artist) => {
      useTaste.getState().block(artist)
      const { queue, index, auto } = get()
      if (!auto) return // the user's own playlists stay as they are
      const current = queue[index]
      set({ queue: [...queue.slice(0, index + 1), ...queue.slice(index + 1).filter((t) => !isBlocked(t))] })
      if (current && isBlocked(current)) void get().next()
    },

    restore: async () => {
      const saved = await loadQueue()
      if (!saved || get().queue.length) return // something is already playing
      asleep = true
      set({ ...saved, duration: saved.queue[saved.index].duration || 0 })
    },

    playQueue: async (tracks, startIndex = 0, auto = false, from = 0) => {
      if (!tracks.length) return
      const idx = Math.min(Math.max(0, startIndex), tracks.length - 1)
      picked = !auto
      failed = 0
      set({ queue: tracks.slice(), index: idx, wave: false, auto })
      await startTrackAt(tracks[idx], false, false, from)
    },

    openFeed: () => {
      const { queue, index, position, duration, wave, auto, shuffle, repeat, playing } = get()
      beforeFeed = queue.length ? { queue, index, position, duration, wave, auto, shuffle, repeat, playing } : null
      void setAudioPlaying(false)
      set({ feed: true, shuffle: false, repeat: 'off', playing: false })
    },

    closeFeed: async (keep = false) => {
      const back = beforeFeed
      beforeFeed = null
      const track = get().queue[get().index]
      set({ feed: false })
      if (keep && track) {
        useLibrary.getState().pushRecent(track)
        await get().seek(0)
        if (!get().playing && !get().buffering) await get().toggle()
        set({ fullPlayerOpen: true })
        return
      }
      loadSeq++
      await unloadAudio()
      asleep = true
      set(back ? { ...back, playing: false, buffering: false } : { queue: [], index: 0, position: 0, playing: false, buffering: false })
      if (back?.playing) await get().toggle()
    },

    toggle: async () => {
      const s = get()
      if (!s.queue[s.index]) return
      if (s.buffering) {
        // pause while it loads: the load is dropped, the next press starts from the same second
        loadSeq++
        await unloadAudio()
        asleep = true
        set({ buffering: false, playing: false })
        void useSocial.getState().syncActivity(false, null)
        return
      }
      if (asleep) return startTrackAt(s.queue[s.index], false, false, s.position)
      const nextPlay = !s.playing
      await setAudioPlaying(nextPlay)
      set({ playing: nextPlay })
      if (!useOffline.getState().settings.offlineMode) {
        void useSocial.getState().syncActivity(nextPlay, nextPlay ? toShared(s.queue[s.index]) : null)
      }
    },

    next: async () => {
      const s = get()
      if (!s.queue.length) return
      const nextIdx = nextIndex(s)
      if (nextIdx === null) {
        set({ playing: false })
        return
      }
      picked = false
      set({ index: nextIdx })
      await startTrackAt(s.queue[nextIdx])
    },

    prev: async () => {
      const s = get()
      if (!s.queue.length) return
      if (s.position > 4) {
        await get().seek(0)
        return
      }
      const prevIdx = s.index > 0 ? s.index - 1 : s.repeat === 'all' ? s.queue.length - 1 : 0
      picked = true
      set({ index: prevIdx })
      await startTrackAt(s.queue[prevIdx])
    },

    seek: async (seconds) => {
      set({ position: seconds })
      if (asleep) return
      fadeOutSeq = 0
      fadeTo(1, 0)
      await seekAudio(seconds)
    },

    setPlaybackRate: async (rate) => {
      const safe = Math.min(1.4, Math.max(0.65, Number(rate.toFixed(2)) || 1))
      // a speed picked by hand keeps the normal pitch and ends a slowed / sped up mode
      const mode = soundModeById(get().soundMode)
      set({ playbackRate: safe, soundMode: mode.rate !== 1 ? 'off' : mode.id })
      await setAudioRate(safe)
      if (mode.rate !== 1) await applySoundMode(soundModeById('off'))
      await applySpeedPitch(safe, 1)
    },

    setSoundMode: async (id) => {
      const mode = soundModeById(id)
      set({ soundMode: mode.id, playbackRate: mode.rate })
      await setAudioRate(mode.rate)
      await applySoundMode(mode)
    },

    toggleShuffle: () => set((s) => ({ shuffle: !s.shuffle })),
    cycleRepeat: () =>
      set((s) => ({ repeat: s.repeat === 'off' ? 'all' : s.repeat === 'all' ? 'one' : 'off' })),
    toggleRadio: () => set((s) => ({ autoplayRadio: !s.autoplayRadio })),

    setSleepTimer: (value) => {
      if (sleepTimeout) {
        clearTimeout(sleepTimeout)
        sleepTimeout = null
      }
      if (value === null) {
        set({ sleepTimerEndsAt: null, sleepAfterTrack: false })
        return
      }
      if (value === 'track') {
        set({ sleepTimerEndsAt: null, sleepAfterTrack: true, error: 'Таймер сна: до конца трека' })
        setTimeout(() => {
          if (get().error === 'Таймер сна: до конца трека') set({ error: null })
        }, 2500)
        return
      }
      const ms = Math.max(1, value) * 60 * 1000
      const endsAt = Date.now() + ms
      set({ sleepTimerEndsAt: endsAt, sleepAfterTrack: false, error: `Таймер сна: ${value} мин` })
      setTimeout(() => {
        if (get().error === `Таймер сна: ${value} мин`) set({ error: null })
      }, 2500)
      sleepTimeout = setTimeout(sleepNow, ms)
    },

    playNext: (track) =>
      set((s) => {
        if (!s.queue.length) return { queue: [track], index: 0 }
        const copy = s.queue.slice()
        copy.splice(s.index + 1, 0, track)
        return { queue: copy }
      }),

    switchTrackMatch: async (track, cand) => {
      const patched: Track = {
        ...track,
        matchedSource: cand.source,
        matchedSourceUrl: cand.sourceUrl,
        matchedTitle: cand.title,
        matchedArtist: cand.artist
      }
      set((s) => ({
        queue: s.queue.map((it) => (it.id === track.id ? patched : it))
      }))
      const cur = get().queue[get().index]
      if (cur?.id === track.id) {
        await startTrackAt(patched)
      }
    },

    setFullPlayerOpen: (fullPlayerOpen) => set({ fullPlayerOpen }),
    setActionTrack: (actionTrack) => set({ actionTrack }),
    openDetail: (detailTarget) => set({ detailTarget }),
    setNotice: (error) => set({ error })
  }
})

function sleepNow(): void {
  if (sleepTimeout) clearTimeout(sleepTimeout)
  sleepTimeout = null
  usePlayer.setState({ sleepTimerEndsAt: null, sleepAfterTrack: false, playing: false, error: 'Таймер сна сработал' })
  void setAudioPlaying(false)
  setTimeout(() => {
    if (usePlayer.getState().error === 'Таймер сна сработал') usePlayer.setState({ error: null })
  }, 3500)
}

/** Android stops timers in the background, so the playback service looks at the clock too. */
export function checkSleepTimer(): void {
  const at = usePlayer.getState().sleepTimerEndsAt
  if (at && Date.now() >= at) sleepNow()
}

let placeAt = 0
usePlayer.subscribe((s, p) => {
  if (p.playing && !s.playing) flushStats()
  if (s.feed) return
  if (s.queue !== p.queue || s.index !== p.index || s.shuffle !== p.shuffle || s.repeat !== p.repeat || s.wave !== p.wave) {
    // at once: Android stops timers while the app is in the background
    const { queue, index, wave, auto, shuffle, repeat } = s
    saveQueue({ queue, index, wave, auto, shuffle, repeat })
  }
  const id = s.queue[s.index]?.id
  if (id && s.position !== p.position && (Date.now() - placeAt > 5000 || !s.playing)) {
    placeAt = Date.now()
    savePlace(id, s.position)
  }
})

export const useCurrentTrack = (): Track | null => usePlayer((s) => s.queue[s.index] ?? null)

/** Gets the wave and its first song ready before the button is pressed. */
export async function warmWave(): Promise<void> {
  const [first] = await prepareWave()
  // only one song is kept ready: while music plays that place belongs to the next one in the queue
  if (first && !usePlayer.getState().playing) await prefetchNext(first, useTheme.getState().preferredSource)
}
