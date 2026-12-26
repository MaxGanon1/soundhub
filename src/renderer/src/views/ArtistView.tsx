import { type ReactNode, useEffect, useMemo, useRef, useState } from 'react'
import { Heart, Loader2, Pause, Play, Radio, Shuffle } from 'lucide-react'
import type { AlbumSummary, ArtistProfile, ArtistTopTracks, Track } from '@shared/types'
import { splitArtists } from '@renderer/components/ArtistLinks'
import { SourceIcon } from '@renderer/components/SourceIcon'
import { TrackList } from '@renderer/components/TrackList'
import { Cover, HScroll, IconButton, Section } from '@renderer/components/ui'
import { extractPalette, rgbCss, type Rgb } from '@renderer/lib/colors'
import { cx, fmtCount } from '@renderer/lib/format'
import { useT } from '@renderer/lib/i18n'
import { SOURCES } from '@renderer/lib/sources'
import { useLibrary } from '@renderer/store/library'
import { usePlayer } from '@renderer/store/player'
import { useUI } from '@renderer/store/ui'

const SHORT_LIST = 5

type ArtistTab = 'youtube' | 'soundcloud' | 'local'
type DiscTab = 'popular' | 'album' | 'single'

/** One tile of any shelf on the page. */
function Tile({
  art,
  title,
  sub,
  wide,
  round,
  onClick,
  play
}: {
  art: ReactNode
  title: string
  sub?: string
  wide?: boolean
  round?: boolean
  onClick: () => void
  play?: boolean
}): JSX.Element {
  return (
    <button
      onClick={onClick}
      title={title}
      className={cx('group flex shrink-0 flex-col justify-start rounded-xl p-3 text-left transition hover:bg-surface2/50', wide ? 'w-[264px]' : 'w-[192px]')}
    >
      <div
        className={cx(
          'relative w-full overflow-hidden shadow-lg shadow-black/40',
          wide ? 'aspect-video' : 'aspect-square',
          round ? 'rounded-full' : 'rounded-lg'
        )}
      >
        {art}
        {play && (
          <span className="accent-btn absolute bottom-2 right-2 grid h-11 w-11 translate-y-2 place-items-center rounded-full opacity-0 shadow-xl transition group-hover:translate-y-0 group-hover:opacity-100 group-focus-visible:translate-y-0 group-focus-visible:opacity-100">
            <Play size={18} fill="currentColor" className="ml-0.5" />
          </span>
        )}
      </div>
      <div className="mt-3 w-full truncate text-[15px] font-semibold text-fg">{title}</div>
      {sub && <div className="mt-0.5 line-clamp-2 text-[13px] text-muted">{sub}</div>}
    </button>
  )
}

