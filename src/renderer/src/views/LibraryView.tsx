import { useMemo, useState } from 'react'
import { FolderPlus, Link2, Play, Plus, RefreshCw, Search } from 'lucide-react'
import type { Track } from '@shared/types'
import { CollectionCard } from '@renderer/components/CollectionCard'
import { SourceIcon } from '@renderer/components/SourceIcon'
import { SourcePills } from '@renderer/components/SourcePills'
import { TrackList } from '@renderer/components/TrackList'
import { Cover } from '@renderer/components/ui'
import { useCollections } from '@renderer/hooks/useCollections'
import { matchesFilter, type Collection } from '@renderer/lib/collections'
import { cx } from '@renderer/lib/format'
import { useT } from '@renderer/lib/i18n'
import { SOURCES } from '@renderer/lib/sources'
import { useImporter } from '@renderer/store/importer'
import { useLibrary } from '@renderer/store/library'
import { usePlayer } from '@renderer/store/player'
import { useSpotify } from '@renderer/store/spotify'
import { useUI, type LibraryTab } from '@renderer/store/ui'
import { fetchRemotePlaylistCached } from './RemotePlaylistView'
import { ScanStatus } from './shared'

type SortKey = 'added' | 'title' | 'artist' | 'album' | 'duration'

function Grid({ items }: { items: Collection[] }): JSX.Element {
  return (
    <div className="-mx-3 grid gap-1 [grid-template-columns:repeat(auto-fill,minmax(176px,1fr))]">
      {items.map((c) => (
        <CollectionCard key={c.id} c={c} fluid />
      ))}
    </div>
  )
}

