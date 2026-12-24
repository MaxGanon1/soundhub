import { Layers, Pause, Play } from 'lucide-react'
import { Cover } from './ui'
import { SourceIcon } from './SourceIcon'
import type { Collection } from '@renderer/lib/collections'
import { cx } from '@renderer/lib/format'
import { usePlayer } from '@renderer/store/player'
import { useUI } from '@renderer/store/ui'

export function playCollection(c: Collection, start = 0): void {
  usePlayer.getState().playQueue(c.tracks, start, { id: c.id, name: c.name })
}

export function CollectionCard({ c, fluid }: { c: Collection; fluid?: boolean }): JSX.Element {
  const navigate = useUI((s) => s.navigate)
  const isCtx = usePlayer((s) => s.context?.id === c.id)
  const playing = usePlayer((s) => s.playing)
  const toggle = usePlayer((s) => s.toggle)
  const live = isCtx && playing
  const round = c.kind === 'artist'

  return (
    <div
      onClick={() => navigate({ name: 'collection', id: c.id })}
      className={cx(
        'group relative shrink-0 cursor-pointer rounded-2xl p-3 transition-colors hover:bg-surface2/50',
        fluid ? 'w-full' : 'w-[184px]'
      )}
    >
      <div
        className={cx(
          'relative aspect-square overflow-hidden shadow-lg shadow-black/40',
          round ? 'rounded-full' : 'rounded-xl',
          isCtx && 'is-active'
        )}
      >
        <Cover
          src={c.cover}
          seed={c.name}
          iconSize={40}
          className="h-full w-full transition duration-500 group-hover:scale-105"
        />
        {!round && (
          <span className="absolute left-2 top-2 rounded-full bg-black/55 p-1 backdrop-blur">
            {c.source === 'mixed' ? <Layers size={14} className="text-white" /> : <SourceIcon source={c.source} size={14} />}
          </span>
        )}
        <button
          onClick={(e) => {
            e.stopPropagation()
            if (isCtx) toggle()
            else playCollection(c)
          }}
          aria-label={live ? 'Pause' : 'Play'}
          className={cx(
            'accent-btn absolute bottom-2 right-2 grid h-12 w-12 place-items-center rounded-full shadow-xl shadow-black/40 transition-all duration-200',
            live ? 'translate-y-0 opacity-100' : 'translate-y-2 opacity-0 group-hover:translate-y-0 group-hover:opacity-100'
          )}
        >
          {live ? <Pause size={20} fill="currentColor" /> : <Play size={20} fill="currentColor" className="ml-0.5" />}
        </button>
      </div>
      <div className={cx('mt-3 truncate font-semibold', isCtx && 'text-accent', round && 'text-center')}>{c.name}</div>
      <div className={cx('mt-0.5 truncate text-sm text-muted', round && 'text-center')}>
        {c.kind === 'artist' ? 'Artist' : c.subtitle}
      </div>
    </div>
  )
}
