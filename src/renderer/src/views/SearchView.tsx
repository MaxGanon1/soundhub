import { type MouseEvent, useEffect, useMemo, useRef, useState } from 'react'
import {
  AlertTriangle,
  Clock,
  Disc3,
  Heart,
  Link2,
  ListMusic,
  ListPlus,
  Loader2,
  MoreHorizontal,
  Pause,
  Play,
  SearchX,
  User,
  X
} from 'lucide-react'
import type { AlbumSummary, ArtistSummary, SocialProfile, SpotifyImportResult, Track } from '@shared/types'
import { ArtistLinks } from '@renderer/components/ArtistLinks'
import { CollectionCard } from '@renderer/components/CollectionCard'
import { SourceIcon } from '@renderer/components/SourceIcon'
import { TrackList } from '@renderer/components/TrackList'
import { BadgeList, FramedAvatar } from '@renderer/components/UserBadges'
import { Cover, Eq, Section } from '@renderer/components/ui'
import { useCollections } from '@renderer/hooks/useCollections'
import { type Collection, matchesFilter } from '@renderer/lib/collections'
import { cx, fmtTime } from '@renderer/lib/format'
import { useT } from '@renderer/lib/i18n'
import { SOURCES } from '@renderer/lib/sources'
import { useLibrary } from '@renderer/store/library'
import { warmOnHover, useCurrentTrack, usePlayer } from '@renderer/store/player'
import { useSocial } from '@renderer/store/social'
import { useSpotify } from '@renderer/store/spotify'
import { toast, useUI } from '@renderer/store/ui'
import { useYtDlp } from '@renderer/store/ytdlp'

type SearchCategory = 'all' | 'tracks' | 'artists' | 'albums' | 'playlists' | 'profiles'

type MixedItem =
  | { kind: 'track'; score: number; key: string; track: Track }
  | { kind: 'artist'; score: number; key: string; id?: string; name: string; cover?: string; fans?: number }
  | { kind: 'album'; score: number; key: string; online?: AlbumSummary; local?: Collection }
  | { kind: 'playlist'; score: number; key: string; collection: Collection }
  | { kind: 'profile'; score: number; key: string; profile: SocialProfile }

function isDirectUrl(q: string): boolean {
  return /^(https?:\/\/|spotify:)/i.test(q.trim())
}

function isSpotifyUrl(q: string): boolean {
  return /^(https?:\/\/open\.spotify\.com\/|spotify:(playlist|album|artist|track):)/i.test(q.trim())
}

function scoreMatch(text: string, qNorm: string, tokens: string[], boost = 0): number {
  const s = text.toLowerCase().trim()
  if (!s || !qNorm) return boost
  if (s === qNorm) return 100 + boost
  if (s.startsWith(qNorm)) return 82 + boost
  if (s.includes(qNorm)) return 64 + boost
  if (!tokens.length) return boost
  let hits = 0
  for (const tok of tokens) {
    if (s.includes(tok)) hits++
  }
  return Math.round((hits / tokens.length) * 50) + boost
}

