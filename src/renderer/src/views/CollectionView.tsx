import { tx } from '@renderer/lib/i18n'
import { useEffect, useMemo, useState } from 'react'
import { ArrowDownCircle, Check, Folder, Heart, Layers, Link2, ListPlus, Loader2, Pause, Pencil, Pin, PinOff, Play, Shuffle, Trash2 } from 'lucide-react'
import type { Track } from '@shared/types'
import { playCollection } from '@renderer/components/CollectionCard'
import { useListTools } from '@renderer/components/ListTools'
import { SourceIcon } from '@renderer/components/SourceIcon'
import { TrackList } from '@renderer/components/TrackList'
import { Cover, IconButton } from '@renderer/components/ui'
import { useCollections } from '@renderer/hooks/useCollections'
import { autoCollection, isAutoId } from '@renderer/lib/autoPlaylists'
import { isSharedId, saveSharedCopy, sharedCollection, sharePlaylistLink } from '@renderer/lib/sharedPlaylist'
import { useSocial } from '@renderer/store/social'
import { extractPalette, rgbCss, type Rgb } from '@renderer/lib/colors'
import { cx, fmtTotal, plural } from '@renderer/lib/format'
import { useT } from '@renderer/lib/i18n'
import { useLibrary } from '@renderer/store/library'
import { useOffline } from '@renderer/store/offline'
import { usePlayer } from '@renderer/store/player'
import { toast, useUI } from '@renderer/store/ui'

const NONE: Track[] = []

/** "Move to folder": existing folders, a new one by name, or out of the folder */
function FolderButton({ id, folder }: { id: string; folder?: string }): JSX.Element {
  const folders = useLibrary((s) => [...new Set(s.playlists.map((p) => p.folder).filter((f): f is string => Boolean(f)))].sort().join('\n'))
  const [open, setOpen] = useState(false)
  const [name, setName] = useState('')
  const move = (to?: string): void => {
    useLibrary.getState().setPlaylistFolder(id, to)
    setOpen(false)
    setName('')
    toast(to?.trim() ? tx('Теперь в папке «{0}»', 'Moved to "{0}"', to.trim()) : tx('Убрано из папки', 'Taken out of the folder'))
  }
  const ROW = 'block w-full truncate rounded-lg px-3 py-2 text-left text-sm text-fg/90 transition hover:bg-surface2/80'
  return (
    <div className="relative">
      <IconButton title={tx('В папку…', 'Move to folder…')} active={Boolean(folder)} className="h-10 w-10" onClick={() => setOpen((v) => !v)}>
        <Folder size={20} />
      </IconButton>
      {open && (
        <>
          <div className="fixed inset-0 z-40" onClick={() => setOpen(false)} />
          <div className="absolute left-0 top-12 z-50 w-64 rounded-xl border border-fg/10 bg-surface p-1.5 shadow-2xl shadow-black/50">
            {folders.split('\n').filter((f) => f && f !== folder).map((f) => (
              <button key={f} onClick={() => move(f)} className={ROW}>
                {f}
              </button>
            ))}
            {folder && (
              <button onClick={() => move()} className={cx(ROW, 'text-muted')}>
                {tx('Убрать из папки «{0}»', 'Take out of "{0}"', folder)}
              </button>
            )}
            <form
              onSubmit={(e) => {
                e.preventDefault()
                if (name.trim()) move(name)
              }}
              className="mt-1 flex gap-1.5 border-t border-fg/10 px-1.5 pb-1 pt-2"
            >
              <input
                autoFocus
                value={name}
                onChange={(e) => setName(e.target.value.slice(0, 60))}
                placeholder={tx('Новая папка', 'New folder')}
                className="field h-8 min-w-0 flex-1 rounded-lg px-2 text-sm outline-none focus:ring-2 focus:ring-accent/50"
              />
              <button type="submit" disabled={!name.trim()} className="accent-btn grid h-8 w-8 shrink-0 place-items-center rounded-lg disabled:opacity-40">
                <Check size={15} />
              </button>
            </form>
          </div>
        </>
      )}
    </div>
  )
}

