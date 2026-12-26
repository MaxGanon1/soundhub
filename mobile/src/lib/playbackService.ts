import TrackPlayer, { Event } from 'react-native-track-player'
import { usePlayer } from '../store/player'
import { useTheme } from '../store/theme'

let resumeAfterInterruption = false

export async function playbackService(): Promise<void> {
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
