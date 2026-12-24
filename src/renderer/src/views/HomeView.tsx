import { useMemo } from 'react'
import { Flame, Link2, ListMusic, Play, Search } from 'lucide-react'
import type { MixCardData, Track } from '@shared/types'
import { CollectionCard } from '@renderer/components/CollectionCard'
import { SourceIcon } from '@renderer/components/SourceIcon'
import { SourcePills } from '@renderer/components/SourcePills'
import { TrackList } from '@renderer/components/TrackList'
import { Cover, HScroll, Section } from '@renderer/components/ui'
import { useCollections } from '@renderer/hooks/useCollections'
import { matchesFilter, type Collection } from '@renderer/lib/collections'
import { useT } from '@renderer/lib/i18n'
import { SOURCES } from '@renderer/lib/sources'
import { useImporter } from '@renderer/store/importer'
import { useLibrary } from '@renderer/store/library'
import { usePlayer } from '@renderer/store/player'
import { useSpotify } from '@renderer/store/spotify'
import { useUI } from '@renderer/store/ui'
import { MixArtwork } from './MixView'
import { fetchRemotePlaylistCached } from './RemotePlaylistView'
import { Welcome } from './shared'

const DAILY_COLORS = ['#00F5D4', '#FF85B3', '#C6FF5E', '#B8A9FF']
const THIS_IS_COLORS = ['#FF7A70', '#F7B2E6', '#FFC966', '#2DD4BF', '#60A5FA', '#C084FC']
const FALLBACK_ARTISTS = ['CMH', 'Kai Angel', '9mice', 'Miyagi & Andy Panda', 'CODE80', 'PHARAOH']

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
        <h3 className="text-2xl font-bold text-fg">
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

function MixShelfCard({ mix }: { mix: MixCardData }): JSX.Element {
  const navigate = useUI((s) => s.navigate)
  return (
    <button
      onClick={() => navigate({ name: 'mix', mix })}
      className="group relative w-[186px] shrink-0 rounded-2xl p-3 text-left transition hover:bg-surface2/50"
    >
      <div className="relative">
        <MixArtwork mix={mix} size="sm" />
        <span
          className="accent-btn absolute bottom-2.5 right-2.5 grid h-11 w-11 translate-y-2 place-items-center rounded-full opacity-0 shadow-xl transition group-hover:translate-y-0 group-hover:opacity-100"
        >
          <Play size={18} fill="currentColor" className="ml-0.5" />
        </span>
      </div>
      <div className="mt-2.5 truncate text-sm font-bold text-fg">{mix.title}</div>
      <div className="mt-0.5 line-clamp-2 text-xs leading-snug text-muted">{mix.subtitle}</div>
    </button>
  )
}

