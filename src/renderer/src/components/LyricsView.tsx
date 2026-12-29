import { tx } from '@renderer/lib/i18n'
import { useEffect, useMemo, useRef, useState } from 'react'
import { Loader2, Mic2, Minus, Music2, Plus, RotateCcw } from 'lucide-react'
import type { LyricsResult, Track } from '@shared/types'
import { audio } from '@renderer/lib/audio'
import { cx } from '@renderer/lib/format'
import { useT } from '@renderer/lib/i18n'
import { usePlayer } from '@renderer/store/player'
import { useTheme } from '@renderer/store/theme'

const lyricsCache = new Map<string, Promise<LyricsResult>>()

function fetchLyrics(track: Track): Promise<LyricsResult> {
  const key = `${track.artist.toLowerCase()}|${track.title.toLowerCase()}|${Math.round((track.duration || 0) / 5)}`
  const hit = lyricsCache.get(key)
  if (hit) return hit
  const p = window.soundhub.lyrics
    .get({
      artist: track.artist,
      title: track.title,
      album: track.album,
      duration: track.duration
    })
    .catch((): LyricsResult => ({ synced: false, lines: [], plain: null, source: 'none' }))
  lyricsCache.set(key, p)
  return p
}

function useSmoothAudioTime(active: boolean): number {
  const [time, setTime] = useState(() => audio.currentTime || 0)

  useEffect(() => {
    const sync = (): void => setTime(audio.currentTime || 0)
    audio.addEventListener('seeked', sync)
    audio.addEventListener('timeupdate', sync)
    if (!active) {
      sync()
      return () => {
        audio.removeEventListener('seeked', sync)
        audio.removeEventListener('timeupdate', sync)
      }
    }

    let raf = 0
    const tick = (): void => {
      setTime(audio.currentTime || 0)
      raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => {
      cancelAnimationFrame(raf)
      audio.removeEventListener('seeked', sync)
      audio.removeEventListener('timeupdate', sync)
    }
  }, [active])

  return time
}

export function LyricsView({ track, variant = 'sidebar' , onMissing }: { track: Track; variant?: 'sidebar' | 'fullscreen';
  /** called when this track turns out to have no lyrics at all */
  onMissing?: () => void
}): JSX.Element {
  const { t, lang } = useT()
  const ru = lang === 'ru'
  const playing = usePlayer((s) => s.playing)
  const smoothMotion = useTheme((s) => s.smoothMotion)
  const lyricsBlur = useTheme((s) => s.lyricsBlur)
  const time = useSmoothAudioTime(playing)

  const [data, setData] = useState<LyricsResult | null>(null)
  const [loading, setLoading] = useState(true)
  const [offset, setOffset] = useState(0)
  const activeRef = useRef<HTMLButtonElement | null>(null)
  const containerRef = useRef<HTMLDivElement | null>(null)
  const userScrolledAt = useRef(0)
  const scrollRafRef = useRef(0)

  useEffect(() => {
    let alive = true
    setLoading(true)
    setOffset(0)
    fetchLyrics(track).then((res) => {
      if (!alive) return
      setData(res)
      setLoading(false)
      if (!res || (!res.lines?.length && !res.plain)) onMissing?.()
    })
    return () => {
      alive = false
    }
  }, [track.id, track.artist, track.title, track.duration])

  const activeIdx = useMemo(() => {
    if (!data?.synced || !data.lines.length) return -1
    const adj = time + offset + 0.15
    let idx = -1
    for (let i = 0; i < data.lines.length; i++) {
      if (data.lines[i].time <= adj) idx = i
      else break
    }
    return idx
  }, [data, time, offset])

  useEffect(() => {
    if (activeIdx < 0 || !activeRef.current || !containerRef.current) return
    if (Date.now() - userScrolledAt.current < 3500) return

    const container = containerRef.current
    const el = activeRef.current
    const targetTop = Math.max(0, el.offsetTop - container.clientHeight / 2 + el.clientHeight / 2)

    cancelAnimationFrame(scrollRafRef.current)
    if (!smoothMotion) {
      container.scrollTop = targetTop
      return
    }

    const startTop = container.scrollTop
    const diff = targetTop - startTop
    if (Math.abs(diff) < 2) return
    const duration = Math.min(620, Math.max(260, Math.abs(diff) * 1.1))
    const t0 = performance.now()

    const step = (now: number): void => {
      const p = Math.min(1, (now - t0) / duration)
      const ease = 1 - Math.pow(1 - p, 3) // cubic ease-out
      container.scrollTop = startTop + diff * ease
      if (p < 1) scrollRafRef.current = requestAnimationFrame(step)
    }
    scrollRafRef.current = requestAnimationFrame(step)

    return () => cancelAnimationFrame(scrollRafRef.current)
  }, [activeIdx, smoothMotion])

  const fs = variant === 'fullscreen'
  const textStrong = fs ? 'text-white' : 'text-fg'
  const textMid = fs ? 'text-white/70' : 'text-fg/55'
  const textMuted = fs ? 'text-white/60' : 'text-fg/40'

  if (loading) {
    return (
      <div className={cx('flex flex-col items-center justify-center py-12 text-center text-sm', variant === 'fullscreen' ? 'h-full text-white/70' : 'text-muted')}>
        <Loader2 size={22} className="mb-2 animate-spin text-accent" />
        {t('lyrics.loading')}
      </div>
    )
  }

  if (data?.instrumental) {
    return (
      <div className="flex flex-col items-center justify-center py-12 text-center text-muted">
        <Music2 size={30} className="mb-2 opacity-60" />
        <p className="text-sm font-medium">{t('lyrics.instrumental')}</p>
      </div>
    )
  }

  if (!data || (!data.synced && !data.plain)) {
    return (
      <div className="flex flex-col items-center justify-center py-12 text-center text-muted">
        <Mic2 size={28} className="mb-2 opacity-50" />
        <p className="text-sm">{t('lyrics.notFound')}</p>
      </div>
    )
  }

  return (
    <div
      ref={containerRef}
      onWheel={() => {
        userScrolledAt.current = Date.now()
        cancelAnimationFrame(scrollRafRef.current)
      }}
      onTouchMove={() => {
        userScrolledAt.current = Date.now()
        cancelAnimationFrame(scrollRafRef.current)
      }}
      className={cx('relative h-full overflow-y-auto overflow-x-hidden', fs ? 'lyrics-fade no-scrollbar py-[30vh] pr-6' : 'pr-2 py-6')}
    >
      {data.synced ? (
        <div className={cx('flex flex-col', fs ? 'gap-[2.4vh]' : 'gap-3')}>
          {data.lines.map((line, i) => {
            const isActive = i === activeIdx
            const isPast = activeIdx >= 0 && i < activeIdx
            const dist = activeIdx >= 0 ? Math.abs(i - activeIdx) : 0
            return (
              <button
                key={`${i}-${line.time}`}
                ref={isActive ? activeRef : undefined}
                onClick={() => usePlayer.getState().seek(Math.max(0, line.time - offset))}
                className={cx(
                  'origin-left text-left font-bold leading-snug will-change-[transform,opacity] hover:opacity-100 hover:blur-0',
                  smoothMotion ? 'transition-[transform,opacity,filter,color] duration-500 ease-out' : 'transition-colors duration-100',
                  fs ? 'text-[clamp(26px,2.35vw,46px)] !leading-[1.18] tracking-tight' : 'text-[18px]',
                  isActive
                    ? cx(textStrong, 'opacity-100')
                    : isPast
                      ? textMuted
                      : textMid
                )}
                style={
                  !isActive && lyricsBlur
                    ? { filter: `blur(${Math.min(1.6, dist * 0.45).toFixed(2)}px)` }
                    : !isActive && activeIdx >= 0
                      ? { opacity: Math.max(0.35, 1 - dist * 0.15) }
                      : undefined
                }
              >
                {line.text}
              </button>
            )
          })}
        </div>
      ) : (
        <div
          className={cx(
            'whitespace-pre-wrap font-semibold leading-relaxed',
            fs ? 'text-xl text-white/85 sm:text-2xl' : 'text-[14px] text-fg/85'
          )}
        >
          {data.plain}
        </div>
      )}

      <div className={cx('mt-8 flex flex-wrap items-center justify-between gap-2 pb-4 text-[11px] font-medium', fs ? 'text-white/60' : 'text-muted/80')}>
        <span>{data.synced ? t('lyrics.synced') : t('lyrics.plain')}</span>
        {data.synced && (
          <div className="flex items-center gap-1 rounded-full bg-surface2/50 px-1.5 py-0.5 normal-case tracking-normal">
            <button
              onClick={() => setOffset((o) => Number((o - 0.5).toFixed(1)))}
              title={tx('Текст позже (-0.5с)', 'Shift lyrics earlier (-0.5s)')}
              className="grid h-5 w-5 place-items-center rounded-full hover:bg-surface2 hover:text-fg"
            >
              <Minus size={11} />
            </button>
            <button
              onClick={() => setOffset(0)}
              title={tx('Сбросить смещение', 'Reset sync offset')}
              className="flex items-center gap-1 px-1 font-mono text-[10px] tabular-nums hover:text-fg"
            >
              {offset > 0 ? `+${offset.toFixed(1)}s` : `${offset.toFixed(1)}s`}
              {offset !== 0 && <RotateCcw size={9} />}
            </button>
            <button
              onClick={() => setOffset((o) => Number((o + 0.5).toFixed(1)))}
              title={tx('Текст раньше (+0.5с)', 'Shift lyrics later (+0.5s)')}
              className="grid h-5 w-5 place-items-center rounded-full hover:bg-surface2 hover:text-fg"
            >
              <Plus size={11} />
            </button>
          </div>
        )}
      </div>
    </div>
  )
}