export function LibraryView({ tab = 'playlists' }: { tab?: LibraryTab }): JSX.Element {
  const { t, lang } = useT()
  const ru = lang === 'ru'
  const navigate = useUI((s) => s.navigate)
  const filter = useUI((s) => s.filter)
  const tracks = useLibrary((s) => s.tracks)
  const remoteTracks = useLibrary((s) => s.remoteTracks)
  const addFolder = useLibrary((s) => s.addFolder)
  const createPlaylist = useLibrary((s) => s.createPlaylist)
  const openImport = useSpotify((s) => s.setImportModalOpen)
  const openLibraryImport = useImporter((s) => s.openModal)
  const syncedPlaylists = useImporter((s) => s.syncedPlaylists)
  const syncing = useImporter((s) => s.syncing)
  const syncPlaylists = useImporter((s) => s.syncPlaylists)
  const spSignedIn = useSpotify((s) => s.oauth.signedIn)
  const openMyPlaylists = useSpotify((s) => s.setPlaylistsModalOpen)
  const { albums, artists, playlists } = useCollections()
  const [q, setQ] = useState('')
  const [sort, setSort] = useState<SortKey>('added')

  const TABS: { id: LibraryTab; label: string }[] = [
    { id: 'playlists', label: t('lib.playlists') },
    { id: 'albums', label: t('lib.albums') },
    { id: 'artists', label: t('lib.artists') },
    { id: 'tracks', label: t('lib.tracks') }
  ]

  const allTracks = useMemo<Track[]>(() => {
    const map = new Map<string, Track>()
    for (const tr of tracks) map.set(tr.id, tr)
    for (const tr of Object.values(remoteTracks)) {
      if (!map.has(tr.id)) map.set(tr.id, tr)
    }
    return [...map.values()]
  }, [tracks, remoteTracks])

  const shownTracks = useMemo(() => {
    const needle = q.trim().toLowerCase()
    const list = allTracks.filter(
      (tr) =>
        (filter === 'all' || tr.source === filter) &&
        (!needle || `${tr.title} ${tr.artist} ${tr.album ?? ''}`.toLowerCase().includes(needle))
    )
    const cmp: Record<SortKey, (a: (typeof list)[0], b: (typeof list)[0]) => number> = {
      added: (a, b) => b.addedAt - a.addedAt,
      title: (a, b) => a.title.localeCompare(b.title),
      artist: (a, b) => a.artist.localeCompare(b.artist) || a.title.localeCompare(b.title),
      album: (a, b) => (a.album ?? '').localeCompare(b.album ?? '') || (a.trackNo ?? 0) - (b.trackNo ?? 0),
      duration: (a, b) => b.duration - a.duration
    }
    return list.sort(cmp[sort])
  }, [allTracks, filter, q, sort])

  return (
    <div className="px-6 pb-10 pt-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h1 className="text-3xl font-black tracking-tight">{t('lib.title')}</h1>
        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={() => openLibraryImport('youtube')}
            className="flex h-9 items-center gap-2 rounded-full bg-[#FF0033]/15 px-3.5 text-sm font-semibold text-fg ring-1 ring-[#FF0033]/35 transition hover:bg-[#FF0033]/25"
          >
            <SourceIcon source="youtube" size={15} /> YouTube Music
          </button>
          <button
            onClick={() => openLibraryImport('soundcloud')}
            className="flex h-9 items-center gap-2 rounded-full bg-[#FF5500]/15 px-3.5 text-sm font-semibold text-fg ring-1 ring-[#FF5500]/35 transition hover:bg-[#FF5500]/25"
          >
            <SourceIcon source="soundcloud" size={15} /> SoundCloud
          </button>
          {spSignedIn && (
            <button
              onClick={() => openMyPlaylists(true)}
              className="flex h-9 items-center gap-2 rounded-full bg-[#1DB954]/20 px-4 text-sm font-semibold text-[#1DB954] ring-1 ring-[#1DB954]/40 transition hover:bg-[#1DB954]/30"
            >
              My Spotify Playlists
            </button>
          )}
          <button
            onClick={() => openImport(true)}
            className="flex h-9 items-center gap-2 rounded-full bg-[#1DB954]/15 px-4 text-sm font-semibold text-[#1DB954] ring-1 ring-[#1DB954]/30 transition hover:bg-[#1DB954]/25"
          >
            <Link2 size={15} /> {t('lib.importSpotify')}
          </button>
          <button
            onClick={() => navigate({ name: 'collection', id: createPlaylist() })}
            className="flex h-9 items-center gap-2 rounded-full bg-surface2/60 px-4 text-sm font-semibold transition hover:bg-surface2"
          >
            <Plus size={16} /> {t('lib.newPlaylist')}
          </button>
          <button onClick={addFolder} className="accent-btn flex h-9 items-center gap-2 rounded-full px-4 text-sm font-bold">
            <FolderPlus size={16} /> {t('lib.addFolder')}
          </button>
        </div>
      </div>
      <ScanStatus />

      <SourcePills className="mt-5" />

      <div className="mt-5 flex gap-1 border-b border-fg/10">
        {TABS.map((tb) => (
          <button
            key={tb.id}
            onClick={() => navigate({ name: 'library', tab: tb.id })}
            className={cx(
              'relative px-4 pb-3 pt-1 text-sm font-semibold transition',
              tab === tb.id ? 'text-fg' : 'text-muted hover:text-fg'
            )}
          >
            {tb.label}
            {tab === tb.id && <span className="slider-fill absolute inset-x-3 -bottom-px h-0.5 rounded-full bg-accent" />}
          </button>
        ))}
      </div>

      <div className="mt-5">
        {tab === 'playlists' ? (
          <div className="space-y-8">
            {/* Auto-synced YouTube Music & SoundCloud Playlists */}
            <div>
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-lg font-bold text-fg">
                  {ru ? 'Из YouTube Music и SoundCloud' : 'From YouTube Music & SoundCloud'}
                </h2>
                <button
                  onClick={() => void syncPlaylists(false)}
                  disabled={syncing}
                  className="flex h-8 items-center gap-1.5 rounded-full bg-surface2/60 px-3.5 text-xs font-semibold text-fg/85 transition hover:bg-surface2 disabled:opacity-50"
                >
                  <RefreshCw size={13} className={syncing ? 'animate-spin' : ''} />
                  {ru ? 'Синхронизировать' : 'Sync'}
                </button>
              </div>
              {syncedPlaylists.filter((p) => filter === 'all' || p.source === filter).length > 0 ? (
                <div className="-mx-3 grid gap-1 [grid-template-columns:repeat(auto-fill,minmax(176px,1fr))]">
                  {syncedPlaylists
                    .filter((p) => filter === 'all' || p.source === filter)
                    .map((p) => (
                      <button
                        key={`${p.source}:${p.id}`}
                        onClick={() =>
                          navigate({
                            name: 'remote-playlist',
                            source: p.source,
                            playlistId: p.id,
                            title: p.name,
                            cover: p.cover
                          })
                        }
                        className="group relative rounded-xl p-3 text-left transition hover:bg-surface2/50"
                      >
                        <div className="relative aspect-square overflow-hidden rounded-xl shadow-lg shadow-black/40">
                          <Cover
                            src={p.cover}
                            seed={p.name}
                            iconSize={36}
                            className="h-full w-full transition duration-500 group-hover:scale-105"
                          />
                          <span className="absolute left-2 top-2 rounded-full bg-black/55 p-1 backdrop-blur">
                            <SourceIcon source={p.source} size={15} />
                          </span>
                          <span
                            onClick={(e) => {
                              e.stopPropagation()
                              void fetchRemotePlaylistCached(p.source, p.id).then((res) => {
                                if (res.tracks.length) {
                                  usePlayer.getState().playQueue(res.tracks, 0, {
                                    id: `remote:${p.source}:${p.id}`,
                                    name: res.name
                                  })
                                }
                              })
                            }}
                            className="accent-btn absolute bottom-2.5 right-2.5 grid h-11 w-11 translate-y-2 place-items-center rounded-full opacity-0 shadow-xl transition group-hover:translate-y-0 group-hover:opacity-100"
                          >
                            <Play size={18} fill="currentColor" className="ml-0.5" />
                          </span>
                        </div>
                        <div className="mt-2.5 truncate text-sm font-semibold text-fg">{p.name}</div>
                        <div className="mt-0.5 truncate text-xs text-muted">
                          {p.subtitle || (p.trackCount ? `${p.trackCount} ${ru ? 'треков' : 'tracks'}` : SOURCES[p.source].label)}
                        </div>
                      </button>
                    ))}
                </div>
              ) : (
                <div className="rounded-2xl border border-fg/10 bg-surface2/25 p-4 text-xs text-muted">
                  {ru
                    ? 'Подключи аккаунт YouTube Music или SoundCloud (или укажи ник SoundCloud) — все твои плейлисты появятся здесь автоматически.'
                    : 'Connect YouTube Music or SoundCloud (or save a SoundCloud username) to see all your playlists here automatically.'}
                </div>
              )}
            </div>

            {/* Local / Saved SoundHub Playlists */}
            <div>
              <h2 className="mb-2 text-lg font-bold text-fg">
                {ru ? 'Локальные плейлисты SoundHub' : 'SoundHub Playlists'}
              </h2>
              <div className="-mx-3 grid gap-1 [grid-template-columns:repeat(auto-fill,minmax(176px,1fr))]">
                <button
                  onClick={() => navigate({ name: 'collection', id: createPlaylist() })}
                  className="group m-3 flex aspect-square flex-col items-center justify-center gap-3 rounded-xl border-2 border-dashed border-fg/15 text-muted transition hover:border-accent/60 hover:text-accent"
                >
                  <Plus size={36} />
                  <span className="text-sm font-semibold">{t('lib.createPlaylist')}</span>
                </button>
                {playlists
                  .filter((p) => filter === 'all' || p.tracks.length === 0 || matchesFilter(p, filter))
                  .map((c) => (
                    <CollectionCard key={c.id} c={c} fluid />
                  ))}
              </div>
            </div>
          </div>
        ) : tab === 'albums' ? (
          albums.filter((a) => matchesFilter(a, filter)).length ? (
            <Grid items={albums.filter((a) => matchesFilter(a, filter))} />
          ) : (
            <Empty />
          )
        ) : tab === 'artists' ? (
          artists.filter((a) => matchesFilter(a, filter)).length ? (
            <Grid items={artists.filter((a) => matchesFilter(a, filter))} />
          ) : (
            <Empty />
          )
        ) : (
          <>
            <div className="mb-4 flex items-center gap-3">
              <div className="relative">
                <Search size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted" />
                <input
                  value={q}
                  onChange={(e) => setQ(e.target.value)}
                  placeholder={t('lib.filterPlaceholder')}
                  className="field h-9 w-64 rounded-full pl-9 pr-3 text-sm outline-none placeholder:text-muted focus:ring-2 focus:ring-accent/50"
                />
              </div>
              <select
                value={sort}
                onChange={(e) => setSort(e.target.value as SortKey)}
                className="field h-9 rounded-full px-3 text-sm outline-none"
              >
                <option value="added">{t('lib.sort.added')}</option>
                <option value="title">{t('lib.sort.title')}</option>
                <option value="artist">{t('lib.sort.artist')}</option>
                <option value="album">{t('lib.sort.album')}</option>
                <option value="duration">{t('lib.sort.duration')}</option>
              </select>
              <span className="text-sm text-muted">{shownTracks.length}</span>
            </div>
            {shownTracks.length ? <TrackList tracks={shownTracks} context={{ name: t('lib.title') }} showHeader /> : <Empty />}
          </>
        )}
      </div>
    </div>
  )
}

