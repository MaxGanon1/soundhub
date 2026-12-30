import { tx } from '@renderer/lib/i18n'
import { useEffect, useMemo, useState } from 'react'
import { Heart, Link2, ListMusic, Loader2, Pause, Play, Search } from 'lucide-react'
import type { MixCardData, Track } from '@shared/types'
import { CollectionCard } from '@renderer/components/CollectionCard'
import { MixArtwork } from '@renderer/components/MixArtwork'
import { SourceIcon } from '@renderer/components/SourceIcon'
import { SourcePills } from '@renderer/components/SourcePills'
import { WaveOrb } from '@renderer/components/WaveOrb'
import { RecapBanner } from '@renderer/components/RecapStory'
import { Cover, HScroll, Section } from '@renderer/components/ui'
import { useCollections } from '@renderer/hooks/useCollections'
import { matchesFilter, type Collection } from '@renderer/lib/collections'
import { cx } from '@renderer/lib/format'
import { useT } from '@renderer/lib/i18n'
import { SOURCES } from '@renderer/lib/sources'
import { useImporter } from '@renderer/store/importer'
import { useLibrary } from '@renderer/store/library'
import { usePlayer, warmWave, WAVE_ID } from '@renderer/store/player'
import { activityToTrack, useSocial } from '@renderer/store/social'
import { FramedAvatar } from '@renderer/components/UserBadges'
import { isBlocked, useTaste } from '@renderer/store/taste'
import { WAVE_MODES } from '@shared/waveMode'
import { useTheme } from '@renderer/store/theme'
import { useSpotify } from '@renderer/store/spotify'
import { toast, useUI } from '@renderer/store/ui'
import { fetchMixTracks } from './MixView'
import { MoodRow } from './MoodView'
import { mixMoods } from '@shared/moods'
import { fetchRemotePlaylistCached } from './RemotePlaylistView'
import { Welcome } from './shared'

const DAILY_COLORS = ['#e8e23a', '#ff5a3c', '#37c871', '#5aa9ff']
const THIS_IS_COLORS = ['#c9b8ff', '#f0a030', '#7fd6d0', '#ff8f6b', '#b9d85a', '#f2a7c8']
const STATION_COLORS = ['#5aa9ff', '#c9b8ff', '#37c871', '#f0a030', '#ff5a3c', '#ff9ec4', '#7fd6d0']
// Below this many artists of their own the user's taste is unknown: show no artists at all
const MIN_TASTE_ARTISTS = 3

function primaryArtist(tr: Track | undefined): string {
  const name = tr?.artist?.split(/[,&]| feat\.? | ft\.? /i)[0]?.trim() ?? ''
  return /^(youtube(\s+music)?|soundcloud|unknown(\s+artist)?)$/i.test(name) ? '' : name
}

// Module-level cache of real artist avatars so Home renders instantly on revisit
const artistPhotoCache = new Map<string, string | null>()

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
              <ListMusic size={15} /> {tx('Импорт лайков и плейлистов', 'Import likes & playlists')}
            </button>
          </div>
        )}
      </div>
    </div>
  )
}

const SHELF_ITEM = 'group relative min-w-[156px] max-w-[244px] flex-1 rounded-lg p-3 text-left transition hover:bg-surface2/40'

function MixShelfCard({ mix }: { mix: MixCardData }): JSX.Element {
  const navigate = useUI((s) => s.navigate)
  return (
    <button onClick={() => navigate({ name: 'mix', mix })} className={SHELF_ITEM}>
      <div className="relative">
        <MixArtwork mix={mix} size="sm" />
        <span className="accent-btn absolute bottom-2 right-2 grid h-10 w-10 translate-y-2 place-items-center rounded-full opacity-0 transition group-hover:translate-y-0 group-hover:opacity-100">
          <Play size={17} fill="currentColor" className="ml-0.5" />
        </span>
      </div>
      <div className="mt-2.5 truncate text-[15px] font-semibold text-fg">{mix.title}</div>
      <div className="mt-0.5 truncate text-[13px] text-muted">{mix.subtitle}</div>
    </button>
  )
}

