import TrackPlayer, { Event } from 'react-native-track-player'
import { HEARTBEAT_MS, publish } from '../store/devices'
import { useOffline } from '../store/offline'
import { checkSleepTimer, usePlayer } from '../store/player'
import { claimPoints } from '../store/social'
import { useStats } from '../store/stats'
import { useTheme } from '../store/theme'

let resumeAfterInterruption = false

let tickAt = 0
let secondsAt = 0
let pointsAt = 0
let beatAt = 0
/**
 * Work that goes on while music plays. It hangs on the player's progress reports and reads the clock itself:
 * Android stops JS timers once the app is off the screen, these reports keep coming.
 */
function tick(): void {
  checkSleepTimer()
  const now = Date.now()
  const s = usePlayer.getState()
  if (!s.playing) return
  if (now - tickAt > 5000) secondsAt = now // playing again after a break: the break is not listening
  tickAt = now
  const track = s.queue[s.index]
  if (track && now - secondsAt >= 10_000) {
    secondsAt = now
    useStats.getState().addListeningSeconds(track, 10)
  }
  const isOffline = useOffline.getState().settings.offlineMode
  if (!isOffline && now - pointsAt >= 20_000) {
    pointsAt = now
    claimPoints()
  }
  if (!isOffline && now - beatAt >= HEARTBEAT_MS) {
    beatAt = now
    publish()
  }
}

export async function playbackService(): Promise<void> {
  TrackPlayer.addEventListener(Event.PlaybackProgressUpdated, tick)
  TrackPlayer.addEventListener(Event.RemotePlay, () => {
    void TrackPlayer.play()
    usePlayer.setState({ playing: true })
  })
  TrackPlayer.addEventListener(Event.RemotePause, () => {
    void TrackPlayer.pause()
    usePlayer.setState({ playing: false })
  })
  TrackPlayer.addEventListener(Event.RemoteStop, () => {
    void TrackPlayer.pause()
    usePlayer.setState({ playing: false })
  })
  // Sound in another app: a call or voice message pauses us for a while, another player for good.
  TrackPlayer.addEventListener(Event.RemoteDuck, ({ paused, permanent }) => {
    if (paused || permanent) {
      if (permanent && !useTheme.getState().pauseOnOtherAudio) return
      resumeAfterInterruption = !permanent && usePlayer.getState().playing
      void TrackPlayer.pause()
      usePlayer.setState({ playing: false })
    } else if (resumeAfterInterruption) {
      resumeAfterInterruption = false
      void TrackPlayer.play()
      usePlayer.setState({ playing: true })
    }
  })
  TrackPlayer.addEventListener(Event.RemoteNext, () => {
    void usePlayer.getState().next()
  })
  TrackPlayer.addEventListener(Event.RemotePrevious, () => {
    void usePlayer.getState().prev()
  })
  TrackPlayer.addEventListener(Event.RemoteSeek, (e) => {
    void usePlayer.getState().seek(e.position)
  })
}
