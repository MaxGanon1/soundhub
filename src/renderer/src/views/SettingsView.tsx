import { useEffect, useState, type ReactNode } from 'react'
import {
  AudioLines,
  CheckCircle2,
  ChevronDown,
  Copy,
  Download,
  ExternalLink,
  FileText,
  FolderOpen,
  FolderPlus,
  Globe,
  HardDrive,
  Info,
  Keyboard,
  ListMusic,
  Loader2,
  LogIn,
  LogOut,
  Palette,
  RefreshCw,
  Save,
  SlidersHorizontal,
  Sparkles,
  Trash2,
  Users,
  XCircle
} from 'lucide-react'
import type {
  AppBehaviorSettings,
  AutoUpdateState,
  CookieBrowser,
  MatchPreference,
  UpdateCheckResult,
  UpdateDownloadProgress
} from '@shared/types'
import { SourceIcon } from '@renderer/components/SourceIcon'
import { Cover, Toggle } from '@renderer/components/ui'
import { cx, plural } from '@renderer/lib/format'
import { useT } from '@renderer/lib/i18n'
import { useImporter } from '@renderer/store/importer'
import { useLibrary } from '@renderer/store/library'
import { useSpotify } from '@renderer/store/spotify'
import { useTheme } from '@renderer/store/theme'
import { toast } from '@renderer/store/ui'
import { isYouTubeReady, useYouTube } from '@renderer/store/youtube'
import { useYtDlp } from '@renderer/store/ytdlp'
import { ScanStatus } from './shared'

const REDIRECT_URI = 'http://127.0.0.1:43821/callback'
const SITE_URL = 'https://maxganon1.github.io/soundhub/'
const DEFAULT_UPDATE_URL = 'https://maxganon1.github.io/soundhub/latest.json'

type SettingsTab = 'general' | 'accounts' | 'library' | 'updates'

function Card({
  title,
  description,
  children,
  action
}: {
  title: string
  description?: string
  children?: ReactNode
  action?: ReactNode
}): JSX.Element {
  return (
    <section className="rounded-2xl border border-fg/10 bg-surface2/25 p-5">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0 flex-1">
          <h2 className="text-lg font-bold text-fg">{title}</h2>
          {description && <p className="mt-0.5 text-sm text-muted">{description}</p>}
        </div>
        {action}
      </div>
      {children && <div className="mt-4">{children}</div>}
    </section>
  )
}

function formatBytes(b: number): string {
  if (!b) return '0 MB'
  return `${(b / (1024 * 1024)).toFixed(1)} MB`
}

