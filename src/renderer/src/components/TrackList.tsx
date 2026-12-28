import { type MouseEvent, useState } from 'react'
import { ArrowDownCircle, Check, GripVertical, Heart, Loader2, MoreHorizontal, Pause, Play } from 'lucide-react'
import type { Track } from '@shared/types'
import type { Selection } from './ListTools'
import { ArtistLinks } from './ArtistLinks'
import { Cover, Eq, SourceBadge } from './ui'
import { SourceIcon } from './SourceIcon'
import { cx, fmtCount, fmtTime } from '@renderer/lib/format'
import { useT } from '@renderer/lib/i18n'
import { useLibrary } from '@renderer/store/library'
import { useOffline } from '@renderer/store/offline'
import { usePlayer, useCurrentTrack, warmOnHover, type PlayContext } from '@renderer/store/player'
import { useUI } from '@renderer/store/ui'

interface ListProps {
  tracks: Track[]
  context?: PlayContext | null
  showAlbum?: boolean
  showHeader?: boolean
  playlistId?: string
  /** Shown instead of row numbers (listening history). */
  times?: string[]
  /** Play counts instead of the source column. */
  showPlays?: boolean
  /** Show only the first rows; playback still continues through the whole list. */
  limit?: number
  /** Row of every song in the full list, when only a part or another order is shown */
  rows?: number[]
  selection?: Selection | null
  /** The order can be changed by dragging */
  sortable?: boolean
}

export function TrackList({ tracks, context = null, showAlbum = true, showHeader = false, playlistId, times, showPlays = false, limit, rows, selection = null, sortable = true }: ListProps): JSX.Element {
  const { t } = useT()
  const current = useCurrentTrack()
  const playing = usePlayer((s) => s.playing)
  const playQueue = usePlayer((s) => s.playQueue)
  const likedIds = useLibrary((s) => s.likedIds)
  const playlists = useLibrary((s) => s.playlists)
  const reorderPlaylist = useLibrary((s) => s.reorderPlaylist)
  const [dragFrom, setDragFrom] = useState<number | null>(null)
  const [dragOver, setDragOver] = useState<number | null>(null)
  const canReorder = Boolean(sortable && playlistId && playlistId !== 'liked')
  const cols = times
    ? '44px minmax(0,1fr) 20px 32px 52px 32px'
    : showPlays
      ? '32px minmax(0,3fr) minmax(76px,1fr) minmax(0,1fr) 32px 52px 32px'
    : showAlbum
    ? '32px minmax(0,5fr) 112px minmax(0,3fr) 32px 52px 32px'
    : '32px minmax(0,1fr) 112px 32px 52px 32px'

  return (
    <div>
      {showHeader && (
        <div
          className="mb-1 grid items-center gap-3 border-b border-fg/10 px-3 pb-2 text-[11px] font-semibold text-muted"
          style={{ gridTemplateColumns: cols }}
        >
          <span className="text-center">#</span>
          <span>{t('col.titleHeader')}</span>
          <span>{t('col.sourceHeader')}</span>
          {showAlbum && <span>{t('col.album')}</span>}
          <span />
          <span className="text-right">{t('col.timeHeader')}</span>
          <span />
        </div>
      )}
      {(limit ? tracks.slice(0, limit) : tracks).map((tr, i) => (
        <TrackRow
          key={`${tr.id}-${i}`}
          track={tr}
          index={rows?.[i] ?? i}
          selection={selection}
          time={times?.[i]}
          showPlays={showPlays}
          cols={cols}
          showAlbum={showAlbum}
          active={current?.id === tr.id}
          playing={playing}
          liked={likedIds.includes(tr.id)}
          inPlaylist={playlists.some((p) => p.trackIds.includes(tr.id))}
          playlistId={playlistId}
          draggable={canReorder}
          isDragOver={dragOver === i && dragFrom !== i}
          onDragStart={() => setDragFrom(i)}
          onDragOver={(e) => {
            if (!canReorder || dragFrom === null) return
            e.preventDefault()
            setDragOver(i)
          }}
          onDrop={(e) => {
            if (!canReorder || !playlistId || dragFrom === null) return
            e.preventDefault()
            reorderPlaylist(playlistId, dragFrom, i)
            setDragFrom(null)
            setDragOver(null)
          }}
          onDragEnd={() => {
            setDragFrom(null)
            setDragOver(null)
          }}
          onPlay={() => playQueue(tracks, i, context)}
        />
      ))}
    </div>
  )
}