export function ArtistView({ artistId, artistName }: { artistId?: string; artistName: string }): JSX.Element {
  const { t, lang } = useT()
  const ru = lang === 'ru'
  const navigate = useUI((s) => s.navigate)
  const localTracks = useLibrary((s) => s.tracks)
  const playing = usePlayer((s) => s.playing)
  const ctxName = usePlayer((s) => s.context?.name)

  const [meta, setMeta] = useState<Pick<ArtistProfile, 'name' | 'cover' | 'fans'> & { albums: AlbumSummary[] } | null>(null)
  const [ytTracks, setYtTracks] = useState<Track[] | null>(null)
  const [ytLoading, setYtLoading] = useState(false)
  const [ytError, setYtError] = useState<string | null>(null)
  const [extra, setExtra] = useState<Omit<ArtistTopTracks, 'tracks'>>({})
  const [discTab, setDiscTab] = useState<DiscTab>('popular')
  const [likedOpen, setLikedOpen] = useState(false)
  const [aboutOpen, setAboutOpen] = useState(false)
  const [stuck, setStuck] = useState(false)
  const actionsRef = useRef<HTMLDivElement>(null)
  const likedIds = useLibrary((s) => s.likedIds)
  const byId = useLibrary((s) => s.byId)
  const remoteTracks = useLibrary((s) => s.remoteTracks)
  const [scTracks, setScTracks] = useState<Track[] | null>(null)
  const [scLoading, setScLoading] = useState(false)
  const [scError, setScError] = useState<string | null>(null)
  const [scWanted, setScWanted] = useState(false)
  const [expanded, setExpanded] = useState(false)
  const [sourceTab, setSourceTab] = useState<ArtistTab>('youtube')
  const [featSearchTracks, setFeatSearchTracks] = useState<Track[]>([])
  const [tint, setTint] = useState<Rgb | null>(null)

  const matchingLocal = useMemo(() => {
    const target = artistName.toLowerCase()
    return localTracks.filter((tr) => tr.artist.toLowerCase().includes(target))
  }, [localTracks, artistName])

  useEffect(() => {
    let alive = true
    setMeta(null)
    setScTracks(null)
    setScError(null)
    setScLoading(false)
    setScWanted(false)
    setExtra({})
    setDiscTab('popular')
    setLikedOpen(false)
    setAboutOpen(false)
    setYtTracks(null)
    setYtError(null)
    setYtLoading(false)
    setFeatSearchTracks([])
    setSourceTab('youtube')
    window.soundhub.catalog
      .getArtist({ id: artistId, name: artistName })
      .then((res) => {
        if (!alive) return
        setMeta({ name: res.name, cover: res.cover, fans: res.fans, albums: res.albums ?? [] })
      })
      .catch(() => undefined)
    return () => {
      alive = false
    }
  }, [artistId, artistName])

  useEffect(() => {
    const name = artistName.trim()
    if (!name) return
    let alive = true
    setYtLoading(true)
    const load = async (): Promise<void> => {
      const top = await window.soundhub.catalog.getArtistTop(name).catch(() => null)
      if (!alive) return
      if (top?.tracks.length) {
        const { tracks, ...rest } = top
        setExtra(rest)
        setYtTracks(tracks)
        return
      }
      const res = await window.soundhub.search.online({ query: name, sources: ['youtube'], limit: 20 })
      if (!alive) return
      setYtTracks(res.tracks)
      if (res.errors.youtube) setYtError(res.errors.youtube)
    }
    load()
      .catch((e: Error) => {
        if (!alive) return
        setYtTracks([])
        setYtError(e.message)
      })
      .finally(() => {
        if (alive) setYtLoading(false)
      })
    window.soundhub.search
      .online({ query: `${name} feat`, sources: ['youtube'], limit: 15 })
      .then((res) => {
        if (alive) setFeatSearchTracks(res.tracks)
      })
      .catch(() => undefined)
    return () => {
      alive = false
    }
  }, [artistName])

  // SoundCloud loads the first time its tab is opened and survives tab switches.
  useEffect(() => {
    const name = artistName.trim()
    if (!scWanted || !name) return
    let alive = true
    setScLoading(true)
    window.soundhub.search
      .online({ query: name, sources: ['soundcloud'], limit: 20 })
      .then((res) => {
        if (!alive) return
        setScTracks(res.tracks)
        if (res.errors.soundcloud) setScError(res.errors.soundcloud)
      })
      .catch((e: Error) => {
        if (!alive) return
        setScTracks([])
        setScError(e.message)
      })
      .finally(() => {
        if (alive) setScLoading(false)
      })
    return () => {
      alive = false
    }
  }, [scWanted, artistName])

  useEffect(() => setExpanded(false), [artistName, sourceTab])

  // The compact bar with the name appears once the big play button scrolls away.
  useEffect(() => {
    const el = actionsRef.current
    if (!el) return
    const io = new IntersectionObserver(([e]) => setStuck(!e.isIntersecting && e.boundingClientRect.top < 100))
    io.observe(el)
    return () => io.disconnect()
  }, [])

  const heroCover =
    meta?.cover ??
    ytTracks?.find((tr) => tr.cover)?.cover ??
    scTracks?.find((tr) => tr.cover)?.cover ??
    matchingLocal.find((tr) => tr.cover)?.cover

  useEffect(() => {
    let alive = true
    setTint(null)
    if (heroCover) extractPalette(heroCover).then((p) => alive && setTint(p[0])).catch(() => undefined)
    return () => {
      alive = false
    }
  }, [heroCover])

  const displayName = meta?.name ?? artistName
  const shownTracks =
    sourceTab === 'youtube' ? (ytTracks ?? []) : sourceTab === 'soundcloud' ? (scTracks ?? []) : matchingLocal
  const featTracks = useMemo(() => {
    const target = displayName.toLowerCase().trim()
    if (!target) return []
    const norm = (s: string): string => s.toLowerCase().replace(/[^a-z0-9а-яё]+/gi, '')
    const normTarget = norm(target)
    const seenIds = new Set<string>()
    const seenTitles = new Set<string>()
    const out: Track[] = []
    const pool = [...(ytTracks ?? []), ...featSearchTracks, ...(scTracks ?? [])]
    for (const tr of pool) {
      if (!tr?.id || seenIds.has(tr.id)) continue
      const titleLow = tr.title.toLowerCase()
      const artistLow = tr.artist.toLowerCase()
      const mentionsArtist =
        norm(artistLow).includes(normTarget) || norm(titleLow).includes(normTarget)
      if (!mentionsArtist) continue
      const isCollab =
        splitArtists(tr.artist).length > 1 ||
        (/\b(?:feat\.?|ft\.?|featuring|при уч\.?|×)\b|\s+x\s+/i.test(`${tr.title} ${tr.artist}`) &&
          artistLow !== target)
      if (!isCollab) continue
      const tKey = norm(tr.title)
      if (seenTitles.has(tKey)) continue
      seenIds.add(tr.id)
      seenTitles.add(tKey)
      out.push(tr)
      if (out.length >= 16) break
    }
    return out
  }, [displayName, ytTracks, featSearchTracks, scTracks])
  const contextLabel = `${displayName} (${SOURCES[sourceTab].label})`
  const live = ctxName === contextLabel && playing
  const color = tint ? rgbCss(tint, 0.58) : 'rgb(var(--accent) / 0.25)'

  const listeners = extra.monthlyListeners
  const listenersText = listeners
    ? ru
      ? `${fmtCount(listeners)} слушателей за месяц`
      : `${fmtCount(listeners)} monthly listeners`
    : meta?.fans
      ? t('artist.fans', { n: meta.fans.toLocaleString() })
      : ''

  const likedTracks = useMemo(() => {
    const target = displayName.toLowerCase()
    return likedIds
      .map((id) => byId[id] ?? remoteTracks[id])
      .filter(
        (tr): tr is Track =>
          Boolean(tr) && (tr.artist.toLowerCase() === target || splitArtists(tr.artist).some((a) => a.toLowerCase() === target))
      )
  }, [likedIds, byId, remoteTracks, displayName])

  const albums = useMemo(
    () => [...(meta?.albums ?? [])].sort((a, b) => (b.releaseDate ?? '').localeCompare(a.releaseDate ?? '')),
    [meta]
  )
  const latest = albums[0]
  const discography = useMemo(() => {
    if (discTab === 'album') return albums.filter((a) => a.kind === 'album')
    if (discTab === 'single') return albums.filter((a) => a.kind !== 'album')
    const rest = albums.slice(1).sort((a, b) => (b.fans ?? 0) - (a.fans ?? 0))
    return albums.length ? [albums[0], ...rest].slice(0, 12) : []
  }, [albums, discTab])
  const kindName = (a: AlbumSummary): string =>
    a.kind === 'single' ? (ru ? 'Сингл' : 'Single') : a.kind === 'ep' ? 'EP' : ru ? 'Альбом' : 'Album'
  const openAlbum = (a: AlbumSummary): void => navigate({ name: 'online-album', albumId: a.id, title: a.name })

  const tabs: ArtistTab[] = matchingLocal.length > 0 ? ['youtube', 'soundcloud', 'local'] : ['youtube', 'soundcloud']
  const discTabs: { id: DiscTab; label: string }[] = [
    { id: 'popular', label: ru ? 'Популярные релизы' : 'Popular releases' },
    ...(albums.some((a) => a.kind === 'album') ? [{ id: 'album' as const, label: ru ? 'Альбомы' : 'Albums' }] : []),
    ...(albums.some((a) => a.kind !== 'album') ? [{ id: 'single' as const, label: ru ? 'Синглы и EP' : 'Singles & EPs' }] : [])
  ]

  const playAll = (): void =>
    live ? usePlayer.getState().toggle() : usePlayer.getState().playQueue(shownTracks, 0, { name: contextLabel })
  const radioSeed = shownTracks[0] ?? ytTracks?.[0] ?? scTracks?.[0]
  const startRadio = (): void => {
    if (radioSeed) void usePlayer.getState().startTrackRadio(radioSeed)
  }
  const playLabel = live ? t('player.pause') : t('player.play')
  const related = extra.related ?? []
  const videos = extra.videos ?? []
  const photo = extra.photo ?? heroCover

  return (
    <div className="pb-12">
      <div className="sticky top-0 z-20 h-0">
        <div
          aria-hidden={!stuck}
          className={cx(
            'flex h-16 items-center gap-3 border-b border-fg/10 bg-surface px-6 transition duration-200',
            stuck ? 'opacity-100' : 'pointer-events-none invisible opacity-0'
          )}
        >
          <button
            onClick={playAll}
            disabled={!shownTracks.length}
            aria-label={playLabel}
            className="accent-btn grid h-11 w-11 shrink-0 place-items-center rounded-full disabled:opacity-40"
          >
            {live ? <Pause size={19} fill="currentColor" /> : <Play size={19} fill="currentColor" className="ml-0.5" />}
          </button>
          <span className="truncate text-2xl font-bold tracking-tight">{displayName}</span>
        </div>
      </div>

      <div
        className="px-6 pt-12 transition-colors duration-700"
        style={{ background: `linear-gradient(180deg, ${color} 0%, transparent 100%)` }}
      >
        <div className="flex items-center gap-7">
          <Cover
            src={heroCover}
            seed={displayName}
            iconSize={72}
            className="h-44 w-44 shrink-0 rounded-full shadow-2xl shadow-black/50 xl:h-56 xl:w-56"
          />
          <div className="min-w-0 flex-1" style={{ containerType: 'inline-size' }}>
            <div className="text-sm font-semibold text-fg/80">{t('artist.label')}</div>
            <h1
              title={displayName}
              className="truncate pb-2 font-black leading-[1.1] tracking-tight"
              style={{ fontSize: `clamp(2.25rem, ${Math.round(165 / Math.max(displayName.length, 1))}cqw, 6rem)` }}
            >
              {displayName}
            </h1>
            {listenersText && <div className="mt-1 text-[15px] font-medium text-fg/85">{listenersText}</div>}
          </div>
        </div>

        <div ref={actionsRef} className="flex items-center gap-5 pb-4 pt-8">
          <button
            onClick={playAll}
            disabled={!shownTracks.length}
            aria-label={playLabel}
            className="accent-btn grid h-14 w-14 place-items-center rounded-full shadow-xl disabled:opacity-40"
          >
            {live ? <Pause size={24} fill="currentColor" /> : <Play size={24} fill="currentColor" className="ml-1" />}
          </button>
          {latest && (
            <button
              onClick={() => openAlbum(latest)}
              title={`${ru ? 'Последний релиз' : 'Latest release'}: ${latest.name}`}
              className="h-12 w-10 overflow-hidden rounded-lg p-0.5 ring-2 ring-fg/40 transition hover:scale-105 hover:ring-fg/80"
            >
              <Cover src={latest.cover} seed={latest.name} iconSize={16} className="h-full w-full rounded-md" />
            </button>
          )}
          <IconButton
            title={t('col.shufflePlay')}
            disabled={!shownTracks.length}
            className="h-10 w-10"
            onClick={() => {
              usePlayer.setState({ shuffle: true })
              usePlayer.getState().playQueue(shownTracks, Math.floor(Math.random() * shownTracks.length), { name: contextLabel })
            }}
          >
            <Shuffle size={26} />
          </IconButton>
          <button
            onClick={startRadio}
            disabled={!radioSeed}
            className="flex h-9 items-center gap-2 rounded-full border border-fg/40 px-4 text-sm font-bold transition hover:border-fg disabled:opacity-40"
          >
            <Radio size={16} /> {t('artist.radio')}
          </button>
        </div>
      </div>

      <div className="px-6">
        <Section
          title={t('artist.topTracks')}
          className="mt-4"
          action={
            <div className="flex items-center gap-4">
              {tabs.map((id) => (
                <button
                  key={id}
                  aria-pressed={sourceTab === id}
                  onClick={() => {
                    setSourceTab(id)
                    if (id === 'soundcloud') setScWanted(true)
                  }}
                  className={cx(
                    'flex h-8 items-center gap-1.5 text-[13px] font-semibold transition',
                    sourceTab === id ? 'text-fg' : 'text-muted hover:text-fg'
                  )}
                >
                  <SourceIcon source={id} size={14} />
                  {SOURCES[id].label}
                </button>
              ))}
            </div>
          }
        >
          {(ytLoading && sourceTab === 'youtube') || (scLoading && sourceTab === 'soundcloud') ? (
            <div className="flex items-center gap-3 py-12 text-sm text-muted">
              <Loader2 size={20} className="animate-spin text-accent" />
              {t('artist.loading')}
            </div>
          ) : shownTracks.length > 0 ? (
            <>
              <div className="-mx-3">
                <TrackList
                  tracks={shownTracks}
                  limit={expanded ? undefined : SHORT_LIST}
                  context={{ name: contextLabel }}
                  showAlbum={sourceTab === 'local'}
                  showPlays={shownTracks.some((tr) => tr.playCount)}
                />
              </div>
              {shownTracks.length > SHORT_LIST && (
                <button
                  onClick={() => setExpanded((v) => !v)}
                  className="mt-2 h-9 px-1 text-sm font-bold text-muted transition hover:text-fg"
                >
                  {expanded ? (ru ? 'Свернуть' : 'Show less') : ru ? 'Ещё' : 'Show more'}
                </button>
              )}
            </>
          ) : (sourceTab === 'soundcloud' && scError) || (sourceTab === 'youtube' && ytError) ? (
            <div className="rounded-xl border border-amber-400/25 bg-amber-400/10 p-4 text-sm text-amber-100">
              {sourceTab === 'soundcloud' ? scError : ytError}
            </div>
          ) : (
            <div className="py-12 text-sm text-muted">{t('artist.noTracks')}</div>
          )}
        </Section>

        {(likedTracks.length > 0 || latest) && (
          <div className="grid gap-x-8 lg:grid-cols-2">
            {likedTracks.length > 0 && (
              <Section title={ru ? 'Тебе понравилось' : 'Liked by you'}>
                <button
                  onClick={() => setLikedOpen((v) => !v)}
                  aria-expanded={likedOpen}
                  className="-mx-3 flex w-[calc(100%+1.5rem)] items-center gap-4 rounded-xl p-3 text-left transition hover:bg-surface2/50"
                >
                  <span className="relative shrink-0">
                    <Cover src={heroCover} seed={displayName} className="h-20 w-20 rounded-full" />
                    <span className="accent-btn absolute -bottom-0.5 -right-0.5 grid h-7 w-7 place-items-center rounded-full">
                      <Heart size={14} fill="currentColor" />
                    </span>
                  </span>
                  <span className="min-w-0">
                    <span className="block truncate font-semibold">
                      {ru ? `Любимых треков: ${likedTracks.length}` : `Liked tracks: ${likedTracks.length}`}
                    </span>
                    <span className="mt-0.5 block truncate text-sm text-muted">
                      {likedOpen ? (ru ? 'Скрыть список' : 'Hide list') : likedTracks.slice(0, 3).map((tr) => tr.title).join(', ')}
                    </span>
                  </span>
                </button>
              </Section>
            )}
            {latest && (
              <Section title={ru ? 'Последний релиз' : 'Latest release'}>
                <button
                  onClick={() => openAlbum(latest)}
                  className="-mx-3 flex w-[calc(100%+1.5rem)] items-center gap-4 rounded-xl p-3 text-left transition hover:bg-surface2/50"
                >
                  <Cover src={latest.cover} seed={latest.name} className="h-20 w-20 shrink-0 rounded-lg" />
                  <span className="min-w-0">
                    <span className="block truncate font-semibold">{latest.name}</span>
                    <span className="mt-0.5 block text-sm text-muted">
                      {[kindName(latest), latest.year].filter(Boolean).join(' • ')}
                    </span>
                  </span>
                </button>
              </Section>
            )}
          </div>
        )}
        {likedOpen && likedTracks.length > 0 && (
          <div className="-mx-3 mt-2">
            <TrackList
              tracks={likedTracks}
              context={{ name: `${displayName} • ${ru ? 'Любимые' : 'Liked'}` }}
              showAlbum={false}
            />
          </div>
        )}

        {albums.length > 0 && (
          <Section title={ru ? 'Музыка' : 'Discography'}>
            <div className="mb-2 flex flex-wrap gap-2">
              {discTabs.map((d) => (
                <button
                  key={d.id}
                  aria-pressed={discTab === d.id}
                  onClick={() => setDiscTab(d.id)}
                  className={cx(
                    'h-8 rounded-full px-3.5 text-[13px] font-semibold transition',
                    discTab === d.id ? 'bg-fg text-canvas' : 'bg-surface2/70 text-fg hover:bg-surface2'
                  )}
                >
                  {d.label}
                </button>
              ))}
            </div>
            <HScroll key={discTab}>
              {discography.map((a) => (
                <Tile
                  key={a.id}
                  title={a.name}
                  sub={[a === latest ? (ru ? 'Последний релиз' : 'Latest release') : a.year, kindName(a)].filter(Boolean).join(' • ')}
                  onClick={() => openAlbum(a)}
                  art={<Cover src={a.cover} seed={a.name} iconSize={36} className="h-full w-full" />}
                />
              ))}
            </HScroll>
          </Section>
        )}

        {ytTracks && ytTracks.length > 0 && (
          <Section title={ru ? `${displayName} и не только` : `Featuring ${displayName}`}>
            <HScroll>
              <Tile
                play
                title={ru ? `Лучшее: ${displayName}` : `Best of ${displayName}`}
                sub={ru ? 'Самые популярные треки подряд' : 'The most popular tracks in a row'}
                onClick={() => usePlayer.getState().playQueue(ytTracks, 0, { name: `${displayName} (${SOURCES.youtube.label})` })}
                art={
                  <>
                    <Cover src={heroCover} seed={displayName} className="h-full w-full" />
                    <span className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/20 to-transparent" />
                    <span className="absolute bottom-3 left-3 right-14 text-white">
                      <span className="block text-xs font-semibold">{ru ? 'Лучшее' : 'Best of'}</span>
                      <span className="line-clamp-2 text-lg font-black leading-tight">{displayName}</span>
                    </span>
                  </>
                }
              />
              <Tile
                play
                title={ru ? `${displayName}: радио` : `${displayName} radio`}
                sub={
                  related.length
                    ? `${related.slice(0, 3).map((a) => a.name).join(', ')}${ru ? ' и другие' : ' and more'}`
                    : ru ? 'Похожая музыка без остановки' : 'Similar music, non-stop'
                }
                onClick={startRadio}
                art={
                  <span className="absolute inset-0 text-white" style={{ background: tint ? rgbCss(tint) : 'rgb(var(--accent))' }}>
                    <span className="absolute inset-0 bg-black/25" />
                    {related[0] && <Cover src={related[0].cover} seed={related[0].name} className="absolute -left-5 top-[26%] h-[42%] w-[42%] rounded-full" />}
                    {related[1] && <Cover src={related[1].cover} seed={related[1].name} className="absolute -right-5 top-[26%] h-[42%] w-[42%] rounded-full" />}
                    <Cover src={heroCover} seed={displayName} className="absolute left-[21%] top-[15%] h-[58%] w-[58%] rounded-full shadow-xl" />
                    <span className="absolute bottom-2.5 left-3 right-14 truncate text-lg font-black">{ru ? 'Радио' : 'Radio'}</span>
                  </span>
                }
              />
            </HScroll>
          </Section>
        )}

        {videos.length > 0 && (
          <Section title={ru ? 'Клипы' : 'Music videos'}>
            <HScroll>
              {videos.map((v, i) => (
                <Tile
                  key={v.id}
                  wide
                  play
                  title={v.title}
                  sub={v.playCount ? `${fmtCount(v.playCount)} ${ru ? 'просмотров' : 'views'}` : v.artist}
                  onClick={() => usePlayer.getState().playQueue(videos, i, { name: `${displayName} • ${ru ? 'Клипы' : 'Videos'}` })}
                  art={<Cover src={v.cover} seed={v.title} iconSize={36} className="h-full w-full" />}
                />
              ))}
            </HScroll>
          </Section>
        )}

        {featTracks.length > 0 && (
          <Section title={ru ? 'Фиты и совместные треки' : 'Features & Collabs'}>
            <HScroll>
              {featTracks.map((tr, i) => (
                <Tile
                  key={tr.id}
                  play
                  title={tr.title}
                  sub={tr.artist}
                  onClick={() => usePlayer.getState().playQueue(featTracks, i, { name: `${displayName} • ${ru ? 'Фиты' : 'Features'}` })}
                  art={<Cover src={tr.cover} seed={tr.title} iconSize={36} className="h-full w-full" />}
                />
              ))}
            </HScroll>
          </Section>
        )}

        {related.length > 0 && (
          <Section title={ru ? 'Поклонникам также нравится' : 'Fans also like'}>
            <HScroll>
              {related.map((a) => (
                <Tile
                  key={a.name}
                  round
                  title={a.name}
                  sub={t('artist.label')}
                  onClick={() => navigate({ name: 'artist', artistName: a.name })}
                  art={<Cover src={a.cover} seed={a.name} iconSize={36} className="h-full w-full" />}
                />
              ))}
            </HScroll>
          </Section>
        )}

        {extra.about && (
          <Section title={ru ? 'Об исполнителе' : 'About'}>
            <button
              onClick={() => setAboutOpen((v) => !v)}
              aria-expanded={aboutOpen}
              className="relative block w-full max-w-[860px] overflow-hidden rounded-xl text-left text-white"
            >
              <Cover src={photo} seed={displayName} iconSize={64} className="absolute inset-0 h-full w-full" />
              <span className="absolute inset-0 bg-gradient-to-t from-black/90 via-black/60 to-black/10" />
              <span className="relative block px-7 pb-7 pt-56">
                {listenersText && <span className="block text-lg font-bold">{listenersText}</span>}
                <span className={cx('mt-2 block whitespace-pre-line text-[15px] leading-relaxed text-white/85', !aboutOpen && 'line-clamp-3')}>
                  {extra.about}
                </span>
              </span>
            </button>
          </Section>
        )}
      </div>
    </div>
  )
}