/** Friday releases: flat banner with the covers of the actual releases. */
function FridayBanner({ mix, names }: { mix: MixCardData; names: string[] }): JSX.Element {
  const { lang } = useT()
  const ru = lang === 'ru'
  const navigate = useUI((s) => s.navigate)
  const [tracks, setTracks] = useState<Track[]>([])

  useEffect(() => {
    let alive = true
    fetchMixTracks(mix)
      .then((r) => alive && setTracks(r))
      .catch(() => undefined)
    return () => {
      alive = false
    }
  }, [mix.id])

  const covers = [...new Set(tracks.map((x) => x.cover).filter((x): x is string => Boolean(x)))].slice(0, 4)
  const title = tx('Пятничные новинки', 'Release Radar')
  const open = (): void => navigate({ name: 'mix', mix })
  return (
    <div
      onClick={open}
      className="mt-5 flex h-[148px] cursor-pointer items-center gap-6 overflow-hidden rounded-2xl bg-[#c4122b] px-7 text-white transition hover:bg-[#cf1730]"
    >
      <button onClick={open} className="min-w-[290px] flex-1 text-left">
        <span className="block text-[clamp(24px,2vw,34px)] font-bold leading-[1.1] tracking-tight">{title}</span>
        <span className="mt-2 line-clamp-2 block text-[15px] text-white/85">
          {names.length === 0
            ? tx('Популярные релизы за две недели', 'Popular releases from the last two weeks')
            : tx('{0} и другие за две недели', '{0} and more from the last two weeks', names.join(', '))}
        </span>
      </button>
      {/* covers that do not fit wrap onto a hidden second line */}
      <div className="flex h-[148px] min-w-0 shrink grow-0 basis-[601px] flex-wrap justify-end gap-x-[3px] overflow-hidden">
        {covers.map((c) => (
          <Cover key={c} src={c} className="h-[148px] w-[148px]" />
        ))}
      </div>
      <button
        onClick={(e) => {
          e.stopPropagation()
          if (tracks.length) usePlayer.getState().playQueue(tracks, 0, { id: `mix:${mix.id}`, name: title })
          else open()
        }}
        aria-label={tx('Слушать новинки', 'Play release radar')}
        className="grid h-14 w-14 shrink-0 place-items-center rounded-full bg-white text-[#c4122b] transition hover:scale-105"
      >
        <Play size={23} fill="currentColor" className="ml-0.5" />
      </button>
    </div>
  )
}

// Heights of the bars, the same every time: this is a drawing, not a real spectrum
const WAVE_BARS = Array.from({ length: 72 }, (_, i) => 18 + Math.round(64 * Math.abs(Math.sin(i * 0.55) * Math.cos(i * 0.17 + 0.6))))

