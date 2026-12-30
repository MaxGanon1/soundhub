import { tx } from '@renderer/lib/i18n'
import { useMemo, useState, type ReactNode } from 'react'
import { ArrowDownCircle, ChevronDown, ChevronRight, Clock, Folder, FolderPlus, Heart, Link2, Play, Plus, RefreshCw, Search } from 'lucide-react'
import type { SourceId, Track } from '@shared/types'
import { CollectionCard } from '@renderer/components/CollectionCard'
import { SourceIcon } from '@renderer/components/SourceIcon'
import { SourcePills } from '@renderer/components/SourcePills'
import { TrackList } from '@renderer/components/TrackList'
import { Cover } from '@renderer/components/ui'
import { useCollections } from '@renderer/hooks/useCollections'
import { AUTO_IDS, autoCollection } from '@renderer/lib/autoPlaylists'
import { matchesFilter, type Collection } from '@renderer/lib/collections'
import { cx, plural } from '@renderer/lib/format'
import { useT } from '@renderer/lib/i18n'
import { SOURCES } from '@renderer/lib/sources'
import { useImporter } from '@renderer/store/importer'
import { useLibrary } from '@renderer/store/library'
import { useOffline } from '@renderer/store/offline'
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

/** Playlists that carry the same folder label, under a header that folds */
function FolderGroup({ name, items }: { name: string; items: Collection[] }): JSX.Element {
  const [open, setOpen] = useState(true)
  return (
    <section>
      <button onClick={() => setOpen((v) => !v)} aria-expanded={open} className="flex items-center gap-2 py-1 text-lg font-bold text-fg">
        {open ? <ChevronDown size={18} /> : <ChevronRight size={18} />}
        <span className="flex">
          {items.slice(0, 3).map((c, i) => (
            <Cover key={c.id} src={c.cover} seed={c.name} iconSize={12} className={cx('h-8 w-8 rounded-lg ring-2 ring-canvas', i > 0 && '-ml-3')} />
          ))}
        </span>
        {name}
        <span className="text-sm font-semibold text-muted">{items.length}</span>
      </button>
      {open && <div className="mt-2"><Grid items={items} /></div>}
    </section>
  )
}

/** Top row: liked songs as a big card, plus the two lists that used to live in the menu. */
function LibraryHero(): JSX.Element {
  const { t } = useT()
  const navigate = useUI((s) => s.navigate)
  const likedCount = useLibrary((s) => s.likedIds.length)
  const recentCount = useLibrary((s) => s.recentTracks.length)
  const downloaded = useOffline((s) => s.entryList.length)
  const { get } = useCollections()
  const LINK = 'card flex h-[132px] min-w-[170px] flex-1 flex-col justify-between p-4 text-left transition hover:bg-fg/[0.09]'
  const ICON = 'grid h-11 w-11 place-items-center rounded-[14px] bg-accent/20 text-accent'
  return (
    <div className="flex flex-wrap items-stretch gap-3">
      <div
        role="button"
        tabIndex={0}
        onClick={() => navigate({ name: 'collection', id: 'liked' })}
        className="relative flex h-[132px] min-w-[260px] flex-[1.6] cursor-pointer flex-col justify-end overflow-hidden rounded-[20px] bg-gradient-to-br from-[#5b3fd6] via-[#9b4de8] to-[#f06ad0] p-5 text-white transition hover:brightness-110"
      >
        <Heart size={20} fill="currentColor" className="absolute right-5 top-5 opacity-50" />
        <div className="display text-xl">{t('nav.liked')}</div>
        <div className="mt-0.5 flex items-center justify-between">
          <span className="text-sm text-white/85">{plural(likedCount, 'track')}</span>
          <button
            aria-label={t('nav.liked')}
            onClick={(e) => {
              e.stopPropagation()
              const c = get('liked')
              if (c?.tracks.length) usePlayer.getState().playQueue(c.tracks, 0, { id: 'liked', name: c.name })
            }}
            className="grid h-11 w-11 place-items-center rounded-full bg-white text-black shadow-lg transition hover:scale-105"
          >
            <Play size={18} fill="currentColor" className="ml-0.5" />
          </button>
        </div>
      </div>
      <button onClick={() => navigate({ name: 'recent' })} className={LINK}>
        <span className={ICON}><Clock size={20} /></span>
        <span>
          <span className="block text-[15px] font-bold text-fg">{tx('Недавние', 'Recents')}</span>
          <span className="text-[13px] text-muted">{plural(recentCount, 'track')}</span>
        </span>
      </button>
      <button onClick={() => navigate({ name: 'downloads' })} className={LINK}>
        <span className={ICON}><ArrowDownCircle size={20} /></span>
        <span>
          <span className="block text-[15px] font-bold text-fg">{tx('Скачанное', 'Downloads')}</span>
          <span className="text-[13px] text-muted">{plural(downloaded, 'track')}</span>
        </span>
      </button>
    </div>
  )
}

const ROW_BTN = 'h-8 rounded-full bg-surface2/60 px-4 text-[13px] font-semibold text-fg transition hover:bg-surface2'

