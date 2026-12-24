import { Heart, Maximize2, X } from 'lucide-react'
import { Cover, SourceBadge } from './ui'
import { LyricsView } from './LyricsView'
import { cx } from '@renderer/lib/format'
import { useT } from '@renderer/lib/i18n'
import { useLibrary } from '@renderer/store/library'
import { useCurrentTrack, usePlayer } from '@renderer/store/player'
import { useSpotify } from '@renderer/store/spotify'
import { useTheme } from '@renderer/store/theme'
import { toast, useUI } from '@renderer/store/ui'

export function NowPlayingPanel(): JSX.Element | null {
  const { t } = useT()
  const open = useUI((s) => s.nowPlayingOpen)
  const toggleNowPlaying = useUI((s) => s.toggleNowPlaying)
  const toggleFullscreen = useUI((s) => s.toggleFullscreen)
  const navigate = useUI((s) => s.navigate)
  const track = useCurrentTrack()
  const playing = usePlayer((s) => s.playing)
  const coverPulse = useTheme((s) => s.coverPulse)
  const liked = useLibrary((s) => (track ? s.likedIds.includes(track.id) : false))
  const toggleLike = useLibrary((s) => s.toggleLike)

  if (!open) return null

  return (
    <aside className="panel flex w-[340px] shrink-0 animate-fade-in flex-col overflow-hidden">
      <div className="flex items-center justify-between px-4 pb-2 pt-4">
        <h3 className="text-base font-bold text-fg">{t('player.nowPlaying')}</h3>
        <div className="flex items-center gap-1">
          {track && (
            <button
              onClick={() => toggleFullscreen(true)}
              title={t('player.fullscreen')}
              className="grid h-8 w-8 place-items-center rounded-full text-muted transition hover:bg-surface2/60 hover:text-fg"
            >
              <Maximize2 size={16} />
            </button>
          )}
          <button
            onClick={() => toggleNowPlaying(false)}
            className="grid h-8 w-8 place-items-center rounded-full text-muted transition hover:bg-surface2/60 hover:text-fg"
            aria-label="Close"
          >
            <X size={17} />
          </button>
        </div>
      </div>

      {!track ? (
        <div className="flex flex-1 items-center justify-center px-6 text-center text-sm text-muted">
          {t('player.nothing')}
        </div>
      ) : (
        <div className="flex min-h-0 flex-1 flex-col px-4 pb-3">
          {/* Large cover (click for fullscreen) */}
          <button
            onClick={() => toggleFullscreen(true)}
            title={t('player.fullscreen')}
            className={cx(
              'group relative mt-1 aspect-square w-full shrink-0 overflow-hidden rounded-2xl shadow-2xl shadow-black/40',
              playing && coverPulse && 'cover-pulse'
            )}
          >
            <Cover src={track.cover} seed={track.album ?? track.title} iconSize={56} className="h-full w-full" />
            <div className="absolute inset-0 flex items-center justify-center bg-black/0 opacity-0 transition group-hover:bg-black/35 group-hover:opacity-100">
              <span className="flex items-center gap-2 rounded-full bg-black/70 px-3.5 py-1.5 text-xs font-semibold text-white backdrop-blur">
                <Maximize2 size={14} /> {t('player.fullscreen')}
              </span>
            </div>
          </button>

          {/* Track info */}
          <div className="mt-4 flex shrink-0 items-start justify-between gap-2">
            <div className="min-w-0">
              <div className="truncate text-lg font-black leading-tight text-fg">{track.title}</div>
              <button
                onClick={() =>
                  navigate({ name: 'artist', artistId: track.artistId, artistName: track.artist || 'Unknown Artist' })
                }
                className="mt-0.5 block truncate text-sm text-muted transition hover:text-fg hover:underline"
              >
                {track.artist}
              </button>
            </div>
            <button
              onClick={() => {
                const now = toggleLike(track)
                toast(now ? t('toast.liked') : t('toast.unliked'))
              }}
              title={liked ? t('player.unlike') : t('player.like')}
              className={cx(
                'grid h-9 w-9 shrink-0 place-items-center rounded-full transition hover:bg-surface2/60',
                liked ? 'text-accent' : 'text-muted hover:text-fg'
              )}
            >
              <Heart size={18} fill={liked ? 'currentColor' : 'none'} />
            </button>
          </div>

          <div className="mt-2.5 flex shrink-0 flex-wrap items-center gap-2">
            <SourceBadge source={track.source} />
            {track.source === 'spotify' && (
              <button
                onClick={() => useSpotify.getState().openMatchPicker(track)}
                className="rounded-full bg-surface2/60 px-2.5 py-0.5 text-[11px] font-semibold text-fg/80 transition hover:bg-surface2 hover:text-accent"
              >
                {track.matchedSource === 'youtube' ? t('player.matchedYt') : t('player.matchedSc')}
              </button>
            )}
          </div>

          {/* Embedded lyrics */}
          <div className="mt-4 flex min-h-0 flex-1 flex-col rounded-2xl border border-fg/10 bg-surface2/30 px-3.5 pt-2">
            <div className="text-[11px] font-bold uppercase tracking-[0.12em] text-muted">{t('player.lyrics')}</div>
            <div className="min-h-0 flex-1">
              <LyricsView track={track} variant="sidebar" />
            </div>
          </div>
        </div>
      )}
    </aside>
  )
}