/** One card for endless music around the user's taste, with its tuning chips inside. */
function WaveCard(): JSX.Element {
  const { t, lang } = useT()
  const active = usePlayer((s) => s.context?.id === WAVE_ID)
  const playing = usePlayer((s) => s.playing && s.context?.id === WAVE_ID)
  const [busy, setBusy] = useState(false)
  const [tuning, setTuning] = useState(false)
  const [noGl, setNoGl] = useState(false)
  const effect = useTheme((s) => s.waveEffect) && !noGl
  const mode = useTaste((s) => s.waveMode)
  const loaded = useLibrary((s) => s.loaded)
  useEffect(() => {
    if (loaded && !active) void warmWave()
  }, [loaded, active])
  const track = usePlayer((s) => (s.context?.id === WAVE_ID ? s.queue[s.index] : undefined))

  const press = async (): Promise<void> => {
    if (busy) return
    if (active) return usePlayer.getState().toggle()
    setBusy(true)
    const ok = await usePlayer.getState().playWave().catch(() => false)
    setBusy(false)
    if (!ok) toast(tx('Не получилось собрать волну. Проверь интернет и попробуй ещё раз', 'Could not start the wave. Check your connection and try again'), 'error')
  }

  return (
    <div
      onClick={() => void press()}
      onMouseEnter={() => !active && void warmWave()}
      className="card group relative flex min-h-[216px] cursor-pointer flex-col justify-end overflow-hidden p-6"
    >
      <div aria-hidden className="pointer-events-none absolute -right-20 top-1/2 h-[360px] w-[360px] -translate-y-1/2 transition-transform duration-500 group-hover:scale-105">
        {effect ? (
          <WaveOrb playing={playing} onFail={() => setNoGl(true)} />
        ) : (
          <div
            className="absolute inset-12 rounded-full opacity-70 blur-2xl"
            style={{ background: 'conic-gradient(rgb(var(--accent)), #ff6ad5, #60a5fa, rgb(var(--accent)))' }}
          />
        )}
      </div>
      <div className="relative">
        <div className="text-[10px] font-bold uppercase tracking-[0.14em] text-muted">{tx('Бесконечный поток', 'Endless stream')}</div>
        <div className="display mt-1 text-[26px] leading-tight text-fg">{t('wave.title')}</div>
        <div className="mt-1 line-clamp-1 max-w-[70%] text-[13px] text-muted">
          {track ? `${track.artist} · ${track.title}` : tx('Музыка под твой вкус без остановки', 'Endless music around your taste')}
        </div>
        <div className="mt-4 flex flex-wrap items-center gap-2">
          <button aria-label={t('wave.title')} className="accent-btn grid h-12 w-12 shrink-0 place-items-center rounded-full">
            {busy ? <Loader2 size={20} className="animate-spin" /> : playing ? <Pause size={20} fill="currentColor" /> : <Play size={20} fill="currentColor" className="ml-0.5" />}
          </button>
          {WAVE_MODES.map((m) => (
            <button
              key={m.id}
              aria-pressed={mode === m.id}
              onClick={(e) => {
                e.stopPropagation()
                setTuning(true)
                void usePlayer.getState().tuneWave(mode === m.id ? 'all' : m.id).finally(() => setTuning(false))
              }}
              className={cx('flex h-8 items-center gap-1.5 rounded-full px-3.5 text-[13px] font-semibold transition', mode === m.id ? 'bg-fg text-canvas' : 'bg-surface2/70 text-fg hover:bg-surface2')}
            >
              {tuning && mode === m.id && <Loader2 size={13} className="animate-spin" />}
              {lang === 'ru' ? m.ru : m.en}
            </button>
          ))}
        </div>
      </div>
    </div>
  )
}

