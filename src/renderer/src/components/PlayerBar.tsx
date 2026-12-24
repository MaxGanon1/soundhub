import {
  Heart,
  ListMusic,
  Loader2,
  Maximize2,
  Mic2,
  PanelRightOpen,
  Pause,
  Play,
  Radio,
  Repeat,
  Repeat1,
  Shuffle,
  SkipBack,
  SkipForward,
  Volume1,
  Volume2,
  VolumeX
} from 'lucide-react'
import { useState } from 'react'
import type { Track } from '@shared/types'
import { Cover, IconButton, Slider, SourceBadge } from './ui'
import { useAudioTime } from '@renderer/hooks/useAudioTime'
import { cx, fmtTime } from '@renderer/lib/format'
import { useT } from '@renderer/lib/i18n'
import { useLibrary } from '@renderer/store/library'
import { usePlayer, useCurrentTrack } from '@renderer/store/player'
import { useSpotify } from '@renderer/store/spotify'
import { toast, useUI } from '@renderer/store/ui'

function qualityLabel(t: Track, matchedSc: string, matchedYt: string): string {
  if (t.source === 'spotify') return t.matchedSource === 'youtube' ? matchedYt : matchedSc
  if (t.source !== 'local') return t.source === 'youtube' ? 'HQ Stream • YT' : 'HLS • SoundCloud'
  const fmt = t.format ?? t.codec ?? 'Audio'
  if (t.lossless) return `${fmt} • Lossless${t.sampleRate ? ` ${(t.sampleRate / 1000).toFixed(1)} kHz` : ''}`
  return t.bitrate ? `${fmt} • ${t.bitrate} kbps` : `${fmt} • Local`
}

