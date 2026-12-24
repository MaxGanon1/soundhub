import { useEffect, useMemo, useRef, useState } from 'react'
import { Loader2, Pause, Play, Radio, Shuffle } from 'lucide-react'
import type { AlbumSummary, ArtistProfile, Track } from '@shared/types'
import { splitArtists } from '@renderer/components/ArtistLinks'
import { SourceIcon } from '@renderer/components/SourceIcon'
import { TrackList } from '@renderer/components/TrackList'
import { Cover, HScroll, IconButton, Section } from '@renderer/components/ui'
import { extractPalette, rgbCss, type Rgb } from '@renderer/lib/colors'
import { cx } from '@renderer/lib/format'
import { useT } from '@renderer/lib/i18n'
import { SOURCES } from '@renderer/lib/sources'
import { useLibrary } from '@renderer/store/library'
import { usePlayer } from '@renderer/store/player'
import { useUI } from '@renderer/store/ui'

type ArtistTab = 'youtube' | 'soundcloud' | 'local'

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
  const ytLoadedForRef = useRef<string>('')
  const [scTracks, setScTracks] = useState<Track[] | null>(null)
  const [scLoading, setScLoading] = useState(false)
  const [scError, setScError] = useState<string | null>(null)
  const scLoadedForRef = useRef<string>('')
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
    scLoadedForRef.current = ''
    setYtTracks(null)
    setYtError(null)
    setYtLoading(false)
    ytLoadedForRef.current = ''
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
    if (sourceTab !== 'youtube') return
    const queryName = (meta?.name ?? artistName).trim()
    if (!queryName || ytLoadedForRef.current === queryName) return
    let alive = true
    ytLoadedForRef.current = queryName
    setYtLoading(true)
    setYtError(null)
    window.soundhub.search
      .online({ query: queryName, sources: ['youtube'], limit: 20 })
      .then((res) => {
        if (!alive) return
        setYtTracks(res.tracks)
        if (res.errors.youtube) setYtError(res.errors.youtube)
      })
      .catch((e: Error) => {
        if (!alive) return
        ytLoadedForRef.current = ''
        setYtTracks([])
        setYtError(e.message)
      })
      .finally(() => {
        if (alive) setYtLoading(false)
      })
    window.soundhub.search
      .online({ query: `${queryName} feat`, sources: ['youtube'], limit: 15 })
      .then((res) => {
        if (!alive) return
        setFeatSearchTracks(res.tracks)
      })
      .catch(() => undefined)
    return () => {
      alive = false
    }
  }, [sourceTab, meta?.name, artistName])

  useEffect(() => {
    if (sourceTab !== 'soundcloud') return
    const queryName = (meta?.name ?? artistName).trim()
    if (!queryName || scLoadedForRef.current === queryName) return
    let alive = true
    scLoadedForRef.current = queryName
    setScLoading(true)
    setScError(null)
    window.soundhub.search
      .online({ query: queryName, sources: ['soundcloud'], limit: 20 })
      .then((res) => {
        if (!alive) return
        setScTracks(res.tracks)
        if (res.errors.soundcloud) setScError(res.errors.soundcloud)
      })
      .catch((e: Error) => {
        if (!alive) return
        scLoadedForRef.current = ''
        setScTracks([])
        setScError(e.message)
      })
      .finally(() => {
        if (alive) setScLoading(false)
      })
    return () => {
      alive = false
    }
  }, [sourceTab, meta?.name, artistName])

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

  const tabs: ArtistTab[] = matchingLocal.length > 0 ? ['youtube', 'soundcloud', 'local'] : ['youtube', 'soundcloud']

  return (
    <div className="pb-10">
      <div
        className="px-6 pb-6 pt-10 transition-colors duration-700"
        style={{ background: `linear-gradient(180deg, ${color} 0%, transparent 100%)` }}
      >
        <div className="flex items-end gap-6">
          <Cover src={heroCover} seed={displayName} iconSize={64} className="h-48 w-48 shrink-0 rounded-full shadow-2xl shadow-black/50" />
          <div className="min-w-0 pb-1">
            <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-[0.14em] text-fg/80">
              <SourceIcon source={sourceTab} size={14} />
              {t('artist.label')}
            </div>
            <h1 className="mt-2 truncate text-5xl font-black leading-tight tracking-tight">{displayName}</h1>
            {meta?.fans != null && meta.fans > 0 && (
              <div className="mt-2 text-sm text-fg/75">
                {t('artist.fans', { n: meta.fans.toLocaleString() })}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Actions + source switcher */}
      <div className="flex flex-wrap items-center justify-between gap-4 px-6 py-4">
        <div className="flex items-center gap-4">
          <button
            onClick={() =>
              live
                ? usePlayer.getState().toggle()
                : usePlayer.getState().playQueue(shownTracks, 0, { name: contextLabel })
            }
            disabled={!shownTracks.length}
            className="accent-btn grid h-14 w-14 place-items-center rounded-full shadow-xl disabled:opacity-40"
          >
            {live ? <Pause size={24} fill="currentColor" /> : <Play size={24} fill="currentColor" className="ml-1" />}
          </button>
          <IconButton
            title={t('col.shufflePlay')}
            disabled={!shownTracks.length}
            className="h-10 w-10"
            onClick={() => {
              usePlayer.setState({ shuffle: true })
              usePlayer.getState().playQueue(shownTracks, Math.floor(Math.random() * shownTracks.length), { name: contextLabel })
            }}
          >
            <Shuffle size={22} />
          </IconButton>
          <button
            onClick={() => {
              const seed = shownTracks[0] ?? ytTracks?.[0] ?? scTracks?.[0]
              if (seed) void usePlayer.getState().startTrackRadio(seed)
            }}
            disabled={!shownTracks.length && !ytTracks?.length && !scTracks?.length}
            className="flex h-9 items-center gap-2 rounded-full bg-surface2/60 px-4 text-xs font-semibold transition hover:bg-surface2 hover:text-accent disabled:opacity-40"
          >
            <Radio size={15} /> {t('artist.radio')}
          </button>
        </div>

        <div className="flex items-center gap-2">
          {tabs.map((id) => {
            const active = sourceTab === id
            return (
              <button
                key={id}
                onClick={() => setSourceTab(id)}
                className={cx(
                  'flex h-8 items-center gap-2 rounded-full px-3.5 text-[13px] font-semibold transition',
                  active ? 'accent-btn neon-glow' : 'bg-surface2/60 text-fg/85 hover:bg-surface2'
                )}
              >
                <SourceIcon source={id} size={14} />
                {SOURCES[id].label}
              </button>
            )
          })}
        </div>
      </div>

      <div className="px-6">
        {(ytLoading && sourceTab === 'youtube') || (scLoading && sourceTab === 'soundcloud') ? (
          <div className="flex items-center gap-3 py-12 text-sm text-muted">
            <Loader2 size={20} className="animate-spin text-accent" />
            {t('artist.loading')}
          </div>
        ) : shownTracks.length > 0 ? (
          <Section title={SOURCES[sourceTab].label} className="mt-2">
            <TrackList
              tracks={shownTracks}
              context={{ name: contextLabel }}
              showAlbum={sourceTab === 'local'}
              showHeader
            />
          </Section>
        ) : sourceTab === 'soundcloud' && scError ? (
          <div className="mt-4 rounded-2xl border border-amber-400/25 bg-amber-400/10 p-4 text-sm text-amber-100">
            {scError}
          </div>
        ) : sourceTab === 'youtube' && ytError ? (
          <div className="mt-4 rounded-2xl border border-amber-400/25 bg-amber-400/10 p-4 text-sm text-amber-100">
            {ytError}
          </div>
        ) : (
          <div className="py-12 text-sm text-muted">{t('artist.noTracks')}</div>
        )}

        {featTracks.length > 0 && (
          <Section title={ru ? 'Фиты и совместные треки' : 'Features & Collabs'}>
            <TrackList
              tracks={featTracks}
              context={{ name: `${displayName} • ${ru ? 'Фиты' : 'Features'}` }}
              showAlbum={false}
            />
          </Section>
        )}

        {meta && meta.albums.length > 0 && (
          <Section title={t('artist.discography')}>
            <HScroll>
              {meta.albums.map((alb) => (
                <button
                  key={alb.id}
                  onClick={() => navigate({ name: 'online-album', albumId: alb.id, title: alb.name })}
                  className="group w-[180px] shrink-0 rounded-2xl p-3 text-left transition hover:bg-surface2/50"
                >
                  <div className="aspect-square overflow-hidden rounded-xl shadow-lg shadow-black/40">
                    <Cover
                      src={alb.cover}
                      seed={alb.name}
                      iconSize={36}
                      className="h-full w-full transition duration-500 group-hover:scale-105"
                    />
                  </div>
                  <div className="mt-3 truncate font-semibold text-fg">{alb.name}</div>
                  <div className="mt-0.5 truncate text-xs text-muted">
                    {alb.year ? `${alb.year}` : t('col.album')}
                    {alb.trackCount ? ` • ${alb.trackCount}` : ''}
                  </div>
                </button>
              ))}
            </HScroll>
          </Section>
        )}
      </div>
    </div>
  )
}
