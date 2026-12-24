import { useEffect, useState } from 'react'
import { audio } from '@renderer/lib/audio'
import { getResumePosition, usePlayer } from '@renderer/store/player'

/** Smooth playback position (rAF while playing, event-driven while paused). */
export function useAudioTime(): number {
  const playing = usePlayer((s) => s.playing)
  const index = usePlayer((s) => s.index)
  const [t, setT] = useState(() => (audio.src ? audio.currentTime : getResumePosition()))

  useEffect(() => {
    let raf = 0
    let last = -1
    const read = (): number => (audio.src ? audio.currentTime : getResumePosition())
    const sync = (): void => setT(read())
    const tick = (): void => {
      const v = read()
      if (Math.abs(v - last) > 0.05) {
        last = v
        setT(v)
      }
      raf = requestAnimationFrame(tick)
    }
    if (playing) tick()
    else sync()
    audio.addEventListener('seeked', sync)
    audio.addEventListener('timeupdate', sync)
    audio.addEventListener('emptied', sync)
    return () => {
      cancelAnimationFrame(raf)
      audio.removeEventListener('seeked', sync)
      audio.removeEventListener('timeupdate', sync)
      audio.removeEventListener('emptied', sync)
    }
  }, [playing, index])

  return t
}
