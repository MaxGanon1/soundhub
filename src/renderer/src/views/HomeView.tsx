import { useMemo } from 'react'
import { Link2, ListMusic, Search } from 'lucide-react'
import type { Track } from '@shared/types'
import { CollectionCard } from '@renderer/components/CollectionCard'
import { SourceIcon } from '@renderer/components/SourceIcon'
import { SourcePills } from '@renderer/components/SourcePills'
import { TrackList } from '@renderer/components/TrackList'
import { HScroll, Section } from '@renderer/components/ui'
import { useCollections } from '@renderer/hooks/useCollections'
import { matchesFilter, type Collection } from '@renderer/lib/collections'
import { useT } from '@renderer/lib/i18n'
import { SOURCES } from '@renderer/lib/sources'
import { useImporter } from '@renderer/store/importer'
import { useLibrary } from '@renderer/store/library'
import { useSpotify } from '@renderer/store/spotify'
import { useUI } from '@renderer/store/ui'
import { Welcome } from './shared'

function DiscoverSource({ source }: { source: 'soundcloud' | 'spotify' | 'youtube' }): JSX.Element {
  const { t, lang } = useT()
  const ru = lang === 'ru'
  const s = SOURCES[source]
  const navigate = useUI((st) => st.navigate)
  const setFilter = useUI((st) => st.setFilter)
  const openImport = useSpotify((st) => st.setImportModalOpen)
  const openLibraryImport = useImporter((st) => st.openModal)

  return (
    <div
      className="mt-6 flex flex-col items-start gap-5 rounded-3xl border border-fg/10 p-8 sm:flex-row sm:items-center"
      style={{ background: `linear-gradient(120deg, ${s.color}28, transparent 60%)` }}
    >
      <SourceIcon source={source} size={64} />
      <div className="flex-1">
        <h3 className="text-2xl font-bold">
          {source === 'spotify'
            ? t('home.importSpTitle')
            : source === 'youtube'
              ? t('home.discoverYt')
              : t('home.discoverSc')}
        </h3>
        <p className="mt-1.5 max-w-lg text-sm leading-relaxed text-fg/75">
          {source === 'spotify'
            ? t('home.importSpDesc')
            : source === 'youtube'
              ? t('home.discoverYtDesc')
              : t('home.discoverScDesc')}
        </p>
        {source === 'spotify' ? (
          <button
            onClick={() => openImport(true)}
            className="accent-btn mt-4 flex h-10 items-center gap-2 rounded-full px-5 text-sm font-bold"
          >
            <Link2 size={15} /> {t('home.importSpBtn')}
          </button>
        ) : (
          <div className="mt-4 flex flex-wrap gap-2">
            <button
              onClick={() => {
                setFilter(source)
                navigate({ name: 'search' })
                setTimeout(() => document.getElementById('global-search')?.focus(), 0)
              }}
              className="accent-btn flex h-10 items-center gap-2 rounded-full px-5 text-sm font-bold"
            >
              <Search size={15} /> {source === 'youtube' ? t('home.searchYt') : t('home.searchSc')}
            </button>
            <button
              onClick={() => openLibraryImport(source)}
              className="flex h-10 items-center gap-2 rounded-full bg-surface2/70 px-5 text-sm font-semibold transition hover:bg-surface2"
            >
              <ListMusic size={15} /> {ru ? 'Импорт лайков и плейлистов' : 'Import likes & playlists'}
            </button>
          </div>
        )}
      </div>
    </div>
  )
}

export function HomeView(): JSX.Element {
  const { t } = useT()
  const filter = useUI((s) => s.filter)
  const navigate = useUI((s) => s.navigate)
  const loaded = useLibrary((s) => s.loaded)
  const tracks = useLibrary((s) => s.tracks)
  const byId = useLibrary((s) => s.byId)
  const recentIds = useLibrary((s) => s.recentTracks)
  const recentCols = useLibrary((s) => s.recentCollections)
  const { albums, playlists, get } = useCollections()

  const h = new Date().getHours()
  const greetText = h < 5 ? t('greet.night') : h < 12 ? t('greet.morning') : h < 18 ? t('greet.afternoon') : t('greet.evening')

  const jump = useMemo(() => {
    const seen = new Set<string>()
    const out: Collection[] = []
    const push = (c?: Collection): void => {
      if (!c || seen.has(c.id) || c.tracks.length === 0 || !matchesFilter(c, filter)) return
      seen.add(c.id)
      out.push(c)
    }
    recentCols.forEach((id) => push(get(id)))
    playlists.forEach(push)
    albums.forEach(push)
    return out.slice(0, 16)
  }, [recentCols, playlists, albums, get, filter])

  const recent = useMemo(() => {
    const seen = new Set<string>()
    const out: Track[] = []
    const push = (tr?: Track): void => {
      if (!tr || seen.has(tr.id) || (filter !== 'all' && tr.source !== filter)) return
      seen.add(tr.id)
      out.push(tr)
    }
    recentIds.forEach((id) => push(byId[id]))
    if (out.length < 12 && (filter === 'all' || filter === 'local')) {
      [...tracks].sort((a, b) => b.addedAt - a.addedAt).slice(0, 60).forEach(push)
    }
    return out.slice(0, 12)
  }, [recentIds, byId, tracks, filter])

  const emptyRemote =
    (filter === 'soundcloud' || filter === 'spotify' || filter === 'youtube') &&
    recent.length === 0 &&
    jump.length === 0

  return (
    <div className="px-6 pb-10 pt-5">
      <SourcePills />
      <h1 className="mt-6 text-3xl font-black tracking-tight">{greetText}</h1>

      {emptyRemote ? (
        <DiscoverSource source={filter} />
      ) : loaded && tracks.length === 0 && recent.length === 0 && jump.length === 0 ? (
        <Welcome />
      ) : (
        <>
          {jump.length > 0 && (
            <Section
              title={t('home.jumpBackIn')}
              action={
                <button
                  onClick={() => navigate({ name: 'library', tab: 'albums' })}
                  className="text-sm font-semibold text-muted hover:text-fg hover:underline"
                >
                  {t('home.showAll')}
                </button>
              }
            >
              <HScroll>
                {jump.map((c) => (
                  <CollectionCard key={c.id} c={c} />
                ))}
              </HScroll>
            </Section>
          )}
          {recent.length > 0 && (
            <Section title={t('home.recentTracks')}>
              <TrackList tracks={recent} context={{ name: t('home.recentTracks') }} showAlbum={false} />
            </Section>
          )}
        </>
      )}
    </div>
  )
}
