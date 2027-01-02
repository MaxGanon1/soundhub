import { useEffect, useState } from 'react'
import { audio } from '@renderer/lib/audio'
import { getResumePosition, usePlayer } from '@renderer/store/player'

/** Playback position: about 8 updates a second while playing (none while the window is out of sight), event-driven while paused. */
export function useAudioTime(): number {
  const playing = usePlayer((s) => s.playing)
  const index = usePlayer((s) => s.index)
  const [t, setT] = useState(() => (audio.src ? audio.currentTime : getResumePosition()))

  useEffect(() => {
    let raf = 0
    let timer = 0
    const read = (): number => (audio.src ? audio.currentTime : getResumePosition())
    const sync = (): void => setT(read())
    const tick = (): void => {
      setT(read())
      // the wait keeps it cheap on fast monitors; asking for a frame pauses it while nobody can see the window
      timer = window.setTimeout(() => (raf = requestAnimationFrame(tick)), 120)
    }
    if (playing) tick()
    else sync()
    audio.addEventListener('seeked', sync)
    audio.addEventListener('timeupdate', sync)
    audio.addEventListener('emptied', sync)
    return () => {
      clearTimeout(timer)
      cancelAnimationFrame(raf)
      audio.removeEventListener('seeked', sync)
      audio.removeEventListener('timeupdate', sync)
      audio.removeEventListener('emptied', sync)
    }
  }, [playing, index])

  return t
}
