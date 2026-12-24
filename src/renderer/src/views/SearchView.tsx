import { useEffect, useMemo, useRef, useState } from 'react'
import { AlertTriangle, Link2, ListPlus, Loader2, Pause, Play, SearchX } from 'lucide-react'
import type { SpotifyImportResult, Track } from '@shared/types'
import { CollectionCard } from '@renderer/components/CollectionCard'
import { SourceIcon } from '@renderer/components/SourceIcon'
import { SourcePills } from '@renderer/components/SourcePills'
import { TrackList } from '@renderer/components/TrackList'
import { Cover, HScroll, Section, SourceBadge } from '@renderer/components/ui'
import { useCollections } from '@renderer/hooks/useCollections'
import { matchesFilter } from '@renderer/lib/collections'
import { cx } from '@renderer/lib/format'
import { useT } from '@renderer/lib/i18n'
import { SOURCES } from '@renderer/lib/sources'
import { useLibrary } from '@renderer/store/library'
import { usePlayer, useCurrentTrack } from '@renderer/store/player'
import { useSpotify } from '@renderer/store/spotify'
import { toast, useUI } from '@renderer/store/ui'
import { useYtDlp } from '@renderer/store/ytdlp'

function isDirectUrl(q: string): boolean {
  return /^(https?:\/\/|spotify:)/i.test(q.trim())
}

function isSpotifyUrl(q: string): boolean {
  return /^(https?:\/\/open\.spotify\.com\/|spotify:(playlist|album|artist|track):)/i.test(q.trim())
}

function SkeletonRows(): JSX.Element {
  return (
    <div className="space-y-2">
      {[0, 1, 2, 3].map((i) => (
        <div key={i} className="flex animate-pulse items-center gap-4 rounded-xl px-3 py-2">
          <div className="h-10 w-10 rounded-md bg-fg/10" />
          <div className="flex-1 space-y-2">
            <div className="h-3.5 w-1/3 rounded bg-fg/10" />
            <div className="h-2.5 w-1/5 rounded bg-fg/[0.07]" />
          </div>
          <div className="h-5 w-16 rounded-full bg-fg/10" />
        </div>
      ))}
    </div>
  )
}