export function SettingsView(): JSX.Element {
  const { t, lang, setLang } = useT()
  const ru = lang === 'ru'

  const [tab, setTab] = useState<SettingsTab>('general')

  const folders = useLibrary((s) => s.folders)
  const trackCount = useLibrary((s) => s.tracks.length)
  const scanning = useLibrary((s) => s.scan !== null)
  const { addFolder, removeFolder, rescan } = useLibrary.getState()
  const togglePanel = useTheme((s) => s.togglePanel)

  const ytdlpStatus = useYtDlp((s) => s.status)
  const checking = useYtDlp((s) => s.checking)
  const downloading = useYtDlp((s) => s.downloading)
  const progress = useYtDlp((s) => s.progress)
  const ytdlpErr = useYtDlp((s) => s.error)
  const { check: checkYtDlp, download: downloadYtDlp } = useYtDlp.getState()
  const ready = Boolean(ytdlpStatus?.installed)

  const ytAuth = useYouTube((s) => s.auth)
  const ytMatchPref = useYouTube((s) => s.matchPref)
  const ytSigningIn = useYouTube((s) => s.signingIn)
  const ytTesting = useYouTube((s) => s.testing)
  const ytTestResult = useYouTube((s) => s.testResult)
  const {
    setAuth: setYtAuth,
    openSignIn: openYtSignIn,
    signOut: signOutYt,
    pickCookiesFile,
    testStream: testYtStream,
    setMatchPref
  } = useYouTube.getState()
  const ytReady = isYouTubeReady(ytAuth)

  const openLibraryImport = useImporter((s) => s.openModal)
  const scAuth = useImporter((s) => s.scAuth)
  const scSigningIn = useImporter((s) => s.scSigningIn)
  const signInSc = useImporter((s) => s.signInSc)
  const signOutSc = useImporter((s) => s.signOutSc)

  const spOAuth = useSpotify((s) => s.oauth)
  const spAuthorizing = useSpotify((s) => s.authorizing)
  const { startOAuth, signOutOAuth, setPlaylistsModalOpen, importMyLiked } = useSpotify.getState()
  const [oauthClientId, setOauthClientId] = useState(spOAuth.clientId)

  const [behavior, setBehavior] = useState<AppBehaviorSettings>({
    closeToTray: true,
    globalHotkeys: true,
    autoCheckUpdates: true,
    autoInstallUpdates: true,
    updateUrl: DEFAULT_UPDATE_URL
  })
  const [autoUpdateState, setAutoUpdateState] = useState<AutoUpdateState>({ phase: 'idle' })
  const [urlDraft, setUrlDraft] = useState(DEFAULT_UPDATE_URL)
  const [appVersion, setAppVersion] = useState('1.2.2')
  const [updateChecking, setUpdateChecking] = useState(false)
  const [updateResult, setUpdateResult] = useState<UpdateCheckResult | null>(null)
  const [updateProgress, setUpdateProgress] = useState<UpdateDownloadProgress | null>(null)
  const [updateBusy, setUpdateBusy] = useState(false)
  const [showUpdateServer, setShowUpdateServer] = useState(false)

  useEffect(() => {
    if (spOAuth.clientId) setOauthClientId(spOAuth.clientId)
  }, [spOAuth.clientId])

  useEffect(() => {
    window.soundhub.app
      .getSettings()
      .then((s) => {
        setBehavior(s)
        setUrlDraft(s.updateUrl || '')
      })
      .catch(() => undefined)
    window.soundhub.updater
      .getVersion()
      .then((v) => setAppVersion(v))
      .catch(() => undefined)
    window.soundhub.updater
      .getState()
      .then((s) => setAutoUpdateState(s))
      .catch(() => undefined)
    const off = window.soundhub.updater.onProgress((p) => setUpdateProgress(p))
    const offState = window.soundhub.updater.onState((s) => setAutoUpdateState(s))
    return () => {
      off()
      offState()
    }
  }, [])

  const updateBehavior = async (patch: Partial<AppBehaviorSettings>): Promise<void> => {
    const next = await window.soundhub.app.setSettings(patch)
    setBehavior(next)
  }

  const saveUpdateUrl = async (): Promise<void> => {
    await updateBehavior({ updateUrl: urlDraft.trim() })
    toast(ru ? 'Адрес сервера обновлений сохранён' : 'Update server URL saved', 'success')
  }

  const handleCheckUpdates = async (): Promise<void> => {
    setUpdateChecking(true)
    setUpdateResult(null)
    try {
      const target = urlDraft.trim() || behavior.updateUrl
      if (target !== behavior.updateUrl) {
        await updateBehavior({ updateUrl: target })
      }
      const res = await window.soundhub.updater.check(target)
      setUpdateResult(res)
      if (res.notConfigured) {
        setShowUpdateServer(true)
      } else if (res.error) {
        toast(res.error, 'error')
      } else if (res.updateAvailable) {
        toast(ru ? `Доступна версия v${res.latestVersion}` : `Update v${res.latestVersion} available`, 'success')
      } else {
        toast(ru ? 'У вас установлена последняя версия' : 'You are up to date', 'success')
      }
    } catch (e) {
      toast((e as Error).message, 'error')
    } finally {
      setUpdateChecking(false)
    }
  }

  const handleInstallUpdate = async (): Promise<void> => {
    if (!updateResult?.manifest) return
    setUpdateBusy(true)
    setUpdateProgress({ phase: 'downloading', received: 0, total: updateResult.manifest.sizeBytes ?? 0, percent: 0 })
    const res = await window.soundhub.updater.downloadAndInstall(updateResult.manifest)
    setUpdateBusy(false)
    if (!res.ok) {
      toast(res.error || (ru ? 'Не удалось скачать обновление' : 'Failed to download update'), 'error')
    } else {
      toast(ru ? 'Запускаем установщик обновления…' : 'Launching update installer…', 'success')
    }
  }

  const copyRedirect = (): void => {
    navigator.clipboard
      ?.writeText(REDIRECT_URI)
      .then(() => toast(ru ? 'Redirect URI скопирован' : 'Redirect URI copied', 'success'))
  }

  const TABS: { id: SettingsTab; label: string; icon: ReactNode }[] = [
    { id: 'general', label: ru ? 'Общие' : 'General', icon: <SlidersHorizontal size={15} /> },
    { id: 'accounts', label: ru ? 'Аккаунты' : 'Accounts', icon: <Users size={15} /> },
    { id: 'library', label: ru ? 'Музыка и движок' : 'Library & Engine', icon: <HardDrive size={15} /> },
    { id: 'updates', label: ru ? 'Обновления' : 'Updates', icon: <Sparkles size={15} /> }
  ]

  const SHORTCUTS: [string, string][] = [
    ['Space', t('sc.playPause')],
    ['Ctrl + → / ←', t('sc.nextPrev')],
    ['Ctrl + ↑ / ↓', t('sc.volume')],
    ['M', t('sc.mute')],
    ['Ctrl + F  or  /', t('sc.search')],
    ['Alt + ← / →', t('sc.history')],
    ['Media keys', t('sc.media')]
  ]

  return (
    <div className="mx-auto max-w-3xl px-6 pb-12 pt-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-3xl font-black tracking-tight text-fg">{t('set.title')}</h1>
        <span className="rounded-full bg-surface2/60 px-3 py-1 font-mono text-xs font-semibold text-muted">
          v{appVersion}
        </span>
      </div>

      {/* Category tabs */}
      <div className="mt-5 flex flex-wrap gap-2 border-b border-fg/10 pb-4">
        {TABS.map((tb) => {
          const active = tab === tb.id
          return (
            <button
              key={tb.id}
              onClick={() => setTab(tb.id)}
              className={cx(
                'flex h-9 items-center gap-2 rounded-full px-4 text-xs font-bold transition',
                active ? 'accent-btn neon-glow' : 'bg-surface2/50 text-fg/80 hover:bg-surface2 hover:text-fg'
              )}
            >
              {tb.icon}
              {tb.label}
            </button>
          )
        })}
      </div>

      <div className="mt-5 space-y-4">
        {tab === 'general' && (
          <>
            <Card
              title={t('set.language')}
              description={t('set.languageDesc')}
              action={
                <div className="flex items-center gap-1.5">
                  <Globe size={16} className="mr-1 text-muted" />
                  {(
                    [
                      ['ru', 'Русский'],
                      ['en', 'English']
                    ] as const
                  ).map(([code, label]) => (
                    <button
                      key={code}
                      onClick={() => setLang(code)}
                      className={cx(
                        'h-9 rounded-full px-4 text-xs font-bold transition',
                        lang === code ? 'accent-btn' : 'bg-surface2/60 text-fg/80 hover:bg-surface2'
                      )}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              }
            />

            <Card title={t('set.system')} description={t('set.systemDesc')}>
              <div className="-mx-3 space-y-1">
                <Toggle
                  checked={behavior.closeToTray}
                  onChange={(v) => void updateBehavior({ closeToTray: v })}
                  label={t('set.tray')}
                  description={t('set.trayDesc')}
                />
                <Toggle
                  checked={behavior.globalHotkeys}
                  onChange={(v) => void updateBehavior({ globalHotkeys: v })}
                  label={t('set.hotkeys')}
                  description={t('set.hotkeysDesc')}
                />
              </div>
            </Card>

            <Card
              title={t('set.appearance')}
              description={t('set.appearanceDesc')}
              action={
                <button
                  onClick={() => togglePanel(true)}
                  className="accent-btn flex h-9 items-center gap-2 rounded-full px-4 text-sm font-bold"
                >
                  <Palette size={15} /> {t('set.customize')}
                </button>
              }
            />

            <Card title={t('set.shortcuts')}>
              <div className="grid grid-cols-1 gap-x-6 gap-y-2 sm:grid-cols-2">
                {SHORTCUTS.map(([k, v]) => (
                  <div key={k} className="flex items-center justify-between gap-3 text-sm">
                    <span className="text-muted">{v}</span>
                    <kbd className="flex items-center gap-1 rounded-md bg-surface2/70 px-2 py-0.5 font-mono text-xs text-fg/90">
                      <Keyboard size={11} className="opacity-60" />
                      {k}
                    </kbd>
                  </div>
                ))}
              </div>
            </Card>
          </>
        )}

        {tab === 'accounts' && (
          <>
            <Card
              title="YouTube Music"
              description={
                ru
                  ? 'Войдите для воспроизведения без ограничений, а также импорта лайков и плейлистов.'
                  : 'Sign in for smooth playback plus importing your likes and playlists.'
              }
              action={
                <span
                  className={cx(
                    'inline-flex shrink-0 items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold',
                    ytReady ? 'bg-emerald-500/15 text-emerald-400' : 'bg-fg/10 text-muted'
                  )}
                >
                  {ytReady ? <CheckCircle2 size={13} /> : <XCircle size={13} />}
                  {ytReady ? (ru ? 'Подключён' : 'Connected') : ru ? 'Не авторизован' : 'Not signed in'}
                </span>
              }
            >
              <div className="flex flex-wrap items-center gap-2">
                <button
                  onClick={() => void openYtSignIn()}
                  disabled={ytSigningIn}
                  className="accent-btn flex h-9 items-center gap-2 rounded-full px-4 text-xs font-bold disabled:opacity-50"
                >
                  {ytSigningIn ? <Loader2 size={14} className="animate-spin" /> : <LogIn size={14} />}
                  {ru ? 'Войти в YouTube Music' : 'Sign in to YouTube Music'}
                </button>
                <button
                  onClick={() => openLibraryImport('youtube')}
                  className="flex h-9 items-center gap-2 rounded-full bg-surface2/60 px-4 text-xs font-semibold transition hover:bg-surface2"
                >
                  <ListMusic size={14} /> {ru ? 'Мои плейлисты и лайки' : 'My playlists & likes'}
                </button>
                <button
                  onClick={() => void testYtStream()}
                  disabled={ytTesting || !ready}
                  className="flex h-9 items-center gap-2 rounded-full bg-surface2/60 px-4 text-xs font-semibold transition hover:bg-surface2 disabled:opacity-40"
                >
                  {ytTesting ? <Loader2 size={14} className="animate-spin" /> : <RefreshCw size={14} />}
                  {ru ? 'Проверить' : 'Test stream'}
                </button>
                {ytReady && (
                  <button
                    onClick={() => void signOutYt()}
                    className="flex h-9 items-center gap-2 rounded-full bg-surface2/60 px-4 text-xs font-semibold text-fg/80 transition hover:bg-red-500/15 hover:text-red-400"
                  >
                    <LogOut size={14} /> {ru ? 'Выйти' : 'Sign out'}
                  </button>
                )}
              </div>

              {ytTestResult && (
                <div
                  className={cx(
                    'mt-3 rounded-xl border px-3 py-2 text-xs',
                    ytTestResult.ok
                      ? 'border-emerald-500/25 bg-emerald-500/10 text-emerald-400'
                      : 'border-amber-400/25 bg-amber-400/10 text-amber-300'
                  )}
                >
                  {ytTestResult.message}
                </div>
              )}

              <div className="mt-4 rounded-xl bg-surface2/35 p-3.5">
                <div className="text-xs font-semibold text-muted">{ru ? 'Источник авторизации' : 'Auth source'}</div>
                <div className="mt-2 flex flex-wrap items-center gap-2">
                  {(
                    [
                      ['session', ru ? 'Окно входа' : 'Sign-in window'],
                      ['browser', ru ? 'Из браузера' : 'Browser'],
                      ['file', 'cookies.txt'],
                      ['none', ru ? 'Выкл' : 'Off']
                    ] as const
                  ).map(([mode, label]) => (
                    <button
                      key={mode}
                      onClick={() =>
                        void setYtAuth({
                          mode,
                          browser: mode === 'browser' ? ytAuth.browser ?? 'chrome' : ytAuth.browser
                        })
                      }
                      className={cx(
                        'h-7 rounded-full px-3 text-xs font-semibold transition',
                        ytAuth.mode === mode ? 'bg-accent/20 text-accent ring-1 ring-accent/50' : 'bg-surface2/70 text-fg/75 hover:bg-surface2'
                      )}
                    >
                      {label}
                    </button>
                  ))}

                  {ytAuth.mode === 'browser' && (
                    <select
                      value={ytAuth.browser ?? 'chrome'}
                      onChange={(e) => void setYtAuth({ mode: 'browser', browser: e.target.value as CookieBrowser })}
                      className="field ml-auto h-7 rounded-full px-3 text-xs font-medium outline-none"
                    >
                      <option value="chrome">Chrome</option>
                      <option value="edge">Edge</option>
                      <option value="firefox">Firefox</option>
                      <option value="brave">Brave</option>
                      <option value="opera">Opera</option>
                      <option value="vivaldi">Vivaldi</option>
                    </select>
                  )}

                  {ytAuth.mode === 'file' && (
                    <button
                      onClick={() => void pickCookiesFile()}
                      className="ml-auto flex h-7 items-center gap-1.5 rounded-full bg-surface2/80 px-3 text-xs font-semibold hover:bg-surface2"
                    >
                      <FileText size={12} /> {ru ? 'Выбрать файл' : 'Choose file'}
                    </button>
                  )}
                </div>
                {ytAuth.mode === 'file' && ytAuth.cookiesFile && (
                  <div className="mt-2 truncate font-mono text-[11px] text-muted">{ytAuth.cookiesFile}</div>
                )}
              </div>
            </Card>

            <Card
              title="SoundCloud"
              description={
                ru
                  ? 'Войдите для импорта приватных лайков и плейлистов (публичные профили работают и без входа).'
                  : 'Sign in to import private likes and playlists (public profiles work without signing in).'
              }
              action={
                <span
                  className={cx(
                    'inline-flex shrink-0 items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold',
                    scAuth.signedIn ? 'bg-emerald-500/15 text-emerald-400' : 'bg-fg/10 text-muted'
                  )}
                >
                  {scAuth.signedIn ? <CheckCircle2 size={13} /> : <XCircle size={13} />}
                  {scAuth.signedIn
                    ? (scAuth.user?.username ?? (ru ? 'Подключён' : 'Connected'))
                    : ru
                      ? 'Не авторизован'
                      : 'Not signed in'}
                </span>
              }
            >
              <div className="flex flex-wrap items-center gap-2">
                <button
                  onClick={() => void signInSc()}
                  disabled={scSigningIn}
                  className="accent-btn flex h-9 items-center gap-2 rounded-full px-4 text-xs font-bold disabled:opacity-50"
                >
                  {scSigningIn ? <Loader2 size={14} className="animate-spin" /> : <LogIn size={14} />}
                  {ru ? 'Войти в SoundCloud' : 'Sign in to SoundCloud'}
                </button>
                <button
                  onClick={() => openLibraryImport('soundcloud')}
                  className="flex h-9 items-center gap-2 rounded-full bg-surface2/60 px-4 text-xs font-semibold transition hover:bg-surface2"
                >
                  <ListMusic size={14} /> {ru ? 'Мои плейлисты и лайки' : 'My playlists & likes'}
                </button>
                {scAuth.signedIn && (
                  <button
                    onClick={() => void signOutSc()}
                    className="flex h-9 items-center gap-2 rounded-full bg-surface2/60 px-4 text-xs font-semibold text-fg/80 transition hover:bg-red-500/15 hover:text-red-400"
                  >
                    <LogOut size={14} /> {ru ? 'Выйти' : 'Sign out'}
                  </button>
                )}
              </div>
            </Card>

            <Card
              title={ru ? 'Spotify (только импорт плейлистов)' : 'Spotify (playlists import only)'}
              description={
                ru
                  ? 'Официальный OAuth (PKCE) для импорта «Любимых треков» и приватных плейлистов.'
                  : 'Official OAuth (PKCE) to import Liked Songs and private playlists.'
              }
              action={
                <span
                  className={cx(
                    'shrink-0 rounded-full px-3 py-1 text-xs font-semibold',
                    spOAuth.signedIn ? 'bg-[#1DB954]/15 text-[#1DB954]' : 'bg-fg/10 text-muted'
                  )}
                >
                  {spOAuth.signedIn ? (ru ? 'Подключён' : 'Signed in') : ru ? 'Только ссылки' : 'Links only'}
                </span>
              }
            >
              {spOAuth.signedIn ? (
                <div className="flex flex-wrap items-center gap-3 rounded-xl bg-surface2/40 p-3.5">
                  {spOAuth.userAvatar ? (
                    <Cover src={spOAuth.userAvatar} seed={spOAuth.userName ?? 'sp'} className="h-10 w-10 rounded-full" />
                  ) : (
                    <SourceIcon source="spotify" size={34} />
                  )}
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-sm font-bold text-fg">{spOAuth.userName ?? 'Spotify User'}</div>
                    <div className="text-xs text-muted">{ru ? 'Доступ: только чтение плейлистов' : 'Scope: read playlists & likes only'}</div>
                  </div>
                  <button
                    onClick={() => setPlaylistsModalOpen(true)}
                    className="accent-btn flex h-9 items-center gap-2 rounded-full px-4 text-xs font-bold"
                  >
                    <ListMusic size={14} /> {ru ? 'Мои плейлисты' : 'My playlists'}
                  </button>
                  <button
                    onClick={() => void importMyLiked()}
                    className="flex h-9 items-center gap-2 rounded-full bg-surface2/70 px-4 text-xs font-semibold hover:bg-surface2"
                  >
                    {ru ? 'Импорт любимых' : 'Import Liked'}
                  </button>
                  <button
                    onClick={() => void signOutOAuth()}
                    className="flex h-9 items-center gap-1.5 rounded-full bg-surface2/60 px-3 text-xs font-semibold text-fg/80 hover:bg-red-500/15 hover:text-red-400"
                  >
                    <LogOut size={13} /> {ru ? 'Выйти' : 'Sign out'}
                  </button>
                </div>
              ) : (
                <div className="space-y-3">
                  <div className="flex flex-col gap-2 sm:flex-row">
                    <input
                      value={oauthClientId}
                      onChange={(e) => setOauthClientId(e.target.value)}
                      placeholder={ru ? 'Spotify Client ID (из Dashboard)' : 'Spotify Client ID (from Dashboard)'}
                      spellCheck={false}
                      className="field h-9 flex-1 rounded-xl px-3 font-mono text-xs outline-none placeholder:font-sans placeholder:text-muted focus:ring-2 focus:ring-accent/50"
                    />
                    <button
                      onClick={() => void startOAuth(oauthClientId)}
                      disabled={spAuthorizing || !oauthClientId.trim()}
                      className="accent-btn flex h-9 shrink-0 items-center justify-center gap-2 rounded-full px-5 text-xs font-bold disabled:opacity-50"
                    >
                      {spAuthorizing ? <Loader2 size={14} className="animate-spin" /> : <LogIn size={14} />}
                      {ru ? 'Войти в Spotify' : 'Sign in with Spotify'}
                    </button>
                  </div>
                  <div className="flex flex-wrap items-center gap-2 text-[11px] text-muted">
                    <span>{ru ? 'Redirect URI:' : 'Redirect URI:'}</span>
                    <button
                      onClick={copyRedirect}
                      className="inline-flex items-center gap-1 rounded bg-surface2/70 px-2 py-0.5 font-mono text-fg/90 hover:text-accent"
                    >
                      {REDIRECT_URI} <Copy size={11} />
                    </button>
                    <button
                      onClick={() => void window.soundhub.shell.openExternal('https://developer.spotify.com/dashboard')}
                      className="inline-flex items-center gap-1 text-accent hover:underline"
                    >
                      Dashboard <ExternalLink size={11} />
                    </button>
                  </div>
                </div>
              )}
            </Card>
          </>
        )}

        {tab === 'library' && (
          <>
            <Card
              title={t('set.local')}
              description={`${plural(folders.length, 'folder')} • ${plural(trackCount, 'track')}`}
              action={
                <div className="flex gap-2">
                  <button
                    onClick={rescan}
                    disabled={scanning || folders.length === 0}
                    className="flex h-9 items-center gap-2 rounded-full bg-surface2/60 px-4 text-sm font-semibold transition hover:bg-surface2 disabled:opacity-40"
                  >
                    <RefreshCw size={15} className={scanning ? 'animate-spin' : ''} /> {t('set.rescan')}
                  </button>
                  <button
                    onClick={addFolder}
                    disabled={scanning}
                    className="accent-btn flex h-9 items-center gap-2 rounded-full px-4 text-sm font-bold disabled:opacity-50"
                  >
                    <FolderPlus size={15} /> {t('lib.addFolder')}
                  </button>
                </div>
              }
            >
              <ScanStatus />
              {folders.length === 0 ? (
                <p className="text-sm text-muted">{t('set.noFolders')}</p>
              ) : (
                <ul className="space-y-1.5">
                  {folders.map((f) => (
                    <li key={f.path} className="group flex items-center gap-3 rounded-xl bg-surface2/40 px-3 py-2.5">
                      <FolderOpen size={18} className="shrink-0 text-accent" />
                      <div className="min-w-0 flex-1">
                        <div className="truncate text-sm font-medium text-fg" title={f.path}>
                          {f.path}
                        </div>
                        <div className="text-xs text-muted">{plural(f.trackCount, 'track')}</div>
                      </div>
                      <button
                        onClick={() => removeFolder(f.path)}
                        className="grid h-8 w-8 place-items-center rounded-full text-muted opacity-0 transition hover:bg-red-500/15 hover:text-red-400 group-hover:opacity-100"
                      >
                        <Trash2 size={16} />
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </Card>

            <Card
              title={ru ? 'Приоритет аудио для плейлистов Spotify' : 'Audio priority for Spotify playlists'}
              description={
                ru
                  ? 'Выбирает, откуда подбирать звук при запуске треков из импортированных плейлистов Spotify.'
                  : 'Controls which source plays tracks imported from Spotify playlists.'
              }
            >
              <div className="flex flex-wrap gap-2">
                {(
                  [
                    ['auto', ru ? 'Авто (YT → SC)' : 'Auto (YT → SC)'],
                    ['soundcloud', ru ? 'SoundCloud (быстро)' : 'SoundCloud (fast)'],
                    ['youtube', 'YouTube Music']
                  ] as [MatchPreference, string][]
                ).map(([pref, label]) => (
                  <button
                    key={pref}
                    onClick={() => void setMatchPref(pref)}
                    className={cx(
                      'h-8 rounded-full px-4 text-xs font-semibold transition',
                      ytMatchPref === pref ? 'bg-accent/20 text-accent ring-1 ring-accent/50' : 'bg-surface2/70 text-fg/75 hover:bg-surface2'
                    )}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </Card>

            <Card
              title={t('set.engine')}
              description={
                ru
                  ? 'Используется для кэширования и воспроизведения YouTube Music, а также как резерв для SoundCloud.'
                  : 'Powers YouTube Music playback caching and SoundCloud fallback.'
              }
              action={
                <div className="flex gap-2">
                  <button
                    onClick={() => void checkYtDlp()}
                    disabled={checking || downloading}
                    className="flex h-9 items-center gap-2 rounded-full bg-surface2/60 px-4 text-sm font-semibold transition hover:bg-surface2 disabled:opacity-40"
                  >
                    <RefreshCw size={15} className={checking ? 'animate-spin' : ''} /> {t('set.recheck')}
                  </button>
                  <button
                    onClick={() => void downloadYtDlp()}
                    disabled={downloading}
                    className="accent-btn flex h-9 items-center gap-2 rounded-full px-4 text-sm font-bold disabled:opacity-50"
                  >
                    {downloading ? <Loader2 size={15} className="animate-spin" /> : <Download size={15} />}
                    {ready ? t('set.updateYtdlp') : t('search.ytdlpBtn')}
                  </button>
                </div>
              }
            >
              <div className="rounded-xl border border-fg/10 bg-surface2/40 p-3.5">
                <div className="flex flex-wrap items-center gap-2.5">
                  {ready ? (
                    <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/15 px-2.5 py-1 text-xs font-semibold text-emerald-400">
                      <CheckCircle2 size={13} /> {t('set.ready')} • v{ytdlpStatus?.version}
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1.5 rounded-full bg-red-500/15 px-2.5 py-1 text-xs font-semibold text-red-400">
                      <XCircle size={13} /> {t('set.notInstalled')}
                    </span>
                  )}
                  {ready && (
                    <span className="rounded-full bg-fg/10 px-2.5 py-1 text-[11px] font-semibold text-muted">
                      {ytdlpStatus?.source === 'managed' ? t('set.managed') : t('set.systemPath')}
                    </span>
                  )}
                </div>
                {ready && ytdlpStatus?.path && (
                  <div className="mt-2 truncate font-mono text-[11px] text-muted" title={ytdlpStatus.path}>
                    {ytdlpStatus.path}
                  </div>
                )}
                {downloading && progress && (
                  <div className="mt-3">
                    <div className="mb-1 flex items-center justify-between text-xs text-muted">
                      <span>
                        {progress.phase === 'verifying'
                          ? '…'
                          : `${formatBytes(progress.received)}${progress.total ? ` / ${formatBytes(progress.total)}` : ''}`}
                      </span>
                      <span className="tabular-nums">{progress.percent}%</span>
                    </div>
                    <div className="h-1.5 overflow-hidden rounded-full bg-fg/10">
                      <div
                        className="slider-fill h-full rounded-full bg-accent transition-all"
                        style={{ width: `${Math.max(4, progress.percent)}%` }}
                      />
                    </div>
                  </div>
                )}
                {ytdlpErr && <div className="mt-2 text-xs text-red-400">{ytdlpErr}</div>}
              </div>
            </Card>
          </>
        )}

        {tab === 'updates' && (() => {
          const highlights = ru
            ? [
                'Поддержка фитов и совместных треков: все артисты трека сохраняются из YouTube Music и Deezer, каждый кликабелен, а на странице артиста появился раздел «Фиты и совместные треки».',
                'Автообновление как в Spotify: новые версии тихо скачиваются в фоне с проверкой SHA-256 и устанавливаются без мастера установки (/S) — по кнопке «Перезапустить» или автоматически при закрытии SoundHub.',
                'Профили, друзья, «Друзья слушают» и личный чат со сквозным шифрованием E2EE (ECDH P-256 + AES-256-GCM) и Windows DPAPI.',
                'Жёсткий фильтр свежести в «Новинках по пятницам»: только релизы не старше 14 дней с датой выхода (четверг 22:00 Варшава / 00:00 МСК).'
              ]
            : [
                'Full feats & collaborations support: all collaborating artists are preserved from YouTube Music & Deezer, individually clickable, with a dedicated Features & Collabs section on every artist page.',
                'Spotify-style silent auto-updates: updates download silently in the background, verify SHA-256, and install silently (/S) on Restart click or automatically when closing SoundHub.',
                'Optional Profiles, Friends, live Friend Activity, and E2EE encrypted chat (ECDH P-256 + AES-256-GCM) with Windows DPAPI.',
                'Strict 14-day freshness filter for Release Radar with visible release dates.'
              ]
          const statusLabel = updateResult?.updateAvailable
            ? ru
              ? `Доступна v${updateResult.latestVersion}`
              : `v${updateResult.latestVersion} available`
            : updateResult?.error
              ? ru
                ? 'Ошибка проверки'
                : 'Check failed'
              : behavior.updateUrl
                ? ru
                  ? 'Актуально'
                  : 'Up to date'
                : ru
                  ? 'Локальная сборка'
                  : 'Local build'
          const statusCls = updateResult?.updateAvailable
            ? 'bg-accent/20 text-accent ring-1 ring-accent/40'
            : updateResult?.error
              ? 'bg-amber-400/15 text-amber-300 ring-1 ring-amber-400/30'
              : behavior.updateUrl
                ? 'bg-emerald-500/15 text-emerald-400 ring-1 ring-emerald-500/30'
                : 'bg-surface2/80 text-fg/80 ring-1 ring-fg/10'

          return (
            <>
              {/* Hero Status Card */}
              <section
                className="relative overflow-hidden rounded-3xl border border-fg/10 p-6"
                style={{
                  background:
                    'radial-gradient(circle at 12% 20%, rgb(var(--accent) / 0.22), transparent 52%), radial-gradient(circle at 88% 85%, rgb(109 93 252 / 0.16), transparent 55%), rgb(var(--surface-2) / 0.3)'
                }}
              >
                <div className="flex flex-wrap items-center justify-between gap-5">
                  <div className="flex items-center gap-4">
                    <div className="accent-btn neon-glow grid h-14 w-14 shrink-0 place-items-center rounded-2xl shadow-xl">
                      <AudioLines size={28} strokeWidth={2.4} />
                    </div>
                    <div>
                      <div className="flex flex-wrap items-center gap-2.5">
                        <h2 className="text-2xl font-black tracking-tight text-fg">SoundHub</h2>
                        <span className="rounded-full bg-surface2/70 px-2.5 py-0.5 font-mono text-xs font-bold text-fg/90">
                          v{appVersion}
                        </span>
                        <span className={cx('inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[11px] font-bold', statusCls)}>
                          <span className="h-1.5 w-1.5 rounded-full bg-current" />
                          {statusLabel}
                        </span>
                      </div>
                      <p className="mt-1 text-xs text-muted">
                        {ru
                          ? 'Windows x64 • YouTube Music, SoundCloud, плейлисты Spotify и локальные файлы'
                          : 'Windows x64 • YouTube Music, SoundCloud, Spotify playlists & local files'}
                      </p>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      onClick={() => void window.soundhub.shell.openExternal(SITE_URL)}
                      className="flex h-10 shrink-0 items-center gap-2 rounded-full bg-surface2/70 px-4 text-xs font-semibold text-fg transition hover:bg-surface2"
                    >
                      <ExternalLink size={14} />
                      {ru ? 'Открыть сайт' : 'Open website'}
                    </button>
                    <button
                      onClick={() => void handleCheckUpdates()}
                      disabled={updateChecking || updateBusy}
                      className="accent-btn flex h-10 shrink-0 items-center gap-2 rounded-full px-5 text-xs font-bold shadow-lg disabled:opacity-50"
                    >
                      {updateChecking ? <Loader2 size={14} className="animate-spin" /> : <RefreshCw size={14} />}
                      {ru ? 'Проверить обновления' : 'Check for updates'}
                    </button>
                  </div>
                </div>

                {/* Available Update Banner */}
                {updateResult?.updateAvailable && updateResult.manifest && (
                  <div className="mt-5 rounded-2xl border border-accent/40 bg-accent/10 p-4">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div>
                        <div className="text-sm font-bold text-fg">
                          {ru ? `Доступен SoundHub v${updateResult.latestVersion}` : `SoundHub v${updateResult.latestVersion} is ready`}
                        </div>
                        {updateResult.manifest.releaseDate && (
                          <div className="mt-0.5 text-xs text-muted">{updateResult.manifest.releaseDate}</div>
                        )}
                      </div>
                      <button
                        onClick={() => void handleInstallUpdate()}
                        disabled={updateBusy}
                        className="accent-btn flex h-9 items-center gap-2 rounded-full px-4 text-xs font-bold disabled:opacity-50"
                      >
                        {updateBusy ? <Loader2 size={14} className="animate-spin" /> : <Download size={14} />}
                        {ru ? 'Скачать и установить' : 'Download & Install'}
                      </button>
                    </div>
                    {updateResult.manifest.notes && updateResult.manifest.notes.length > 0 && (
                      <ul className="mt-3 list-disc space-y-1 pl-5 text-xs text-fg/85">
                        {updateResult.manifest.notes.map((n, i) => (
                          <li key={i}>{n}</li>
                        ))}
                      </ul>
                    )}
                    {updateProgress && (
                      <div className="mt-3">
                        <div className="mb-1 flex justify-between text-xs text-muted">
                          <span>
                            {updateProgress.phase === 'verifying'
                              ? ru
                                ? 'Проверка SHA-256…'
                                : 'Verifying SHA-256…'
                              : updateProgress.phase === 'ready'
                                ? ru
                                  ? 'Запуск установщика…'
                                  : 'Launching installer…'
                                : `${formatBytes(updateProgress.received)}${updateProgress.total ? ` / ${formatBytes(updateProgress.total)}` : ''}`}
                          </span>
                          <span className="tabular-nums">{updateProgress.percent}%</span>
                        </div>
                        <div className="h-1.5 overflow-hidden rounded-full bg-fg/10">
                          <div
                            className="slider-fill h-full rounded-full bg-accent transition-all"
                            style={{ width: `${Math.max(3, updateProgress.percent)}%` }}
                          />
                        </div>
                      </div>
                    )}
                  </div>
                )}

                {autoUpdateState.phase === 'ready' && (
                  <div className="mt-5 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-emerald-400/30 bg-emerald-500/15 p-4">
                    <div className="min-w-0 flex-1">
                      <div className="text-sm font-bold text-emerald-300">
                        {ru
                          ? `Версия v${autoUpdateState.version} уже скачана и готова`
                          : `Version v${autoUpdateState.version} is downloaded and ready`}
                      </div>
                      <p className="mt-0.5 text-xs text-fg/80">
                        {ru
                          ? 'Обновится тихо без мастера установки при перезапуске или автоматически при закрытии приложения.'
                          : 'Installs silently with no wizard on restart or automatically when you close SoundHub.'}
                      </p>
                    </div>
                    <button
                      onClick={() => void window.soundhub.updater.installNow()}
                      className="accent-btn flex h-9 items-center gap-2 rounded-full px-4 text-xs font-bold"
                    >
                      <RefreshCw size={14} />
                      {ru ? 'Перезапустить' : 'Restart now'}
                    </button>
                  </div>
                )}

                {/* Friendly Not Configured Info */}
                {updateResult?.notConfigured && (
                  <div className="mt-5 flex flex-wrap items-center gap-3 rounded-2xl border border-fg/10 bg-surface2/45 px-4 py-3 text-xs">
                    <Info size={16} className="shrink-0 text-accent" />
                    <div className="min-w-0 flex-1 text-fg/85">
                      {ru
                        ? 'Канал онлайн-обновлений ещё не подключён. Укажите ссылку на ваш сайт или latest.json ниже, чтобы проверять новые версии автоматически.'
                        : 'Online update channel is not connected yet. Add your website or latest.json URL below to enable automatic checks.'}
                    </div>
                    <button
                      onClick={() => setShowUpdateServer(true)}
                      className="shrink-0 rounded-full bg-surface2/80 px-3 py-1.5 text-[11px] font-bold text-fg transition hover:bg-surface2 hover:text-accent"
                    >
                      {ru ? 'Указать URL' : 'Set URL'}
                    </button>
                  </div>
                )}

                {/* Actual Error Banner */}
                {updateResult?.error && (
                  <div className="mt-5 flex items-center gap-3 rounded-2xl border border-amber-400/25 bg-amber-400/10 px-4 py-3 text-xs text-amber-200">
                    <XCircle size={16} className="shrink-0 text-amber-300" />
                    <span>{updateResult.error}</span>
                  </div>
                )}

                {/* Up-to-date Confirmation */}
                {updateResult && !updateResult.notConfigured && !updateResult.error && !updateResult.updateAvailable && (
                  <div className="mt-5 flex items-center gap-2 rounded-2xl border border-emerald-500/25 bg-emerald-500/10 px-4 py-3 text-xs font-semibold text-emerald-400">
                    <CheckCircle2 size={16} />
                    {ru ? `У вас установлена последняя версия (v${appVersion})` : `You are running the latest version (v${appVersion})`}
                  </div>
                )}
              </section>

              {/* Current Version Highlights */}
              <Card
                title={ru ? `Что нового в v${appVersion}` : `What's new in v${appVersion}`}
                description={ru ? 'Ключевые изменения установленного релиза.' : 'Highlights included in your current release.'}
              >
                <ul className="space-y-2.5">
                  {highlights.map((item, i) => (
                    <li key={i} className="flex items-start gap-2.5 text-sm text-fg/85">
                      <CheckCircle2 size={16} className="mt-0.5 shrink-0 text-accent" />
                      <span>{item}</span>
                    </li>
                  ))}
                </ul>
              </Card>

              {/* Auto-check & Collapsible Server URL */}
              <Card title={ru ? 'Параметры обновлений' : 'Update preferences'}>
                <div className="-mx-3">
                  <Toggle
                    checked={behavior.autoCheckUpdates}
                    onChange={(v) => void updateBehavior({ autoCheckUpdates: v })}
                    label={ru ? 'Автопроверка при запуске' : 'Auto-check on startup'}
                    description={
                      ru
                        ? 'Тихо проверять наличие новой версии при старте приложения'
                        : 'Silently check for new releases when SoundHub starts'
                    }
                  />
                  <Toggle
                    checked={behavior.autoInstallUpdates}
                    onChange={(v) => void updateBehavior({ autoInstallUpdates: v })}
                    label={ru ? 'Автозагрузка и тихая установка (как в Spotify)' : 'Auto-download & silent install (Spotify-style)'}
                    description={
                      ru
                        ? 'Сам скачивает обновления в фоне и тихо ставит их при закрытии или по кнопке «Перезапустить»'
                        : 'Automatically downloads updates in background and installs silently on exit or restart'
                    }
                  />
                </div>

                <div className="mt-2 border-t border-fg/10 pt-3">
                  <button
                    onClick={() => setShowUpdateServer((v) => !v)}
                    className="flex w-full items-center justify-between text-left text-xs font-semibold text-muted transition hover:text-fg"
                  >
                    <span>
                      {ru ? 'Сервер обновлений (дополнительно)' : 'Update server URL (advanced)'}
                      {behavior.updateUrl && (
                        <span className="ml-2 rounded-full bg-emerald-500/15 px-2 py-0.5 text-[10px] text-emerald-400">
                          {ru ? 'Настроен' : 'Configured'}
                        </span>
                      )}
                    </span>
                    <ChevronDown
                      size={15}
                      className={cx('transition-transform duration-200', showUpdateServer && 'rotate-180')}
                    />
                  </button>

                  {showUpdateServer && (
                    <div className="mt-3 space-y-2">
                      <div className="flex flex-col gap-2 sm:flex-row">
                        <input
                          value={urlDraft}
                          onChange={(e) => setUrlDraft(e.target.value)}
                          placeholder={DEFAULT_UPDATE_URL}
                          spellCheck={false}
                          className="field h-9 flex-1 rounded-xl px-3 font-mono text-xs outline-none placeholder:text-muted focus:ring-2 focus:ring-accent/50"
                        />
                        <button
                          onClick={() => void saveUpdateUrl()}
                          className="flex h-9 shrink-0 items-center justify-center gap-1.5 rounded-full bg-surface2/70 px-4 text-xs font-semibold transition hover:bg-surface2"
                        >
                          <Save size={13} /> {t('set.save')}
                        </button>
                      </div>
                      <p className="text-[11px] text-muted">
                        {ru
                          ? 'Оставьте пустым, если обновляете вручную, либо вставьте ссылку на ваш сайт с файлом latest.json.'
                          : 'Leave empty for manual updates, or paste the URL of your hosted website with latest.json.'}
                      </p>
                    </div>
                  )}
                </div>
              </Card>
            </>
          )
        })()}
      </div>

      <p className="pt-8 text-center text-xs text-muted">
        SoundHub {appVersion} • YouTube Music + SoundCloud + Spotify Playlists + Local PC
      </p>
    </div>
  )
}
