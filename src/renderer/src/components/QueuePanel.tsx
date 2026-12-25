import { useState } from 'react'
import { GripVertical, Loader2, Radio, Trash2, X } from 'lucide-react'
import type { Track } from '@shared/types'
import { Cover, Eq, Toggle } from './ui'
import { cx, fmtTime } from '@renderer/lib/format'
import { useT } from '@renderer/lib/i18n'
import { usePlayer } from '@renderer/store/player'
import { useUI } from '@renderer/store/ui'

function QueueItem({
  track,
  active,
  playing,
  draggable,
  isDragOver,
  onDragStart,
  onDragOver,
  onDrop,
  onDragEnd,
  onClick,
  onRemove
}: {
  track: Track
  active?: boolean
  playing?: boolean
  draggable?: boolean
  isDragOver?: boolean
  onDragStart?: () => void
  onDragOver?: (e: React.DragEvent) => void
  onDrop?: (e: React.DragEvent) => void
  onDragEnd?: () => void
  onClick: () => void
  onRemove?: () => void
}): JSX.Element {
  return (
    <div
      draggable={draggable}
      onDragStart={onDragStart}
      onDragOver={onDragOver}
      onDrop={onDrop}
      onDragEnd={onDragEnd}
      onClick={onClick}
      className={cx(
        'group flex cursor-pointer items-center gap-2.5 rounded-xl p-2 transition',
        active ? 'is-active bg-accent/[0.12]' : 'hover:bg-surface2/50',
        isDragOver && 'border-t-2 border-accent'
      )}
    >
      {draggable && (
        <GripVertical size={13} className="shrink-0 cursor-grab text-muted/40 group-hover:text-muted" />
      )}
      <Cover src={track.cover} seed={track.album ?? track.title} iconSize={14} className="h-10 w-10 shrink-0 rounded-md" />
      <div className="min-w-0 flex-1">
        <div className={cx('truncate text-sm font-medium', active && 'text-accent')}>{track.title}</div>
        <div className="truncate text-xs text-muted">{track.artist}</div>
      </div>
      {active ? (
        <Eq paused={!playing} />
      ) : (
        <span className="text-xs tabular-nums text-muted group-hover:hidden">{fmtTime(track.duration)}</span>
      )}
      {onRemove && (
        <button
          onClick={(e) => {
            e.stopPropagation()
            onRemove()
          }}
          className="hidden text-muted hover:text-fg group-hover:block"
          aria-label="Remove from queue"
        >
          <X size={16} />
        </button>
      )}
    </div>
  )
}

export function QueuePanel(): JSX.Element | null {
  const { t } = useT()
  const open = useUI((s) => s.queueOpen)
  const toggleQueue = useUI((s) => s.toggleQueue)
  const queue = usePlayer((s) => s.queue)
  const index = usePlayer((s) => s.index)
  const context = usePlayer((s) => s.context)
  const playing = usePlayer((s) => s.playing)
  const autoplayRadio = usePlayer((s) => s.autoplayRadio)
  const radioLoading = usePlayer((s) => s.radioLoading)
  const { jump, removeAt, moveInQueue, clearQueue, toggleAutoplayRadio } = usePlayer.getState()
  const [dragFrom, setDragFrom] = useState<number | null>(null)
  const [dragOver, setDragOver] = useState<number | null>(null)
  if (!open) return null
  const current = queue[index]
  const upcoming = queue.slice(index + 1)

  return (
    <aside className="panel flex w-[320px] shrink-0 animate-fade-in flex-col overflow-hidden">
      <div className="flex items-center justify-between px-4 pb-2 pt-4">
        <h3 className="text-lg font-bold">{t('queue.title')}</h3>
        <div className="flex items-center gap-1">
          {upcoming.length > 0 && (
            <button
              onClick={clearQueue}
              className="flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold text-muted hover:bg-surface2/60 hover:text-fg"
            >
              <Trash2 size={13} /> {t('queue.clear')}
            </button>
          )}
          <button
            onClick={() => toggleQueue(false)}
            className="grid h-8 w-8 place-items-center rounded-full text-muted hover:bg-surface2/60 hover:text-fg"
            aria-label="Close queue"
          >
            <X size={17} />
          </button>
        </div>
      </div>
      <div className="flex-1 overflow-y-auto px-2 pb-4">
        {!current ? (
          <p className="px-3 py-8 text-center text-sm text-muted">{t('queue.empty')}</p>
        ) : (
          <>
            <div className="px-2 pb-1 pt-2 text-xs font-bold uppercase tracking-wider text-muted">{t('queue.nowPlaying')}</div>
            <QueueItem track={current} active playing={playing} onClick={() => undefined} />
            <div className="px-2 pb-1 pt-5 text-xs font-bold uppercase tracking-wider text-muted">
              {t('queue.nextFrom')}: <span className="normal-case text-fg/80">{context?.name ?? t('queue.title')}</span>
            </div>
            {upcoming.length === 0 && <p className="px-2 py-3 text-sm text-muted">Nothing queued after this track.</p>}
            {upcoming.map((t, i) => {
              const absIdx = index + 1 + i
              return (
                <QueueItem
                  key={`${t.id}-${absIdx}`}
                  track={t}
                  draggable
                  isDragOver={dragOver === absIdx && dragFrom !== absIdx}
                  onDragStart={() => setDragFrom(absIdx)}
                  onDragOver={(e) => {
                    if (dragFrom === null) return
                    e.preventDefault()
                    setDragOver(absIdx)
                  }}
                  onDrop={(e) => {
                    if (dragFrom === null) return
                    e.preventDefault()
                    moveInQueue(dragFrom, absIdx)
                    setDragFrom(null)
                    setDragOver(null)
                  }}
                  onDragEnd={() => {
                    setDragFrom(null)
                    setDragOver(null)
                  }}
                  onClick={() => jump(absIdx)}
                  onRemove={() => removeAt(absIdx)}
                />
              )
            })}
          </>
        )}
      </div>
      <div className="border-t border-fg/10 px-2 py-2">
        <div className="flex items-center gap-2">
          <span className="pl-2 text-accent">
            {radioLoading ? <Loader2 size={15} className="animate-spin" /> : <Radio size={15} />}
          </span>
          <div className="min-w-0 flex-1">
            <Toggle
              checked={autoplayRadio}
              onChange={toggleAutoplayRadio}
              label={t('player.radio')}
            />
          </div>
        </div>
      </div>
    </aside>
  )
}