function SkeletonRows(): JSX.Element {
  return (
    <div className="space-y-2">
      {[0, 1, 2, 3, 4].map((i) => (
        <div key={i} className="flex animate-pulse items-center gap-4 rounded-xl px-3 py-2">
          <div className="h-12 w-12 rounded-lg bg-fg/10" />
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
  const { t, lang } = useT()
  const ru = lang === 'ru'
  const query = useUI((s) => s.searchQuery)
  const searchTrigger = useUI((s) => s.searchTrigger)
  const recentSearches = useUI((s) => s.recentSearches)
  const addRecentSearch = useUI((s) => s.addRecentSearch)
  const removeRecentSearch = useUI((s) => s.removeRecentSearch)
  const clearRecentSearches = useUI((s) => s.clearRecentSearches)
  const setSearch = useUI((s) => s.setSearch)
  const triggerSearch = useUI((s) => s.triggerSearch)
  const onlineCache = useUI((s) => s.onlineCache)
  const setOnlineCache = useUI((s) => s.setOnlineCache)
  const filter = useUI((s) => s.filter)
  const setFilter = useUI((s) => s.setFilter)
  const navigate = useUI((s) => s.navigate)
  const openMenu = useUI((s) => s.openMenu)
  const openSavePopover = useUI((s) => s.openSavePopover)
  const tracks = useLibrary((s) => s.tracks)
  const likedIds = useLibrary((s) => s.likedIds)
  const playlists = useLibrary((s) => s.playlists)
  const { albums: localAlbums, artists: localArtists, playlists: localPlaylists } = useCollections()
  const current = useCurrentTrack()
  const playing = usePlayer((s) => s.playing)
  const { playQueue, toggle } = usePlayer.getState()
  const ytdlpStatus = useYtDlp((s) => s.status)
  const openImportModal = useSpotify((s) => s.setImportModalOpen)
  const socialStatus = useSocial((s) => s.status)

  const [category, setCategory] = useState<SearchCategory>('all')
  const [onlineTracks, setOnlineTracks] = useState<Track[]>([])
  const [onlineArtists, setOnlineArtists] = useState<ArtistSummary[]>([])
  const [onlineAlbums, setOnlineAlbums] = useState<AlbumSummary[]>([])
  const [profileResults, setProfileResults] = useState<SocialProfile[]>([])
  const [spotifyImport, setSpotifyImport] = useState<SpotifyImportResult | null>(null)
  const [onlineErrors, setOnlineErrors] = useState<Partial<Record<'soundcloud' | 'spotify' | 'youtube', string>>>({})
  const [onlineLoading, setOnlineLoading] = useState(false)
  const reqIdRef = useRef(0)

  const trimmed = query.trim()
  const qNorm = trimmed.toLowerCase()
  const tokens = useMemo(() => qNorm.split(/\s+/).filter(Boolean), [qNorm])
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

  const cacheKey = `${onlineSources.join(',')}:${qNorm}`

  const localRes = useMemo(() => {
    if (!tokens.length || isDirectUrl(trimmed)) {
      return { tracks: [] as Track[], albums: [] as Collection[], artists: [] as Collection[], playlists: [] as Collection[] }
    }
    const m = (s: string): boolean => tokens.every((tok) => s.includes(tok))
    const canLocal = filter === 'all' || filter === 'local'
    return {
      tracks: canLocal
        ? tracks
            .filter((tr) => tr.source === 'local' && m(`${tr.title} ${tr.artist} ${tr.album ?? ''}`.toLowerCase()))
            .slice(0, 100)
        : [],
      albums: canLocal
        ? localAlbums.filter((a) => matchesFilter(a, filter) && m(`${a.name} ${a.subtitle}`.toLowerCase())).slice(0, 24)
        : [],
      artists: canLocal
        ? localArtists.filter((a) => matchesFilter(a, filter) && m(a.name.toLowerCase())).slice(0, 24)
        : [],
      playlists: localPlaylists
        .filter((p) => m(`${p.name} ${p.subtitle}`.toLowerCase()))
        .slice(0, 24)
    }
  }, [tokens, trimmed, tracks, localAlbums, localArtists, localPlaylists, filter])

  // Reset category to 'all' when query clears
  useEffect(() => {
    if (!trimmed) setCategory('all')
  }, [trimmed])

  // Save recent search when user explicitly presses Enter
  useEffect(() => {
    if (searchTrigger > 0 && trimmed.length >= 2 && !isDirectUrl(trimmed)) {
      addRecentSearch(trimmed)
    }
  }, [searchTrigger])

  // Online search (tracks + Deezer artists + Deezer albums) with faster 260ms debounce
  useEffect(() => {
    if (onlineSources.length === 0 || trimmed.length < 2) {
      setOnlineTracks([])
      setOnlineArtists([])
      setOnlineAlbums([])
      setSpotifyImport(null)
      setOnlineErrors({})
      setOnlineLoading(false)
      return
    }
    if (onlineCache && onlineCache.key === cacheKey) {
      setOnlineTracks(onlineCache.tracks)
      setOnlineArtists(onlineCache.artists ?? [])
      setOnlineAlbums(onlineCache.albums ?? [])
      setSpotifyImport(onlineCache.spotifyImport ?? null)
      setOnlineErrors(onlineCache.errors)
      setOnlineLoading(false)
      return
    }

    const activeSources = onlineSources
    const delay = isDirectUrl(trimmed) || searchTrigger > 0 ? 0 : 260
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
        setOnlineArtists(res.artists ?? [])
        setOnlineAlbums(res.albums ?? [])
        setSpotifyImport(res.spotifyImport ?? null)
        setOnlineErrors(res.errors)
        setOnlineCache({
          key: cacheKey,
          tracks: res.tracks,
          artists: res.artists,
          albums: res.albums,
          errors: res.errors,
          spotifyImport: res.spotifyImport
        })
      } catch (e) {
        if (myReq !== reqIdRef.current) return
        const msg = (e as Error).message
        const errs: Partial<Record<'soundcloud' | 'spotify' | 'youtube', string>> = {}
        for (const s of activeSources) errs[s] = msg
        setOnlineTracks([])
        setOnlineArtists([])
        setOnlineAlbums([])
        setSpotifyImport(null)
        setOnlineErrors(errs)
      } finally {
        if (myReq === reqIdRef.current) setOnlineLoading(false)
      }
    }, delay)

    return () => window.clearTimeout(timer)
  }, [trimmed, cacheKey, onlineSources, directSpotify, searchTrigger, ytdlpStatus, onlineCache, setOnlineCache])

  // Social profile search (in parallel, non-blocking)
  useEffect(() => {
    if (!socialStatus?.signedIn || trimmed.length < 2 || isDirectUrl(trimmed)) {
      setProfileResults([])
      return
    }
    let alive = true
    const timer = window.setTimeout(() => {
      window.soundhub.social
        .searchUsers(trimmed.replace(/^@/, ''))
        .then((res) => {
          if (alive) setProfileResults(res.slice(0, 12))
        })
        .catch(() => {
          if (alive) setProfileResults([])
        })
    }, 300)
    return () => {
      alive = false
      window.clearTimeout(timer)
    }
  }, [trimmed, socialStatus?.signedIn])

  const ytTracks = useMemo(() => onlineTracks.filter((tr) => tr.source === 'youtube'), [onlineTracks])
  const scTracks = useMemo(() => onlineTracks.filter((tr) => tr.source === 'soundcloud'), [onlineTracks])
  const spTracks = useMemo(() => onlineTracks.filter((tr) => tr.source === 'spotify'), [onlineTracks])

  const allTracks = useMemo(() => {
    const out: Track[] = []
    if (filter === 'all' || filter === 'local') out.push(...localRes.tracks)
    out.push(...onlineTracks)
    return out
  }, [filter, localRes.tracks, onlineTracks])

  // Deduplicated artists (online Deezer + local)
  const mergedArtists = useMemo(() => {
    const seen = new Set<string>()
    const out: { key: string; id?: string; name: string; cover?: string; fans?: number }[] = []
    for (const a of onlineArtists) {
      const k = a.name.toLowerCase()
      if (seen.has(k)) continue
      seen.add(k)
      out.push({ key: `on:${a.id}`, id: a.id, name: a.name, cover: a.cover, fans: a.fans })
    }
    for (const a of localRes.artists) {
      const k = a.name.toLowerCase()
      if (seen.has(k)) continue
      seen.add(k)
      out.push({ key: `loc:${a.id}`, name: a.name, cover: a.cover })
    }
    return out
  }, [onlineArtists, localRes.artists])

  // Deduplicated albums (online Deezer + local)
  const mergedAlbums = useMemo(() => {
    const seen = new Set<string>()
    const out: { key: string; name: string; artist: string; cover?: string; year?: number; online?: AlbumSummary; local?: Collection }[] = []
    for (const a of onlineAlbums) {
      const k = `${a.name.toLowerCase()}::${a.artist.toLowerCase()}`
      if (seen.has(k)) continue
      seen.add(k)
      out.push({ key: `on:${a.id}`, name: a.name, artist: a.artist, cover: a.cover, year: a.year, online: a })
    }
    for (const a of localRes.albums) {
      const k = `${a.name.toLowerCase()}::${a.subtitle.toLowerCase()}`
      if (seen.has(k)) continue
      seen.add(k)
      out.push({ key: `loc:${a.id}`, name: a.name, artist: a.subtitle, cover: a.cover, local: a })
    }
    return out
  }, [onlineAlbums, localRes.albums])

  // Build Hero Top Result + Spotify-style unified mixed feed
  const { heroItem, mixedFeed } = useMemo(() => {
    const items: MixedItem[] = []
    const addedKeys = new Set<string>()

    // Top artists (max 3 in mixed feed)
    mergedArtists.slice(0, 4).forEach((a, idx) => {
      const baseScore = scoreMatch(a.name, qNorm, tokens, Math.max(0, 12 - idx * 3))
      const key = `artist:${a.key}`
      if (!addedKeys.has(key)) {
        addedKeys.add(key)
        items.push({ kind: 'artist', score: baseScore, key, id: a.id, name: a.name, cover: a.cover, fans: a.fans })
      }
    })

    // Top tracks (max 10 in mixed feed)
    allTracks.slice(0, 10).forEach((tr, idx) => {
      const baseScore = Math.max(
        scoreMatch(tr.title, qNorm, tokens, Math.max(0, 10 - idx * 2)),
        scoreMatch(`${tr.artist} ${tr.title}`, qNorm, tokens, Math.max(0, 6 - idx))
      )
      const key = `track:${tr.id}`
      if (!addedKeys.has(key)) {
        addedKeys.add(key)
        items.push({ kind: 'track', score: baseScore, key, track: tr })
      }
    })

    // Top albums (max 3 in mixed feed)
    mergedAlbums.slice(0, 3).forEach((al, idx) => {
      const baseScore = scoreMatch(`${al.name} ${al.artist}`, qNorm, tokens, Math.max(0, 4 - idx * 2))
      const key = `album:${al.key}`
      if (!addedKeys.has(key)) {
        addedKeys.add(key)
        items.push({ kind: 'album', score: baseScore, key, online: al.online, local: al.local })
      }
    })

    // Playlists (max 2 in mixed feed)
    localRes.playlists.slice(0, 2).forEach((pl) => {
      const baseScore = scoreMatch(pl.name, qNorm, tokens, 2)
      const key = `pl:${pl.id}`
      if (!addedKeys.has(key)) {
        addedKeys.add(key)
        items.push({ kind: 'playlist', score: baseScore, key, collection: pl })
      }
    })

    // Profiles (max 2 in mixed feed)
    profileResults.slice(0, 2).forEach((pr) => {
      const baseScore = Math.max(
        scoreMatch(pr.username, qNorm.replace(/^@/, ''), tokens, 1),
        scoreMatch(pr.displayName, qNorm, tokens, 0)
      )
      const key = `prof:${pr.id}`
      if (!addedKeys.has(key)) {
        addedKeys.add(key)
        items.push({ kind: 'profile', score: baseScore, key, profile: pr })
      }
    })

    if (!items.length) return { heroItem: null as MixedItem | null, mixedFeed: [] as MixedItem[] }

    // Sort by relevance score, breaking ties in Spotify order: artist/track first
    const kindOrder: Record<MixedItem['kind'], number> = { track: 0, artist: 1, album: 2, playlist: 3, profile: 4 }
    const sorted = [...items].sort((a, b) => b.score - a.score || kindOrder[a.kind] - kindOrder[b.kind])

    // Hero prefers exact/prefix artist match, otherwise top track, otherwise first item
    const exactArtist = sorted.find(
      (it) => it.kind === 'artist' && (it.name.toLowerCase() === qNorm || (it.score >= 92 && it.name.toLowerCase().startsWith(qNorm)))
    )
    const topTrack = sorted.find((it) => it.kind === 'track')
    const hero = exactArtist ?? topTrack ?? sorted[0]
    const rest = sorted.filter((it) => it.key !== hero.key).slice(0, 14)

    return { heroItem: hero, mixedFeed: rest }
  }, [mergedArtists, allTracks, mergedAlbums, localRes.playlists, profileResults, qNorm, tokens])

  const hasAny =
    allTracks.length + mergedArtists.length + mergedAlbums.length + localRes.playlists.length + profileResults.length > 0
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

  const playFromSearch = (tr: Track): void => {
    addRecentSearch(trimmed)
    const idx = allTracks.findIndex((x) => x.id === tr.id)
    if (idx >= 0) playQueue(allTracks, idx, { name: `Search: ${query}` })
    else playQueue([tr], 0, { name: `Search: ${query}` })
  }

  const openItemMenu = (e: MouseEvent, tr: Track): void => {
    e.preventDefault()
    e.stopPropagation()
    openMenu({ x: e.clientX, y: e.clientY, track: tr })
  }

  const categories: { id: SearchCategory; label: string; count?: number }[] = [
    { id: 'all', label: ru ? 'Все' : 'All' },
    { id: 'tracks', label: ru ? 'Треки' : 'Tracks', count: allTracks.length || undefined },
    { id: 'artists', label: ru ? 'Исполнители' : 'Artists', count: mergedArtists.length || undefined },
    { id: 'albums', label: ru ? 'Альбомы' : 'Albums', count: mergedAlbums.length || undefined },
    { id: 'playlists', label: ru ? 'Плейлисты' : 'Playlists', count: localRes.playlists.length || undefined },
    { id: 'profiles', label: ru ? 'Профили' : 'Profiles', count: profileResults.length || undefined }
  ]

  const sourceChips: { id: 'all' | 'youtube' | 'soundcloud' | 'local'; label: string }[] = [
    { id: 'all', label: ru ? 'Все источники' : 'All' },
    { id: 'youtube', label: 'YT Music' },
    { id: 'soundcloud', label: 'SoundCloud' },
    { id: 'local', label: ru ? 'Локальные' : 'Local' }
  ]

  const renderHeroCard = (item: MixedItem): JSX.Element => {
    if (item.kind === 'track') {
      const tr = item.track
      const isActive = current?.id === tr.id
      const live = isActive && playing
      const liked = likedIds.includes(tr.id)
      return (
        <div
          onClick={() => playFromSearch(tr)}
          onMouseEnter={() => warmOnHover(tr)}
          onMouseLeave={() => warmOnHover(null)}
          onContextMenu={(e) => openItemMenu(e, tr)}
          className={cx(
            'group relative flex cursor-pointer items-center gap-4 rounded-2xl border border-fg/[0.08] bg-surface2/55 p-4 shadow-lg transition hover:bg-surface2/80',
            isActive && 'ring-1 ring-accent/40'
          )}
        >
          <Cover
            src={tr.cover}
            seed={tr.album ?? tr.title}
            iconSize={28}
            className="h-[68px] w-[68px] shrink-0 rounded-xl shadow-lg shadow-black/40"
          />
          <div className="min-w-0 flex-1">
            <div className={cx('truncate text-xl font-black leading-tight', isActive && 'text-accent')}>{tr.title}</div>
            <div className="mt-1 flex min-w-0 items-center gap-2 text-sm text-muted">
              <span className="shrink-0 rounded-md bg-fg/10 px-1.5 py-0.5 text-[11px] font-semibold text-fg/80">
                {ru ? 'Трек' : 'Track'}
              </span>
              <span className="text-muted">•</span>
              <ArtistLinks artist={tr.artist} artistId={tr.artistId} className="truncate text-sm text-fg/80" />
              <SourceIcon source={tr.source} size={14} className="shrink-0 opacity-90" />
            </div>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            <button
              onClick={(e) => {
                e.stopPropagation()
                const rect = e.currentTarget.getBoundingClientRect()
                openSavePopover({ track: tr, x: rect.left, y: rect.top })
              }}
              title={liked ? t('player.unlike') : t('player.like')}
              className={cx(
                'relative grid h-9 w-9 place-items-center rounded-full transition hover:bg-fg/10 hover:text-accent',
                liked || playlists.some((p) => p.trackIds.includes(tr.id)) ? 'text-accent' : 'text-muted'
              )}
            >
              <Heart size={18} fill={liked ? 'currentColor' : 'none'} />
            </button>
            <button
              onClick={(e) => openItemMenu(e, tr)}
              className="grid h-9 w-9 place-items-center rounded-full text-muted transition hover:bg-fg/10 hover:text-fg"
              aria-label="More"
            >
              <MoreHorizontal size={18} />
            </button>
            <button
              onClick={(e) => {
                e.stopPropagation()
                if (isActive) toggle()
                else playFromSearch(tr)
              }}
              className="accent-btn grid h-12 w-12 place-items-center rounded-full shadow-xl transition hover:scale-105"
              aria-label={live ? t('player.pause') : t('player.play')}
            >
              {live ? <Pause size={21} fill="currentColor" /> : <Play size={21} fill="currentColor" className="ml-0.5" />}
            </button>
          </div>
        </div>
      )
    }

    if (item.kind === 'artist') {
      return (
        <div
          onClick={() => {
            addRecentSearch(trimmed)
            navigate({ name: 'artist', artistId: item.id, artistName: item.name })
          }}
          className="group relative flex cursor-pointer items-center gap-4 rounded-2xl border border-fg/[0.08] bg-surface2/55 p-4 shadow-lg transition hover:bg-surface2/80"
        >
          {item.cover ? (
            <img src={item.cover} alt={item.name} className="h-[68px] w-[68px] shrink-0 rounded-full object-cover shadow-lg shadow-black/40" />
          ) : (
            <div className="grid h-[68px] w-[68px] shrink-0 place-items-center rounded-full bg-surface2 text-muted shadow-lg">
              <User size={28} />
            </div>
          )}
          <div className="min-w-0 flex-1">
            <div className="truncate text-xl font-black leading-tight">{item.name}</div>
            <div className="mt-1 flex items-center gap-2 text-sm text-muted">
              <span className="rounded-md bg-fg/10 px-1.5 py-0.5 text-[11px] font-semibold text-fg/80">
                {ru ? 'Исполнитель' : 'Artist'}
              </span>
              {typeof item.fans === 'number' && item.fans > 0 && (
                <span>• {item.fans.toLocaleString(ru ? 'ru-RU' : 'en-US')}</span>
              )}
            </div>
          </div>
          <div className="flex shrink-0 items-center gap-2.5">
            <button
              onClick={(e) => {
                e.stopPropagation()
                addRecentSearch(trimmed)
                navigate({ name: 'artist', artistId: item.id, artistName: item.name })
              }}
              className="rounded-full border border-fg/20 px-4 py-1.5 text-xs font-bold text-fg transition hover:border-fg/40 hover:bg-fg/10"
            >
              {ru ? 'Открыть' : 'Open'}
            </button>
            <button
              onClick={(e) => {
                e.stopPropagation()
                addRecentSearch(trimmed)
                navigate({ name: 'artist', artistId: item.id, artistName: item.name })
              }}
              className="accent-btn grid h-12 w-12 place-items-center rounded-full shadow-xl transition hover:scale-105"
            >
              <Play size={21} fill="currentColor" className="ml-0.5" />
            </button>
          </div>
        </div>
      )
    }

    if (item.kind === 'album') {
      const title = item.online?.name ?? item.local?.name ?? ''
      const sub = item.online?.artist ?? item.local?.subtitle ?? ''
      const cover = item.online?.cover ?? item.local?.cover
      const openAlbum = (): void => {
        addRecentSearch(trimmed)
        if (item.online) navigate({ name: 'online-album', albumId: item.online.id, title: item.online.name })
        else if (item.local) navigate({ name: 'collection', id: item.local.id })
      }
      return (
        <div
          onClick={openAlbum}
          className="group flex cursor-pointer items-center gap-4 rounded-2xl border border-fg/[0.08] bg-surface2/55 p-4 shadow-lg transition hover:bg-surface2/80"
        >
          <Cover src={cover} seed={title} iconSize={26} className="h-[68px] w-[68px] shrink-0 rounded-xl shadow-lg" />
          <div className="min-w-0 flex-1">
            <div className="truncate text-xl font-black leading-tight">{title}</div>
            <div className="mt-1 flex items-center gap-2 text-sm text-muted">
              <span className="rounded-md bg-fg/10 px-1.5 py-0.5 text-[11px] font-semibold text-fg/80">
                {ru ? 'Альбом' : 'Album'}
              </span>
              <span className="truncate">• {sub}</span>
            </div>
          </div>
          <button
            onClick={(e) => {
              e.stopPropagation()
              openAlbum()
            }}
            className="rounded-full border border-fg/20 px-4 py-1.5 text-xs font-bold text-fg transition hover:border-fg/40 hover:bg-fg/10"
          >
            {ru ? 'Открыть' : 'Open'}
          </button>
        </div>
      )
    }

    if (item.kind === 'playlist') {
      const pl = item.collection
      return (
        <div
          onClick={() => navigate({ name: 'collection', id: pl.id })}
          className="flex cursor-pointer items-center gap-4 rounded-2xl border border-fg/[0.08] bg-surface2/55 p-4 shadow-lg transition hover:bg-surface2/80"
        >
          <Cover src={pl.cover} seed={pl.name} iconSize={26} className="h-[68px] w-[68px] shrink-0 rounded-xl shadow-lg" />
          <div className="min-w-0 flex-1">
            <div className="truncate text-xl font-black leading-tight">{pl.name}</div>
            <div className="mt-1 flex items-center gap-2 text-sm text-muted">
              <span className="rounded-md bg-fg/10 px-1.5 py-0.5 text-[11px] font-semibold text-fg/80">
                {ru ? 'Плейлист' : 'Playlist'}
              </span>
              <span>• {pl.subtitle}</span>
            </div>
          </div>
          <button
            onClick={(e) => {
              e.stopPropagation()
              navigate({ name: 'collection', id: pl.id })
            }}
            className="rounded-full border border-fg/20 px-4 py-1.5 text-xs font-bold text-fg transition hover:border-fg/40 hover:bg-fg/10"
          >
            {ru ? 'Открыть' : 'Open'}
          </button>
        </div>
      )
    }

    const pr = item.profile
    return (
      <div
        onClick={() => navigate({ name: 'social', tab: 'profile', peerId: pr.id })}
        className="flex cursor-pointer items-center gap-4 rounded-2xl border border-fg/[0.08] bg-surface2/55 p-4 shadow-lg transition hover:bg-surface2/80"
      >
        <FramedAvatar src={pr.avatarData} name={pr.displayName} size={64} badges={pr.badges} ringColor={pr.profileAccent} />
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1.5">
            <span className="truncate text-xl font-black">{pr.displayName}</span>
            <BadgeList badges={pr.badges} size="sm" ru={ru} />
          </div>
          <div className="mt-0.5 text-sm text-muted">@{pr.username}</div>
        </div>
        <button
          onClick={(e) => {
            e.stopPropagation()
            navigate({ name: 'social', tab: 'profile', peerId: pr.id })
          }}
          className="rounded-full border border-fg/20 px-4 py-1.5 text-xs font-bold text-fg transition hover:border-fg/40 hover:bg-fg/10"
        >
          {ru ? 'Профиль' : 'Profile'}
        </button>
      </div>
    )
  }

  const renderMixedRow = (item: MixedItem): JSX.Element => {
    if (item.kind === 'track') {
      const tr = item.track
      const isActive = current?.id === tr.id
      const live = isActive && playing
      const liked = likedIds.includes(tr.id)
      return (
        <div
          key={item.key}
          onClick={() => playFromSearch(tr)}
          onMouseEnter={() => warmOnHover(tr)}
          onMouseLeave={() => warmOnHover(null)}
          onContextMenu={(e) => openItemMenu(e, tr)}
          className={cx(
            'group flex cursor-pointer items-center gap-3.5 rounded-xl px-2.5 py-2 transition-colors',
            isActive ? 'is-active bg-accent/[0.12]' : 'hover:bg-surface2/55'
          )}
        >
          <div className="relative h-12 w-12 shrink-0 overflow-hidden rounded-lg">
            <Cover src={tr.cover} seed={tr.album ?? tr.title} iconSize={18} className="h-12 w-12 rounded-lg" />
            <div
              className={cx(
                'absolute inset-0 grid place-items-center bg-black/50 text-white transition-opacity',
                live ? 'opacity-100' : 'opacity-0 group-hover:opacity-100'
              )}
            >
              {isActive ? (
                live ? <Pause size={18} fill="currentColor" /> : <Play size={18} fill="currentColor" className="ml-0.5" />
              ) : (
                <Play size={18} fill="currentColor" className="ml-0.5" />
              )}
            </div>
          </div>

          <div className="min-w-0 flex-1">
            <div className={cx('flex items-center gap-2 truncate text-[15px] font-semibold', isActive && 'text-accent')}>
              {isActive && <Eq paused={!playing} />}
              <span className="truncate">{tr.title}</span>
            </div>
            <div className="truncate text-[13px] text-muted" onClick={(e) => e.stopPropagation()}>
              <ArtistLinks artist={tr.artist} artistId={tr.artistId} className="text-[13px] text-muted" />
            </div>
          </div>

          <span className="hidden shrink-0 items-center gap-1.5 rounded-md bg-fg/[0.08] px-2 py-0.5 text-[11px] font-semibold text-fg/75 sm:inline-flex">
            <SourceIcon source={tr.source} size={12} />
            {ru ? 'Трек' : 'Track'}
          </span>

          <div className="flex shrink-0 items-center gap-1.5">
            <button
              onClick={(e) => {
                e.stopPropagation()
                const rect = e.currentTarget.getBoundingClientRect()
                openSavePopover({ track: tr, x: rect.left, y: rect.top })
              }}
              title={liked ? t('player.unlike') : t('player.like')}
              className={cx(
                'relative grid h-8 w-8 place-items-center rounded-full transition hover:text-accent',
                liked || playlists.some((p) => p.trackIds.includes(tr.id))
                  ? 'text-accent opacity-100'
                  : 'text-muted opacity-0 group-hover:opacity-100'
              )}
            >
              <Heart size={15} fill={liked ? 'currentColor' : 'none'} />
            </button>
            <span className="w-10 text-right text-xs tabular-nums text-muted">{fmtTime(tr.duration)}</span>
            <button
              onClick={(e) => openItemMenu(e, tr)}
              className="grid h-8 w-8 place-items-center rounded-full text-muted opacity-0 transition hover:text-fg group-hover:opacity-100"
              aria-label="More"
            >
              <MoreHorizontal size={16} />
            </button>
          </div>
        </div>
      )
    }

    if (item.kind === 'artist') {
      return (
        <div
          key={item.key}
          onClick={() => {
            addRecentSearch(trimmed)
            navigate({ name: 'artist', artistId: item.id, artistName: item.name })
          }}
          className="group flex cursor-pointer items-center gap-3.5 rounded-xl px-2.5 py-2 transition-colors hover:bg-surface2/55"
        >
          {item.cover ? (
            <img src={item.cover} alt={item.name} className="h-12 w-12 shrink-0 rounded-full object-cover shadow" />
          ) : (
            <div className="grid h-12 w-12 shrink-0 place-items-center rounded-full bg-surface2 text-muted">
              <User size={20} />
            </div>
          )}
          <div className="min-w-0 flex-1">
            <div className="truncate text-[15px] font-semibold text-fg">{item.name}</div>
          </div>
          <span className="hidden shrink-0 rounded-md bg-fg/[0.08] px-2 py-0.5 text-[11px] font-semibold text-fg/75 sm:inline-flex">
            {ru ? 'Исполнитель' : 'Artist'}
          </span>
          <button
            onClick={(e) => {
              e.stopPropagation()
              addRecentSearch(trimmed)
              navigate({ name: 'artist', artistId: item.id, artistName: item.name })
            }}
            className="shrink-0 rounded-full border border-fg/20 px-4 py-1 text-xs font-bold text-fg transition hover:border-fg/40 hover:bg-fg/10"
          >
            {ru ? 'Открыть' : 'Open'}
          </button>
        </div>
      )
    }

    if (item.kind === 'album') {
      const title = item.online?.name ?? item.local?.name ?? ''
      const sub = item.online?.artist ?? item.local?.subtitle ?? ''
      const year = item.online?.year
      const cover = item.online?.cover ?? item.local?.cover
      const openAlbum = (): void => {
        addRecentSearch(trimmed)
        if (item.online) navigate({ name: 'online-album', albumId: item.online.id, title: item.online.name })
        else if (item.local) navigate({ name: 'collection', id: item.local.id })
      }
      return (
        <div
          key={item.key}
          onClick={openAlbum}
          className="group flex cursor-pointer items-center gap-3.5 rounded-xl px-2.5 py-2 transition-colors hover:bg-surface2/55"
        >
          <Cover src={cover} seed={title} iconSize={18} className="h-12 w-12 shrink-0 rounded-lg shadow" />
          <div className="min-w-0 flex-1">
            <div className="truncate text-[15px] font-semibold text-fg">{title}</div>
            <div className="truncate text-[13px] text-muted">
              {sub}
              {year ? ` • ${year}` : ''}
            </div>
          </div>
          <span className="hidden shrink-0 items-center gap-1 rounded-md bg-fg/[0.08] px-2 py-0.5 text-[11px] font-semibold text-fg/75 sm:inline-flex">
            <Disc3 size={11} />
            {ru ? 'Альбом' : 'Album'}
          </span>
          <button
            onClick={(e) => {
              e.stopPropagation()
              openAlbum()
            }}
            className="shrink-0 rounded-full border border-fg/20 px-4 py-1 text-xs font-bold text-fg transition hover:border-fg/40 hover:bg-fg/10"
          >
            {ru ? 'Открыть' : 'Open'}
          </button>
        </div>
      )
    }

    if (item.kind === 'playlist') {
      const pl = item.collection
      return (
        <div
          key={item.key}
          onClick={() => navigate({ name: 'collection', id: pl.id })}
          className="group flex cursor-pointer items-center gap-3.5 rounded-xl px-2.5 py-2 transition-colors hover:bg-surface2/55"
        >
          <Cover src={pl.cover} seed={pl.name} iconSize={18} className="h-12 w-12 shrink-0 rounded-lg shadow" />
          <div className="min-w-0 flex-1">
            <div className="truncate text-[15px] font-semibold text-fg">{pl.name}</div>
            <div className="truncate text-[13px] text-muted">{pl.subtitle}</div>
          </div>
          <span className="hidden shrink-0 items-center gap-1 rounded-md bg-fg/[0.08] px-2 py-0.5 text-[11px] font-semibold text-fg/75 sm:inline-flex">
            <ListMusic size={11} />
            {ru ? 'Плейлист' : 'Playlist'}
          </span>
          <button
            onClick={(e) => {
              e.stopPropagation()
              navigate({ name: 'collection', id: pl.id })
            }}
            className="shrink-0 rounded-full border border-fg/20 px-4 py-1 text-xs font-bold text-fg transition hover:border-fg/40 hover:bg-fg/10"
          >
            {ru ? 'Открыть' : 'Open'}
          </button>
        </div>
      )
    }

    const pr = item.profile
    return (
      <div
        key={item.key}
        onClick={() => navigate({ name: 'social', tab: 'profile', peerId: pr.id })}
        className="group flex cursor-pointer items-center gap-3.5 rounded-xl px-2.5 py-2 transition-colors hover:bg-surface2/55"
      >
        <FramedAvatar src={pr.avatarData} name={pr.displayName} size={48} badges={pr.badges} ringColor={pr.profileAccent} />
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1.5">
            <span className="truncate text-[15px] font-semibold text-fg">{pr.displayName}</span>
            <BadgeList badges={pr.badges} size="xs" ru={ru} />
          </div>
          <div className="truncate text-[13px] text-muted">@{pr.username}</div>
        </div>
        <span className="hidden shrink-0 rounded-md bg-fg/[0.08] px-2 py-0.5 text-[11px] font-semibold text-fg/75 sm:inline-flex">
          {ru ? 'Профиль' : 'Profile'}
        </span>
        <button
          onClick={(e) => {
            e.stopPropagation()
            navigate({ name: 'social', tab: 'profile', peerId: pr.id })
          }}
          className="shrink-0 rounded-full border border-fg/20 px-4 py-1 text-xs font-bold text-fg transition hover:border-fg/40 hover:bg-fg/10"
        >
          {ru ? 'Профиль' : 'Profile'}
        </button>
      </div>
    )
  }

  return (
    <div className="px-6 pb-10 pt-4">
      {!trimmed ? (
        <>
          {recentSearches.length > 0 && (
            <div className="mb-6">
              <div className="mb-3 flex items-center justify-between">
                <h2 className="flex items-center gap-2 text-lg font-bold">
                  <Clock size={17} className="text-muted" />
                  {ru ? 'Недавние запросы' : 'Recent searches'}
                </h2>
                <button
                  onClick={clearRecentSearches}
                  className="text-xs font-semibold text-muted transition hover:text-fg"
                >
                  {ru ? 'Очистить' : 'Clear all'}
                </button>
              </div>
              <div className="flex flex-wrap gap-2">
                {recentSearches.map((item) => (
                  <div
                    key={item}
                    className="group flex items-center gap-1.5 rounded-full bg-surface2/60 py-1.5 pl-3.5 pr-2 text-sm text-fg transition hover:bg-surface2"
                  >
                    <button
                      onClick={() => {
                        setSearch(item)
                        triggerSearch()
                      }}
                      className="max-w-[220px] truncate font-medium"
                    >
                      {item}
                    </button>
                    <button
                      onClick={() => removeRecentSearch(item)}
                      className="grid h-5 w-5 place-items-center rounded-full text-muted hover:bg-fg/15 hover:text-fg"
                      aria-label={ru ? 'Удалить' : 'Remove'}
                    >
                      <X size={12} />
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}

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
      ) : (
        <>
          {/* Spotify-style top category pills + compact source filter */}
          {!directSpotify && (
            <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2">
                {categories.map((c) => {
                  const active = category === c.id
                  return (
                    <button
                      key={c.id}
                      onClick={() => setCategory(c.id)}
                      className={cx(
                        'flex h-8 items-center gap-1.5 rounded-full px-3.5 text-[13px] transition',
                        active
                          ? 'bg-fg font-bold text-canvas shadow'
                          : 'bg-surface2/70 font-semibold text-fg/90 hover:bg-surface2'
                      )}
                    >
                      <span>{c.label}</span>
                      {typeof c.count === 'number' && c.id !== 'all' && (
                        <span className={cx('text-[11px] tabular-nums', active ? 'text-canvas/70' : 'text-muted')}>
                          {c.count}
                        </span>
                      )}
                    </button>
                  )
                })}
              </div>

              {!directYt && (
                <div className="flex flex-wrap items-center gap-1 rounded-full bg-surface2/45 p-1">
                  {sourceChips.map((chip) => {
                    const active = filter === chip.id
                    return (
                      <button
                        key={chip.id}
                        onClick={() => setFilter(chip.id)}
                        className={cx(
                          'flex h-6 items-center gap-1 rounded-full px-2.5 text-[11px] font-semibold transition',
                          active ? 'bg-accent text-canvas shadow' : 'text-muted hover:text-fg'
                        )}
                      >
                        {chip.id !== 'all' && <SourceIcon source={chip.id} size={12} />}
                        {chip.label}
                      </button>
                    )
                  })}
                </div>
              )}
            </div>
          )}

          {hasErrors && (
            <div className="mb-4 space-y-2">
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
              className="mb-6 flex flex-col gap-5 rounded-3xl border border-[#1DB954]/30 p-6 sm:flex-row sm:items-center"
              style={{ background: 'linear-gradient(120deg, rgba(29,185,84,0.22), transparent 65%)' }}
            >
              <Cover
                src={spotifyImport.cover}
                seed={spotifyImport.name}
                iconSize={36}
                className={cx('h-24 w-24 shrink-0 shadow-xl', spotifyImport.kind === 'artist' ? 'rounded-full' : 'rounded-2xl')}
              />
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-1.5 text-xs font-bold text-[#1DB954]">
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

          {!directSpotify && onlineLoading && !hasAny && (
            <Section title={t('search.searching')} action={<Loader2 size={18} className="animate-spin text-accent" />}>
              <SkeletonRows />
            </Section>
          )}

          {!directSpotify && !hasAny && !onlineLoading && !hasErrors && (
            <div className="mt-20 flex flex-col items-center text-center">
              <SearchX size={48} className="text-muted" />
              <h3 className="mt-4 text-xl font-bold">{t('search.noResults', { q: query })}</h3>
              <p className="mt-1 text-sm text-muted">{t('search.noResultsDesc')}</p>
            </div>
          )}

          {!directSpotify && hasAny && category === 'all' && (
            <div className="space-y-2.5">
              {heroItem && renderHeroCard(heroItem)}

              {onlineLoading && (
                <div className="flex items-center gap-2 px-2 py-1 text-xs text-muted">
                  <Loader2 size={13} className="animate-spin text-accent" />
                  {t('search.searching')}
                </div>
              )}

              <div className="space-y-0.5 pt-1">
                {mixedFeed.map((item) => renderMixedRow(item))}
              </div>

              {allTracks.length > 6 && (
                <div className="flex flex-wrap items-center gap-2 pt-3">
                  <button
                    onClick={() => setCategory('tracks')}
                    className="rounded-full bg-surface2/70 px-4 py-2 text-xs font-bold text-fg transition hover:bg-surface2"
                  >
                    {ru ? `Показать все треки (${allTracks.length})` : `Show all tracks (${allTracks.length})`}
                  </button>
                  {ytTracks.length > 0 && filter === 'all' && (
                    <button
                      onClick={() => {
                        setFilter('youtube')
                        setCategory('tracks')
                      }}
                      className="flex items-center gap-1.5 rounded-full border border-[#FF0033]/30 bg-[#FF0033]/10 px-3.5 py-2 text-xs font-semibold text-fg transition hover:bg-[#FF0033]/20"
                    >
                      <SourceIcon source="youtube" size={13} /> YT Music ({ytTracks.length})
                    </button>
                  )}
                  {scTracks.length > 0 && filter === 'all' && (
                    <button
                      onClick={() => {
                        setFilter('soundcloud')
                        setCategory('tracks')
                      }}
                      className="flex items-center gap-1.5 rounded-full border border-[#FF5500]/30 bg-[#FF5500]/10 px-3.5 py-2 text-xs font-semibold text-fg transition hover:bg-[#FF5500]/20"
                    >
                      <SourceIcon source="soundcloud" size={13} /> SoundCloud ({scTracks.length})
                    </button>
                  )}
                </div>
              )}
            </div>
          )}

          {!directSpotify && category === 'tracks' && (
            <Section
              title={ru ? `Треки (${allTracks.length})` : `Tracks (${allTracks.length})`}
              action={onlineLoading ? <Loader2 size={16} className="animate-spin text-accent" /> : undefined}
            >
              {allTracks.length > 0 ? (
                <TrackList tracks={allTracks} context={{ name: `Search: ${query}` }} showAlbum={filter === 'local'} showHeader />
              ) : (
                <div className="py-12 text-center text-sm text-muted">{ru ? 'Треки не найдены' : 'No tracks found'}</div>
              )}
            </Section>
          )}

          {!directSpotify && category === 'artists' && (
            <Section title={ru ? `Исполнители (${mergedArtists.length})` : `Artists (${mergedArtists.length})`}>
              {mergedArtists.length > 0 ? (
                <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5">
                  {mergedArtists.map((a) => (
                    <button
                      key={a.key}
                      onClick={() => {
                        addRecentSearch(trimmed)
                        navigate({ name: 'artist', artistId: a.id, artistName: a.name })
                      }}
                      className="group flex flex-col items-center rounded-2xl bg-surface2/35 p-4 text-center transition hover:bg-surface2/70"
                    >
                      {a.cover ? (
                        <img
                          src={a.cover}
                          alt={a.name}
                          className="aspect-square w-full max-w-[140px] rounded-full object-cover shadow-lg transition group-hover:scale-[1.03]"
                        />
                      ) : (
                        <div className="grid aspect-square w-full max-w-[140px] place-items-center rounded-full bg-surface2 text-muted shadow-lg">
                          <User size={38} />
                        </div>
                      )}
                      <div className="mt-3 w-full truncate text-sm font-bold text-fg">{a.name}</div>
                      <div className="mt-0.5 text-xs text-muted">{ru ? 'Исполнитель' : 'Artist'}</div>
                    </button>
                  ))}
                </div>
              ) : (
                <div className="py-12 text-center text-sm text-muted">{ru ? 'Исполнители не найдены' : 'No artists found'}</div>
              )}
            </Section>
          )}

          {!directSpotify && category === 'albums' && (
            <Section title={ru ? `Альбомы (${mergedAlbums.length})` : `Albums (${mergedAlbums.length})`}>
              {mergedAlbums.length > 0 ? (
                <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5">
                  {mergedAlbums.map((al) => (
                    <button
                      key={al.key}
                      onClick={() => {
                        addRecentSearch(trimmed)
                        if (al.online) navigate({ name: 'online-album', albumId: al.online.id, title: al.online.name })
                        else if (al.local) navigate({ name: 'collection', id: al.local.id })
                      }}
                      className="group rounded-2xl bg-surface2/35 p-3 text-left transition hover:bg-surface2/70"
                    >
                      <Cover
                        src={al.cover}
                        seed={al.name}
                        iconSize={32}
                        className="aspect-square w-full rounded-xl shadow-lg transition group-hover:scale-[1.02]"
                      />
                      <div className="mt-2.5 truncate text-sm font-bold text-fg">{al.name}</div>
                      <div className="mt-0.5 truncate text-xs text-muted">
                        {al.artist}
                        {al.year ? ` • ${al.year}` : ''}
                      </div>
                    </button>
                  ))}
                </div>
              ) : (
                <div className="py-12 text-center text-sm text-muted">{ru ? 'Альбомы не найдены' : 'No albums found'}</div>
              )}
            </Section>
          )}

          {!directSpotify && category === 'playlists' && (
            <Section title={ru ? `Плейлисты (${localRes.playlists.length})` : `Playlists (${localRes.playlists.length})`}>
              {localRes.playlists.length > 0 ? (
                <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5">
                  {localRes.playlists.map((pl) => (
                    <CollectionCard key={pl.id} c={pl} />
                  ))}
                </div>
              ) : (
                <div className="rounded-2xl border border-fg/10 bg-surface2/25 p-8 text-center">
                  <div className="text-sm text-muted">
                    {ru ? 'Локальных плейлистов по запросу не найдено.' : 'No matching playlists found.'}
                  </div>
                  <button
                    onClick={() => openImportModal(true)}
                    className="mt-4 inline-flex h-9 items-center gap-2 rounded-full bg-[#1DB954]/15 px-4 text-xs font-bold text-[#1DB954] ring-1 ring-[#1DB954]/30 transition hover:bg-[#1DB954]/25"
                  >
                    <Link2 size={14} /> {t('home.importSpBtn')}
                  </button>
                </div>
              )}
            </Section>
          )}

          {!directSpotify && category === 'profiles' && (
            <Section title={ru ? `Профили (${profileResults.length})` : `Profiles (${profileResults.length})`}>
              {!socialStatus?.signedIn ? (
                <div className="rounded-2xl border border-fg/10 bg-surface2/25 p-8 text-center">
                  <div className="text-sm text-muted">
                    {ru ? 'Войди в аккаунт SoundHub Social, чтобы искать профили.' : 'Sign in to SoundHub Social to search profiles.'}
                  </div>
                  <button
                    onClick={() => navigate({ name: 'social', tab: 'friends' })}
                    className="accent-btn mt-4 inline-flex h-9 items-center gap-2 rounded-full px-5 text-xs font-bold"
                  >
                    {ru ? 'Открыть профили' : 'Open Social'}
                  </button>
                </div>
              ) : profileResults.length > 0 ? (
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                  {profileResults.map((pr) => (
                    <button
                      key={pr.id}
                      onClick={() => navigate({ name: 'social', tab: 'profile', peerId: pr.id })}
                      className="flex items-center gap-3.5 rounded-2xl bg-surface2/40 p-3.5 text-left transition hover:bg-surface2/75"
                    >
                      <FramedAvatar src={pr.avatarData} name={pr.displayName} size={52} badges={pr.badges} ringColor={pr.profileAccent} />
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5">
                          <span className="truncate text-sm font-bold text-fg">{pr.displayName}</span>
                          <BadgeList badges={pr.badges} size="xs" ru={ru} />
                        </div>
                        <div className="truncate text-xs text-muted">@{pr.username}</div>
                        {pr.bio && <div className="mt-0.5 truncate text-[11px] text-fg/70">{pr.bio}</div>}
                      </div>
                    </button>
                  ))}
                </div>
              ) : (
                <div className="py-12 text-center text-sm text-muted">{ru ? 'Профили не найдены' : 'No profiles found'}</div>
              )}
            </Section>
          )}
        </>
      )}
    </div>
  )
}
