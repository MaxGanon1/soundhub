import { useCallback, useEffect, useState } from 'react'
import { Download, Heart, Link2, ListPlus, Loader2, LogIn, LogOut, RefreshCw, User, X } from 'lucide-react'
import type { RemotePlaylistSummary, SoundCloudUserProfile, Track } from '@shared/types'
import { Cover } from './ui'
import { SourceIcon } from './SourceIcon'
import { cx } from '@renderer/lib/format'
import { useT } from '@renderer/lib/i18n'
import { useImporter } from '@renderer/store/importer'
import { useLibrary } from '@renderer/store/library'
import { toast } from '@renderer/store/ui'
import { isYouTubeReady, useYouTube } from '@renderer/store/youtube'

export function LibraryImportModal(): JSX.Element | null {
  const { lang } = useT()
  const ru = lang === 'ru'

  const open = useImporter((s) => s.open)
  const tab = useImporter((s) => s.tab)
  const setTab = useImporter((s) => s.setTab)
  const closeModal = useImporter((s) => s.closeModal)
  const scAuth = useImporter((s) => s.scAuth)
  const scSigningIn = useImporter((s) => s.scSigningIn)
  const signInSc = useImporter((s) => s.signInSc)
  const signOutSc = useImporter((s) => s.signOutSc)

  const ytAuth = useYouTube((s) => s.auth)
  const ytSigningIn = useYouTube((s) => s.signingIn)
  const openYtSignIn = useYouTube((s) => s.openSignIn)
  const ytReady = isYouTubeReady(ytAuth)

  // YouTube Music state
  const [ytPlaylists, setYtPlaylists] = useState<RemotePlaylistSummary[]>([])
  const [ytLoading, setYtLoading] = useState(false)
  const [ytError, setYtError] = useState<string | null>(null)
  const [ytUrl, setYtUrl] = useState('')

  // SoundCloud state
  const [scInput, setScInput] = useState('')
  const [scProfile, setScProfile] = useState<SoundCloudUserProfile | null>(null)
  const [scPlaylists, setScPlaylists] = useState<RemotePlaylistSummary[]>([])
  const [scLoading, setScLoading] = useState(false)
  const [scError, setScError] = useState<string | null>(null)

  const [busyId, setBusyId] = useState<string | null>(null)
  const [listText, setListText] = useState('')

  const loadYt = useCallback(async () => {
    setYtLoading(true)
    setYtError(null)
    try {
      setYtPlaylists(await window.soundhub.youtube.listMyPlaylists())
    } catch (e) {
      setYtError((e as Error).message)
    } finally {
      setYtLoading(false)
    }
  }, [])

  const loadScMine = useCallback(async () => {
    setScLoading(true)
    setScError(null)
    try {
      const list = await window.soundhub.soundcloud.listMyPlaylists()
      setScProfile(scAuth.user ?? null)
      setScPlaylists(list)
    } catch (e) {
      setScError((e as Error).message)
    } finally {
      setScLoading(false)
    }
  }, [scAuth.user])

  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent): void => {
      if (e.key === 'Escape' && !busyId) closeModal()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open, busyId, closeModal])

  useEffect(() => {
    if (!open) return
    if (tab === 'youtube' && ytReady) {
      void loadYt()
    }
  }, [open, tab, ytReady, loadYt])

  useEffect(() => {
    if (!open) return
    if (tab === 'soundcloud' && scAuth.signedIn && !scProfile) {
      void loadScMine()
    }
  }, [open, tab, scAuth.signedIn, scProfile, loadScMine])

  if (!open) return null

  const saveAsPlaylist = (name: string, tracks: Track[], meta?: { cover?: string; sourceUrl?: string }): void => {
    const lib = useLibrary.getState()
    lib.rememberTracks(tracks)
    lib.createPlaylist(
      name,
      tracks.map((tr) => tr.id),
      meta
    )
    toast(ru ? `Импортирован «${name}» (${tracks.length} треков)` : `Imported "${name}" (${tracks.length} tracks)`, 'success')
  }

  const saveToLiked = (sourceLabel: string, tracks: Track[]): void => {
    const added = useLibrary.getState().addLikedTracks(tracks)
    toast(
      ru
        ? `${sourceLabel}: добавлено ${added} новых треков в «Любимые» (всего загружено ${tracks.length})`
        : `${sourceLabel}: added ${added} new tracks to Liked Songs (${tracks.length} loaded)`,
      'success'
    )
  }

  const handleYtLiked = async (mode: 'liked' | 'playlist'): Promise<void> => {
    setBusyId(`yt-liked-${mode}`)
    try {
      const tracks = await window.soundhub.youtube.importLiked()
      if (!tracks.length) {
        toast(ru ? 'Лайкнутые треки YouTube Music не найдены' : 'No YouTube Music liked tracks found', 'info')
        return
      }
      if (mode === 'liked') saveToLiked('YouTube Music', tracks)
      else saveAsPlaylist(ru ? 'YouTube Music • Любимые' : 'YouTube Music • Liked', tracks, { cover: tracks[0]?.cover })
    } catch (e) {
      toast((e as Error).message, 'error')
    } finally {
      setBusyId(null)
    }
  }

  const handleYtPlaylist = async (idOrUrl: string): Promise<void> => {
    if (!idOrUrl.trim()) return
    setBusyId(`yt-pl-${idOrUrl}`)
    try {
      const res = await window.soundhub.youtube.importPlaylist(idOrUrl.trim())
      if (!res.tracks.length) {
        toast(ru ? 'Плейлист пуст или недоступен' : 'Playlist is empty or unavailable', 'info')
        return
      }
      saveAsPlaylist(res.name, res.tracks, { cover: res.cover, sourceUrl: res.sourceUrl })
      if (idOrUrl === ytUrl) setYtUrl('')
    } catch (e) {
      toast((e as Error).message, 'error')
    } finally {
      setBusyId(null)
    }
  }

  const handleScLookup = async (e: React.FormEvent): Promise<void> => {
    e.preventDefault()
    const raw = scInput.trim()
    if (!raw) return
    if (/\/sets\//i.test(raw)) {
      await handleScPlaylist(raw)
      return
    }
    setScLoading(true)
    setScError(null)
    try {
      const res = await window.soundhub.soundcloud.resolveProfile(raw)
      setScProfile(res.user)
      setScPlaylists(res.playlists)
      useImporter.getState().setScSavedProfile(res.user)
      void useImporter.getState().syncPlaylists(true)
    } catch (err) {
      setScError((err as Error).message)
    } finally {
      setScLoading(false)
    }
  }

  const handleScLiked = async (mode: 'liked' | 'playlist'): Promise<void> => {
    const activeUser = scProfile ?? scAuth.user
    setBusyId(`sc-liked-${mode}`)
    try {
      const tracks = await window.soundhub.soundcloud.importLiked(activeUser?.id)
      if (!tracks.length) {
        toast(ru ? 'Лайкнутые треки SoundCloud не найдены' : 'No SoundCloud liked tracks found', 'info')
        return
      }
      if (mode === 'liked') saveToLiked('SoundCloud', tracks)
      else
        saveAsPlaylist(
          activeUser?.username ? `SoundCloud • ${activeUser.username}` : ru ? 'SoundCloud • Лайки' : 'SoundCloud • Likes',
          tracks,
          { cover: tracks[0]?.cover }
        )
    } catch (e) {
      toast((e as Error).message, 'error')
    } finally {
      setBusyId(null)
    }
  }

  const handleScPlaylist = async (idOrUrl: string): Promise<void> => {
    setBusyId(`sc-pl-${idOrUrl}`)
    try {
      const res = await window.soundhub.soundcloud.importPlaylist(idOrUrl.trim())
      if (!res.tracks.length) {
        toast(ru ? 'Плейлист пуст или содержит только заблокированные треки' : 'Playlist is empty or unavailable', 'info')
        return
      }
      saveAsPlaylist(res.name, res.tracks, { cover: res.cover, sourceUrl: res.sourceUrl })
      if (idOrUrl === scInput) setScInput('')
    } catch (e) {
      toast((e as Error).message, 'error')
    } finally {
      setBusyId(null)
    }
  }

  const handleList = async (): Promise<void> => {
    if (!listText.trim()) return
    setBusyId('list')
    try {
      const res = await window.soundhub.catalog.loadSongList(listText)
      if (!res.tracks.length) {
        toast(
          ru
            ? 'Песен не нашлось. Канал должен быть открытым, а в списке каждая строка вида «Артист - Песня»'
            : 'No songs found. The channel must be public; in a list each line is "Artist - Song"',
          'info'
        )
        return
      }
      saveAsPlaylist(res.name || (ru ? 'Мой список' : 'My list'), res.tracks)
      setListText('')
    } catch (e) {
      toast((e as Error).message, 'error')
    } finally {
      setBusyId(null)
    }
  }

  const activeScUser = scProfile ?? scAuth.user
  const visibleYtPlaylists = ytPlaylists.filter((p) => !p.isLiked)

  return (
    <div
      className="fixed inset-0 z-50 flex animate-fade-in items-center justify-center bg-black/60 p-4 backdrop-blur-sm"
      onClick={() => !busyId && closeModal()}
    >
      <div
        className="panel-strong flex max-h-[84vh] w-full max-w-2xl flex-col rounded-3xl p-6 shadow-2xl shadow-black/70"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-4">
          <div>
            <h2 className="text-xl font-bold">
              {ru ? 'Импорт лайков и плейлистов' : 'Import likes & playlists'}
            </h2>
            <p className="mt-0.5 text-xs text-muted">
              {ru
                ? 'Из YouTube Music, SoundCloud, Telegram или готовым списком.'
                : 'From YouTube Music, SoundCloud, Telegram or a plain list.'}
            </p>
          </div>
          <div className="flex items-center gap-1">
            <button
              hidden={tab === 'list'}
              onClick={() => (tab === 'youtube' ? void loadYt() : void loadScMine())}
              disabled={busyId !== null || ytLoading || scLoading || (tab === 'youtube' ? !ytReady : !scAuth.signedIn)}
              className="grid h-8 w-8 place-items-center rounded-full text-muted transition hover:bg-surface2/60 hover:text-fg disabled:opacity-35"
              title={ru ? 'Обновить' : 'Refresh'}
            >
              <RefreshCw size={15} className={ytLoading || scLoading ? 'animate-spin' : ''} />
            </button>
            <button
              onClick={closeModal}
              disabled={Boolean(busyId)}
              className="grid h-8 w-8 place-items-center rounded-full text-muted transition hover:bg-surface2/60 hover:text-fg disabled:opacity-40"
              aria-label="Close"
            >
              <X size={18} />
            </button>
          </div>
        </div>

        {/* Tabs */}
        <div className="mt-4 flex gap-2">
          {(['youtube', 'soundcloud', 'list'] as const).map((id) => (
            <button
              key={id}
              onClick={() => setTab(id)}
              className={cx(
                'flex h-9 items-center gap-2 rounded-full px-4 text-xs font-bold transition',
                tab === id ? 'accent-btn neon-glow' : 'bg-surface2/60 text-fg/80 hover:bg-surface2'
              )}
            >
              {id === 'list' ? <ListPlus size={15} /> : <SourceIcon source={id} size={15} />}
              {id === 'youtube' ? 'YouTube Music' : id === 'soundcloud' ? 'SoundCloud' : ru ? 'Telegram и VK' : 'Telegram and VK'}
            </button>
          ))}
        </div>

        {/* Body */}
        <div className="mt-4 flex min-h-0 flex-1 flex-col overflow-hidden">
          {tab === 'list' ? (
            <>
              <p className="text-sm leading-relaxed text-fg/80">
                {ru
                  ? 'Telegram: вставь ссылку на открытый канал с песнями. VK и всё остальное: вставь список, по одной песне в строке, «Артист - Песня».'
                  : 'Telegram: paste a link to a public channel with songs. VK and anything else: paste a list, one song per line, "Artist - Song".'}
              </p>
              <textarea
                value={listText}
                onChange={(e) => setListText(e.target.value)}
                aria-label={ru ? 'Ссылка или список песен' : 'Link or song list'}
                placeholder={'t.me/channel\n\nMiyagi - Captain\nImagine Dragons - Believer'}
                spellCheck={false}
                className="field mt-3 h-52 w-full resize-none rounded-2xl p-4 text-sm outline-none placeholder:text-muted focus:ring-2 focus:ring-accent/50"
              />
              <button
                onClick={() => void handleList()}
                disabled={!listText.trim() || Boolean(busyId)}
                className="accent-btn mt-3 flex h-10 items-center gap-2 self-start rounded-full px-5 text-sm font-bold disabled:opacity-45"
              >
                {busyId === 'list' ? <Loader2 size={15} className="animate-spin" /> : <Download size={15} />}
                {ru ? 'Перенести' : 'Import'}
              </button>
            </>
          ) : tab === 'youtube' ? (
            <>
              {/* URL quick import */}
              <form
                onSubmit={(e) => {
                  e.preventDefault()
                  void handleYtPlaylist(ytUrl)
                }}
                className="flex gap-2"
              >
                <div className="relative flex-1">
                  <Link2 size={14} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-muted" />
                  <input
                    value={ytUrl}
                    onChange={(e) => setYtUrl(e.target.value)}
                    placeholder={ru ? 'Ссылка на плейлист YouTube / YT Music…' : 'Paste YouTube / YT Music playlist URL…'}
                    spellCheck={false}
                    className="field h-9 w-full rounded-full pl-9 pr-3 text-xs outline-none placeholder:text-muted focus:ring-2 focus:ring-accent/50"
                  />
                </div>
                <button
                  type="submit"
                  disabled={!ytUrl.trim() || Boolean(busyId)}
                  className="accent-btn flex h-9 shrink-0 items-center gap-1.5 rounded-full px-4 text-xs font-bold disabled:opacity-45"
                >
                  {busyId === `yt-pl-${ytUrl}` ? <Loader2 size={13} className="animate-spin" /> : <Download size={13} />}
                  {ru ? 'Импорт' : 'Import'}
                </button>
              </form>

              {!ytReady ? (
                <div className="mt-4 flex flex-col items-center justify-center rounded-2xl border border-fg/10 bg-surface2/30 px-6 py-10 text-center">
                  <SourceIcon source="youtube" size={40} />
                  <h3 className="mt-3 text-base font-bold">
                    {ru ? 'Войдите в YouTube Music' : 'Sign in to YouTube Music'}
                  </h3>
                  <p className="mt-1 max-w-sm text-xs text-muted">
                    {ru
                      ? 'После входа здесь автоматически появятся ваши лайкнутые треки и плейлисты.'
                      : 'Once signed in, your liked tracks and playlists will load here automatically.'}
                  </p>
                  <button
                    onClick={() => void openYtSignIn()}
                    disabled={ytSigningIn}
                    className="accent-btn mt-4 flex h-9 items-center gap-2 rounded-full px-5 text-xs font-bold disabled:opacity-50"
                  >
                    {ytSigningIn ? <Loader2 size={14} className="animate-spin" /> : <LogIn size={14} />}
                    {ru ? 'Войти в YouTube Music' : 'Sign in to YouTube Music'}
                  </button>
                </div>
              ) : (
                <>
                  {/* Liked Music Card */}
                  <div className="mt-4 flex flex-wrap items-center gap-3 rounded-2xl border border-[#FF0033]/25 bg-[#FF0033]/10 p-3">
                    <div className="grid h-12 w-12 shrink-0 place-items-center rounded-xl bg-gradient-to-br from-[#FF0033] to-rose-700 text-white">
                      <Heart size={20} fill="currentColor" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="font-bold">
                        {ru ? 'Лайкнутые треки YouTube Music' : 'YouTube Music Liked Tracks'}
                      </div>
                      <div className="text-xs text-fg/70">
                        {ru ? 'До 300 последних треков из вашей коллекции' : 'Up to 300 recent liked tracks'}
                      </div>
                    </div>
                    <div className="flex shrink-0 gap-2">
                      <button
                        disabled={Boolean(busyId)}
                        onClick={() => void handleYtLiked('liked')}
                        className="accent-btn flex h-8 items-center gap-1.5 rounded-full px-3.5 text-xs font-bold disabled:opacity-50"
                      >
                        {busyId === 'yt-liked-liked' ? <Loader2 size={13} className="animate-spin" /> : <Heart size={13} />}
                        {ru ? 'В «Любимые»' : 'To Liked'}
                      </button>
                      <button
                        disabled={Boolean(busyId)}
                        onClick={() => void handleYtLiked('playlist')}
                        className="flex h-8 items-center gap-1.5 rounded-full bg-black/25 px-3.5 text-xs font-semibold hover:bg-black/40 disabled:opacity-50"
                      >
                        {busyId === 'yt-liked-playlist' ? (
                          <Loader2 size={13} className="animate-spin" />
                        ) : (
                          <ListPlus size={13} />
                        )}
                        {ru ? 'Как плейлист' : 'As playlist'}
                      </button>
                    </div>
                  </div>

                  {/* Playlists list */}
                  <div className="mt-3 flex-1 overflow-y-auto pr-1">
                    {ytLoading ? (
                      <div className="flex flex-col items-center justify-center py-10 text-sm text-muted">
                        <Loader2 size={22} className="mb-2 animate-spin text-accent" />
                        {ru ? 'Загрузка плейлистов…' : 'Loading playlists…'}
                      </div>
                    ) : ytError ? (
                      <div className="rounded-2xl border border-red-400/25 bg-red-400/10 p-4 text-sm text-red-200">
                        {ytError}
                      </div>
                    ) : visibleYtPlaylists.length === 0 ? (
                      <div className="py-10 text-center text-sm text-muted">
                        {ru ? 'Плейлисты не найдены.' : 'No playlists found.'}
                      </div>
                    ) : (
                      <div className="space-y-1.5">
                        {visibleYtPlaylists.map((p) => (
                          <div
                            key={p.id}
                            className="flex items-center gap-3 rounded-xl bg-surface2/35 p-2.5 transition hover:bg-surface2/60"
                          >
                            <Cover src={p.cover} seed={p.name} iconSize={16} className="h-12 w-12 shrink-0 rounded-lg" />
                            <div className="min-w-0 flex-1">
                              <div className="truncate text-sm font-semibold">{p.name}</div>
                              <div className="truncate text-xs text-muted">
                                {p.subtitle || (p.trackCount ? `${p.trackCount} ${ru ? 'треков' : 'tracks'}` : 'YouTube Music')}
                              </div>
                            </div>
                            <button
                              disabled={Boolean(busyId)}
                              onClick={() => void handleYtPlaylist(p.id)}
                              className="accent-btn flex h-8 shrink-0 items-center gap-1.5 rounded-full px-4 text-xs font-bold disabled:opacity-50"
                            >
                              {busyId === `yt-pl-${p.id}` ? (
                                <Loader2 size={13} className="animate-spin" />
                              ) : (
                                <Download size={13} />
                              )}
                              {ru ? 'Импорт' : 'Import'}
                            </button>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </>
              )}
            </>
          ) : (
            <>
              {/* Auth bar */}
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-fg/10 bg-surface2/30 px-3.5 py-2.5">
                {scAuth.signedIn && scAuth.user ? (
                  <>
                    <div className="flex min-w-0 items-center gap-2.5">
                      {scAuth.user.avatar ? (
                        <Cover src={scAuth.user.avatar} seed={scAuth.user.username} className="h-8 w-8 rounded-full" />
                      ) : (
                        <SourceIcon source="soundcloud" size={24} />
                      )}
                      <div className="min-w-0">
                        <div className="truncate text-xs font-bold">{scAuth.user.username}</div>
                        <div className="text-[11px] text-emerald-400">
                          {ru ? 'Подключён' : 'Signed in'}
                        </div>
                      </div>
                    </div>
                    <button
                      onClick={() => {
                        setScProfile(null)
                        setScPlaylists([])
                        void signOutSc()
                      }}
                      className="flex h-8 items-center gap-1.5 rounded-full bg-surface2/70 px-3 text-xs font-semibold hover:bg-red-500/15 hover:text-red-400"
                    >
                      <LogOut size={13} /> {ru ? 'Выйти' : 'Sign out'}
                    </button>
                  </>
                ) : (
                  <>
                    <div className="text-xs text-muted">
                      {ru
                        ? 'Войдите для приватных лайков/плейлистов или введите ник / ссылку ниже.'
                        : 'Sign in for private likes/playlists, or enter a username / URL below.'}
                    </div>
                    <button
                      onClick={() => void signInSc()}
                      disabled={scSigningIn}
                      className="accent-btn flex h-8 shrink-0 items-center gap-1.5 rounded-full px-4 text-xs font-bold disabled:opacity-50"
                    >
                      {scSigningIn ? <Loader2 size={13} className="animate-spin" /> : <LogIn size={13} />}
                      {ru ? 'Войти в SoundCloud' : 'Sign in to SoundCloud'}
                    </button>
                  </>
                )}
              </div>

              {/* Username / Profile / Playlist URL input */}
              <form onSubmit={(e) => void handleScLookup(e)} className="mt-3 flex gap-2">
                <div className="relative flex-1">
                  <User size={14} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-muted" />
                  <input
                    value={scInput}
                    onChange={(e) => setScInput(e.target.value)}
                    placeholder={
                      ru
                        ? 'Ник, ссылка на профиль или плейлист (/sets/...) SoundCloud…'
                        : 'SoundCloud username, profile URL, or playlist (/sets/...) URL…'
                    }
                    spellCheck={false}
                    className="field h-9 w-full rounded-full pl-9 pr-3 text-xs outline-none placeholder:text-muted focus:ring-2 focus:ring-accent/50"
                  />
                </div>
                <button
                  type="submit"
                  disabled={!scInput.trim() || scLoading || Boolean(busyId)}
                  className="accent-btn flex h-9 shrink-0 items-center gap-1.5 rounded-full px-4 text-xs font-bold disabled:opacity-45"
                >
                  {scLoading || busyId === `sc-pl-${scInput}` ? (
                    <Loader2 size={13} className="animate-spin" />
                  ) : (
                    <Download size={13} />
                  )}
                  {ru ? 'Загрузить' : 'Load'}
                </button>
              </form>

              {activeScUser && (
                <>
                  <div className="mt-4 flex flex-wrap items-center gap-3 rounded-2xl border border-[#FF5500]/25 bg-[#FF5500]/10 p-3">
                    {activeScUser.avatar ? (
                      <Cover src={activeScUser.avatar} seed={activeScUser.username} className="h-12 w-12 shrink-0 rounded-xl" />
                    ) : (
                      <div className="grid h-12 w-12 shrink-0 place-items-center rounded-xl bg-gradient-to-br from-[#FF5500] to-orange-700 text-white">
                        <Heart size={20} fill="currentColor" />
                      </div>
                    )}
                    <div className="min-w-0 flex-1">
                      <div className="truncate font-bold">
                        {ru ? `Лайки • ${activeScUser.username}` : `Likes • ${activeScUser.username}`}
                      </div>
                      <div className="text-xs text-fg/70">
                        {activeScUser.likesCount != null
                          ? `${activeScUser.likesCount} ${ru ? 'лайков' : 'likes'}`
                          : ru
                            ? 'До 300 последних лайкнутых треков'
                            : 'Up to 300 recent liked tracks'}
                      </div>
                    </div>
                    <div className="flex shrink-0 gap-2">
                      <button
                        disabled={Boolean(busyId)}
                        onClick={() => void handleScLiked('liked')}
                        className="accent-btn flex h-8 items-center gap-1.5 rounded-full px-3.5 text-xs font-bold disabled:opacity-50"
                      >
                        {busyId === 'sc-liked-liked' ? <Loader2 size={13} className="animate-spin" /> : <Heart size={13} />}
                        {ru ? 'В «Любимые»' : 'To Liked'}
                      </button>
                      <button
                        disabled={Boolean(busyId)}
                        onClick={() => void handleScLiked('playlist')}
                        className="flex h-8 items-center gap-1.5 rounded-full bg-black/25 px-3.5 text-xs font-semibold hover:bg-black/40 disabled:opacity-50"
                      >
                        {busyId === 'sc-liked-playlist' ? (
                          <Loader2 size={13} className="animate-spin" />
                        ) : (
                          <ListPlus size={13} />
                        )}
                        {ru ? 'Как плейлист' : 'As playlist'}
                      </button>
                    </div>
                  </div>
                </>
              )}

              <div className="mt-3 flex-1 overflow-y-auto pr-1">
                {scLoading ? (
                  <div className="flex flex-col items-center justify-center py-10 text-sm text-muted">
                    <Loader2 size={22} className="mb-2 animate-spin text-accent" />
                    {ru ? 'Загрузка SoundCloud…' : 'Loading SoundCloud…'}
                  </div>
                ) : scError ? (
                  <div className="rounded-2xl border border-red-400/25 bg-red-400/10 p-4 text-sm text-red-200">
                    {scError}
                  </div>
                ) : !activeScUser ? (
                  <div className="py-10 text-center text-xs text-muted">
                    {ru
                      ? 'Войдите в аккаунт или укажите публичный профиль SoundCloud выше.'
                      : 'Sign in or enter a public SoundCloud profile above.'}
                  </div>
                ) : scPlaylists.length === 0 ? (
                  <div className="py-10 text-center text-sm text-muted">
                    {ru ? 'Плейлисты не найдены.' : 'No playlists found.'}
                  </div>
                ) : (
                  <div className="space-y-1.5">
                    {scPlaylists.map((p) => (
                      <div
                        key={p.id}
                        className="flex items-center gap-3 rounded-xl bg-surface2/35 p-2.5 transition hover:bg-surface2/60"
                      >
                        <Cover src={p.cover} seed={p.name} iconSize={16} className="h-12 w-12 shrink-0 rounded-lg" />
                        <div className="min-w-0 flex-1">
                          <div className="truncate text-sm font-semibold">{p.name}</div>
                          <div className="truncate text-xs text-muted">
                            {p.trackCount != null ? `${p.trackCount} ${ru ? 'треков' : 'tracks'}` : 'SoundCloud'}
                            {p.subtitle ? ` • ${p.subtitle}` : ''}
                          </div>
                        </div>
                        <button
                          disabled={Boolean(busyId)}
                          onClick={() => void handleScPlaylist(p.id)}
                          className="accent-btn flex h-8 shrink-0 items-center gap-1.5 rounded-full px-4 text-xs font-bold disabled:opacity-50"
                        >
                          {busyId === `sc-pl-${p.id}` ? (
                            <Loader2 size={13} className="animate-spin" />
                          ) : (
                            <Download size={13} />
                          )}
                          {ru ? 'Импорт' : 'Import'}
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  )
}
