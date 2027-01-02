import { applySoundMode } from './soundFx'
import TrackPlayer, {
  AppKilledPlaybackBehavior,
  Capability,
  Event,
  IOSCategory,
  IOSCategoryOptions,
  State,
  TrackType
} from 'react-native-track-player'
import { AppState, Platform } from 'react-native'
import { useTheme } from '../store/theme'

export interface AudioCallbacks {
  onStatus: (info: { playing: boolean; buffering: boolean; position: number; duration: number }) => void
  onEnded: () => void
  onError: (msg: string) => void
}

export interface LoadAudioOptions {
  isHls?: boolean
  headers?: Record<string, string>
  title?: string
  artist?: string
  artwork?: string
  duration?: number
  gainDb?: number
  /** Starts quiet and gets to full volume over this many seconds */
  fadeInSec?: number
}

let playerReady = false
let listenersAttached = false
let activeCb: AudioCallbacks | null = null
let lastPlaying = false
let lastBuffering = false
let lastPosition = 0
let lastDuration = 0
let currentRate = 1
let gain = 1 // evens out loudness between songs
let fade = 1 // smooth change of songs
let fadeTimer: ReturnType<typeof setInterval> | null = null
/** Goes up with every load and unload: a load that was overtaken stops at its next step */
let loadId = 0

/** Android stops timers once the app is off the screen, so a fade would hang where it was. */
const noFades = (): boolean => Platform.OS === 'android' && AppState.currentState !== 'active'

const applyVolume = (): void => {
  if (playerReady) void TrackPlayer.setVolume(gain * fade).catch(() => undefined)
}

export function setGainDb(db: number): void {
  gain = Math.pow(10, Math.min(0, db) / 20)
  applyVolume()
}

/** Moves the volume to `target` (0..1) over `sec` seconds; 0 seconds sets it right away. */
export function fadeTo(target: number, sec: number): void {
  if (fadeTimer) clearInterval(fadeTimer)
  fadeTimer = null
  if (noFades()) {
    if (sec > 0 && target < fade) return // no way back up from a fade-out
    sec = 0
  }
  if (sec <= 0) {
    fade = target
    applyVolume()
    return
  }
  const from = fade
  const start = Date.now()
  fadeTimer = setInterval(() => {
    const k = Math.min(1, (Date.now() - start) / (sec * 1000))
    fade = from + (target - from) * k
    applyVolume()
    if (k === 1 && fadeTimer) {
      clearInterval(fadeTimer)
      fadeTimer = null
    }
  }, 100)
}

AppState.addEventListener('change', () => {
  if (fadeTimer && noFades()) fadeTo(1, 0)
})

function emitStatus(): void {
  activeCb?.onStatus({
    playing: lastPlaying,
    buffering: lastBuffering,
    position: lastPosition,
    duration: lastDuration
  })
}

function attachListeners(): void {
  if (listenersAttached) return
  listenersAttached = true

  TrackPlayer.addEventListener(Event.PlaybackState, ({ state }) => {
    lastPlaying = state === State.Playing
    lastBuffering = state === State.Buffering || state === State.Loading
    emitStatus()
  })

  TrackPlayer.addEventListener(Event.PlaybackProgressUpdated, ({ position, duration }) => {
    lastPosition = position
    if (duration > 0) lastDuration = duration
    emitStatus()
  })

  TrackPlayer.addEventListener(Event.PlaybackQueueEnded, ({ position }) => {
    if (position > 0) {
      activeCb?.onEnded()
    }
  })

  TrackPlayer.addEventListener(Event.PlaybackError, (ev) => {
    // Android refused the "playing now" status; the song itself plays, restarting it would only make it worse
    if (ev.code === 'android-foreground-service-start-not-allowed') return
    activeCb?.onError(ev.message || 'Playback error')
  })
}