function Empty(): JSX.Element {
  const { t } = useT()
  const filter = useUI((s) => s.filter)
  const navigate = useUI((s) => s.navigate)
  const addFolder = useLibrary((s) => s.addFolder)
  const openImport = useSpotify((s) => s.setImportModalOpen)
  const spSignedIn = useSpotify((s) => s.oauth.signedIn)
  const openMyPlaylists = useSpotify((s) => s.setPlaylistsModalOpen)

  if (filter === 'spotify') {
    return (
      <div className="flex flex-col items-center py-16 text-center">
        <p className="text-sm text-muted">{t('lib.emptySp')}</p>
        <button
          onClick={() => openImport(true)}
          className="accent-btn mt-4 flex h-10 items-center gap-2 rounded-full px-5 text-sm font-bold"
        >
          <Link2 size={16} /> {t('home.importSpBtn')}
        </button>
      </div>
    )
  }
  if (filter === 'soundcloud') {
    return (
      <div className="flex flex-col items-center py-16 text-center">
        <p className="text-sm text-muted">{t('lib.emptySc')}</p>
        <button
          onClick={() => navigate({ name: 'search' })}
          className="accent-btn mt-4 flex h-10 items-center gap-2 rounded-full px-5 text-sm font-bold"
        >
          <Search size={16} /> {t('home.searchSc')}
        </button>
      </div>
    )
  }
  return (
    <div className="flex flex-col items-center py-16 text-center">
      <p className="text-sm text-muted">{t('lib.empty')}</p>
      <button onClick={addFolder} className="accent-btn mt-4 flex h-10 items-center gap-2 rounded-full px-5 text-sm font-bold">
        <FolderPlus size={16} /> {t('welcome.addFolder')}
      </button>
    </div>
  )
}
