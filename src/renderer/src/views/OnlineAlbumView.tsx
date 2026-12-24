import { useEffect, useState } from 'react'
import { ListPlus, Loader2, Pause, Play, Shuffle } from 'lucide-react'
import type { OnlineAlbum } from '@shared/types'
import { SourceIcon } from '@renderer/components/SourceIcon'
import { TrackList } from '@renderer/components/TrackList'
import { Cover, IconButton } from '@renderer/components/ui'
import { extractPalette, rgbCss, type Rgb } from '@renderer/lib/colors'
import { fmtTotal, plural } from '@renderer/lib/format'
import { useT } from '@renderer/lib/i18n'
import { useLibrary } from '@renderer/store/library'
import { usePlayer } from '@renderer/store/player'
import { toast, useUI } from '@renderer/store/ui'

export function OnlineAlbumView({ albumId }: { albumId: string }): JSX.Element {
  const { t } = useT()
  const navigate = useUI((s) => s.navigate)
  const playing = usePlayer((s) => s.playing)
  const ctxName = usePlayer((s) => s.context?.name)

  const [album, setAlbum] = useState<OnlineAlbum | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [tint, setTint] = useState<Rgb | null>(null)

  useEffect(() => {
    let alive = true
    setLoading(true)
    setError(null)
    window.soundhub.catalog
      .getAlbum(albumId)
      .then((res) => {
        if (alive) setAlbum(res)
      })
      .catch((e: Error) => {
        if (alive) setError(e.message)
      })
      .finally(() => {
        if (alive) setLoading(false)
      })
    return () => {
      alive = false
    }
  }, [albumId])

  useEffect(() => {
    let alive = true
    if (album?.cover) extractPalette(album.cover).then((p) => alive && setTint(p[0])).catch(() => undefined)
    return () => {
      alive = false
    }
  }, [album?.cover])

  if (loading) {
    return (
      <div className="flex h-full items-center justify-center gap-3 text-sm text-muted">
        <Loader2 size={22} className="animate-spin text-accent" />
        {t('album.loading')}
      </div>
    )
  }

  if (error || !album) {
    return (
      <div className="flex h-full flex-col items-center justify-center text-center">
        <h2 className="text-2xl font-bold">{t('col.notFound')}</h2>
        <p className="mt-1 text-sm text-muted">{error ?? t('col.notFoundDesc')}</p>
      </div>
    )
  }

  const total = album.tracks.reduce((sum, tr) => sum + (tr.duration || 0), 0)
  const live = ctxName === album.name && playing
  const color = tint ? rgbCss(tint, 0.58) : 'rgb(var(--accent) / 0.25)'

  const savePlaylist = (): void => {
    useLibrary.getState().rememberTracks(album.tracks)
    const id = useLibrary.getState().createPlaylist(
      album.name,
      album.tracks.map((tr) => tr.id),
      { cover: album.cover }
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
          <Cover src={album.cover} seed={album.name} iconSize={64} className="h-52 w-52 shrink-0 rounded-2xl shadow-2xl shadow-black/50" />
          <div className="min-w-0 pb-1">
            <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-[0.14em] text-fg/80">
              <SourceIcon source="spotify" size={14} />
              {t('col.album')}
            </div>
            <h1 className="mt-2 line-clamp-2 break-words text-5xl font-black leading-tight tracking-tight">{album.name}</h1>
            <div className="mt-3 text-sm text-fg/80">
              <button
                onClick={() => navigate({ name: 'artist', artistName: album.artist })}
                className="font-semibold text-fg hover:underline"
              >
                {album.artist}
              </button>
              {album.year ? ` • ${album.year}` : ''} • {plural(album.tracks.length, 'track')}
              {total > 0 ? `, ${fmtTotal(total)}` : ''}
            </div>
          </div>
        </div>
      </div>

      <div className="flex items-center gap-4 px-6 py-4">
        <button
          onClick={() =>
            live ? usePlayer.getState().toggle() : usePlayer.getState().playQueue(album.tracks, 0, { name: album.name })
          }
          disabled={!album.tracks.length}
          className="accent-btn grid h-14 w-14 place-items-center rounded-full shadow-xl disabled:opacity-40"
        >
          {live ? <Pause size={24} fill="currentColor" /> : <Play size={24} fill="currentColor" className="ml-1" />}
        </button>
        <IconButton
          title={t('col.shufflePlay')}
          disabled={!album.tracks.length}
          className="h-10 w-10"
          onClick={() => {
            usePlayer.setState({ shuffle: true })
            usePlayer.getState().playQueue(album.tracks, Math.floor(Math.random() * album.tracks.length), { name: album.name })
          }}
        >
          <Shuffle size={22} />
        </IconButton>
        <button
          onClick={savePlaylist}
          className="flex h-9 items-center gap-2 rounded-full bg-surface2/60 px-4 text-xs font-semibold transition hover:bg-surface2"
        >
          <ListPlus size={16} /> {t('col.saveAsPlaylist')}
        </button>
      </div>

      <div className="px-4">
        <TrackList tracks={album.tracks} context={{ name: album.name }} showAlbum={false} showHeader />
      </div>
    </div>
  )
}
