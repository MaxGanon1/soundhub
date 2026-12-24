import TrackPlayer, { Event } from 'react-native-track-player'
import { usePlayer } from '../store/player'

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