async function ensurePlayer(): Promise<void> {
  if (playerReady) {
    attachListeners()
    return
  }
  try {
    await TrackPlayer.setupPlayer({
      waitForBuffer: true,
      // iOS reads this once per launch; Android is handled in playbackService (RemoteDuck).
      iosCategory: IOSCategory.Playback,
      iosCategoryOptions: useTheme.getState().pauseOnOtherAudio ? [] : [IOSCategoryOptions.MixWithOthers]
    })
  } catch (e) {
    const msg = (e as Error)?.message || ''
    if (!msg.toLowerCase().includes('already been initialized')) {
      throw e
    }
  }
  await TrackPlayer.updateOptions({
    progressUpdateEventInterval: 0.4,
    capabilities: [
      Capability.Play,
      Capability.Pause,
      Capability.SkipToNext,
      Capability.SkipToPrevious,
      Capability.SeekTo
    ],
    compactCapabilities: [Capability.Play, Capability.Pause, Capability.SkipToNext],
    notificationCapabilities: [
      Capability.Play,
      Capability.Pause,
      Capability.SkipToNext,
      Capability.SkipToPrevious,
      Capability.SeekTo
    ],
    android: {
      appKilledPlaybackBehavior: AppKilledPlaybackBehavior.ContinuePlayback,
      // Between two songs the player is empty while the next link is looked up. The library drops the
      // "playing now" status after 5 seconds of that, and Android 12+ does not give it back to an app
      // that is off the screen: the music then dies within a minute. A minute covers a slow network.
      stopForegroundGracePeriod: 60
    }
  })
  playerReady = true
  attachListeners()
}

export async function unloadAudio(): Promise<void> {
  loadId++
  if (!playerReady) return
  activeCb = null
  lastPlaying = false
  lastBuffering = false
  lastPosition = 0
  lastDuration = 0
  try {
    await TrackPlayer.reset()
  } catch {
    /* ignore */
  }
}

export async function loadAndPlayAudio(
  url: string,
  cb: AudioCallbacks,
  opts?: LoadAudioOptions
): Promise<void> {
  const id = ++loadId
  await ensurePlayer()
  if (id !== loadId) return
  activeCb = cb
  lastPlaying = false
  lastBuffering = true
  lastPosition = 0
  lastDuration = opts?.duration ?? 0
  emitStatus()

  try {
    await TrackPlayer.reset()
  } catch {
    /* ignore */
  }
  if (id !== loadId) return

  fadeTo(opts?.fadeInSec && !noFades() ? 0.05 : 1, 0)
  setGainDb(opts?.gainDb ?? 0)
  await TrackPlayer.add({
    url,
    title: opts?.title || 'SoundHub',
    artist: opts?.artist || 'SoundHub',
    artwork: opts?.artwork,
    duration: opts?.duration && opts.duration > 0 ? opts.duration : undefined,
    headers: opts?.headers,
    type: opts?.isHls ? TrackType.HLS : TrackType.Default
  })
  if (id !== loadId) return
  if (currentRate !== 1) {
    try {
      await TrackPlayer.setRate(currentRate)
    } catch {
      /* ignore */
    }
  }
  await TrackPlayer.play()
  void applySoundMode()
}

export async function setAudioRate(rate: number): Promise<void> {
  const safe = Math.min(1.4, Math.max(0.65, Number(rate.toFixed(2)) || 1))
  currentRate = safe
  if (!playerReady) return
  try {
    await TrackPlayer.setRate(safe)
  } catch {
    /* ignore */
  }
}

export async function setAudioPlaying(play: boolean): Promise<void> {
  if (!playerReady) return
  try {
    if (play) await TrackPlayer.play()
    else await TrackPlayer.pause()
  } catch {
    /* ignore */
  }
}

export async function seekAudio(seconds: number): Promise<void> {
  if (!playerReady) return
  try {
    const target = Math.max(0, seconds)
    lastPosition = target
    await TrackPlayer.seekTo(target)
    emitStatus()
  } catch {
    /* ignore */
  }
}
