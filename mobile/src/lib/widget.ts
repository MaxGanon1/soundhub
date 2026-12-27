import { requireOptionalNativeModule } from 'expo'
import { usePlayer } from '../store/player'

interface NowWidget {
  update: (title: string, artist: string, cover: string, playing: boolean) => void
  takePlay: () => boolean
  pin: () => boolean
  addListener: (event: 'onButton', cb: (e: { button: 'prev' | 'toggle' | 'next' }) => void) => { remove: () => void }
}

/** Android home screen widget; missing on iOS. */
const widget = requireOptionalNativeModule<NowWidget>('NowWidget')

export const pinWidget = widget ? (): boolean => widget.pin() : null

/** Call once the last queue is back. */
export function startWidget(): void {
  if (!widget) return
  widget.addListener('onButton', ({ button }) => void usePlayer.getState()[button]())
  let shown = ''
  const show = (): void => {
    const s = usePlayer.getState()
    const t = s.queue[s.index]
    if (!t || s.feed) return
    const playing = s.playing || s.buffering
    const key = `${t.id}|${t.cover ?? ''}|${playing}`
    if (key === shown) return
    shown = key
    widget.update(t.title, t.artist, t.cover ?? '', playing)
  }
  usePlayer.subscribe(show)
  show()
  if (widget.takePlay() && !usePlayer.getState().playing) void usePlayer.getState().toggle()
}
