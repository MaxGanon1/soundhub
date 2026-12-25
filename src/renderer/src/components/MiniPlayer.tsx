import { useEffect, useState } from 'react'
import { Heart, Maximize2, Music2, Pause, Play, SkipBack, SkipForward, X } from 'lucide-react'
import type { MiniPlayerState } from '@shared/types'
import { cx, fmtTime } from '@renderer/lib/format'

const EMPTY_STATE: MiniPlayerState = {
  track: null,
  playing: false,
  time: 0,
  duration: 0,
  liked: false
}

export function MiniPlayer(): JSX.Element {
  const [state, setState] = useState<MiniPlayerState>(EMPTY_STATE)

  useEffect(() => {
    document.documentElement.style.background = 'transparent'
    document.body.style.background = 'transparent'
    const off = window.soundhub.mini.onState((next) => setState(next))
    return () => off()
  }, [])

  const send = window.soundhub.mini.sendAction
  const pct = state.duration > 0 ? Math.min(100, Math.max(0, (state.time / state.duration) * 100)) : 0

  return (
    <div className="h-screen w-screen p-1.5">
      <div className="drag panel-strong flex h-full w-full flex-col justify-between overflow-hidden rounded-2xl border border-fg/15 bg-[#121218]/92 px-3 pb-2.5 pt-2.5 shadow-2xl shadow-black/70 backdrop-blur-xl">
        <div className="flex items-center gap-3">
          {state.track?.cover ? (
            <img
              src={state.track.cover}
              alt={state.track.title}
              className="h-14 w-14 shrink-0 rounded-xl object-cover shadow-lg"
            />
          ) : (
            <div className="grid h-14 w-14 shrink-0 place-items-center rounded-xl bg-surface2 text-muted">
              <Music2 size={22} />
            </div>
          )}

          <div className="min-w-0 flex-1">
            <div className="truncate text-[13px] font-bold text-fg">
              {state.track?.title ?? 'SoundHub'}
            </div>
            <div className="truncate text-[11px] text-muted">
              {state.track?.artist ?? 'Ничего не играет'}
            </div>
            <div className="no-drag mt-2 flex items-center gap-1.5">
              <button
                onClick={() => send({ type: 'prev' })}
                className="grid h-7 w-7 place-items-center rounded-full text-fg/80 transition hover:bg-fg/10 hover:text-fg"
              >
                <SkipBack size={14} fill="currentColor" />
              </button>
              <button
                onClick={() => send({ type: 'toggle' })}
                className="accent-btn grid h-7 w-7 place-items-center rounded-full shadow"
              >
                {state.playing ? (
                  <Pause size={13} fill="currentColor" />
                ) : (
                  <Play size={13} fill="currentColor" className="ml-0.5" />
                )}
              </button>
              <button
                onClick={() => send({ type: 'next' })}
                className="grid h-7 w-7 place-items-center rounded-full text-fg/80 transition hover:bg-fg/10 hover:text-fg"
              >
                <SkipForward size={14} fill="currentColor" />
              </button>
              <button
                onClick={() => send({ type: 'like' })}
                className={cx(
                  'ml-1 grid h-7 w-7 place-items-center rounded-full transition hover:bg-fg/10',
                  state.liked ? 'text-accent' : 'text-muted hover:text-fg'
                )}
              >
                <Heart size={13} fill={state.liked ? 'currentColor' : 'none'} />
              </button>
            </div>
          </div>

          <div className="no-drag flex flex-col items-center gap-1 self-start">
            <button
              onClick={() => send({ type: 'close' })}
              className="grid h-6 w-6 place-items-center rounded-full text-muted hover:bg-fg/10 hover:text-fg"
              title="Close mini player"
            >
              <X size={13} />
            </button>
            <button
              onClick={() => send({ type: 'focus-main' })}
              className="grid h-6 w-6 place-items-center rounded-full text-muted hover:bg-fg/10 hover:text-fg"
              title="Open SoundHub"
            >
              <Maximize2 size={12} />
            </button>
          </div>
        </div>

        {/* Slim seek bar */}
        <div className="no-drag mt-1 flex items-center gap-2 text-[10px] tabular-nums text-muted">
          <span className="w-7">{fmtTime(state.time)}</span>
          <div
            onClick={(e) => {
              if (!state.duration) return
              const rect = e.currentTarget.getBoundingClientRect()
              const ratio = Math.min(1, Math.max(0, (e.clientX - rect.left) / rect.width))
              send({ type: 'seek', time: ratio * state.duration })
            }}
            className="relative h-1.5 flex-1 cursor-pointer overflow-hidden rounded-full bg-fg/15"
          >
            <div className="h-full rounded-full bg-accent transition-[width] duration-150" style={{ width: `${pct}%` }} />
          </div>
          <span className="w-7 text-right">{fmtTime(state.duration)}</span>
        </div>
      </div>
    </div>
  )
}
