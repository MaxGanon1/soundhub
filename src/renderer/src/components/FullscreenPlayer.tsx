import { useState } from 'react'
import {
  AudioLines,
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
import { Cover, IconButton, Slider, SourceBadge } from './ui'
import { LyricsView } from './LyricsView'
import { useAudioTime } from '@renderer/hooks/useAudioTime'
import { rgbCss } from '@renderer/lib/colors'
import { cx, fmtTime } from '@renderer/lib/format'
import { useT } from '@renderer/lib/i18n'
import { useLibrary } from '@renderer/store/library'
import { useCurrentTrack, usePlayer } from '@renderer/store/player'
import { useSpotify } from '@renderer/store/spotify'
import { useTheme } from '@renderer/store/theme'
import { toast, useUI } from '@renderer/store/ui'

export function FullscreenPlayer(): JSX.Element | null {
  const { t } = useT()
  const open = useUI((s) => s.fullscreenOpen)
  const toggleFullscreen = useUI((s) => s.toggleFullscreen)
  const navigate = useUI((s) => s.navigate)
  const track = useCurrentTrack()
  const context = usePlayer((s) => s.context)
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
  const ambientBlur = useTheme((s) => s.ambientBlur)
  const blurStrength = useTheme((s) => s.blurStrength)
  const coverPulse = useTheme((s) => s.coverPulse)

  const time = useAudioTime()
  const [scrub, setScrub] = useState<number | null>(null)
  const [showLyrics, setShowLyrics] = useState(true)

  if (!open || !track) return null

  const duration = storeDuration || track.duration || 0
  const VolIcon = muted || volume === 0 ? VolumeX : volume < 0.5 ? Volume1 : Volume2
  const glowA = ambient?.[0] ? rgbCss(ambient[0], 0.5) : 'rgb(var(--accent) / 0.35)'
  const glowB = ambient?.[1] ? rgbCss(ambient[1], 0.4) : 'rgb(99 102 241 / 0.25)'

  return (
    <div className="fixed inset-0 z-50 flex animate-fade-in flex-col overflow-hidden bg-black text-white">
      {/* Ambient blurred cover backdrop */}
      {track.cover && ambientBlur && (
        <img
          src={track.cover}
          alt=""
          className="pointer-events-none absolute inset-0 h-full w-full scale-125 object-cover opacity-35 saturate-150 transition-all duration-1000"
          style={{ filter: `blur(${blurStrength}px)` }}
        />
      )}
      <div
        className="pointer-events-none absolute inset-0 transition-all duration-1000"
        style={{
          background: `radial-gradient(circle at 22% 28%, ${glowA}, transparent 52%), radial-gradient(circle at 80% 72%, ${glowB}, transparent 55%), linear-gradient(180deg, rgba(0,0,0,0.45), rgba(0,0,0,0.78))`
        }}
      />

      {/* Top header — sits cleanly below the 48px Windows caption buttons */}
      <div className="drag relative z-10 flex items-center justify-between px-8 pb-2 pt-12">
        <div className="flex items-center gap-3">
          <div className="accent-btn grid h-8 w-8 place-items-center rounded-lg">
            <AudioLines size={17} strokeWidth={2.5} />
          </div>
          <div>
            <div className="text-[11px] font-bold uppercase tracking-[0.14em] text-white/60">
              {t('player.nowPlaying')}
            </div>
            <div className="text-sm font-semibold text-white/90">{context?.name ?? 'SoundHub'}</div>
          </div>
        </div>
        <div className="no-drag flex items-center gap-2">
          <button
            onClick={() => setShowLyrics((v) => !v)}
            className={cx(
              'flex h-9 items-center gap-2 rounded-full px-4 text-xs font-semibold transition',
              showLyrics ? 'bg-white/20 text-white' : 'bg-white/10 text-white/70 hover:bg-white/15 hover:text-white'
            )}
          >
            <Mic2 size={15} /> {t('player.lyrics')}
          </button>
          <button
            onClick={() => toggleFullscreen(false)}
            title={t('player.exitFullscreen')}
            className="grid h-9 w-9 place-items-center rounded-full bg-white/10 text-white/80 transition hover:bg-white/20 hover:text-white"
          >
            <Minimize2 size={17} />
          </button>
        </div>
      </div>

      {/* Main stage */}
      <div
        className={cx(
          'relative z-10 mx-auto grid min-h-0 w-full max-w-6xl flex-1 items-center gap-10 px-8 py-4',
          showLyrics ? 'lg:grid-cols-[minmax(300px,420px)_1fr]' : 'place-items-center'
        )}
      >
        <div className={cx('flex flex-col', showLyrics ? 'items-start' : 'items-center text-center')}>
          <Cover
            src={track.cover}
            seed={track.album ?? track.title}
            iconSize={72}
            className={cx(
              'aspect-square rounded-3xl shadow-[0_30px_90px_rgba(0,0,0,0.65)] ring-1 ring-white/15',
              playing && coverPulse && 'cover-pulse',
              showLyrics ? 'w-full max-w-[380px]' : 'w-[min(420px,52vh)]'
            )}
          />
          <div className={cx('mt-6 flex w-full items-start gap-3', showLyrics ? 'justify-between' : 'justify-center')}>
            <div className="min-w-0">
              <h1 className="truncate text-3xl font-black tracking-tight sm:text-4xl">{track.title}</h1>
              <button
                onClick={() => {
                  toggleFullscreen(false)
                  navigate({ name: 'artist', artistId: track.artistId, artistName: track.artist || 'Unknown Artist' })
                }}
                className="mt-1 text-lg font-medium text-white/75 transition hover:text-white hover:underline"
              >
                {track.artist}
              </button>
            </div>
            <button
              onClick={() => {
                const now = toggleLike(track)
                toast(now ? t('toast.liked') : t('toast.unliked'))
              }}
              className={cx(
                'mt-1 grid h-11 w-11 shrink-0 place-items-center rounded-full bg-white/10 transition hover:bg-white/20',
                liked ? 'text-accent' : 'text-white/75'
              )}
              title={liked ? t('player.unlike') : t('player.like')}
            >
              <Heart size={21} fill={liked ? 'currentColor' : 'none'} />
            </button>
          </div>
          <div className={cx('mt-3 flex flex-wrap items-center gap-2', !showLyrics && 'justify-center')}>
            <SourceBadge source={track.source} />
            {track.source === 'spotify' && (
              <button
                onClick={() => useSpotify.getState().openMatchPicker(track)}
                className="rounded-full bg-white/10 px-3 py-0.5 text-xs font-semibold text-white/85 transition hover:bg-white/20 hover:text-accent"
              >
                {track.matchedSource === 'youtube' ? t('player.matchedYt') : t('player.matchedSc')}
              </button>
            )}
          </div>
        </div>

        {showLyrics && (
          <div className="hidden h-full min-h-0 lg:block">
            <LyricsView track={track} variant="fullscreen" />
          </div>
        )}
      </div>

      {/* Bottom controls */}
      <div className="relative z-10 mx-auto w-full max-w-5xl px-8 pb-8 pt-2">
        <div className="flex items-center gap-3 text-xs tabular-nums text-white/70">
          <span className="w-11 text-right">{fmtTime(scrub ?? time)}</span>
          <Slider
            value={scrub ?? time}
            max={duration || 1}
            onChange={setScrub}
            onCommit={(v) => {
              setScrub(null)
              seek(v)
            }}
            className="flex-1"
            label="Seek"
          />
          <span className="w-11">{fmtTime(duration)}</span>
        </div>

        <div className="mt-4 flex items-center justify-between gap-4">
          <div className="hidden w-40 items-center gap-2 text-xs text-white/60 sm:flex">
            {track.streamQuality && <span className="truncate">{track.streamQuality}</span>}
          </div>

          <div className="flex items-center gap-6">
            <IconButton onClick={toggleShuffle} active={shuffle} className="h-9 w-9 text-white/75" title={t('player.shuffle')}>
              <Shuffle size={19} />
            </IconButton>
            <IconButton onClick={prev} className="h-10 w-10 text-white" title={t('player.prev')}>
              <SkipBack size={24} fill="currentColor" />
            </IconButton>
            <button
              onClick={toggle}
              className="accent-btn grid h-14 w-14 place-items-center rounded-full shadow-2xl"
              aria-label={playing ? t('player.pause') : t('player.play')}
            >
              {buffering ? (
                <Loader2 size={24} className="animate-spin" />
              ) : playing ? (
                <Pause size={24} fill="currentColor" />
              ) : (
                <Play size={24} fill="currentColor" className="ml-0.5" />
              )}
            </button>
            <IconButton onClick={() => next()} disabled={!hasNext} className="h-10 w-10 text-white" title={t('player.next')}>
              <SkipForward size={24} fill="currentColor" />
            </IconButton>
            <IconButton onClick={cycleRepeat} active={repeat !== 'off'} className="h-9 w-9 text-white/75" title={t('player.repeat')}>
              {repeat === 'one' ? <Repeat1 size={19} /> : <Repeat size={19} />}
            </IconButton>
          </div>

          <div className="flex w-40 items-center justify-end gap-2">
            <IconButton onClick={toggleMute} className="h-8 w-8 text-white/80" title={muted ? t('player.unmute') : t('player.mute')}>
              <VolIcon size={18} />
            </IconButton>
            <Slider value={muted ? 0 : volume} max={1} onChange={setVolume} className="w-24" label="Volume" />
          </div>
        </div>
      </div>
    </div>
  )
}
