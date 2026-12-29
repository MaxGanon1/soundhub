import { tx } from '@renderer/lib/i18n'
import { useCallback, useEffect, useState } from 'react'
import { Check, Loader2, RefreshCw, Search, X } from 'lucide-react'
import type { MatchCandidate } from '@shared/types'
import { Cover } from './ui'
import { SourceIcon } from './SourceIcon'
import { cx, fmtTime } from '@renderer/lib/format'
import { useT } from '@renderer/lib/i18n'
import { useLibrary } from '@renderer/store/library'
import { usePlayer } from '@renderer/store/player'
import { useSpotify } from '@renderer/store/spotify'
import { toast } from '@renderer/store/ui'

export function MatchPickerModal(): JSX.Element | null {
  const { t, lang } = useT()
  const track = useSpotify((s) => s.matchTrack)
  const close = useSpotify((s) => s.openMatchPicker)
  const stored = useLibrary((s) => (track ? s.remoteTracks[track.id] : undefined))

  const [source, setSource] = useState<'all' | 'youtube' | 'soundcloud'>('all')
  const [candidates, setCandidates] = useState<MatchCandidate[]>([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [overrideQuery, setOverrideQuery] = useState('')

  const activeMatchUrl = stored?.matchedSourceUrl ?? track?.matchedSourceUrl

  const fetchCandidates = useCallback(
    async (src: 'all' | 'youtube' | 'soundcloud', customTitle?: string, customArtist?: string) => {
      if (!track) return
      setLoading(true)
      setError(null)
      try {
        const list = await window.soundhub.spotify.findMatches({
          title: customTitle ?? track.title,
          artist: customArtist ?? track.artist,
          duration: track.duration,
          source: src
        })
        setCandidates(list)
      } catch (e) {
        setError((e as Error).message)
        setCandidates([])
      } finally {
        setLoading(false)
      }
    },
    [track]
  )

  useEffect(() => {
    if (!track) return
    setOverrideQuery('')
    void fetchCandidates(source)
    const onKey = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') close(null)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [track, source, fetchCandidates, close])

  if (!track) return null

  const select = (c: MatchCandidate): void => {
    usePlayer.getState().applyMatch(track, c)
    toast(t('toast.switchedAudio', { name: c.title }), 'success')
    close(null)
  }

  const runCustomSearch = (e: React.FormEvent): void => {
    e.preventDefault()
    if (!overrideQuery.trim()) return
    void fetchCandidates(source, overrideQuery.trim(), '')
  }

  return (
    <div
      className="fixed inset-0 z-50 flex animate-fade-in items-center justify-center bg-black/60 p-4 backdrop-blur-sm"
      onClick={() => close(null)}
    >
      <div
        className="panel-strong flex max-h-[82vh] w-full max-w-2xl flex-col rounded-3xl p-6 shadow-2xl shadow-black/70"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-4">
          <div className="flex min-w-0 items-center gap-3.5">
            <Cover src={track.cover} seed={track.title} className="h-14 w-14 shrink-0 rounded-xl shadow-lg" />
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 text-[11px] font-bold text-muted">
                <SourceIcon source={track.source} size={13} />
                {t('modal.matchTitle')}
              </div>
              <h2 className="mt-0.5 truncate text-lg font-bold">{track.title}</h2>
              <p className="truncate text-xs text-muted">
                {track.artist}
                {track.duration > 0 ? ` • ${fmtTime(track.duration)}` : ''}
              </p>
            </div>
          </div>
          <button
            onClick={() => close(null)}
            className="grid h-8 w-8 shrink-0 place-items-center rounded-full text-muted transition hover:bg-surface2/60 hover:text-fg"
            aria-label="Close"
          >
            <X size={18} />
          </button>
        </div>

        <div className="mt-4 flex flex-wrap items-center gap-2">
          {(
            [
              ['all', tx('Все', 'All')],
              ['youtube', 'YouTube'],
              ['soundcloud', 'SoundCloud']
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              onClick={() => setSource(id)}
              className={cx(
                'flex h-8 items-center gap-1.5 rounded-full px-3 text-xs font-semibold transition',
                source === id ? 'accent-btn' : 'bg-surface2/60 text-fg/80 hover:bg-surface2'
              )}
            >
              {id !== 'all' && <SourceIcon source={id} size={13} />}
              {label}
            </button>
          ))}
        </div>

        <form onSubmit={runCustomSearch} className="mt-3 flex gap-2">
          <div className="relative flex-1">
            <Search size={15} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-muted" />
            <input
              value={overrideQuery}
              onChange={(e) => setOverrideQuery(e.target.value)}
              placeholder={t('modal.matchSearchPh')}
              className="field h-9 w-full rounded-full pl-9 pr-3 text-sm outline-none placeholder:text-muted focus:ring-2 focus:ring-accent/50"
            />
          </div>
          <button
            type="submit"
            disabled={!overrideQuery.trim() || loading}
            className="h-9 rounded-full bg-surface2/70 px-4 text-xs font-semibold transition hover:bg-surface2 disabled:opacity-40"
          >
            {t('modal.matchBtn')}
          </button>
          <button
            type="button"
            onClick={() => {
              setOverrideQuery('')
              void fetchCandidates(source)
            }}
            disabled={loading}
            className="grid h-9 w-9 place-items-center rounded-full bg-surface2/70 text-muted transition hover:bg-surface2 hover:text-fg disabled:opacity-40"
          >
            <RefreshCw size={15} className={loading ? 'animate-spin' : ''} />
          </button>
        </form>

        <div className="mt-4 flex-1 overflow-y-auto pr-1">
          {loading ? (
            <div className="flex flex-col items-center justify-center py-12 text-sm text-muted">
              <Loader2 size={24} className="mb-2 animate-spin text-accent" />
              {t('modal.matchLoading')}
            </div>
          ) : error ? (
            <div className="rounded-2xl border border-red-400/25 bg-red-400/10 p-4 text-sm text-red-200">{error}</div>
          ) : candidates.length === 0 ? (
            <div className="py-12 text-center text-sm text-muted">{t('modal.matchEmpty')}</div>
          ) : (
            <div className="space-y-1.5">
              {candidates.map((c) => {
                const selected = activeMatchUrl === c.sourceUrl
                const scoreColor =
                  c.score >= 70
                    ? 'bg-emerald-500/15 text-emerald-400'
                    : c.score >= 45
                      ? 'bg-amber-400/15 text-amber-300'
                      : 'bg-fg/10 text-muted'
                return (
                  <button
                    key={`${c.source}:${c.sourceUrl}`}
                    onClick={() => select(c)}
                    className={cx(
                      'flex w-full items-center gap-3 rounded-xl p-2.5 text-left transition',
                      selected ? 'is-active bg-accent/[0.14] ring-1 ring-accent/50' : 'hover:bg-surface2/60'
                    )}
                  >
                    <Cover src={c.cover} seed={c.title} iconSize={14} className="h-11 w-11 shrink-0 rounded-lg" />
                    <div className="min-w-0 flex-1">
                      <div className={cx('truncate text-sm font-semibold', selected && 'text-accent')}>{c.title}</div>
                      <div className="flex items-center gap-1.5 truncate text-xs text-muted">
                        <SourceIcon source={c.source} size={12} />
                        <span className="truncate">{c.artist}</span>
                      </div>
                    </div>
                    <span className={cx('shrink-0 rounded-full px-2 py-0.5 text-[11px] font-semibold tabular-nums', scoreColor)}>
                      {t('modal.matchPct', { n: c.score })}
                    </span>
                    <span className="w-11 shrink-0 text-right text-xs tabular-nums text-muted">
                      {fmtTime(c.duration)}
                    </span>
                    <span className="grid w-6 shrink-0 place-items-center text-accent">
                      {selected && <Check size={16} strokeWidth={2.5} />}
                    </span>
                  </button>
                )
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