/** Right column of the home screen: who is listening right now, and the running contest. */
function HomeAside(): JSX.Element | null {
  const navigate = useUI((s) => s.navigate)
  const friendsOpen = useUI((s) => s.friendsOpen)
  const signedIn = useSocial((s) => Boolean(s.status?.signedIn))
  const friends = useSocial((s) => s.friends)
  const isLive = (f: (typeof friends)[number]): boolean => Boolean(f.activity?.isPlaying && f.activity.trackTitle)
  const live = friends.filter(isLive)
  const shown = [...live, ...friends.filter((f) => !isLive(f))].slice(0, 6)
  // ponytail: contest end date is fixed here; read it from the server once there is a second contest
  const contestOn = Date.now() < Date.parse('2027-01-11T00:00:00+01:00')
  const showFriends = signedIn && shown.length > 0 && !friendsOpen
  if (!showFriends && !contestOn) return null
  return (
    <aside className="sticky top-5 hidden w-[264px] shrink-0 space-y-3 self-start xl:block">
      {showFriends && (
        <div className="card p-3">
          <div className="flex items-center justify-between px-2 pb-2 pt-1">
            <span className="text-sm font-bold text-fg">{tx('Друзья сейчас', 'Friends now')}</span>
            {live.length > 0 && <span className="text-xs text-muted">{tx('слушают: {0}', 'listening: {0}', live.length)}</span>}
          </div>
          {shown.map((f) => {
            const tr = f.activity?.isPlaying ? activityToTrack(f.activity) : null
            return (
              <div key={f.friendshipId} className="flex items-center gap-2 rounded-[14px] p-2 transition hover:bg-fg/[0.06]">
                <button onClick={() => navigate({ name: 'social', tab: 'chat', peerId: f.profile.id })} className="flex min-w-0 flex-1 items-center gap-2.5 text-left">
                  <FramedAvatar src={f.profile.avatarData} name={f.profile.displayName} size={36} badges={f.profile.badges} ringColor={f.profile.profileAccent} />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[13px] font-bold text-fg">{f.profile.displayName}</span>
                    <span className="block truncate text-[11.5px] text-muted">{tr ? `${tr.title} — ${tr.artist}` : `@${f.profile.username}`}</span>
                  </span>
                </button>
                {tr && (
                  <button
                    onClick={() => usePlayer.getState().playQueue([tr], 0, { name: `${f.profile.displayName} • Live` })}
                    title={tx('Слушать этот трек', 'Play track')}
                    className="accent-btn grid h-7 w-7 shrink-0 place-items-center rounded-full"
                  >
                    <Play size={12} fill="currentColor" className="ml-0.5" />
                  </button>
                )}
              </div>
            )
          })}
        </div>
      )}
      {contestOn && (
        <button
          onClick={() => navigate({ name: 'market', tab: 'contest' })}
          className="block w-full rounded-[20px] bg-gradient-to-br from-[#6d28d9] to-[#db2777] p-4 text-left text-white transition hover:brightness-110"
        >
          <div className="text-[10px] font-bold uppercase tracking-[0.14em] text-white/80">{tx('Конкурсы', 'Contests')}</div>
          <div className="mt-1 text-[15px] font-bold leading-snug">{tx('Конкурс «Пригласи друга»', 'Contest: invite a friend')} 🎁</div>
          <span className="mt-3 inline-flex h-8 items-center rounded-full bg-white px-4 text-xs font-bold text-black">{tx('Открыть', 'Open')}</span>
        </button>
      )}
    </aside>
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
  const ownPlaylists = useLibrary((s) => s.playlists)
  const syncedPlaylists = useImporter((s) => s.syncedPlaylists)
  const blocked = useTaste((s) => s.blocked)
  const profileName = useSocial((s) => s.status?.profile?.displayName)
  const { albums, playlists, get } = useCollections()

  const h = new Date().getHours()
  const greetText = h < 5 ? t('greet.night') : h < 12 ? t('greet.morning') : h < 18 ? t('greet.afternoon') : t('greet.evening')

  // Compute user's top artists from recents/likes/library
  const { topArtists, seedTrackIds } = useMemo(() => {
    const counts = new Map<string, { name: string; count: number; cover?: string }>()
    const addTrack = (tr: Track | undefined, weight: number): void => {
      if (!tr?.artist || isBlocked(tr)) return
      const primary = primaryArtist(tr)
      if (!primary) return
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
    likedIds.slice(0, 100).forEach((id) => addTrack(byId[id], 2))
    // own playlists only: remoteTracks also holds mixes that were merely opened
    ownPlaylists.flatMap((p) => p.trackIds).slice(0, 100).forEach((id) => addTrack(byId[id], 1))
    tracks.slice(0, 60).forEach((tr) => addTrack(tr, 1))

    const sorted = [...counts.values()].sort((a, b) => b.count - a.count)

    const seeds = [...recentIds, ...likedIds].filter((id) => id.startsWith('yt:') || id.startsWith('sc:')).slice(0, 10)
    return { topArtists: sorted.length >= MIN_TASTE_ARTISTS ? sorted : [], seedTrackIds: seeds }
  }, [recentIds, likedIds, byId, ownPlaylists, tracks, blocked])

  // Fetch REAL artist photos in background so Mixes, Stations, THIS IS & Circles look like Spotify
  const [artistPhotos, setArtistPhotos] = useState<Record<string, string>>(() => {
    const init: Record<string, string> = {}
    for (const [k, v] of artistPhotoCache.entries()) {
      if (v) init[k] = v
    }
    return init
  })

  useEffect(() => {
    let alive = true
    const toFetch = topArtists.slice(0, 10).map((a) => a.name).filter((n) => !artistPhotoCache.has(n.toLowerCase()))
    if (toFetch.length === 0) return
    toFetch.forEach((name) => {
      const key = name.toLowerCase()
      artistPhotoCache.set(key, null)
      window.soundhub.catalog
        .getArtist({ name })
        .then((res) => {
          const url = res.cover || ''
          artistPhotoCache.set(key, url || null)
          if (alive && url) {
            setArtistPhotos((prev) => (prev[key] === url ? prev : { ...prev, [key]: url }))
          }
        })
        .catch(() => undefined)
    })
    return () => {
      alive = false
    }
  }, [topArtists])

  const getArtistCover = (name: string, fallback?: string): string | undefined =>
    artistPhotos[name.toLowerCase()] || fallback

  const fridayMix: MixCardData = useMemo(() => {
    const names = topArtists.slice(0, 3).map((a) => a.name)
    const first = topArtists[0]
    return {
      id: `friday-drops-${lang}-${topArtists.slice(0, 3).map((a) => a.name.toLowerCase()).join('-')}`,
      kind: 'friday',
      title: tx('Пятничные новинки для тебя', 'Release Radar'),
      subtitle: names.length === 0
        ? tx('Популярные релизы за две недели', 'Popular releases from the last two weeks')
        : tx('Свежие релизы за 14 дней: {0} и твоя сцена', 'Fresh drops from the last 14 days: {0} and your scene', names.join(', ')),
      badge: tx('НОВИНКИ', 'NEW'),
      color: '#ff1e3a',
      cover: first ? getArtistCover(first.name, first.cover) : undefined,
      seedArtists: topArtists.slice(0, 8).map((a) => a.name)
    }
  }, [ru, topArtists, artistPhotos])

  const dailyMixes: MixCardData[] = useMemo(() => {
    const out: MixCardData[] = []
    for (let i = 0; i < 4; i++) {
      const slice = topArtists.slice(i * 2, i * 2 + 3)
      if (slice.length === 0) break
      const names = slice.map((a) => a.name)
      out.push({
        id: `daily-${i + 1}`,
        kind: 'daily',
        title: tx('Микс дня {0}', 'Daily Mix {0}', i + 1),
        subtitle: names.join(', '),
        color: DAILY_COLORS[i],
        cover: slice.map((a) => getArtistCover(a.name, a.cover)).find(Boolean),
        seedArtists: names,
        seedTrackIds: seedTrackIds.slice(i * 2, i * 2 + 2)
      })
    }
    const discoverArtist = topArtists[5] ?? topArtists[topArtists.length - 1]
    out.push({
      id: 'discover-weekly',
      kind: 'discover',
      title: tx('Открытия недели', 'Discover Weekly'),
      subtitle: tx('Новые треки на основе твоих вкусов', 'Fresh discoveries picked for you'),
      color: '#ff9ec4',
      cover: discoverArtist ? getArtistCover(discoverArtist.name, discoverArtist.cover) : undefined,
      seedArtists: topArtists.slice(0, 4).map((a) => a.name),
      seedTrackIds: seedTrackIds.slice(0, 2)
    })
    return out
  }, [ru, topArtists, seedTrackIds, artistPhotos])

  const thisIsMixes: MixCardData[] = useMemo(
    () =>
      topArtists.slice(0, 9).map((a, i) => ({
        id: `this-is-${a.name.toLowerCase().replace(/[^a-z0-9а-яё]+/gi, '-')}`,
        kind: 'this-is',
        title: tx('Лучшее: {0}', 'Best of {0}', a.name),
        subtitle: tx('Главные треки', 'Biggest tracks'),
        color: THIS_IS_COLORS[i % THIS_IS_COLORS.length],
        cover: getArtistCover(a.name, a.cover),
        seedArtists: [a.name]
      })),
    [ru, topArtists, artistPhotos]
  )

  const moodMixes: MixCardData[] = useMemo(
    () =>
      mixMoods().map((m, i) => {
        const a = topArtists[i % Math.max(1, topArtists.length)]
        return {
          id: `mood-${m.id}`,
          kind: 'mood',
          mood: m.id,
          title: tx(m.ru, m.en),
          subtitle: tx('Твои артисты и похожие', 'Your artists and similar'),
          color: m.color,
          cover: a && getArtistCover(a.name, a.cover),
          seedArtists: []
        }
      }),
    [ru, topArtists, artistPhotos]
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

  // Spotify-style 2x4 quick access grid at the very top
  const quickItems = useMemo(() => {
    const items: Array<{
      id: string
      title: string
      cover?: string
      liked?: boolean
      onOpen: () => void
      onPlay?: () => void
    }> = []

    if (likedIds.length > 0) {
      const likedTracks = likedIds.map((id) => byId[id] ?? remoteTracks[id]).filter((x): x is Track => Boolean(x))
      items.push({
        id: 'liked',
        title: tx('Любимые треки', 'Liked Songs'),
        liked: true,
        onOpen: () => navigate({ name: 'collection', id: 'liked' }),
        onPlay: likedTracks.length
          ? () => usePlayer.getState().playQueue(likedTracks, 0, { id: 'liked', name: tx('Любимые треки', 'Liked Songs') })
          : undefined
      })
    }

    for (const p of shownSynced.slice(0, 4)) {
      items.push({
        id: `rp:${p.source}:${p.id}`,
        title: p.name,
        cover: p.cover,
        onOpen: () =>
          navigate({
            name: 'remote-playlist',
            source: p.source,
            playlistId: p.id,
            title: p.name,
            cover: p.cover
          }),
        onPlay: () => {
          void fetchRemotePlaylistCached(p.source, p.id).then((res) => {
            if (res.tracks.length) {
              usePlayer.getState().playQueue(res.tracks, 0, { id: `remote:${p.source}:${p.id}`, name: res.name })
            }
          })
        }
      })
    }

    for (const c of playlists.slice(0, 3)) {
      if (items.length >= 8) break
      items.push({
        id: `col:${c.id}`,
        title: c.name,
        cover: c.cover,
        onOpen: () => navigate({ name: 'collection', id: c.id }),
        onPlay: c.tracks.length
          ? () => usePlayer.getState().playQueue(c.tracks, 0, { id: c.id, name: c.name })
          : undefined
      })
    }

    // Recently played artists, newest first: empty for a new account
    const recentArtists = new Map<string, { name: string; cover?: string }>()
    for (const id of recentIds) {
      const name = primaryArtist(byId[id])
      if (name && !recentArtists.has(name.toLowerCase())) recentArtists.set(name.toLowerCase(), { name, cover: byId[id]?.cover })
    }
    for (const a of recentArtists.values()) {
      if (items.length >= 8) break
      items.push({
        id: `art:${a.name}`,
        title: a.name,
        cover: getArtistCover(a.name, a.cover),
        onOpen: () => navigate({ name: 'artist', artistName: a.name })
      })
    }

    return items.slice(0, 8)
  }, [likedIds, byId, remoteTracks, shownSynced, playlists, recentIds, artistPhotos, ru, navigate])

  const madeForYouTitle = tx('Только для тебя', 'Made for you')

  const leadArtist = topArtists[0]
  const similarArtists = topArtists.slice(1, 7)

  const showDiscovery = filter === 'all' || filter === 'youtube' || filter === 'soundcloud'
  const emptyRemote =
    (filter === 'soundcloud' || filter === 'spotify' || filter === 'youtube') &&
    jump.length === 0 &&
    shownSynced.length === 0 &&
    likedIds.length === 0

  const quickTile = (item: (typeof quickItems)[number]): JSX.Element => (
    <div
      key={item.id}
      onClick={item.onOpen}
      className="group relative flex h-full min-h-[60px] cursor-pointer items-center gap-3.5 overflow-hidden rounded-[14px] bg-surface2/45 pr-3 transition hover:bg-surface2/80"
    >
      {item.liked ? (
        <div className="grid h-full w-16 shrink-0 place-items-center bg-gradient-to-br from-[#5b3fd6] to-[#c04be0] text-white">
          <Heart size={20} fill="currentColor" />
        </div>
      ) : (
        <Cover src={item.cover} seed={item.title} iconSize={18} className="h-full w-16 shrink-0" />
      )}
      <span className="min-w-0 flex-1 truncate text-sm font-semibold text-fg">{item.title}</span>
      {item.onPlay && (
        <button
          onClick={(e) => {
            e.stopPropagation()
            item.onPlay?.()
          }}
          className="accent-btn grid h-9 w-9 shrink-0 scale-90 place-items-center rounded-full opacity-0 shadow-lg transition group-hover:scale-100 group-hover:opacity-100"
        >
          <Play size={14} fill="currentColor" className="ml-0.5" />
        </button>
      )}
    </div>
  )

  return (
    <div className="flex gap-6 px-7 pb-12 pt-5">
    <div className="min-w-0 flex-1">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="display text-[26px] text-fg">{profileName ? `${greetText}, ${profileName}` : greetText}</h1>
        <SourcePills />
      </div>

      {filter === 'all' ? (
        <div className={cx('mt-4 grid gap-3', quickItems.length > 0 && 'lg:grid-cols-2')}>
          <WaveCard />
          {quickItems.length > 0 && <div className="grid auto-rows-fr grid-cols-2 gap-2">{quickItems.slice(0, 6).map(quickTile)}</div>}
        </div>
      ) : (
        quickItems.length > 0 && <div className="mt-4 grid grid-cols-2 gap-2 lg:grid-cols-4">{quickItems.map(quickTile)}</div>
      )}

      <RecapBanner />

      {emptyRemote && <DiscoverSource source={filter} />}

      {showDiscovery && (
        <>
          <FridayBanner mix={fridayMix} names={topArtists.slice(0, 3).map((a) => a.name)} />

          {(filter === 'all' || filter === 'youtube') && <MoodRow />}

          {topArtists.length === 0 ? (
            <div className="mt-6 rounded-2xl bg-surface2/45 p-7">
              <h2 className="text-xl font-bold text-fg">{tx('Здесь появятся твои миксы', 'Your mixes will show up here')}</h2>
              <p className="mt-1.5 max-w-xl text-[15px] leading-relaxed text-muted">
                {tx('Послушай или лайкни треки хотя бы трёх исполнителей, и SoundHub соберёт миксы и радио под твой вкус.', 'Play or like tracks by at least three artists and SoundHub will build mixes and radio around your taste.')}
              </p>
              <div className="mt-4 flex flex-wrap gap-2">
                <button onClick={() => navigate({ name: 'search' })} className="accent-btn flex h-10 items-center gap-2 rounded-full px-5 text-sm font-bold">
                  <Search size={15} /> {tx('Найти музыку', 'Find music')}
                </button>
                <button
                  onClick={() => useImporter.getState().openModal('soundcloud')}
                  className="flex h-10 items-center gap-2 rounded-full bg-surface2/70 px-5 text-sm font-semibold transition hover:bg-surface2"
                >
                  <ListMusic size={15} /> {tx('Импорт лайков и плейлистов', 'Import likes & playlists')}
                </button>
              </div>
            </div>
          ) : (
          <>
          {/* Made For You: Daily Mix #1-4 + Discover Weekly */}
          <Section title={madeForYouTitle}>
            <HScroll>
              {[...dailyMixes, ...thisIsMixes.slice(0, 2)].map((mix) => (
                <MixShelfCard key={mix.id} mix={mix} />
              ))}
            </HScroll>
          </Section>

          <Section title={tx('Твои миксы под настроение', 'Your mood mixes')}>
            <HScroll>
              {moodMixes.map((mix) => (
                <MixShelfCard key={mix.id} mix={mix} />
              ))}
            </HScroll>
          </Section>

          {/* Recommended Radio Stations */}
          <Section title={tx('Радио по артисту', 'Artist radio')}>
            <HScroll>
              {topArtists.slice(0, 7).map((a, i) => {
                const pair = STATION_COLORS[i % STATION_COLORS.length]
                const mates = topArtists
                  .slice(0, 8)
                  .filter((x) => x.name !== a.name)
                  .slice(0, 2)
                  .map((x) => x.name)
                return (
                  <button
                    key={`station:${a.name}`}
                    className={cx(SHELF_ITEM, 'text-center')}
                    onClick={() =>
                      navigate({
                        name: 'mix',
                        mix: {
                          id: `station-${a.name.toLowerCase().replace(/[^a-z0-9а-яё]+/gi, '-')}`,
                          kind: 'daily',
                          title: `${a.name} Radio`,
                          subtitle: tx('Волна треков в стиле {0}', 'Non-stop radio inspired by {0}', a.name),
                          color: pair,
                          cover: getArtistCover(a.name, a.cover),
                          seedArtists: [a.name, ...mates]
                        }
                      })
                    }
                  >
                    <div className="relative">
                      <Cover src={getArtistCover(a.name, a.cover)} seed={a.name} iconSize={34} className="aspect-square w-full rounded-full" />
                      <span className="accent-btn absolute bottom-1 right-1 grid h-10 w-10 translate-y-2 place-items-center rounded-full opacity-0 transition group-hover:translate-y-0 group-hover:opacity-100">
                        <Play size={17} fill="currentColor" className="ml-0.5" />
                      </span>
                    </div>
                    <div className="mt-2.5 truncate text-[15px] font-semibold text-fg">{a.name}</div>
                    <div className="mt-0.5 truncate text-[13px] text-muted">{mates.join(', ')}</div>
                  </button>
                )
              })}
            </HScroll>
          </Section>

          {/* Similar to Top Artist */}
          {leadArtist && similarArtists.length > 0 && (
            <Section title={tx('Похоже на: {0}', 'More like {0}', leadArtist.name)}>
              <HScroll>
                {similarArtists.map((a, i) => (
                  <button
                    key={`sim:${a.name}`}
                    onClick={() => navigate({ name: 'artist', artistName: a.name })}
                    className="group w-[184px] shrink-0 rounded-2xl p-3 text-left transition hover:bg-surface2/50"
                  >
                    <div className="relative aspect-square overflow-hidden rounded-xl shadow-lg shadow-black/40">
                      <Cover
                        src={getArtistCover(a.name, a.cover)}
                        seed={a.name + i}
                        iconSize={36}
                        className="h-full w-full transition duration-500 group-hover:scale-105"
                      />
                      <span className="accent-btn absolute bottom-2.5 right-2.5 grid h-10 w-10 translate-y-2 place-items-center rounded-full opacity-0 shadow-xl transition group-hover:translate-y-0 group-hover:opacity-100">
                        <Play size={16} fill="currentColor" className="ml-0.5" />
                      </span>
                    </div>
                    <div className="mt-2.5 truncate text-sm font-bold text-fg">{a.name}</div>
                    <div className="mt-0.5 truncate text-xs text-muted">{tx('Исполнитель', 'Artist')}</div>
                  </button>
                ))}
              </HScroll>
            </Section>
          )}

          {/* Best Of Artists: THIS IS ... (never empty: at least MIN_TASTE_ARTISTS artists here) */}
          <Section title={tx('Лучшие треки', 'Best of artists')}>
            <HScroll>
              {thisIsMixes.slice(2).map((mix) => (
                <MixShelfCard key={mix.id} mix={mix} />
              ))}
            </HScroll>
          </Section>

          {/* Favorite Artists circle row */}
          <Section title={tx('Любимые исполнители', 'Favorite artists')}>
            <HScroll>
              {topArtists.slice(0, 10).map((a) => (
                <button
                  key={`circle:${a.name}`}
                  onClick={() => navigate({ name: 'artist', artistName: a.name })}
                  className="group flex w-[148px] shrink-0 flex-col items-center rounded-2xl p-3 text-center transition hover:bg-surface2/50"
                >
                  <div className="h-[116px] w-[116px] overflow-hidden rounded-full shadow-lg shadow-black/40 ring-1 ring-fg/10 transition duration-500 group-hover:scale-105">
                    <Cover
                      src={getArtistCover(a.name, a.cover)}
                      seed={a.name}
                      iconSize={34}
                      className="h-full w-full"
                    />
                  </div>
                  <div className="mt-2.5 w-full truncate text-sm font-bold text-fg">{a.name}</div>
                  <div className="text-[11px] text-muted">{tx('Исполнитель', 'Artist')}</div>
                </button>
              ))}
            </HScroll>
          </Section>
          </>
          )}
        </>
      )}

      {/* Auto-synced playlists from YouTube Music & SoundCloud */}
      {shownSynced.length > 0 && (
        <Section
          title={tx('Твои плейлисты из YT Music и SoundCloud', 'Your YT Music & SoundCloud Playlists')}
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
                  {p.subtitle || (p.trackCount ? `${p.trackCount} ${tx('треков', 'tracks')}` : SOURCES[p.source].label)}
                </div>
              </button>
            ))}
          </HScroll>
        </Section>
      )}

      {loaded && tracks.length === 0 && jump.length === 0 && !showDiscovery ? (
        <Welcome />
      ) : (
        jump.length > 0 && (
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
        )
      )}
    </div>
    <HomeAside />
    </div>
  )
}
