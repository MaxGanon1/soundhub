import { tx } from '@renderer/lib/i18n'
import { useState } from 'react'
import {
  Heart,
  Loader2,
  Mic2,
  Minimize2,
  Pause,
  Play,
  Repeat,
  Repeat1,
  Shuffle,
  SkipBack,
  SkipForward,
  Volume1,
  Volume2,
  VolumeX
} from 'lucide-react'
import type { SourceId } from '@shared/types'
import { SourceIcon } from './SourceIcon'
import { Cover, IconButton, Slider } from './ui'
import { LyricsView } from './LyricsView'
import { useAudioTime } from '@renderer/hooks/useAudioTime'
import { rgbCss, type Rgb } from '@renderer/lib/colors'
import { cx, fmtTime, isMac } from '@renderer/lib/format'
import { useT } from '@renderer/lib/i18n'
import { SOURCES } from '@renderer/lib/sources'
import { useLibrary } from '@renderer/store/library'
import { useCurrentTrack, usePlayer } from '@renderer/store/player'
import { useSpotify } from '@renderer/store/spotify'
import { useTheme } from '@renderer/store/theme'
import { toast, useUI } from '@renderer/store/ui'

/** The most colourful tone of the cover, darkened until white text is easy to read on it. */
function stageColor(palette: Rgb[] | null): Rgb {
  if (!palette?.length) return [26, 26, 30]
  const chroma = (c: Rgb): number => Math.max(...c) - Math.min(...c)
  const c = palette.reduce((a, b) => (chroma(b) > chroma(a) ? b : a))
  const luma = 0.3 * c[0] + 0.59 * c[1] + 0.11 * c[2]
  const k = Math.min(1, 92 / Math.max(...c, 1), 46 / Math.max(luma, 1))
  return [Math.round(c[0] * k), Math.round(c[1] * k), Math.round(c[2] * k)]
}