interface RowProps {
  track: Track
  index: number
  selection: Selection | null
  time?: string
  showPlays: boolean
  cols: string
  showAlbum: boolean
  active: boolean
  playing: boolean
  liked: boolean
  inPlaylist: boolean
  playlistId?: string
  draggable: boolean
  isDragOver: boolean
  onDragStart: () => void
  onDragOver: (e: React.DragEvent) => void
  onDrop: (e: React.DragEvent) => void
  onDragEnd: () => void
  onPlay: () => void
}

function fmtReleaseDate(iso: string, lang: 'ru' | 'en'): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso)
  if (!m) return iso
  const now = new Date()
  const today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`
  const y = new Date(now.getTime() - 86_400_000)
  const yesterday = `${y.getFullYear()}-${String(y.getMonth() + 1).padStart(2, '0')}-${String(y.getDate()).padStart(2, '0')}`
  if (iso === today) return lang === 'ru' ? 'Сегодня' : 'Today'
  if (iso === yesterday) return lang === 'ru' ? 'Вчера' : 'Yesterday'
  const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]))
  return new Intl.DateTimeFormat(lang === 'ru' ? 'ru-RU' : 'en-US', { day: 'numeric', month: 'short' })
    .format(d)
    .replace(/\.$/, '')
}

function TrackRow({
  track: tr,
  index,
  selection,
  time,
  showPlays,
  cols,
  showAlbum,
  active,
  playing,
  liked,
  inPlaylist,
  playlistId,
  draggable,
  isDragOver,
  onDragStart,
  onDragOver,
  onDrop,
  onDragEnd,
  onPlay
}: RowProps): JSX.Element {
  const { t, lang } = useT()
  const toggle = usePlayer((s) => s.toggle)
  const openMenu = useUI((s) => s.openMenu)
  const openSavePopover = useUI((s) => s.openSavePopover)
  const offlineEntry = useOffline((s) => s.entries[tr.id])
  const offlineJobStatus = useOffline((s) => s.queue.find((j) => j.id === tr.id)?.status)
  const effectiveOffline = useOffline((s) => s.settings.offlineMode || !s.networkOnline)
  const downloaded = Boolean(offlineEntry)
  const unavailableOffline = effectiveOffline && tr.source !== 'local' && !downloaded
  const menu = (e: MouseEvent): void => {
    e.preventDefault()
    e.stopPropagation()
    openMenu({ x: e.clientX, y: e.clientY, track: tr, playlistId, index })
  }

  return (
    <div
      draggable={draggable}
      onDragStart={onDragStart}
      onDragOver={onDragOver}
      onDrop={onDrop}
      onDragEnd={onDragEnd}
      onClickCapture={(e) => {
        if (!selection) return
        e.preventDefault()
        e.stopPropagation()
        selection.toggle(index, e.shiftKey)
      }}
      onDoubleClick={selection ? undefined : onPlay}
      onMouseEnter={() => warmOnHover(tr)}
      onMouseLeave={() => warmOnHover(null)}
      onContextMenu={menu}
      className={cx(
        'group grid items-center gap-3 rounded-xl px-3 py-1.5 transition-colors',
        selection && 'cursor-pointer select-none',
        selection?.has(index) ? 'bg-accent/[0.18]' : active ? 'is-active bg-accent/[0.12]' : 'hover:bg-surface2/50',
        isDragOver && 'border-t-2 border-accent',
        unavailableOffline && 'opacity-45'
      )}
      style={{ gridTemplateColumns: cols, contentVisibility: 'auto', containIntrinsicSize: 'auto 56px' }}
    >
      <div className="relative grid h-8 place-items-center text-sm tabular-nums text-muted">
        {draggable && (
          <GripVertical
            size={12}
            className="pointer-events-none absolute -left-2.5 hidden cursor-grab text-muted/70 group-hover:block"
          />
        )}
        {selection ? (
          <span className={cx('grid h-5 w-5 place-items-center rounded-full border-2', selection.has(index) ? 'border-accent bg-accent text-black' : 'border-fg/35')}>
            {selection.has(index) && <Check size={12} strokeWidth={4} />}
          </span>
        ) : (
          <>
        <span className="group-hover:hidden">{active ? <Eq paused={!playing} /> : time ?? index + 1}</span>
        <button
          onClick={active ? toggle : onPlay}
          className="hidden text-fg group-hover:block"
          aria-label={active && playing ? t('player.pause') : t('player.play')}
        >
          {active && playing ? <Pause size={16} fill="currentColor" /> : <Play size={16} fill="currentColor" />}
        </button>
          </>
        )}
      </div>

      <div className="flex min-w-0 items-center gap-3">
        <Cover src={offlineEntry?.coverUrl ?? tr.cover} seed={tr.album ?? tr.title} iconSize={16} className="h-10 w-10 shrink-0 rounded-md" />
        <div className="min-w-0">
          <div className="flex min-w-0 items-center gap-1.5">
            {downloaded && (
              <span title={lang === 'ru' ? 'Скачано для офлайна' : 'Downloaded for offline'} className="shrink-0 text-accent">
                <ArrowDownCircle size={13} />
              </span>
            )}
            {!downloaded && (offlineJobStatus === 'queued' || offlineJobStatus === 'downloading') && (
              <span title={lang === 'ru' ? 'Скачивается…' : 'Downloading…'} className="shrink-0 text-accent">
                <Loader2 size={13} className="animate-spin" />
              </span>
            )}
            <span className={cx('truncate text-[15px] font-medium', active && 'text-accent')}>{tr.title}</span>
          </div>
          <div className="flex min-w-0 items-center gap-2">
            {tr.explicit && (
              <span
                title={lang === 'ru' ? 'Есть мат' : 'Explicit'}
                className="-mr-0.5 grid h-4 w-4 shrink-0 place-items-center rounded-[3px] bg-fg/20 text-[10px] font-bold leading-none text-fg"
              >
                E
              </span>
            )}
            <ArtistLinks artist={tr.artist} artistId={tr.artistId} className="text-sm text-muted" />
            {tr.releaseDate && !time && (
              <span className="shrink-0 rounded-md bg-fg/[0.08] px-1.5 py-0.5 text-[11px] font-medium tabular-nums text-fg/75">
                {fmtReleaseDate(tr.releaseDate, lang)}
              </span>
            )}
          </div>
        </div>
      </div>

      <div>
        {showPlays ? (
          <span
            title={tr.playCount ? `${tr.playCount.toLocaleString()} ${lang === 'ru' ? 'прослушиваний' : 'plays'}` : undefined}
            className="block text-right text-sm tabular-nums text-muted"
          >
            {tr.playCount ? fmtCount(tr.playCount) : ''}
          </span>
        ) : time ? (
          <SourceIcon source={tr.source} size={15} />
        ) : (
          <SourceBadge source={tr.source} />
        )}
      </div>

      {/* Empty column keeps the play counts in the middle of the row. */}
      {showPlays ? <span /> : showAlbum && <div className="truncate text-sm text-muted">{tr.album}</div>}

      <button
        onClick={(e) => {
          e.stopPropagation()
          const rect = e.currentTarget.getBoundingClientRect()
          openSavePopover({ track: tr, x: rect.left, y: rect.top })
        }}
        onDoubleClick={(e) => e.stopPropagation()}
        title={liked ? t('player.unlike') : t('player.like')}
        className={cx(
          'relative grid h-7 w-7 place-items-center rounded-full transition hover:text-accent',
          liked || inPlaylist ? 'text-accent opacity-100' : cx('text-muted', !time && 'opacity-0 group-hover:opacity-100')
        )}
      >
        <Heart size={15} fill={liked ? 'currentColor' : 'none'} />
        {!liked && inPlaylist && (
          <span className="absolute bottom-0.5 right-0.5 h-1.5 w-1.5 rounded-full bg-accent" />
        )}
      </button>

      <div className="text-right text-sm tabular-nums text-muted">{tr.duration > 0 ? fmtTime(tr.duration) : ''}</div>

      <button
        onClick={menu}
        className="grid h-8 w-8 place-items-center rounded-full text-muted opacity-0 transition hover:text-fg group-hover:opacity-100"
        aria-label="More"
      >
        <MoreHorizontal size={18} />
      </button>
    </div>
  )
}
