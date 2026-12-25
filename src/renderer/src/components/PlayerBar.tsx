import {
  Heart,
  ListMusic,
  Loader2,
  Maximize2,
  Mic2,
  Moon,
  PanelRightOpen,
  Pause,
  PictureInPicture2,
  Play,
  Radio,
  Repeat,
  Repeat1,
  Shuffle,
  SkipBack,
  SkipForward,
  SlidersHorizontal,
  Volume1,
  Volume2,
  VolumeX
} from 'lucide-react'
import { useState } from 'react'
import type { Track } from '@shared/types'
import { ArtistLinks } from './ArtistLinks'
import { Cover, IconButton, Slider, SourceBadge } from './ui'
import { useAudioTime } from '@renderer/hooks/useAudioTime'
import { cx, fmtTime } from '@renderer/lib/format'
import { useT } from '@renderer/lib/i18n'
import { useAudioFx } from '@renderer/store/audioFx'
import { useLibrary } from '@renderer/store/library'
import { usePlayer, useCurrentTrack } from '@renderer/store/player'
import { useSpotify } from '@renderer/store/spotify'
import { useUI } from '@renderer/store/ui'

function qualityLabel(t: Track, matchedSc: string, matchedYt: string): string {
  if (t.source === 'spotify') return t.matchedSource === 'youtube' ? matchedYt : matchedSc
  if (t.source !== 'local') {
    const active = t.matchedSource ?? t.source
    return active === 'youtube' ? 'HQ Stream • YT' : 'HLS • SoundCloud'
  }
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
  const openSavePopover = useUI((s) => s.openSavePopover)
  const fxPanelOpen = useAudioFx((s) => s.panelOpen)
  const fxEnabled = useAudioFx((s) => s.enabled)
  const crossfadeSec = useAudioFx((s) => s.crossfadeSec)
  const sleepActive = useAudioFx((s) => Boolean(s.sleepTimerEndAt || s.sleepAfterTrack))
  const toggleFxPanel = useAudioFx((s) => s.togglePanel)
  const liked = useLibrary((s) => (track ? s.likedIds.includes(track.id) : false))
  const inPlaylist = useLibrary((s) => (track ? s.playlists.some((p) => p.trackIds.includes(track.id)) : false))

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
                <ArtistLinks artist={track.artist} artistId={track.artistId} className="text-xs text-muted" />
                <div className="mt-1">
                  <SourceBadge source={track.source} />
                </div>
              </div>
              <button
                onClick={(e) => {
                  const rect = e.currentTarget.getBoundingClientRect()
                  openSavePopover({ track, x: rect.left, y: rect.top })
                }}
                title={liked ? t('player.unlike') : t('player.like')}
                className={cx(
                  'relative grid h-8 w-8 shrink-0 place-items-center rounded-full transition hover:bg-surface2/60',
                  liked || inPlaylist ? 'text-accent' : 'text-muted hover:text-fg'
                )}
              >
                <Heart size={17} fill={liked ? 'currentColor' : 'none'} />
                {!liked && inPlaylist && (
                  <span className="absolute bottom-1 right-1 h-1.5 w-1.5 rounded-full bg-accent" />
                )}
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
            (track.source !== 'local' ? (
              <button
                type="button"
                onClick={() => useSpotify.getState().openMatchPicker(track)}
                title={
                  track.matchedTitle
                    ? `${track.matchedTitle}${track.streamQuality ? ` (${track.streamQuality})` : ''} — ${t('player.clickChangeMatch')}`
                    : t('player.clickChangeMatch')
                }
                className="hidden cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-full border border-accent/30 bg-accent/10 px-2.5 py-1 text-[11px] font-semibold text-accent transition hover:border-accent/60 hover:bg-accent/20 active:scale-95 lg:flex"
              >
                <span className="h-1.5 w-1.5 rounded-full bg-accent" />
                {qualityLabel(track, t('player.matchedSc'), t('player.matchedYt'))}
              </button>
            ) : (
              <span
                title={track.streamQuality ?? 'Local audio'}
                className="hidden items-center gap-1.5 whitespace-nowrap rounded-full border border-accent/30 bg-accent/10 px-2.5 py-1 text-[11px] font-semibold text-accent lg:flex"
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
          <IconButton
            onClick={() => toggleFxPanel()}
            active={fxPanelOpen || fxEnabled || crossfadeSec > 0 || sleepActive}
            className="relative h-8 w-8"
            title="Эквалайзер, Slowed/Reverb, кроссфейд и таймер сна"
          >
            {sleepActive ? <Moon size={16} /> : <SlidersHorizontal size={16} />}
            {(fxEnabled || crossfadeSec > 0 || sleepActive) && (
              <span className="absolute -bottom-0.5 h-1 w-1 rounded-full bg-accent" />
            )}
          </IconButton>
          <IconButton onClick={() => toggleQueue()} active={queueOpen} className="h-8 w-8" title={t('player.queue')}>
            <ListMusic size={17} />
          </IconButton>
          <IconButton onClick={toggleMute} className="h-8 w-8" title={muted ? t('player.unmute') : t('player.mute')}>
            <VolIcon size={17} />
          </IconButton>
          <Slider value={muted ? 0 : volume} max={1} onChange={setVolume} className="w-20" label="Volume" />
          <IconButton
            onClick={() => void window.soundhub.mini.toggle()}
            className="h-8 w-8"
            title="Мини-плеер поверх всех окон"
          >
            <PictureInPicture2 size={16} />
          </IconButton>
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
