import { tx } from '@renderer/lib/i18n'
import { useEffect, useState } from 'react'
import { ListPlus, Loader2, Pause, Play, RefreshCw, Shuffle } from 'lucide-react'
import type { RemotePlaylistImport } from '@shared/types'
import { SourceIcon } from '@renderer/components/SourceIcon'
import { TrackList } from '@renderer/components/TrackList'
import { Cover, IconButton } from '@renderer/components/ui'
import { extractPalette, rgbCss, type Rgb } from '@renderer/lib/colors'
import { fmtTotal, plural } from '@renderer/lib/format'
import { useT } from '@renderer/lib/i18n'
import { useLibrary } from '@renderer/store/library'
import { usePlayer } from '@renderer/store/player'
import { toast, useUI } from '@renderer/store/ui'

const remotePlaylistCache = new Map<string, { at: number; data: RemotePlaylistImport }>()
const CACHE_TTL = 10 * 60 * 1000

export async function fetchRemotePlaylistCached(
  source: 'youtube' | 'soundcloud',
  playlistId: string,
  force = false
): Promise<RemotePlaylistImport> {
  const key = `${source}:${playlistId}`
  const hit = remotePlaylistCache.get(key)
  if (!force && hit && Date.now() - hit.at < CACHE_TTL) return hit.data
  const data =
    source === 'youtube'
      ? await window.soundhub.youtube.importPlaylist(playlistId)
      : await window.soundhub.soundcloud.importPlaylist(playlistId)
  remotePlaylistCache.set(key, { at: Date.now(), data })
  return data
}

export function RemotePlaylistView({
  source,
  playlistId,
  title,
  cover
}: {
  source: 'youtube' | 'soundcloud'
  playlistId: string
  title?: string
  cover?: string
}): JSX.Element {
  const { t, lang } = useT()
  const ru = lang === 'ru'
  const navigate = useUI((s) => s.navigate)
  const playing = usePlayer((s) => s.playing)
  const ctxId = usePlayer((s) => s.context?.id)
  const ctxKey = `remote:${source}:${playlistId}`

  const [data, setData] = useState<RemotePlaylistImport | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [tint, setTint] = useState<Rgb | null>(null)

  const load = (force = false): void => {
    setLoading(true)
    setError(null)
    fetchRemotePlaylistCached(source, playlistId, force)
      .then((res) => {
        setData(res)
      })
      .catch((e: Error) => {
        setError(e.message)
      })
      .finally(() => setLoading(false))
  }

  useEffect(() => {
    load(false)
  }, [source, playlistId])

  const heroCover = data?.cover ?? cover
  useEffect(() => {
    let alive = true
    setTint(null)
    if (heroCover) extractPalette(heroCover).then((p) => alive && setTint(p[0])).catch(() => undefined)
    return () => {
      alive = false
    }
  }, [heroCover])

  const displayName = data?.name ?? title ?? (source === 'youtube' ? 'YouTube Music' : 'SoundCloud')
  const tracks = data?.tracks ?? []
  const total = tracks.reduce((sum, tr) => sum + (tr.duration || 0), 0)
  const live = ctxId === ctxKey && playing
  const color = tint
    ? rgbCss(tint, 0.58)
    : source === 'youtube'
      ? 'rgba(255, 0, 51, 0.35)'
      : 'rgba(255, 85, 0, 0.35)'

  const saveCopy = (): void => {
    if (!tracks.length) return
    useLibrary.getState().rememberTracks(tracks)
    const id = useLibrary.getState().createPlaylist(
      displayName,
      tracks.map((tr) => tr.id),
      { cover: heroCover, sourceUrl: data?.sourceUrl }
    )
    toast(t('toast.savedPlaylist'), 'success')
    navigate({ name: 'collection', id })
  }

  return (
    <div className="pb-10">
      <div
        className="px-6 pb-6 pt-10 transition-colors duration-700"
        style={{ background: `linear-gradient(180deg, ${color} 0%, transparent 100%)` }}
      >
        <div className="flex items-end gap-6">
          <Cover
            src={heroCover}
            seed={displayName}
            iconSize={64}
            className="h-52 w-52 shrink-0 rounded-2xl shadow-2xl shadow-black/50"
          />
          <div className="min-w-0 pb-1">
            <div className="flex items-center gap-2 text-xs font-bold text-fg/80">
              <SourceIcon source={source} size={14} />
              {source === 'youtube' ? 'YouTube Music' : 'SoundCloud'} • {t('col.playlist')}
            </div>
            <h1 className="mt-2 line-clamp-2 break-words text-5xl font-black leading-tight tracking-tight text-fg">
              {displayName}
            </h1>
            {!loading && (
              <div className="mt-3 text-sm text-fg/80">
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
              : usePlayer.getState().playQueue(tracks, 0, { id: ctxKey, name: displayName })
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
              name: displayName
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
          <RefreshCw size={14} className={loading ? 'animate-spin' : ''} /> {tx('Обновить', 'Refresh')}
        </button>
        <button
          onClick={saveCopy}
          disabled={!tracks.length}
          className="flex h-9 items-center gap-2 rounded-full bg-surface2/60 px-4 text-xs font-semibold transition hover:bg-surface2 disabled:opacity-40"
        >
          <ListPlus size={15} /> {tx('Сохранить копию', 'Save local copy')}
        </button>
      </div>

      <div className="px-4">
        {loading ? (
          <div className="flex items-center gap-3 px-3 py-12 text-sm text-muted">
            <Loader2 size={20} className="animate-spin text-accent" />
            {tx('Загружаем треки плейлиста…', 'Loading playlist tracks…')}
          </div>
        ) : error ? (
          <div className="mx-2 rounded-2xl border border-amber-400/25 bg-amber-400/10 p-4 text-sm text-amber-200">
            {error}
          </div>
        ) : tracks.length > 0 ? (
          <TrackList tracks={tracks} context={{ id: ctxKey, name: displayName }} showAlbum={source === 'youtube'} showHeader />
        ) : (
          <div className="px-3 py-10 text-sm text-muted">
            {tx('В этом плейлисте нет доступных треков.', 'No playable tracks in this playlist.')}
          </div>
        )}
      </div>
    </div>
  )
}
