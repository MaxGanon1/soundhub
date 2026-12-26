import TrackPlayer, {
  AppKilledPlaybackBehavior,
  Capability,
  Event,
  IOSCategory,
  IOSCategoryOptions,
  State,
  TrackType
} from 'react-native-track-player'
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
}

let playerReady = false
let listenersAttached = false
let activeCb: AudioCallbacks | null = null
let lastPlaying = false
let lastBuffering = false
let lastPosition = 0
let lastDuration = 0
let currentRate = 1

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
      appKilledPlaybackBehavior: AppKilledPlaybackBehavior.ContinuePlayback
    }
  })
  playerReady = true
  attachListeners()
}

export async function unloadAudio(): Promise<void> {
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
  await ensurePlayer()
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

  await TrackPlayer.add({
    url,
    title: opts?.title || 'SoundHub',
    artist: opts?.artist || 'SoundHub',
    artwork: opts?.artwork,
    duration: opts?.duration && opts.duration > 0 ? opts.duration : undefined,
    headers: opts?.headers,
    type: opts?.isHls ? TrackType.HLS : TrackType.Default
  })
  if (currentRate !== 1) {
    try {
      await TrackPlayer.setRate(currentRate)
    } catch {
      /* ignore */
    }
  }
  await TrackPlayer.play()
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
