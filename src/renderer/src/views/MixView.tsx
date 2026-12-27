import { useEffect, useState } from 'react'
import { ListPlus, Loader2, Pause, Play, RefreshCw, Shuffle } from 'lucide-react'
import { blend, friendNote } from '@shared/friendMix'
import type { MixCardData, Track } from '@shared/types'
import { TrackList } from '@renderer/components/TrackList'
import { MixArtwork } from '@renderer/components/MixArtwork'
import { IconButton } from '@renderer/components/ui'
import { fmtTotal, plural } from '@renderer/lib/format'
import { useLocale, useT } from '@renderer/lib/i18n'
import { loadFriendTaste, useFriendMix } from '@renderer/store/friendMix'
import { useLibrary } from '@renderer/store/library'
import { usePlayer } from '@renderer/store/player'
import { allowed, moodSeeds } from '@renderer/store/taste'
import { toast, useUI } from '@renderer/store/ui'

/** The shared mix with one friend, built the same way everywhere it opens from. */
export const friendMixCard = (p: { id: string; displayName: string }, ru: boolean): MixCardData => ({
  id: `friend-${p.id}`,
  kind: 'friend',
  peerId: p.id,
  title: ru ? `Ты и ${p.displayName}` : `You and ${p.displayName}`,
  subtitle: p.displayName,
  color: '#ff9ec4',
  seedArtists: []
})

const mixCache = new Map<string, Track[]>()

export async function fetchMixTracks(mix: MixCardData, force = false): Promise<Track[]> {
  const cached = mixCache.get(mix.id)
  if (cached && !force) return allowed(cached)
  if (mix.kind === 'friend') {
    const taste = await loadFriendTaste(mix.peerId ?? '', force)
    if (!taste) throw new Error('not a friend')
    const { likedIds, byId } = useLibrary.getState()
    const list = taste.tracks ? blend(likedIds.map((id) => byId[id]).filter((t): t is Track => Boolean(t)), taste) : []
    if (list.length) mixCache.set(mix.id, list)
    return allowed(list)
  }
  const seeds = mix.kind === 'mood' ? moodSeeds() : null
  const res = await window.soundhub.discover.getMixTracks({
    kind: mix.kind,
    mood: mix.mood,
    seedArtists: seeds?.artists ?? mix.seedArtists,
    seedTrackIds: seeds?.videoIds ?? mix.seedTrackIds,
    limit: 20,
    force,
    lang: useLocale.getState().lang
  })
  mixCache.set(mix.id, res)
  return allowed(res)
}

export function MixView({ mix }: { mix: MixCardData }): JSX.Element {
  const { t, lang } = useT()
  const ru = lang === 'ru'
  const navigate = useUI((s) => s.navigate)
  const playing = usePlayer((s) => s.playing)
  const ctxId = usePlayer((s) => s.context?.id)
  const ctxKey = `mix:${mix.id}`
  const taste = useFriendMix((s) => s.byId[mix.peerId ?? ''])

  const [tracks, setTracks] = useState<Track[]>(() => allowed(mixCache.get(mix.id) ?? []))
  const [loading, setLoading] = useState(!mixCache.has(mix.id))
  const [error, setError] = useState<string | null>(null)

  const load = (force = false): void => {
    if (!force && mixCache.has(mix.id)) {
      setTracks(allowed(mixCache.get(mix.id) ?? []))
      setLoading(false)
      return
    }
    setLoading(true)
    setError(null)
    fetchMixTracks(mix, force)
      .then(setTracks)
      .catch(() => {
        setError(ru ? 'Не получилось собрать микс. Проверь интернет или нажми «Обновить микс» чуть позже' : 'Could not build the mix. Check your connection or press Refresh a bit later')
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
        style={{ background: `linear-gradient(180deg, ${mix.color}38 0%, transparent 100%)` }}
      >
        <div className="flex flex-wrap items-end gap-6">
          <MixArtwork mix={{ ...mix, cover: mix.cover ?? tracks[0]?.cover }} size="lg" />
          <div className="min-w-0 flex-1 pb-1">
            <div className="text-xs font-bold text-fg/80">
              {mix.kind === 'friday'
                ? ru
                  ? 'Свежий релиз-радар'
                  : 'Fresh Releases'
                : mix.kind === 'this-is'
                  ? ru
                    ? 'Подборка лучших треков'
                    : 'Best Of Artist'
                  : mix.kind === 'friend'
                    ? ru
                      ? 'Общий микс, песни каждый день новые'
                      : 'Mix for two, new songs every day'
                  : ru
                    ? 'Персональный микс'
                    : 'Made For You'}
            </div>
            <h1 className="mt-2 line-clamp-2 text-4xl font-bold leading-tight tracking-tight text-fg">
              {mix.title}
            </h1>
            <p className="mt-2 text-sm text-fg/80">{mix.kind === 'friend' ? friendNote(taste, mix.subtitle, ru) : mix.subtitle}</p>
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
              : mix.kind === 'friend'
                ? friendNote(taste, mix.subtitle, ru)
              : ru
                ? 'Не удалось подобрать треки. Попробуй обновить микс.'
                : 'No tracks found. Try refreshing.'}
          </div>
        )}
      </div>
    </div>
  )
}