export function PlayerBar(): JSX.Element {
  const { t } = useT()
  const track = useCurrentTrack()
  const playing = usePlayer((s) => s.playing)
  const buffering = usePlayer((s) => s.buffering)
  const shuffle = usePlayer((s) => s.shuffle)
  const repeat = usePlayer((s) => s.repeat)
  const autoplayRadio = usePlayer((s) => s.autoplayRadio)
  const volume = usePlayer((s) => s.volume)
  const muted = usePlayer((s) => s.muted)
  const storeDuration = usePlayer((s) => s.duration)
  const hasNext = usePlayer((s) => s.index < s.queue.length - 1 || s.repeat === 'all' || s.autoplayRadio)
  const { toggle, next, prev, seek, setVolume, toggleMute, toggleShuffle, cycleRepeat, toggleAutoplayRadio } =
    usePlayer.getState()
  const queueOpen = useUI((s) => s.queueOpen)
  const nowPlayingOpen = useUI((s) => s.nowPlayingOpen)
  const toggleQueue = useUI((s) => s.toggleQueue)
  const toggleNowPlaying = useUI((s) => s.toggleNowPlaying)
  const toggleFullscreen = useUI((s) => s.toggleFullscreen)
  const navigate = useUI((s) => s.navigate)
  const liked = useLibrary((s) => (track ? s.likedIds.includes(track.id) : false))
  const toggleLike = useLibrary((s) => s.toggleLike)

  const time = useAudioTime()
  const [scrub, setScrub] = useState<number | null>(null)
  const duration = storeDuration || track?.duration || 0
  const VolIcon = muted || volume === 0 ? VolumeX : volume < 0.5 ? Volume1 : Volume2

  return (
    <footer className="relative z-20 shrink-0 p-2">
      <div className="panel flex h-[84px] items-center gap-4 px-3 shadow-2xl shadow-black/40">
        {/* Now playing */}
        <div className="flex w-[30%] min-w-[230px] items-center gap-3">
          {track ? (
            <>
              <button
                onClick={() => toggleNowPlaying()}
                className="group relative shrink-0 overflow-hidden rounded-lg"
                title={t('player.openNowPlaying')}
              >
                <Cover
                  src={track.cover}
                  seed={track.album ?? track.title}
                  className={cx('h-14 w-14 rounded-lg shadow-lg shadow-black/40 transition group-hover:scale-105', playing && 'is-active')}
                />
                <span className="absolute inset-0 grid place-items-center bg-black/0 text-white opacity-0 transition group-hover:bg-black/45 group-hover:opacity-100">
                  <PanelRightOpen size={18} />
                </span>
              </button>
              <div className="min-w-0 flex-1">
                <div className="truncate text-sm font-semibold">{track.title}</div>
                <button
                  onClick={() =>
                    navigate({ name: 'artist', artistId: track.artistId, artistName: track.artist || 'Unknown Artist' })
                  }
                  className="block max-w-full truncate text-left text-xs text-muted transition hover:text-fg hover:underline"
                >
                  {track.artist}
                </button>
                <div className="mt-1">
                  <SourceBadge source={track.source} />
                </div>
              </div>
              <button
                onClick={() => {
                  const now = toggleLike(track)
                  toast(now ? t('toast.liked') : t('toast.unliked'))
                }}
                title={liked ? t('player.unlike') : t('player.like')}
                className={cx(
                  'grid h-8 w-8 shrink-0 place-items-center rounded-full transition hover:bg-surface2/60',
                  liked ? 'text-accent' : 'text-muted hover:text-fg'
                )}
              >
                <Heart size={17} fill={liked ? 'currentColor' : 'none'} />
              </button>
            </>
          ) : (
            <div className="flex items-center gap-3 text-sm text-muted">
              <div className="grid h-14 w-14 place-items-center rounded-lg bg-surface2/50">
                <ListMusic size={22} />
              </div>
              {t('player.nothing')}
            </div>
          )}
        </div>

        {/* Controls */}
        <div className="flex max-w-[720px] flex-1 flex-col items-center gap-1.5">
          <div className="flex items-center gap-5">
            <IconButton onClick={toggleShuffle} active={shuffle} className="relative h-8 w-8" title={t('player.shuffle')}>
              <Shuffle size={17} />
              {shuffle && <span className="absolute -bottom-0.5 h-1 w-1 rounded-full bg-accent" />}
            </IconButton>
            <IconButton onClick={prev} disabled={!track} className="h-8 w-8" title={t('player.prev')}>
              <SkipBack size={20} fill="currentColor" />
            </IconButton>
            <button
              onClick={toggle}
              disabled={!track}
              className="accent-btn grid h-10 w-10 place-items-center rounded-full disabled:opacity-40"
              aria-label={playing ? t('player.pause') : t('player.play')}
            >
              {buffering ? (
                <Loader2 size={20} className="animate-spin" />
              ) : playing ? (
                <Pause size={20} fill="currentColor" />
              ) : (
                <Play size={20} fill="currentColor" className="ml-0.5" />
              )}
            </button>
            <IconButton onClick={() => next()} disabled={!track || !hasNext} className="h-8 w-8" title={t('player.next')}>
              <SkipForward size={20} fill="currentColor" />
            </IconButton>
            <IconButton onClick={cycleRepeat} active={repeat !== 'off'} className="relative h-8 w-8" title={`${t('player.repeat')}: ${repeat}`}>
              {repeat === 'one' ? <Repeat1 size={17} /> : <Repeat size={17} />}
              {repeat !== 'off' && <span className="absolute -bottom-0.5 h-1 w-1 rounded-full bg-accent" />}
            </IconButton>
          </div>
          <div className="flex w-full items-center gap-2 text-[11px] tabular-nums text-muted">
            <span className="w-10 text-right">{fmtTime(scrub ?? time)}</span>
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
            <span className="w-10">{fmtTime(duration)}</span>
          </div>
        </div>

        {/* Right side */}
        <div className="flex w-[30%] min-w-[230px] items-center justify-end gap-2">
          {track &&
            (track.source === 'spotify' ? (
              <button
                type="button"
                onClick={() => useSpotify.getState().openMatchPicker(track)}
                title={
                  track.matchedTitle
                    ? `${track.matchedTitle}${track.streamQuality ? ` (${track.streamQuality})` : ''} — ${t('player.clickChangeMatch')}`
                    : t('player.clickChangeMatch')
                }
                className="hidden items-center gap-1.5 whitespace-nowrap rounded-full border border-accent/30 bg-accent/10 px-2.5 py-1 text-[11px] font-semibold text-accent transition hover:border-accent/60 hover:bg-accent/20 2xl:flex"
              >
                <span className="h-1.5 w-1.5 rounded-full bg-accent" />
                {qualityLabel(track, t('player.matchedSc'), t('player.matchedYt'))}
              </button>
            ) : (
              <span
                title={track.streamQuality ?? (track.source !== 'local' ? 'Audio stream' : undefined)}
                className="hidden items-center gap-1.5 whitespace-nowrap rounded-full border border-accent/30 bg-accent/10 px-2.5 py-1 text-[11px] font-semibold text-accent 2xl:flex"
              >
                <span className="h-1.5 w-1.5 rounded-full bg-accent" />
                {qualityLabel(track, t('player.matchedSc'), t('player.matchedYt'))}
              </span>
            ))}
          <IconButton
            onClick={toggleAutoplayRadio}
            active={autoplayRadio}
            className="relative h-8 w-8"
            title={autoplayRadio ? t('player.radioOn') : t('player.radioOff')}
          >
            <Radio size={17} />
            {autoplayRadio && <span className="absolute -bottom-0.5 h-1 w-1 rounded-full bg-accent" />}
          </IconButton>
          <IconButton onClick={() => toggleNowPlaying()} active={nowPlayingOpen} className="h-8 w-8" title={t('player.lyrics')}>
            <Mic2 size={17} />
          </IconButton>
          <IconButton onClick={() => toggleQueue()} active={queueOpen} className="h-8 w-8" title={t('player.queue')}>
            <ListMusic size={17} />
          </IconButton>
          <IconButton onClick={toggleMute} className="h-8 w-8" title={muted ? t('player.unmute') : t('player.mute')}>
            <VolIcon size={17} />
          </IconButton>
          <Slider value={muted ? 0 : volume} max={1} onChange={setVolume} className="w-20" label="Volume" />
          <IconButton
            onClick={() => toggleFullscreen(true)}
            disabled={!track}
            className="h-8 w-8"
            title={t('player.fullscreen')}
          >
            <Maximize2 size={16} />
          </IconButton>
        </div>
      </div>
    </footer>
  )
}