function ConnectRow({
  source,
  name,
  hint,
  children
}: {
  source: SourceId
  name: string
  hint: string
  children: ReactNode
}): JSX.Element {
  return (
    <div className="flex h-[52px] items-center gap-3.5">
      <SourceIcon source={source} size={16} />
      <span className="w-40 shrink-0 font-semibold text-fg">{name}</span>
      <span className="min-w-0 flex-1 truncate text-sm text-muted">{hint}</span>
      {children}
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

  const synced = syncedPlaylists.filter((p) => filter === 'all' || p.source === filter)
  const shownPlaylists = playlists.filter((p) => filter === 'all' || p.tracks.length === 0 || matchesFilter(p, filter))
  const loose = shownPlaylists.filter((p) => !p.folder)
  const folderNames = [...new Set(shownPlaylists.map((p) => p.folder).filter((f): f is string => Boolean(f)))].sort((a, b) => a.localeCompare(b))
  // counted when the playlists tab opens; empty ones are not shown
  const autos = useMemo(() => (tab === 'playlists' ? AUTO_IDS.map(autoCollection).filter((c) => c.tracks.length) : []), [tab])

  return (
    <div className="px-6 pb-10 pt-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h1 className="display text-[26px]">{t('lib.title')}</h1>
        <div className="flex flex-wrap items-center gap-2">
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

      <div className="mt-4 flex flex-wrap items-center gap-2">
        {TABS.map((tb) => (
          <button
            key={tb.id}
            onClick={() => navigate({ name: 'library', tab: tb.id })}
            className={cx(
              'h-9 rounded-full px-4 text-[13px] font-semibold transition',
              tab === tb.id ? 'bg-accent text-accent-fg' : 'bg-surface2/60 text-fg hover:bg-surface2'
            )}
          >
            {tb.label}
          </button>
        ))}
        <SourcePills plain className="ml-auto" />
      </div>

      <div className="mt-5">
        {tab === 'playlists' ? (
          <div className="space-y-8">
            <LibraryHero />
            {loose.length > 0 && <Grid items={loose} />}
            {folderNames.map((f) => (
              <FolderGroup key={f} name={f} items={shownPlaylists.filter((p) => p.folder === f)} />
            ))}
            {autos.length > 0 && (
              <section>
                <h2 className="mb-2 text-lg font-bold text-fg">{tx('Автоплейлисты', 'Auto-playlists')}</h2>
                <Grid items={autos} />
              </section>
            )}
            {shownPlaylists.length > 0 ? null : (
              <p className="py-6 text-sm text-muted">
                {tx('Плейлистов пока нет. Создай свой или подключи ниже.', 'No playlists yet. Create one or connect a service below.')}
              </p>
            )}

            {/* Auto-synced YouTube Music & SoundCloud Playlists */}
            {synced.length > 0 && (
            <div>
                <h2 className="mb-2 text-lg font-bold text-fg">
                  {tx('Из YouTube Music и SoundCloud', 'From YouTube Music & SoundCloud')}
                </h2>
                <div className="-mx-3 grid gap-1 [grid-template-columns:repeat(auto-fill,minmax(176px,1fr))]">
                  {synced.map((p) => (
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
                        <div className="mt-0.5 flex items-center gap-1.5 text-sm text-muted">
                          <SourceIcon source={p.source} size={14} className="shrink-0" />
                          <span className="truncate">
                            {p.subtitle || (p.trackCount ? plural(p.trackCount, 'track') : SOURCES[p.source].label)}
                          </span>
                        </div>
                      </button>
                    ))}
                </div>
            </div>
            )}

            <section>
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-lg font-bold text-fg">{tx('Подключить свои плейлисты', 'Connect your playlists')}</h2>
                <button
                  onClick={() => void syncPlaylists(false)}
                  disabled={syncing}
                  className="flex h-9 items-center gap-1.5 rounded-full px-3 text-[13px] font-semibold text-muted transition hover:bg-surface2/50 hover:text-fg -mr-3 disabled:opacity-50"
                >
                  <RefreshCw size={14} className={syncing ? 'animate-spin' : ''} />
                  {tx('Синхронизировать', 'Sync')}
                </button>
              </div>
              <ConnectRow source="youtube" name="YouTube Music" hint={tx('Войти в аккаунт', 'Sign in')}>
                <button onClick={() => openLibraryImport('youtube')} className={ROW_BTN}>
                  {tx('Подключить', 'Connect')}
                </button>
              </ConnectRow>
              <ConnectRow source="soundcloud" name="SoundCloud" hint={tx('Войти или указать ник', 'Sign in or enter a username')}>
                <button onClick={() => openLibraryImport('soundcloud')} className={ROW_BTN}>
                  {tx('Подключить', 'Connect')}
                </button>
              </ConnectRow>
              <button onClick={() => openLibraryImport('list')} className={ROW_BTN}>
                {tx('Перенести из Telegram или VK', 'Import from Telegram or VK')}
              </button>
              <ConnectRow source="spotify" name="Spotify" hint={tx('Импорт по ссылке', 'Import by link')}>
                {spSignedIn && (
                  <button onClick={() => openMyPlaylists(true)} className={ROW_BTN}>
                    {tx('Мои плейлисты', 'My playlists')}
                  </button>
                )}
                <button onClick={() => openImport(true)} className={ROW_BTN}>
                  {tx('Импорт', 'Import')}
                </button>
              </ConnectRow>
            </section>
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
