import { Audio, type AVPlaybackStatus } from 'expo-av'

export interface AudioCallbacks {
  onStatus: (info: { playing: boolean; buffering: boolean; position: number; duration: number }) => void
  onEnded: () => void
  onError: (msg: string) => void
}

let sound: Audio.Sound | null = null
let modeConfigured = false

async function ensureAudioMode(): Promise<void> {
  if (modeConfigured) return
  modeConfigured = true
  await Audio.setAudioModeAsync({
    staysActiveInBackground: true,
    playsInSilentModeIOS: true,
    shouldDuckAndroid: true,
    playThroughEarpieceAndroid: false
  })
}

export async function unloadAudio(): Promise<void> {
  if (sound) {
    const old = sound
    sound = null
    try {
      await old.unloadAsync()
    } catch {
      /* ignore */
    }
  }
}

export async function loadAndPlayAudio(
  url: string,
  cb: AudioCallbacks,
  opts?: { isHls?: boolean; headers?: Record<string, string> }
): Promise<void> {
  await ensureAudioMode()
  await unloadAudio()
  const source = {
    uri: url,
    ...(opts?.headers ? { headers: opts.headers } : {}),
    ...(opts?.isHls ? { overrideFileExtensionAndroid: 'm3u8' } : {})
  }
  const { sound: created } = await Audio.Sound.createAsync(
    source,
    { shouldPlay: true, progressUpdateIntervalMillis: 400 },
    (status: AVPlaybackStatus) => {
      if (!status.isLoaded) {
        if (status.error) cb.onError(status.error)
        return
      }
      cb.onStatus({
        playing: status.isPlaying,
        buffering: status.isBuffering,
        position: status.positionMillis / 1000,
        duration: (status.durationMillis ?? 0) / 1000
      })
      if (status.didJustFinish && !status.isLooping) {
        cb.onEnded()
      }
    }
  )
  sound = created
}

export async function setAudioPlaying(play: boolean): Promise<void> {
  if (!sound) return
  try {
    if (play) await sound.playAsync()
    else await sound.pauseAsync()
  } catch {
    /* ignore */
  }
}

export async function seekAudio(seconds: number): Promise<void> {
  if (!sound) return
  try {
    await sound.setPositionAsync(Math.max(0, Math.round(seconds * 1000)))
  } catch {
    /* ignore */
  }
}