export function FullscreenPlayer(): JSX.Element | null {
  const { t, lang } = useT()
  const ru = lang === 'ru'
  const open = useUI((s) => s.fullscreenOpen)
  const toggleFullscreen = useUI((s) => s.toggleFullscreen)
  const navigate = useUI((s) => s.navigate)
  const track = useCurrentTrack()
  const context = usePlayer((s) => s.context)
  const upNext = usePlayer((s) => s.queue[s.index + 1])
  const playing = usePlayer((s) => s.playing)
  const buffering = usePlayer((s) => s.buffering)
  const shuffle = usePlayer((s) => s.shuffle)
  const repeat = usePlayer((s) => s.repeat)
  const volume = usePlayer((s) => s.volume)
  const muted = usePlayer((s) => s.muted)
  const storeDuration = usePlayer((s) => s.duration)
  const hasNext = usePlayer((s) => s.index < s.queue.length - 1 || s.repeat === 'all' || s.autoplayRadio)
  const { toggle, next, prev, seek, setVolume, toggleMute, toggleShuffle, cycleRepeat } = usePlayer.getState()
  const liked = useLibrary((s) => (track ? s.likedIds.includes(track.id) : false))
  const toggleLike = useLibrary((s) => s.toggleLike)
  const ambient = useTheme((s) => s.ambient)
  const coverPulse = useTheme((s) => s.coverPulse)

  const time = useAudioTime()
  const [scrub, setScrub] = useState<number | null>(null)
  const [lyricsOn, setLyricsOn] = useState(true)
  const [missingFor, setMissingFor] = useState<string | null>(null)

  if (!open || !track) return null

  const duration = storeDuration || track.duration || 0
  const VolIcon = muted || volume === 0 ? VolumeX : volume < 0.5 ? Volume1 : Volume2
  const color = stageColor(ambient)
  const noLyrics = missingFor === track.id
  const showLyrics = lyricsOn && !noLyrics
  const modeBtn = 'relative h-10 w-10 !text-white'
  const dot = <span className="absolute bottom-0 h-1 w-1 rounded-full bg-white" />
  const coverSize = showLyrics ? 'min(56vh, 36vw, 100vh - 330px)' : 'min(60vh, 60vw, 100vh - 330px)'

  return (
    <div
      className="fixed inset-0 z-50 flex animate-fade-in flex-col overflow-hidden text-white transition-[background-color] duration-1000"
      style={{ backgroundColor: rgbCss(color) }}
    >
      <div className="pointer-events-none absolute inset-0 bg-gradient-to-b from-black/0 via-black/10 to-black/55" />

      {/* Header shares the row with the native window buttons (right 140px, on a Mac left 80px) */}
      <div className={cx('drag relative z-10 flex shrink-0 items-center justify-between gap-4', isMac ? 'h-12 pl-[88px] pr-[4.5vw]' : 'h-16 pl-[4.5vw] pr-[160px]')}>
        <div className="min-w-0 truncate text-[15px] font-semibold text-white/80">{context?.name ?? t('player.nowPlaying')}</div>
        <div className="no-drag flex shrink-0 items-center gap-1">
          <button
            onClick={() => setLyricsOn((v) => !v)}
            disabled={noLyrics}
            aria-pressed={showLyrics}
            className={cx(
              'hidden h-9 items-center gap-2 rounded-full px-4 text-sm font-semibold transition disabled:pointer-events-none lg:flex',
              showLyrics ? 'bg-white/15 text-white' : 'text-white/70 hover:bg-white/10 hover:text-white'
            )}
          >
            <Mic2 size={16} /> {noLyrics ? (tx('Текста нет', 'No lyrics')) : t('player.lyrics')}
          </button>
          <button
            onClick={() => toggleFullscreen(false)}
            title={t('player.exitFullscreen')}
            className="grid h-9 w-9 place-items-center rounded-full text-white/80 transition hover:bg-white/10 hover:text-white"
          >
            <Minimize2 size={18} />
          </button>
        </div>
      </div>

      {/* Stage */}
      <div
        className={cx(
          'relative z-10 flex min-h-0 w-full flex-1 items-center gap-[6vw] px-[4.5vw]',
          !showLyrics && 'justify-center'
        )}
      >
        <div className="shrink-0" style={{ width: coverSize }}>
          <Cover
            src={track.cover}
            seed={track.album ?? track.title}
            iconSize={72}
            className={cx('aspect-square w-full rounded-lg shadow-[0_24px_60px_rgb(0_0_0/0.4)]', playing && coverPulse && 'cover-pulse')}
          />
          <div className="mt-[2.6vh] flex items-start gap-4">
            <div className="min-w-0 flex-1">
              <h1 className="line-clamp-2 text-[clamp(24px,2.3vw,42px)] font-bold leading-[1.1] tracking-tight">{track.title}</h1>
              <button
                onClick={() => {
                  toggleFullscreen(false)
                  navigate({ name: 'artist', artistId: track.artistId, artistName: track.artist || 'Unknown Artist' })
                }}
                className="mt-1.5 block max-w-full truncate text-lg text-white/80 transition hover:text-white hover:underline"
              >
                {track.artist}
              </button>
            </div>
            <button
              onClick={() => {
                const now = toggleLike(track)
                if (now) toast(t('toast.liked'))
              }}
              className="-mr-2 grid h-11 w-11 shrink-0 place-items-center rounded-full text-white transition hover:bg-white/10"
              title={liked ? t('player.unlike') : t('player.like')}
            >
              <Heart size={26} fill={liked ? 'currentColor' : 'none'} />
            </button>
          </div>
        </div>

        {showLyrics && (
          <div className="hidden h-full min-w-0 flex-1 lg:block">
            <LyricsView track={track} variant="fullscreen" onMissing={() => setMissingFor(track.id)} />
          </div>
        )}
      </div>

      {/* Controls */}
      <div className="relative z-10 w-full shrink-0 px-[4.5vw] pb-7 pt-4">
        <Slider
          value={scrub ?? time}
          max={duration || 1}
          onChange={setScrub}
          onCommit={(v) => {
            setScrub(null)
            seek(v)
          }}
          className="stage-slider"
          label="Seek"
        />
        <div className="mt-1 flex justify-between text-[13px] tabular-nums text-white/75">
          <span>{fmtTime(scrub ?? time)}</span>
          <span>{fmtTime(duration)}</span>
        </div>

        <div className="mt-1 grid grid-cols-[1fr_auto_1fr] items-center gap-6">
          <button
            onClick={() => next()}
            disabled={!upNext}
            className={cx('group flex min-w-0 items-center gap-3 justify-self-start text-left', !upNext && 'invisible')}
          >
            <Cover src={upNext?.cover} seed={upNext?.title} iconSize={16} className="h-12 w-12 shrink-0 rounded-lg" />
            <span className="min-w-0">
              <span className="block text-[13px] text-white/70">{tx('Дальше', 'Up next')}</span>
              <span className="block max-w-[22vw] truncate font-semibold group-hover:underline">
                {upNext ? `${upNext.title}, ${upNext.artist}` : ''}
              </span>
            </span>
          </button>

          <div className="flex items-center gap-5">
            <IconButton onClick={toggleShuffle} className={cx(modeBtn, !shuffle && 'opacity-65')} title={t('player.shuffle')} aria-pressed={shuffle}>
              <Shuffle size={20} />
              {shuffle && dot}
            </IconButton>
            <IconButton onClick={prev} className="h-11 w-11 !text-white" title={t('player.prev')}>
              <SkipBack size={27} fill="currentColor" />
            </IconButton>
            <button
              onClick={toggle}
              className="grid h-16 w-16 place-items-center rounded-full bg-white text-black transition hover:scale-105 active:scale-95"
              aria-label={playing ? t('player.pause') : t('player.play')}
            >
              {buffering ? (
                <Loader2 size={27} className="animate-spin" />
              ) : playing ? (
                <Pause size={27} fill="currentColor" />
              ) : (
                <Play size={27} fill="currentColor" className="ml-1" />
              )}
            </button>
            <IconButton onClick={() => next()} disabled={!hasNext} className="h-11 w-11 !text-white" title={t('player.next')}>
              <SkipForward size={27} fill="currentColor" />
            </IconButton>
            <IconButton onClick={cycleRepeat} className={cx(modeBtn, repeat === 'off' && 'opacity-65')} title={`${t('player.repeat')}: ${repeat}`}>
              {repeat === 'one' ? <Repeat1 size={20} /> : <Repeat size={20} />}
              {repeat !== 'off' && dot}
            </IconButton>
          </div>

          <div className="flex min-w-0 items-center gap-5 justify-self-end">
            {track.source === 'local' ? (
              <SourceLine source="local" quality={track.streamQuality} />
            ) : (
              <button
                onClick={() => useSpotify.getState().openMatchPicker(track)}
                title={t('player.clickChangeMatch')}
                className="hidden min-w-0 rounded-lg transition hover:underline md:block"
              >
                <SourceLine source={track.matchedSource ?? (track.source === 'spotify' ? 'soundcloud' : track.source)} quality={track.streamQuality} />
              </button>
            )}
            <div className="flex items-center gap-2">
              <IconButton onClick={toggleMute} className="h-9 w-9 !text-white" title={muted ? t('player.unmute') : t('player.mute')}>
                <VolIcon size={20} />
              </IconButton>
              <Slider value={muted ? 0 : volume} max={1} onChange={setVolume} className="stage-slider w-[110px]" label="Volume" />
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}

function SourceLine({ source, quality }: { source: SourceId; quality?: string }): JSX.Element {
  return (
    <span className="flex items-center gap-2 text-[13px] text-white/80" title={quality}>
      <SourceIcon source={source} size={15} />
      <span className="truncate">{SOURCES[source].label}</span>
    </span>
  )
}
