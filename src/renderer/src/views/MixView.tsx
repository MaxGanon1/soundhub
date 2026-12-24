import { useEffect, useState } from 'react'
import { Flame, ListPlus, Loader2, Pause, Play, RefreshCw, Shuffle, Sparkles } from 'lucide-react'
import type { MixCardData, Track } from '@shared/types'
import { TrackList } from '@renderer/components/TrackList'
import { Cover, IconButton } from '@renderer/components/ui'
import { fmtTotal, plural } from '@renderer/lib/format'
import { useT } from '@renderer/lib/i18n'
import { useLibrary } from '@renderer/store/library'
import { usePlayer } from '@renderer/store/player'
import { toast, useUI } from '@renderer/store/ui'

const mixCache = new Map<string, Track[]>()

export function MixArtwork({ mix, size = 'lg' }: { mix: MixCardData; size?: 'sm' | 'lg' }): JSX.Element {
  const large = size === 'lg'
  if (mix.kind === 'friday') {
    return (
      <div
        className={`relative overflow-hidden shadow-2xl shadow-black/50 ${large ? 'h-52 w-52 rounded-2xl' : 'h-32 w-32 rounded-xl'}`}
        style={{ background: 'linear-gradient(145deg, #ff1e3a 0%, #8e0019 55%, #120408 100%)' }}
      >
        <div
          className="absolute -right-6 -top-6 h-28 w-28 rounded-full opacity-40 blur-2xl"
          style={{ background: '#fff' }}
        />
        <div className="absolute inset-0 flex flex-col justify-between p-4 text-white">
          <div className="inline-flex h-7 w-7 items-center justify-center rounded-full bg-black/35 backdrop-blur">
            <Flame size={large ? 15 : 13} />
          </div>
          <div>
            <div className={`${large ? 'text-2xl' : 'text-sm'} font-black uppercase leading-[0.95] tracking-tight`}>
              {mix.badge ?? 'NEW'}
            </div>
            <div className={`mt-1 bg-white px-1.5 py-0.5 font-black uppercase text-black inline-block ${large ? 'text-[11px]' : 'text-[9px]'}`}>
              {mix.title}
            </div>
          </div>
        </div>
      </div>
    )
  }

  if (mix.kind === 'discover') {
    return (
      <div
        className={`relative overflow-hidden shadow-2xl shadow-black/50 ${large ? 'h-52 w-52 rounded-2xl' : 'aspect-square w-full rounded-xl'}`}
        style={{ background: 'linear-gradient(135deg, #1b1724 0%, #2c1638 45%, #ff4d4d 100%)' }}
      >
        <div
          className="absolute -bottom-8 -left-6 h-32 w-32 rotate-12 rounded-2xl opacity-75"
          style={{ background: 'linear-gradient(135deg, #a855f7, #f43f5e)' }}
        />
        <div
          className="absolute -right-5 top-4 h-20 w-20 -rotate-12 rounded-xl opacity-75"
          style={{ background: 'linear-gradient(135deg, #fb7185, #f97316)' }}
        />
        <div className="relative flex h-full flex-col justify-between p-4 text-white">
          <Sparkles size={18} className="text-white/90" />
          <div className={`${large ? 'text-[26px]' : 'text-xl'} font-black uppercase leading-[0.96] tracking-tight drop-shadow`}>
            {mix.title}
          </div>
        </div>
      </div>
    )
  }

  if (mix.kind === 'this-is') {
    return (
      <div
        className={`relative flex flex-col overflow-hidden bg-white shadow-2xl shadow-black/50 ${large ? 'h-52 w-52 rounded-2xl' : 'aspect-square w-full rounded-xl'}`}
      >
        <div className="flex h-[24%] items-center justify-center bg-white">
          <span className={`${large ? 'text-xl' : 'text-[13px]'} font-black uppercase tracking-[0.06em] text-black`}>
            THIS IS
          </span>
        </div>
        <div className="relative flex flex-1 flex-col items-center justify-end pb-2.5" style={{ backgroundColor: mix.color }}>
          <div
            className={`absolute left-1/2 top-[-14%] -translate-x-1/2 overflow-hidden shadow-xl ring-2 ring-black/10 ${large ? 'h-[68%] w-[62%] rounded-lg' : 'h-[68%] w-[62%] rounded-md'}`}
          >
            <Cover src={mix.cover} seed={mix.title} iconSize={28} className="h-full w-full" />
          </div>
          <div className={`w-full truncate px-2 text-center font-black tracking-tight text-black ${large ? 'text-base' : 'text-[13px]'}`}>
            {mix.seedArtists[0] ?? mix.title}
          </div>
        </div>
      </div>
    )
  }

  // Daily Mix
  return (
    <div
      className={`relative overflow-hidden shadow-2xl shadow-black/50 ${large ? 'h-52 w-52 rounded-2xl' : 'aspect-square w-full rounded-xl'}`}
    >
      <Cover src={mix.cover} seed={mix.title} iconSize={48} className="h-full w-full" />
      <div
        className="absolute inset-x-0 bottom-0 h-14 bg-gradient-to-t from-black/75 to-transparent"
      />
      <div
        className={`absolute left-0 ${large ? 'bottom-4 px-3 py-1 text-base' : 'bottom-3 px-2.5 py-0.5 text-[13px]'} font-black tracking-tight text-black shadow-lg`}
        style={{ backgroundColor: mix.color }}
      >
        {mix.title}
      </div>
    </div>
  )
}

