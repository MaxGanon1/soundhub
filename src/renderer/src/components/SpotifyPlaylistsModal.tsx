import { useEffect, useState } from 'react'
import { Download, Heart, Loader2, Lock, RefreshCw, X } from 'lucide-react'
import type { SpotifyUserPlaylist } from '@shared/types'
import { Cover } from './ui'
import { SourceIcon } from './SourceIcon'
import { useT } from '@renderer/lib/i18n'
import { useSpotify } from '@renderer/store/spotify'

export function SpotifyPlaylistsModal(): JSX.Element | null {
  const { lang } = useT()
  const ru = lang === 'ru'
  const open = useSpotify((s) => s.playlistsModalOpen)
  const setOpen = useSpotify((s) => s.setPlaylistsModalOpen)
  const oauth = useSpotify((s) => s.oauth)
  const importMyPlaylist = useSpotify((s) => s.importMyPlaylist)
  const importMyLiked = useSpotify((s) => s.importMyLiked)

  const [playlists, setPlaylists] = useState<SpotifyUserPlaylist[]>([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [busyId, setBusyId] = useState<string | null>(null)

  const loadPlaylists = async (): Promise<void> => {
    setLoading(true)
    setError(null)
    try {
      setPlaylists(await window.soundhub.spotify.listMyPlaylists())
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    if (!open) return
    void loadPlaylists()
    const onKey = (e: KeyboardEvent): void => {
      if (e.key === 'Escape' && !busyId) setOpen(false)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open, busyId, setOpen])

  if (!open) return null

  return (
    <div
      className="fixed inset-0 z-50 flex animate-fade-in items-center justify-center bg-black/60 p-4 backdrop-blur-sm"
      onClick={() => !busyId && setOpen(false)}
    >
      <div
        className="panel-strong flex max-h-[82vh] w-full max-w-2xl flex-col rounded-3xl p-6 shadow-2xl shadow-black/70"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-4">
          <div className="flex items-center gap-3">
            <SourceIcon source="spotify" size={34} />
            <div>
              <h2 className="text-xl font-bold">{ru ? 'Мои плейлисты Spotify' : 'My Spotify Playlists'}</h2>
              <p className="text-xs text-muted">
                {oauth.userName ? `${oauth.userName} • ` : ''}
                {ru ? 'Только импорт списков (аудио играет через YouTube / SoundCloud)' : 'Playlist import only (audio plays via YouTube / SoundCloud)'}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-1">
            <button
              onClick={() => void loadPlaylists()}
              disabled={loading || Boolean(busyId)}
              className="grid h-8 w-8 place-items-center rounded-full text-muted transition hover:bg-surface2/60 hover:text-fg disabled:opacity-40"
              aria-label="Refresh"
            >
              <RefreshCw size={15} className={loading ? 'animate-spin' : ''} />
            </button>
            <button
              onClick={() => setOpen(false)}
              disabled={Boolean(busyId)}
              className="grid h-8 w-8 place-items-center rounded-full text-muted transition hover:bg-surface2/60 hover:text-fg disabled:opacity-40"
              aria-label="Close"
            >
              <X size={18} />
            </button>
          </div>
        </div>

        {/* Liked Songs quick import */}
        <button
          disabled={Boolean(busyId)}
          onClick={async () => {
            setBusyId('liked')
            await importMyLiked()
            setBusyId(null)
          }}
          className="mt-4 flex w-full items-center gap-3.5 rounded-2xl border border-accent/25 bg-accent/10 p-3 text-left transition hover:bg-accent/20 disabled:opacity-50"
        >
          <div className="grid h-12 w-12 shrink-0 place-items-center rounded-xl bg-gradient-to-br from-indigo-500 via-purple-500 to-accent text-white">
            <Heart size={20} fill="currentColor" />
          </div>
          <div className="min-w-0 flex-1">
            <div className="font-bold">{ru ? 'Любимые треки Spotify' : 'Spotify Liked Songs'}</div>
            <div className="text-xs text-fg/70">
              {ru ? 'Импортировать до 300 последних треков в «Любимые» SoundHub' : 'Import up to 300 recent liked tracks into SoundHub'}
            </div>
          </div>
          <span className="flex h-9 items-center gap-1.5 rounded-full bg-black/25 px-4 text-xs font-bold">
            {busyId === 'liked' ? <Loader2 size={14} className="animate-spin" /> : <Download size={14} />}
            {ru ? 'Импорт' : 'Import'}
          </span>
        </button>

        <div className="mt-4 flex-1 overflow-y-auto pr-1">
          {loading ? (
            <div className="flex flex-col items-center justify-center py-12 text-sm text-muted">
              <Loader2 size={24} className="mb-2 animate-spin text-accent" />
              {ru ? 'Загрузка плейлистов…' : 'Loading playlists…'}
            </div>
          ) : error ? (
            <div className="rounded-2xl border border-red-400/25 bg-red-400/10 p-4 text-sm text-red-200">{error}</div>
          ) : playlists.length === 0 ? (
            <div className="py-12 text-center text-sm text-muted">
              {ru ? 'Плейлисты не найдены.' : 'No playlists found.'}
            </div>
          ) : (
            <div className="space-y-1.5">
              {playlists.map((p) => (
                <div
                  key={p.id}
                  className="flex items-center gap-3 rounded-xl bg-surface2/35 p-2.5 transition hover:bg-surface2/60"
                >
                  <Cover src={p.cover} seed={p.name} iconSize={16} className="h-12 w-12 shrink-0 rounded-lg" />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5 truncate text-sm font-semibold">
                      <span className="truncate">{p.name}</span>
                      {p.isPublic === false && <Lock size={12} className="shrink-0 text-muted" />}
                    </div>
                    <div className="truncate text-xs text-muted">
                      {p.trackCount} {ru ? 'треков' : 'tracks'}
                      {p.owner ? ` • ${p.owner}` : ''}
                    </div>
                  </div>
                  <button
                    disabled={Boolean(busyId)}
                    onClick={async () => {
                      setBusyId(p.id)
                      await importMyPlaylist(p.id)
                      setBusyId(null)
                    }}
                    className="accent-btn flex h-8 shrink-0 items-center gap-1.5 rounded-full px-4 text-xs font-bold disabled:opacity-50"
                  >
                    {busyId === p.id ? <Loader2 size={13} className="animate-spin" /> : <Download size={13} />}
                    {ru ? 'Импорт' : 'Import'}
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
