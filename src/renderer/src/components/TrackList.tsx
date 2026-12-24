import type { MouseEvent } from 'react'
import { Heart, MoreHorizontal, Pause, Play } from 'lucide-react'
import type { Track } from '@shared/types'
import { Cover, Eq, SourceBadge } from './ui'
import { cx, fmtTime } from '@renderer/lib/format'
import { useT } from '@renderer/lib/i18n'
import { useLibrary } from '@renderer/store/library'
import { usePlayer, useCurrentTrack, type PlayContext } from '@renderer/store/player'
import { toast, useUI } from '@renderer/store/ui'

interface ListProps {
  tracks: Track[]
  context?: PlayContext | null
  showAlbum?: boolean
  showHeader?: boolean
  playlistId?: string
}

export function TrackList({ tracks, context = null, showAlbum = true, showHeader = false, playlistId }: ListProps): JSX.Element {
  const { t } = useT()
  const current = useCurrentTrack()
  const playing = usePlayer((s) => s.playing)
  const playQueue = usePlayer((s) => s.playQueue)
  const likedIds = useLibrary((s) => s.likedIds)
  const cols = showAlbum
    ? '32px minmax(0,5fr) 112px minmax(0,3fr) 32px 52px 32px'
    : '32px minmax(0,1fr) 112px 32px 52px 32px'

  return (
    <div>
      {showHeader && (
        <div
          className="mb-1 grid items-center gap-3 border-b border-fg/10 px-3 pb-2 text-[11px] font-semibold uppercase tracking-wider text-muted"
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
      {tracks.map((tr, i) => (
        <TrackRow
          key={`${tr.id}-${i}`}
          track={tr}
          index={i}
          cols={cols}
          showAlbum={showAlbum}
          active={current?.id === tr.id}
          playing={playing}
          liked={likedIds.includes(tr.id)}
          playlistId={playlistId}
          onPlay={() => playQueue(tracks, i, context)}
        />
      ))}
    </div>
  )
}

interface RowProps {
  track: Track
  index: number
  cols: string
  showAlbum: boolean
  active: boolean
  playing: boolean
  liked: boolean
  playlistId?: string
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

function TrackRow({ track: tr, index, cols, showAlbum, active, playing, liked, playlistId, onPlay }: RowProps): JSX.Element {
  const { t, lang } = useT()
  const toggle = usePlayer((s) => s.toggle)
  const openMenu = useUI((s) => s.openMenu)
  const navigate = useUI((s) => s.navigate)
  const toggleLike = useLibrary((s) => s.toggleLike)
  const menu = (e: MouseEvent): void => {
    e.preventDefault()
    e.stopPropagation()
    openMenu({ x: e.clientX, y: e.clientY, track: tr, playlistId, index })
  }

  return (
    <div
      onDoubleClick={onPlay}
      onContextMenu={menu}
      className={cx(
        'group grid items-center gap-3 rounded-xl px-3 py-1.5 transition-colors',
        active ? 'is-active bg-accent/[0.12]' : 'hover:bg-surface2/50'
      )}
      style={{ gridTemplateColumns: cols, contentVisibility: 'auto', containIntrinsicSize: 'auto 56px' }}
    >
      <div className="relative grid h-8 place-items-center text-sm tabular-nums text-muted">
        <span className="group-hover:hidden">{active ? <Eq paused={!playing} /> : index + 1}</span>
        <button
          onClick={active ? toggle : onPlay}
          className="hidden text-fg group-hover:block"
          aria-label={active && playing ? t('player.pause') : t('player.play')}
        >
          {active && playing ? <Pause size={16} fill="currentColor" /> : <Play size={16} fill="currentColor" />}
        </button>
      </div>

      <div className="flex min-w-0 items-center gap-3">
        <Cover src={tr.cover} seed={tr.album ?? tr.title} iconSize={16} className="h-10 w-10 shrink-0 rounded-md" />
        <div className="min-w-0">
          <div className={cx('truncate text-[15px] font-medium', active && 'text-accent')}>{tr.title}</div>
          <div className="flex min-w-0 items-center gap-2">
            <button
              onClick={(e) => {
                e.stopPropagation()
                navigate({ name: 'artist', artistId: tr.artistId, artistName: tr.artist || 'Unknown Artist' })
              }}
              onDoubleClick={(e) => e.stopPropagation()}
              className="min-w-0 truncate text-left text-sm text-muted transition hover:text-fg hover:underline"
            >
              {tr.artist}
            </button>
            {tr.releaseDate && (
              <span className="shrink-0 rounded-md bg-fg/[0.08] px-1.5 py-0.5 text-[11px] font-medium tabular-nums text-fg/75">
                {fmtReleaseDate(tr.releaseDate, lang)}
              </span>
            )}
          </div>
        </div>
      </div>

      <div>
        <SourceBadge source={tr.source} />
      </div>

      {showAlbum && <div className="truncate text-sm text-muted">{tr.album}</div>}

      <button
        onClick={(e) => {
          e.stopPropagation()
          const now = toggleLike(tr)
          toast(now ? t('toast.liked') : t('toast.unliked'))
        }}
        onDoubleClick={(e) => e.stopPropagation()}
        title={liked ? t('player.unlike') : t('player.like')}
        className={cx(
          'grid h-7 w-7 place-items-center rounded-full transition hover:text-accent',
          liked ? 'text-accent opacity-100' : 'text-muted opacity-0 group-hover:opacity-100'
        )}
      >
        <Heart size={15} fill={liked ? 'currentColor' : 'none'} />
      </button>

      <div className="text-right text-sm tabular-nums text-muted">{fmtTime(tr.duration)}</div>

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