export function MixView({ mix }: { mix: MixCardData }): JSX.Element {
  const { t, lang } = useT()
  const ru = lang === 'ru'
  const navigate = useUI((s) => s.navigate)
  const playing = usePlayer((s) => s.playing)
  const ctxId = usePlayer((s) => s.context?.id)
  const ctxKey = `mix:${mix.id}`

  const [tracks, setTracks] = useState<Track[]>(() => mixCache.get(mix.id) ?? [])
  const [loading, setLoading] = useState(!mixCache.has(mix.id))
  const [error, setError] = useState<string | null>(null)

  const load = (force = false): void => {
    if (!force && mixCache.has(mix.id)) {
      setTracks(mixCache.get(mix.id) ?? [])
      setLoading(false)
      return
    }
    setLoading(true)
    setError(null)
    window.soundhub.discover
      .getMixTracks({
        kind: mix.kind,
        seedArtists: mix.seedArtists,
        seedTrackIds: mix.seedTrackIds,
        limit: 20,
        force
      })
      .then((res) => {
        mixCache.set(mix.id, res)
        setTracks(res)
      })
      .catch((e: Error) => {
        setError(e.message)
      })
      .finally(() => setLoading(false))
  }

  useEffect(() => {
    load(false)
  }, [mix.id])

  const total = tracks.reduce((sum, tr) => sum + (tr.duration || 0), 0)
  const live = ctxId === ctxKey && playing

  const savePlaylist = (): void => {
    if (!tracks.length) return
    useLibrary.getState().rememberTracks(tracks)
    const id = useLibrary.getState().createPlaylist(
      mix.title,
      tracks.map((tr) => tr.id),
      { cover: mix.cover ?? tracks[0]?.cover }
    )
    toast(t('toast.savedPlaylist'), 'success')
    navigate({ name: 'collection', id })
  }

  return (
    <div className="pb-10">
      <div
        className="px-6 pb-6 pt-10 transition-colors duration-700"
        style={{ background: `linear-gradient(180deg, ${mix.color}66 0%, transparent 100%)` }}
      >
        <div className="flex flex-wrap items-end gap-6">
          <MixArtwork mix={{ ...mix, cover: mix.cover ?? tracks[0]?.cover }} size="lg" />
          <div className="min-w-0 flex-1 pb-1">
            <div className="text-xs font-bold uppercase tracking-[0.14em] text-fg/80">
              {mix.kind === 'friday'
                ? ru
                  ? 'Свежий релиз-радар'
                  : 'Fresh Releases'
                : mix.kind === 'this-is'
                  ? ru
                    ? 'Подборка лучших треков'
                    : 'Best Of Artist'
                  : ru
                    ? 'Персональный микс'
                    : 'Made For You'}
            </div>
            <h1 className="mt-2 line-clamp-2 text-5xl font-black leading-tight tracking-tight text-fg">
              {mix.title}
            </h1>
            <p className="mt-2 text-sm text-fg/80">{mix.subtitle}</p>
            {mix.kind === 'friday' && (
              <p className="mt-1 text-xs font-medium text-fg/65">
                {ru
                  ? 'Только свежие релизы за последние 14 дней • дропы каждый четверг в 22:00 (Варшава) / 00:00 (МСК)'
                  : 'Only fresh releases from the last 14 days • new drops every Thu 22:00 CET / 00:00 MSK'}
              </p>
            )}
            {!loading && tracks.length > 0 && (
              <div className="mt-1.5 text-xs text-fg/70">
                {plural(tracks.length, 'track')}
                {total > 0 ? `, ${fmtTotal(total)}` : ''}
              </div>
            )}
          </div>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-4 px-6 py-4">
        <button
          onClick={() =>
            live
              ? usePlayer.getState().toggle()
              : usePlayer.getState().playQueue(tracks, 0, { id: ctxKey, name: mix.title })
          }
          disabled={!tracks.length}
          className="accent-btn grid h-14 w-14 place-items-center rounded-full shadow-xl disabled:opacity-40"
        >
          {live ? <Pause size={24} fill="currentColor" /> : <Play size={24} fill="currentColor" className="ml-1" />}
        </button>
        <IconButton
          title={t('col.shufflePlay')}
          disabled={!tracks.length}
          className="h-10 w-10"
          onClick={() => {
            usePlayer.setState({ shuffle: true })
            usePlayer.getState().playQueue(tracks, Math.floor(Math.random() * tracks.length), {
              id: ctxKey,
              name: mix.title
            })
          }}
        >
          <Shuffle size={22} />
        </IconButton>
        <button
          onClick={() => load(true)}
          disabled={loading}
          className="flex h-9 items-center gap-2 rounded-full bg-surface2/60 px-4 text-xs font-semibold transition hover:bg-surface2 disabled:opacity-40"
        >
          <RefreshCw size={14} className={loading ? 'animate-spin' : ''} /> {ru ? 'Обновить микс' : 'Refresh mix'}
        </button>
        <button
          onClick={savePlaylist}
          disabled={!tracks.length}
          className="flex h-9 items-center gap-2 rounded-full bg-surface2/60 px-4 text-xs font-semibold transition hover:bg-surface2 disabled:opacity-40"
        >
          <ListPlus size={15} /> {t('col.saveAsPlaylist')}
        </button>
      </div>

      <div className="px-4">
        {loading ? (
          <div className="flex items-center gap-3 px-3 py-12 text-sm text-muted">
            <Loader2 size={20} className="animate-spin text-accent" />
            {ru ? 'Собираем треки из YouTube Music и SoundCloud…' : 'Building mix from YouTube Music & SoundCloud…'}
          </div>
        ) : error ? (
          <div className="mx-2 rounded-2xl border border-amber-400/25 bg-amber-400/10 p-4 text-sm text-amber-200">
            {error}
          </div>
        ) : tracks.length > 0 ? (
          <TrackList tracks={tracks} context={{ id: ctxKey, name: mix.title }} showAlbum={false} showHeader />
        ) : (
          <div className="px-3 py-10 text-sm text-muted">
            {mix.kind === 'friday'
              ? ru
                ? 'За последние 14 дней новых релизов не найдено. Проверь после четверга 22:00 (Варшава) / 00:00 (МСК) или нажми «Обновить микс».'
                : 'No new releases found in the last 14 days. Check again after Thu 22:00 CET / 00:00 MSK or click Refresh mix.'
              : ru
                ? 'Не удалось подобрать треки. Попробуй обновить микс.'
                : 'No tracks found. Try refreshing.'}
          </div>
        )}
      </div>
    </div>
  )
}