export function CollectionView({ id }: { id: string }): JSX.Element {
  const { t, lang } = useT()
  const ru = lang === 'ru'
  const { get } = useCollections()
  // an auto-playlist is counted once when the screen opens, so it does not reshuffle while it plays
  const auto = useMemo(() => (isAutoId(id) ? autoCollection(id) : undefined), [id])
  // a playlist opened by a link: read-only until the user saves a copy
  const shared = isSharedId(id) ? sharedCollection(id) : undefined
  const c = auto ?? shared ?? get(id)
  const signedIn = useSocial((s) => Boolean(s.status?.signedIn))
  /** The user's own playlist: can be renamed, deleted, put in a folder, edited */
  const own = c?.kind === 'playlist' && id !== 'liked' && !c.auto
  const isLikedCol = id === 'liked'
  const offlineEntries = useOffline((s) => s.entries)
  const offlineQueue = useOffline((s) => s.queue)
  const downloadTracks = useOffline((s) => s.downloadTracks)
  const removeTracks = useOffline((s) => s.removeTracks)
  const effectiveOffline = useOffline((s) => s.settings.offlineMode || !s.networkOnline)
  const pinned = useLibrary((s) => s.pinned.includes(id))
  const { togglePin, renamePlaylist, deletePlaylist } = useLibrary.getState()
  const isCtx = usePlayer((s) => s.context?.id === id)
  const playing = usePlayer((s) => s.playing)
  const navigate = useUI((s) => s.navigate)
  const [tint, setTint] = useState<Rgb | null>(null)
  const [editing, setEditing] = useState(false)
  const [name, setName] = useState('')
  const list = useListTools(id, c?.tracks ?? NONE, isLikedCol ? 'liked' : own ? 'playlist' : 'other')

  useEffect(() => {
    let alive = true
    setTint(null)
    if (c?.cover && !isLikedCol) extractPalette(c.cover).then((p) => alive && setTint(p[0])).catch(() => undefined)
    return () => {
      alive = false
    }
  }, [c?.cover, isLikedCol])

  // Auto-backfill missing covers for online tracks in this collection
  useEffect(() => {
    if (!c?.tracks?.length || effectiveOffline) return
    const missing = c.tracks.filter((tr) => tr.source !== 'local' && !tr.cover).slice(0, 24)
    if (!missing.length) return
    let alive = true
    const run = async (): Promise<void> => {
      const lib = useLibrary.getState()
      for (const tr of missing) {
        if (!alive) break
        try {
          const src = tr.source === 'youtube' ? 'youtube' : 'soundcloud'
          const q = `${tr.artist} ${tr.title}`.trim()
          if (!q) continue
          const res = await window.soundhub.search.online({ query: q, sources: [src, src === 'youtube' ? 'soundcloud' : 'youtube'], limit: 3 })
          const hit = res.tracks.find((x) => x.cover)
          if (hit?.cover && alive) {
            lib.updateRemoteTrack(tr.id, { cover: hit.cover, album: tr.album || hit.album })
          }
        } catch {
          /* ignore single track failure */
        }
        await new Promise((r) => setTimeout(r, 120))
      }
    }
    void run()
    return () => {
      alive = false
    }
  }, [c?.id, c?.tracks.length])

  if (!c) {
    return (
      <div className="flex h-full flex-col items-center justify-center text-center">
        <h2 className="text-2xl font-bold">{t('col.notFound')}</h2>
        <p className="mt-1 text-sm text-muted">{t('col.notFoundDesc')}</p>
      </div>
    )
  }

  const total = c.tracks.reduce((s, tr) => s + (tr.duration || 0), 0)
  const live = isCtx && playing
  const color = isLikedCol ? 'rgba(139, 92, 246, 0.45)' : tint ? rgbCss(tint, 0.6) : 'rgb(var(--accent) / 0.25)'
  const displayTitle = isLikedCol ? t('nav.liked') : c.name
  const kindLabel = shared ? tx('Плейлист по ссылке', 'Playlist by link') : c.auto ? tx('Автоплейлист', 'Auto-playlist') : c.kind === 'album' ? t('col.album') : c.kind === 'artist' ? t('col.artist') : t('col.playlist')
  const onlineTracks = c.tracks.filter((tr) => tr.source !== 'local')
  const canDownloadCol = (isLikedCol || c.kind === 'playlist') && onlineTracks.length > 0
  const downloadedInCol = onlineTracks.filter((tr) => Boolean(offlineEntries[tr.id])).length
  const activeInCol = onlineTracks.filter((tr) =>
    offlineQueue.some((j) => j.id === tr.id && (j.status === 'queued' || j.status === 'downloading'))
  ).length
  const allDownloaded = onlineTracks.length > 0 && downloadedInCol === onlineTracks.length

  const save = (): void => {
    renamePlaylist(c.id, name)
    setEditing(false)
  }

  return (
    <div className="pb-10">
      <div className="px-6 pb-6 pt-10 transition-colors duration-700" style={{ background: `linear-gradient(180deg, ${color} 0%, transparent 100%)` }}>
        <div className="flex items-end gap-6">
          {isLikedCol ? (
            <div className="grid h-52 w-52 shrink-0 place-items-center rounded-2xl bg-gradient-to-br from-indigo-500 via-purple-500 to-accent text-white shadow-2xl shadow-black/50">
              <Heart size={82} fill="currentColor" />
            </div>
          ) : (
            <Cover
              src={c.cover}
              seed={c.name}
              iconSize={64}
              className={cx('h-52 w-52 shrink-0 shadow-2xl shadow-black/50', c.kind === 'artist' ? 'rounded-full' : 'rounded-2xl')}
            />
          )}
          <div className="min-w-0 pb-1">
            <div className="flex items-center gap-2 text-xs font-bold text-fg/80">
              {isLikedCol ? (
                <Heart size={14} fill="currentColor" className="text-accent" />
              ) : c.source === 'mixed' ? (
                <Layers size={14} />
              ) : (
                <SourceIcon source={c.source} size={14} />
              )}
              {kindLabel}
            </div>
            {editing ? (
              <form
                onSubmit={(e) => {
                  e.preventDefault()
                  save()
                }}
                className="mt-2 flex items-center gap-2"
              >
                <input
                  autoFocus
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  onBlur={save}
                  className="w-[min(560px,60vw)] rounded-xl bg-black/30 px-3 py-1 text-4xl font-black outline-none ring-2 ring-accent/70"
                />
                <button type="submit" className="accent-btn grid h-10 w-10 place-items-center rounded-full">
                  <Check size={18} />
                </button>
              </form>
            ) : (
              <h1 className="mt-2 line-clamp-2 break-words text-5xl font-black leading-tight tracking-tight">{displayTitle}</h1>
            )}
            <div className="mt-3 text-sm text-fg/80">
              {plural(c.tracks.length, 'track')}
              {total > 0 && `, ${fmtTotal(total)}`}
            </div>
          </div>
        </div>
      </div>

      <div className="flex items-center gap-5 px-6 py-4">
        <button
          onClick={() => (isCtx ? usePlayer.getState().toggle() : playCollection({ ...c, tracks: list.shown, name: displayTitle }))}
          disabled={!c.tracks.length}
          className="accent-btn grid h-14 w-14 place-items-center rounded-full shadow-xl shadow-black/30 disabled:opacity-40"
          aria-label={live ? t('player.pause') : t('player.play')}
        >
          {live ? <Pause size={24} fill="currentColor" /> : <Play size={24} fill="currentColor" className="ml-1" />}
        </button>
        <IconButton
          title={t('col.shufflePlay')}
          disabled={!c.tracks.length}
          className="h-10 w-10"
          onClick={() => {
            usePlayer.setState({ shuffle: true })
            playCollection({ ...c, tracks: list.shown, name: displayTitle }, Math.floor(Math.random() * list.shown.length))
          }}
        >
          <Shuffle size={22} />
        </IconButton>
        {canDownloadCol && (
          <button
            onClick={() => {
              if (allDownloaded) {
                void removeTracks(onlineTracks.map((tr) => tr.id))
                toast(tx('Удалено из скачанного', 'Removed from downloads'), 'info')
              } else {
                void downloadTracks(onlineTracks.filter((tr) => !offlineEntries[tr.id]))
              }
            }}
            title={
              allDownloaded
                ? tx('Удалить скачанные треки из этого списка', 'Remove downloaded tracks from this list')
                : tx('Скачать для офлайн-режима', 'Download for offline listening')
            }
            className={cx(
              'flex h-10 items-center gap-2 rounded-full px-4 text-xs font-bold transition',
              allDownloaded
                ? 'bg-accent/20 text-accent ring-1 ring-accent/40 hover:bg-accent/30'
                : activeInCol > 0
                  ? 'bg-surface2/70 text-accent'
                  : 'bg-surface2/60 text-fg/90 hover:bg-surface2'
            )}
          >
            {activeInCol > 0 ? (
              <Loader2 size={16} className="animate-spin" />
            ) : (
              <ArrowDownCircle size={16} fill={allDownloaded ? 'currentColor' : 'none'} className={allDownloaded ? 'text-accent' : ''} />
            )}
            <span>
              {activeInCol > 0
                ? `${downloadedInCol}/${onlineTracks.length}`
                : allDownloaded
                  ? tx('Скачано', 'Downloaded')
                  : downloadedInCol > 0
                    ? `${tx('Скачать', 'Download')} (${downloadedInCol}/${onlineTracks.length})`
                    : tx('Скачать', 'Download')}
            </span>
          </button>
        )}
        {!isLikedCol && !c.auto && (
          <IconButton
            title={pinned ? t('col.unpin') : t('col.pin')}
            active={pinned}
            className="h-10 w-10"
            onClick={() => {
              togglePin(c.id)
              toast(pinned ? t('toast.unpinned') : t('toast.pinned'))
            }}
          >
            {pinned ? <PinOff size={21} /> : <Pin size={21} />}
          </IconButton>
        )}
        {shared && c.tracks.length > 0 && (
          <button
            onClick={() => {
              const copy = saveSharedCopy(c)
              toast(tx('Плейлист сохранён в медиатеку', 'Playlist saved to your library'), 'success')
              navigate({ name: 'collection', id: copy })
            }}
            className="accent-btn flex h-10 items-center gap-2 rounded-full px-4 text-xs font-bold"
          >
            <ListPlus size={16} /> {tx('Сохранить себе', 'Save to my library')}
          </button>
        )}
        {own && signedIn && (
          <IconButton title={tx('Поделиться ссылкой', 'Share a link')} className="h-10 w-10" onClick={() => void sharePlaylistLink(c.id)}>
            <Link2 size={20} />
          </IconButton>
        )}
        {own && (
          <>
            <FolderButton id={c.id} folder={c.folder} />
            <IconButton
              title={t('col.rename')}
              className="h-10 w-10"
              onClick={() => {
                setName(c.name)
                setEditing(true)
              }}
            >
              <Pencil size={20} />
            </IconButton>
            <IconButton
              title={t('col.delete')}
              className="h-10 w-10 hover:!text-red-400"
              onClick={() => {
                deletePlaylist(c.id) // can be undone from the message
                navigate({ name: 'library', tab: 'playlists' })
              }}
            >
              <Trash2 size={20} />
            </IconButton>
          </>
        )}
      </div>

      {c.tracks.length > 0 && list.tools}

      <div className="px-4">
        {c.tracks.length ? (
          <TrackList
            tracks={list.shown}
            rows={list.rows}
            selection={list.selection}
            sortable={list.plain}
            context={{ id: c.id, name: displayTitle }}
            playlistId={own ? c.id : undefined}
            showAlbum={c.kind !== 'album'}
            showHeader
          />
        ) : (
          <div className="px-3 py-10 text-sm text-muted">
            {isLikedCol ? t('col.emptyLiked') : c.auto ? tx('Пока пусто: послушай музыку, и список соберётся сам', 'Nothing yet: listen to some music and the list fills itself') : t('col.emptyPlaylist')}
          </div>
        )}
      </div>
    </div>
  )
}
