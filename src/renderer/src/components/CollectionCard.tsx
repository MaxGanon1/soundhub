import { tx } from '@renderer/lib/i18n'
import { Layers, Music, Pause, Play } from 'lucide-react'
import { Cover } from './ui'
import { SourceIcon } from './SourceIcon'
import type { Collection } from '@renderer/lib/collections'
import { cx } from '@renderer/lib/format'
import { useT } from '@renderer/lib/i18n'
import { usePlayer } from '@renderer/store/player'
import { useUI } from '@renderer/store/ui'

export function playCollection(c: Collection, start = 0): void {
  usePlayer.getState().playQueue(c.tracks, start, { id: c.id, name: c.name })
}

export function CollectionCard({ c, fluid }: { c: Collection; fluid?: boolean }): JSX.Element {
  const { lang } = useT()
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
          round ? 'rounded-full' : 'rounded-2xl',
          isCtx && 'is-active'
        )}
      >
        {c.kind === 'playlist' && c.tracks.length === 0 && !c.cover ? (
          <div className="grid h-full w-full place-items-center bg-surface2/60 text-muted">
            <Music size={40} />
          </div>
        ) : (
          <Cover
            src={c.cover}
            seed={c.name}
            iconSize={40}
            className="h-full w-full transition duration-500 group-hover:scale-105"
          />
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
      <div className={cx('mt-0.5 flex items-center gap-1.5 text-sm text-muted', round && 'justify-center')}>
        {!round && (c.source === 'mixed' ? <Layers size={14} className="shrink-0" /> : <SourceIcon source={c.source} size={14} className="shrink-0" />)}
        <span className="truncate">{round ? (tx('Артист', 'Artist')) : c.kind === 'playlist' && c.tracks.length === 0 ? (tx('пока пусто', 'empty')) : c.subtitle}</span>
      </div>
    </div>
  )
}