export function HomeView(): JSX.Element {
  const { t, lang } = useT()
  const ru = lang === 'ru'
  const filter = useUI((s) => s.filter)
  const navigate = useUI((s) => s.navigate)
  const loaded = useLibrary((s) => s.loaded)
  const tracks = useLibrary((s) => s.tracks)
  const remoteTracks = useLibrary((s) => s.remoteTracks)
  const byId = useLibrary((s) => s.byId)
  const likedIds = useLibrary((s) => s.likedIds)
  const recentIds = useLibrary((s) => s.recentTracks)
  const recentCols = useLibrary((s) => s.recentCollections)
  const syncedPlaylists = useImporter((s) => s.syncedPlaylists)
  const { albums, playlists, get } = useCollections()

  const h = new Date().getHours()
  const greetText = h < 5 ? t('greet.night') : h < 12 ? t('greet.morning') : h < 18 ? t('greet.afternoon') : t('greet.evening')

  // Compute user's favorite artists + covers for personalized Mixes & THIS IS cards
  const { topArtists, seedTrackIds } = useMemo(() => {
    const counts = new Map<string, { name: string; count: number; cover?: string }>()
    const addTrack = (tr: Track | undefined, weight: number): void => {
      if (!tr?.artist) return
      const primary = tr.artist.split(/[,&]| feat\.? | ft\.? /i)[0]?.trim()
      if (!primary || /^(youtube(\s+music)?|soundcloud|unknown(\s+artist)?)$/i.test(primary)) return
      const key = primary.toLowerCase()
      const prev = counts.get(key)
      if (prev) {
        prev.count += weight
        if (!prev.cover && tr.cover) prev.cover = tr.cover
      } else {
        counts.set(key, { name: primary, count: weight, cover: tr.cover })
      }
    }

    recentIds.forEach((id) => addTrack(byId[id], 3))
    likedIds.slice(0, 80).forEach((id) => addTrack(byId[id], 2))
    Object.values(remoteTracks).slice(0, 60).forEach((tr) => addTrack(tr, 1))
    tracks.slice(0, 60).forEach((tr) => addTrack(tr, 1))

    const sorted = [...counts.values()].sort((a, b) => b.count - a.count)
    for (const fb of FALLBACK_ARTISTS) {
      if (sorted.length >= 12) break
      if (!sorted.some((x) => x.name.toLowerCase() === fb.toLowerCase())) {
        sorted.push({ name: fb, count: 0 })
      }
    }

    const seeds = [...recentIds, ...likedIds].filter((id) => id.startsWith('yt:') || id.startsWith('sc:')).slice(0, 8)
    return { topArtists: sorted, seedTrackIds: seeds }
  }, [recentIds, likedIds, byId, remoteTracks, tracks])

  const fridayMix: MixCardData = useMemo(() => {
    const names = topArtists.slice(0, 3).map((a) => a.name)
    return {
      id: `friday-drops-${topArtists.slice(0, 3).map((a) => a.name.toLowerCase()).join('-')}`,
      kind: 'friday',
      title: ru ? 'Новинки по пятницам' : 'Release Radar',
      subtitle: ru
        ? `Только релизы за последние 2 недели: ${names.join(', ')} и твоя сцена`
        : `Only drops from the last 2 weeks: ${names.join(', ')} and your scene`,
      badge: ru ? 'НОВИНКИ' : 'NEW',
      color: '#ff1e3a',
      cover: topArtists[0]?.cover,
      seedArtists: topArtists.slice(0, 8).map((a) => a.name)
    }
  }, [ru, topArtists])

  const dailyMixes: MixCardData[] = useMemo(() => {
    const out: MixCardData[] = []
    for (let i = 0; i < 4; i++) {
      const slice = topArtists.slice(i * 2, i * 2 + 3)
      const fallbackSlice = slice.length > 0 ? slice : topArtists.slice(0, 3)
      const names = fallbackSlice.map((a) => a.name)
      out.push({
        id: `daily-${i + 1}`,
        kind: 'daily',
        title: ru ? `Микс дня #${i + 1}` : `Daily Mix #${i + 1}`,
        subtitle: ru ? `${names.join(', ')} и не только` : `${names.join(', ')} and more`,
        color: DAILY_COLORS[i],
        cover: fallbackSlice[0]?.cover,
        seedArtists: names,
        seedTrackIds: seedTrackIds.slice(i * 2, i * 2 + 2)
      })
    }
    out.push({
      id: 'discover-weekly',
      kind: 'discover',
      title: ru ? 'Открытия недели' : 'Discover Weekly',
      subtitle: ru ? 'Новые треки на основе твоих вкусов' : 'Fresh discoveries picked for you',
      color: '#a855f7',
      seedArtists: topArtists.slice(0, 4).map((a) => a.name),
      seedTrackIds: seedTrackIds.slice(0, 2)
    })
    return out
  }, [ru, topArtists, seedTrackIds])

  const thisIsMixes: MixCardData[] = useMemo(
    () =>
      topArtists.slice(0, 6).map((a, i) => ({
        id: `this-is-${a.name.toLowerCase().replace(/[^a-z0-9а-яё]+/gi, '-')}`,
        kind: 'this-is',
        title: `THIS IS ${a.name}`,
        subtitle: ru ? 'Все лучшие треки в одном плейлисте.' : 'All the biggest tracks in one playlist.',
        color: THIS_IS_COLORS[i % THIS_IS_COLORS.length],
        cover: a.cover,
        seedArtists: [a.name]
      })),
    [ru, topArtists]
  )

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

  const shownSynced = useMemo(
    () => syncedPlaylists.filter((p) => filter === 'all' || p.source === filter).slice(0, 12),
    [syncedPlaylists, filter]
  )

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

  const showDiscovery = filter === 'all' || filter === 'youtube' || filter === 'soundcloud'
  const emptyRemote =
    (filter === 'soundcloud' || filter === 'spotify' || filter === 'youtube') &&
    recent.length === 0 &&
    jump.length === 0 &&
    shownSynced.length === 0

  return (
    <div className="px-6 pb-10 pt-5">
      <SourcePills />
      <h1 className="mt-6 text-3xl font-black tracking-tight text-fg">{greetText}</h1>

      {emptyRemote && <DiscoverSource source={filter} />}

      {showDiscovery && (
        <>
          {/* Friday Drops wide hero banner (like Screenshot 3) */}
          <button
            onClick={() => navigate({ name: 'mix', mix: fridayMix })}
            className="group relative mt-5 flex w-full flex-col items-start gap-5 overflow-hidden rounded-3xl p-6 text-left transition hover:scale-[1.005] sm:flex-row sm:items-center"
            style={{
              background: 'linear-gradient(110deg, #dc001c 0%, #990014 48%, #260309 100%)',
              boxShadow: '0 20px 50px rgba(220, 0, 28, 0.25)'
            }}
          >
            <div className="relative flex h-32 w-32 shrink-0 flex-col justify-between overflow-hidden rounded-2xl bg-black/25 text-white shadow-2xl ring-1 ring-white/15">
              {fridayMix.cover && (
                <img
                  src={fridayMix.cover}
                  alt=""
                  className="absolute inset-0 h-full w-full object-cover transition duration-500 group-hover:scale-105"
                />
              )}
              <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-black/15 to-transparent" />
              <div className="relative z-10 flex h-full flex-col justify-between p-3">
                <span className="inline-flex h-7 w-7 items-center justify-center rounded-full bg-red-600 shadow">
                  <Flame size={14} />
                </span>
                <span className="inline-block self-start bg-red-600 px-1.5 py-0.5 text-[10px] font-black uppercase tracking-wider text-white">
                  {ru ? 'Новинки' : 'New Drops'}
                </span>
              </div>
            </div>
            <div className="min-w-0 flex-1 text-white">
              <div className="text-xs font-bold uppercase tracking-[0.14em] text-white/75">
                {ru
                  ? 'Свежие релизы за 14 дней • YouTube Music и SoundCloud'
                  : 'Fresh Releases (14 days) • YouTube Music & SoundCloud'}
              </div>
              <div className="mt-1 text-3xl font-black tracking-tight sm:text-5xl">
                {fridayMix.title}
              </div>
              <p className="mt-1.5 max-w-xl text-sm text-white/80">{fridayMix.subtitle}</p>
            </div>
            <span className="accent-btn grid h-14 w-14 shrink-0 place-items-center rounded-full shadow-2xl transition group-hover:scale-110">
              <Play size={22} fill="currentColor" className="ml-0.5" />
            </span>
          </button>

          {/* Made For You: Daily Mix #1-4 + Discover Weekly */}
          <Section title={ru ? 'Только для тебя' : 'Made for you'}>
            <HScroll>
              {dailyMixes.map((mix) => (
                <MixShelfCard key={mix.id} mix={mix} />
              ))}
            </HScroll>
          </Section>

          {/* Best Of Artists: THIS IS ... */}
          <Section title={ru ? 'Лучшие треки' : 'Best of artists'}>
            <HScroll>
              {thisIsMixes.map((mix) => (
                <MixShelfCard key={mix.id} mix={mix} />
              ))}
            </HScroll>
          </Section>
        </>
      )}

      {/* Auto-synced playlists from YouTube Music & SoundCloud */}
      {shownSynced.length > 0 && (
        <Section
          title={ru ? 'Твои плейлисты из YT Music и SoundCloud' : 'Your YT Music & SoundCloud Playlists'}
          action={
            <button
              onClick={() => navigate({ name: 'library', tab: 'playlists' })}
              className="text-sm font-semibold text-muted hover:text-fg hover:underline"
            >
              {t('home.showAll')}
            </button>
          }
        >
          <HScroll>
            {shownSynced.map((p) => (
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
                className="group relative w-[180px] shrink-0 rounded-2xl p-3 text-left transition hover:bg-surface2/50"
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
          </HScroll>
        </Section>
      )}

      {loaded && tracks.length === 0 && recent.length === 0 && jump.length === 0 && !showDiscovery ? (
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