export function SearchView(): JSX.Element {
  const { t } = useT()
  const query = useUI((s) => s.searchQuery)
  const searchTrigger = useUI((s) => s.searchTrigger)
  const onlineCache = useUI((s) => s.onlineCache)
  const setOnlineCache = useUI((s) => s.setOnlineCache)
  const filter = useUI((s) => s.filter)
  const setFilter = useUI((s) => s.setFilter)
  const navigate = useUI((s) => s.navigate)
  const tracks = useLibrary((s) => s.tracks)
  const { albums, artists: localArtists } = useCollections()
  const current = useCurrentTrack()
  const playing = usePlayer((s) => s.playing)
  const { playQueue, toggle } = usePlayer.getState()
  const ytdlpStatus = useYtDlp((s) => s.status)
  const openImportModal = useSpotify((s) => s.setImportModalOpen)

  const [onlineTracks, setOnlineTracks] = useState<Track[]>([])
  const [spotifyImport, setSpotifyImport] = useState<SpotifyImportResult | null>(null)
  const [onlineErrors, setOnlineErrors] = useState<Partial<Record<'soundcloud' | 'spotify' | 'youtube', string>>>({})
  const [onlineLoading, setOnlineLoading] = useState(false)
  const reqIdRef = useRef(0)

  const trimmed = query.trim()
  const tokens = useMemo(() => trimmed.toLowerCase().split(/\s+/).filter(Boolean), [trimmed])
  const directSpotify = isSpotifyUrl(trimmed)
  const directYt = /^https?:\/\/(?:www\.|music\.|m\.)?(?:youtube\.com|youtu\.be)\//i.test(trimmed)

  const onlineSources = useMemo<('soundcloud' | 'spotify' | 'youtube')[]>(() => {
    if (directSpotify) return ['spotify']
    if (directYt) return ['youtube']
    if (filter === 'youtube') return ['youtube']
    if (filter === 'soundcloud') return ['soundcloud']
    if (filter === 'all') return ['youtube', 'soundcloud']
    return []
  }, [filter, directSpotify, directYt])

  const cacheKey = `${onlineSources.join(',')}:${trimmed.toLowerCase()}`

  const localRes = useMemo(() => {
    if (!tokens.length || isDirectUrl(trimmed)) return { tracks: [] as Track[], albums: [], artists: [] }
    if (filter !== 'all' && filter !== 'local') return { tracks: [] as Track[], albums: [], artists: [] }
    const m = (s: string): boolean => tokens.every((tok) => s.includes(tok))
    return {
      tracks: tracks
        .filter((tr) => tr.source === 'local' && m(`${tr.title} ${tr.artist} ${tr.album ?? ''}`.toLowerCase()))
        .slice(0, 100),
      albums: albums.filter((a) => matchesFilter(a, filter) && m(`${a.name} ${a.subtitle}`.toLowerCase())).slice(0, 24),
      artists: localArtists.filter((a) => matchesFilter(a, filter) && m(a.name.toLowerCase())).slice(0, 24)
    }
  }, [tokens, trimmed, tracks, albums, localArtists, filter])

  useEffect(() => {
    if (onlineSources.length === 0 || trimmed.length < 2) {
      setOnlineTracks([])
      setSpotifyImport(null)
      setOnlineErrors({})
      setOnlineLoading(false)
      return
    }
    if (onlineCache && onlineCache.key === cacheKey) {
      setOnlineTracks(onlineCache.tracks)
      setSpotifyImport(onlineCache.spotifyImport ?? null)
      setOnlineErrors(onlineCache.errors)
      setOnlineLoading(false)
      return
    }

    const activeSources = onlineSources
    if (activeSources.length === 0) return

    const delay = isDirectUrl(trimmed) || searchTrigger > 0 ? 0 : 420
    const myReq = ++reqIdRef.current
    const timer = window.setTimeout(async () => {
      setOnlineLoading(true)
      setOnlineErrors({})
      setSpotifyImport(null)
      try {
        const res = await window.soundhub.search.online({
          query: trimmed,
          sources: activeSources,
          limit: 20
        })
        if (myReq !== reqIdRef.current) return
        setOnlineTracks(res.tracks)
        setSpotifyImport(res.spotifyImport ?? null)
        setOnlineErrors(res.errors)
        setOnlineCache({
          key: cacheKey,
          tracks: res.tracks,
          errors: res.errors,
          spotifyImport: res.spotifyImport
        })
      } catch (e) {
        if (myReq !== reqIdRef.current) return
        const msg = (e as Error).message
        const errs: Partial<Record<'soundcloud' | 'spotify' | 'youtube', string>> = {}
        for (const s of activeSources) errs[s] = msg
        setOnlineTracks([])
        setSpotifyImport(null)
        setOnlineErrors(errs)
      } finally {
        if (myReq === reqIdRef.current) setOnlineLoading(false)
      }
    }, delay)

    return () => window.clearTimeout(timer)
  }, [trimmed, cacheKey, onlineSources, directSpotify, searchTrigger, ytdlpStatus, onlineCache, setOnlineCache])

  const ytTracks = useMemo(() => onlineTracks.filter((tr) => tr.source === 'youtube'), [onlineTracks])
  const scTracks = useMemo(() => onlineTracks.filter((tr) => tr.source === 'soundcloud'), [onlineTracks])
  const spTracks = useMemo(() => onlineTracks.filter((tr) => tr.source === 'spotify'), [onlineTracks])
  const combinedTracks = useMemo(() => {
    const out: Track[] = []
    if (filter === 'all' || filter === 'local') out.push(...localRes.tracks.slice(0, 3))
    out.push(...onlineTracks.slice(0, 8))
    return out
  }, [filter, localRes.tracks, onlineTracks])

  const topTrack = combinedTracks[0] ?? null
  const hasAny = localRes.tracks.length + localRes.albums.length + localRes.artists.length + onlineTracks.length > 0
  const hasErrors = Object.keys(onlineErrors).length > 0

  const importFoundSpotify = (): void => {
    if (!spotifyImport) return
    useLibrary.getState().rememberTracks(spotifyImport.tracks)
    const id = useLibrary.getState().createPlaylist(
      spotifyImport.name,
      spotifyImport.tracks.map((tr) => tr.id),
      { cover: spotifyImport.cover, sourceUrl: spotifyImport.sourceUrl }
    )
    navigate({ name: 'collection', id })
    toast(`Imported "${spotifyImport.name}" (${spotifyImport.tracks.length} tracks)`, 'success')
  }

  return (
    <div className="px-6 pb-10 pt-5">
      <SourcePills />

      {!trimmed ? (
        <>
          <Section title={t('search.browse')}>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
              {(['youtube', 'soundcloud', 'local'] as const).map((id) => {
                const s = SOURCES[id]
                const desc =
                  id === 'local'
                    ? t('search.localDesc')
                    : id === 'youtube'
                      ? t('search.ytDesc')
                      : t('search.scDesc')
                return (
                  <button
                    key={id}
                    onClick={() => {
                      setFilter(id)
                      setTimeout(() => document.getElementById('global-search')?.focus(), 0)
                    }}
                    className="group relative h-40 overflow-hidden rounded-2xl p-5 text-left transition hover:scale-[1.02]"
                    style={{ background: `linear-gradient(135deg, ${s.color}, ${s.color}55)` }}
                  >
                    <div className="text-xl font-black text-white drop-shadow">{s.label}</div>
                    <div className="mt-1 max-w-[74%] text-xs font-medium text-white/85">{desc}</div>
                    <SourceIcon
                      source={id}
                      size={88}
                      className="absolute -bottom-3 -right-3 rotate-[20deg] opacity-90 shadow-2xl transition group-hover:rotate-[10deg]"
                    />
                  </button>
                )
              })}
            </div>
          </Section>

          <div className="mt-6 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-fg/10 bg-surface2/25 px-5 py-3.5">
            <div className="flex items-center gap-3">
              <SourceIcon source="spotify" size={24} />
              <span className="text-sm text-fg/80">{t('search.spDesc')}</span>
            </div>
            <button
              onClick={() => openImportModal(true)}
              className="flex h-9 items-center gap-2 rounded-full bg-[#1DB954]/15 px-4 text-xs font-bold text-[#1DB954] ring-1 ring-[#1DB954]/30 transition hover:bg-[#1DB954]/25"
            >
              <Link2 size={14} /> {t('home.importSpBtn')}
            </button>
          </div>
        </>
      ) : !hasAny && !onlineLoading && !hasErrors ? (
        <div className="mt-20 flex flex-col items-center text-center">
          <SearchX size={48} className="text-muted" />
          <h3 className="mt-4 text-xl font-bold">{t('search.noResults', { q: query })}</h3>
          <p className="mt-1 text-sm text-muted">{t('search.noResultsDesc')}</p>
        </div>
      ) : (
        <>
          {hasErrors && (
            <div className="mt-6 space-y-2">
              {(['youtube', 'soundcloud', 'spotify'] as const).map((src) => {
                const msg = onlineErrors[src]
                if (!msg) return null
                return (
                  <div
                    key={src}
                    className="flex items-center gap-3 rounded-2xl border border-amber-400/25 bg-amber-400/10 px-4 py-2.5 text-sm text-amber-100"
                  >
                    <AlertTriangle size={16} className="shrink-0 text-amber-300" />
                    <span className="font-semibold">{SOURCES[src].label}:</span>
                    <span className="truncate text-amber-100/80">{msg}</span>
                  </div>
                )
              })}
            </div>
          )}

          {spotifyImport && spotifyImport.kind !== 'track' && (
            <div
              className="mt-6 flex flex-col gap-5 rounded-3xl border border-[#1DB954]/30 p-6 sm:flex-row sm:items-center"
              style={{ background: 'linear-gradient(120deg, rgba(29,185,84,0.22), transparent 65%)' }}
            >
              <Cover
                src={spotifyImport.cover}
                seed={spotifyImport.name}
                iconSize={36}
                className={cx('h-24 w-24 shrink-0 shadow-xl', spotifyImport.kind === 'artist' ? 'rounded-full' : 'rounded-2xl')}
              />
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-[#1DB954]">
                  <SourceIcon source="spotify" size={14} />
                  Spotify {spotifyImport.kind}
                </div>
                <h3 className="mt-1 truncate text-2xl font-black">{spotifyImport.name}</h3>
                <p className="mt-0.5 text-sm text-fg/75">{t('search.tracksReady', { n: spotifyImport.tracks.length })}</p>
              </div>
              <div className="flex shrink-0 items-center gap-2">
                <button
                  onClick={() => playQueue(spotifyImport.tracks, 0, { name: spotifyImport.name })}
                  className="flex h-10 items-center gap-2 rounded-full bg-surface2/70 px-5 text-sm font-semibold transition hover:bg-surface2"
                >
                  <Play size={16} fill="currentColor" /> {t('search.play')}
                </button>
                <button
                  onClick={importFoundSpotify}
                  className="accent-btn flex h-10 items-center gap-2 rounded-full px-5 text-sm font-bold"
                >
                  <ListPlus size={16} /> {t('search.importToLib')}
                </button>
              </div>
            </div>
          )}

          {filter === 'all' && !directSpotify && !directYt && (ytTracks.length > 0 || scTracks.length > 0) && (
            <div className="mt-5 flex flex-wrap items-center gap-2">
              <button
                onClick={() => setFilter('youtube')}
                className="flex h-9 items-center gap-2 rounded-full border border-[#FF0033]/30 bg-[#FF0033]/10 px-4 text-xs font-bold text-fg transition hover:bg-[#FF0033]/20"
              >
                <SourceIcon source="youtube" size={15} />
                YouTube Music
                <span className="rounded-full bg-black/30 px-2 py-0.5 text-[11px] tabular-nums text-fg/85">
                  {ytTracks.length}
                </span>
              </button>
              <button
                onClick={() => setFilter('soundcloud')}
                className="flex h-9 items-center gap-2 rounded-full border border-[#FF5500]/30 bg-[#FF5500]/10 px-4 text-xs font-bold text-fg transition hover:bg-[#FF5500]/20"
              >
                <SourceIcon source="soundcloud" size={15} />
                SoundCloud
                <span className="rounded-full bg-black/30 px-2 py-0.5 text-[11px] tabular-nums text-fg/85">
                  {scTracks.length}
                </span>
              </button>
            </div>
          )}

          {onlineLoading && !hasAny && (
            <Section title={t('search.searching')} action={<Loader2 size={18} className="animate-spin text-accent" />}>
              <SkeletonRows />
            </Section>
          )}

          {topTrack && !spotifyImport && (
            <div className="mt-7 grid gap-6 xl:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
              <div>
                <h2 className="mb-3 text-2xl font-bold">{t('search.topResult')}</h2>
                {(() => {
                  const live = current?.id === topTrack.id && playing
                  return (
                    <div
                      onClick={() => playQueue(combinedTracks, 0, { name: `Search: ${query}` })}
                      className={cx(
                        'group relative cursor-pointer rounded-2xl bg-surface2/40 p-5 transition hover:bg-surface2/70',
                        current?.id === topTrack.id && 'is-active'
                      )}
                    >
                      <Cover
                        src={topTrack.cover}
                        seed={topTrack.album ?? topTrack.title}
                        iconSize={36}
                        className="h-24 w-24 rounded-xl shadow-xl shadow-black/40"
                      />
                      <div className="mt-5 truncate text-3xl font-black">{topTrack.title}</div>
                      <div className="mt-2 flex items-center gap-2 text-sm text-muted">
                        <button
                          onClick={(e) => {
                            e.stopPropagation()
                            navigate({ name: 'artist', artistId: topTrack.artistId, artistName: topTrack.artist })
                          }}
                          className="truncate hover:text-fg hover:underline"
                        >
                          {topTrack.artist}
                        </button>
                        <SourceBadge source={topTrack.source} />
                      </div>
                      <button
                        onClick={(e) => {
                          e.stopPropagation()
                          if (current?.id === topTrack.id) toggle()
                          else playQueue(combinedTracks, 0, { name: `Search: ${query}` })
                        }}
                        className={cx(
                          'accent-btn absolute bottom-5 right-5 grid h-12 w-12 place-items-center rounded-full shadow-xl transition',
                          live ? 'opacity-100' : 'translate-y-2 opacity-0 group-hover:translate-y-0 group-hover:opacity-100'
                        )}
                      >
                        {live ? <Pause size={20} fill="currentColor" /> : <Play size={20} fill="currentColor" className="ml-0.5" />}
                      </button>
                    </div>
                  )
                })()}
              </div>
              <div>
                <div className="mb-3 flex items-center justify-between">
                  <h2 className="text-2xl font-bold">{t('search.songs')}</h2>
                  {onlineLoading && (
                    <span className="flex items-center gap-1.5 text-xs text-muted">
                      <Loader2 size={13} className="animate-spin text-accent" /> {t('search.searching')}
                    </span>
                  )}
                </div>
                <TrackList
                  tracks={combinedTracks.slice(0, 5)}
                  context={{ name: `Search: ${query}` }}
                  showAlbum={false}
                />
              </div>
            </div>
          )}

          {spTracks.length > 0 && directSpotify && (
            <Section title={`Spotify (${spTracks.length})`} action={<SourceIcon source="spotify" size={20} />}>
              <TrackList
                tracks={spTracks}
                context={{ name: spotifyImport?.name ?? `Spotify: ${query}` }}
                showAlbum={false}
                showHeader
              />
            </Section>
          )}

          {ytTracks.length > 0 && (filter === 'all' || filter === 'youtube' || directYt) && (
            <Section
              title={`YouTube Music (${ytTracks.length})`}
              action={
                <div className="flex items-center gap-2">
                  <SourceIcon source="youtube" size={20} />
                </div>
              }
            >
              <TrackList tracks={ytTracks} context={{ name: `YouTube Music: ${query}` }} showAlbum={false} showHeader />
            </Section>
          )}

          {scTracks.length > 0 && (filter === 'all' || filter === 'soundcloud') && !directSpotify && !directYt && (
            <Section
              title={`SoundCloud (${scTracks.length})`}
              action={
                <div className="flex items-center gap-2">
                  <SourceIcon source="soundcloud" size={20} />
                </div>
              }
            >
              <TrackList tracks={scTracks} context={{ name: `SoundCloud: ${query}` }} showAlbum={false} showHeader />
            </Section>
          )}

          {localRes.albums.length > 0 && (
            <Section title={t('search.albums')}>
              <HScroll>
                {localRes.albums.map((c) => (
                  <CollectionCard key={c.id} c={c} />
                ))}
              </HScroll>
            </Section>
          )}
          {localRes.artists.length > 0 && (
            <Section title={t('search.artists')}>
              <HScroll>
                {localRes.artists.map((c) => (
                  <CollectionCard key={c.id} c={c} />
                ))}
              </HScroll>
            </Section>
          )}
          {localRes.tracks.length > 0 && (filter === 'all' || filter === 'local') && !directSpotify && (
            <Section title={t('search.localTracks', { n: localRes.tracks.length })}>
              <TrackList tracks={localRes.tracks} context={{ name: `Search: ${query}` }} showHeader />
            </Section>
          )}
        </>
      )}
    </div>
  )
}
