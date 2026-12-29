import { useEffect, useRef, useState, type ReactNode } from 'react'
import {
  Bell,
  Check,
  CheckCircle2,
  ChevronDown,
  Copy,
  Crown,
  Download,
  ExternalLink,
  FileText,
  FolderOpen,
  FolderPlus,
  Globe,
  HardDrive,
  Headphones,
  Heart,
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
  Upload,
  Users,
  Volume2,
  XCircle,
  Zap
} from 'lucide-react'
import { Logo } from '@renderer/components/Logo'
import type {
  AppBehaviorSettings,
  AutoUpdateState,
  CookieBrowser,
  DiscordRpcStatus,
  DonatorEntry,
  MatchPreference,
  UpdateCheckResult,
  UpdateDownloadProgress
} from '@shared/types'
import { SourceIcon } from '@renderer/components/SourceIcon'
import { Cover, Toggle } from '@renderer/components/ui'
import { useTaste } from '@renderer/store/taste'
import { BadgeList, FramedAvatar } from '@renderer/components/UserBadges'
import { cx, isMac, plural } from '@renderer/lib/format'
import { useT } from '@renderer/lib/i18n'
import { playNotificationSound, validateAndEncodeCustomSound } from '@renderer/lib/notifySound'
import { useImporter } from '@renderer/store/importer'
import { useLibrary } from '@renderer/store/library'
import { useOffline } from '@renderer/store/offline'
import { useSocial } from '@renderer/store/social'
import { useSpotify } from '@renderer/store/spotify'
import { useTheme } from '@renderer/store/theme'
import { toast, useUI } from '@renderer/store/ui'
import { isYouTubeReady, useYouTube } from '@renderer/store/youtube'
import { useYtDlp } from '@renderer/store/ytdlp'
import { ScanStatus } from './shared'

const SITE_URL = 'https://soundhubapp.com/'
const DEFAULT_UPDATE_URL = `https://maxganon1.github.io/soundhub/${isMac ? 'mac-latest' : 'latest'}.json`

type SettingsTab = 'general' | 'accounts' | 'library' | 'updates' | 'donate'
type CryptoNetwork = 'gram' | 'usdt_trc20' | 'solana'

const CRYPTO_NETWORKS: {
  id: CryptoNetwork
  name: string
  sub: string
  address: string
  accent: string
}[] = [
  {
    id: 'gram',
    name: 'GRAM',
    sub: 'TON / GRAM Network',
    address: 'UQD8-3lyziWCqZa3spz7ay2wuicm8MrO6Wvg23g4Ab2e5NyW',
    accent: 'from-sky-500/20 to-blue-600/20 border-sky-400/40'
  },
  {
    id: 'usdt_trc20',
    name: 'USDT TRC-20',
    sub: 'TRON Network (TRC-20)',
    address: 'TQDUyuL481QfQ6t6313crXpBFPBh98YU6U',
    accent: 'from-emerald-500/20 to-teal-600/20 border-emerald-400/40'
  },
  {
    id: 'solana',
    name: 'Solana',
    sub: 'SOL Mainnet',
    address: 'Dx91JEGTSgorYcV9UuGYM17RYpY532daP83z9c9ijQ1L',
    accent: 'from-purple-500/20 to-cyan-500/20 border-purple-400/40'
  }
]

function CryptoIcon({ id, size = 22 }: { id: CryptoNetwork; size?: number }): JSX.Element {
  if (id === 'gram') {
    return (
      <svg width={size} height={size} viewBox="0 0 32 32" fill="none">
        <circle cx="16" cy="16" r="16" fill="#0098EA" />
        <path
          d="M10.2 10.5H21.8C22.9 10.5 23.6 11.7 23 12.6L17.2 22.8C16.7 23.7 15.3 23.7 14.8 22.8L9 12.6C8.4 11.7 9.1 10.5 10.2 10.5ZM15.2 12.4H11.5L15.2 19V12.4ZM16.8 12.4V19L20.5 12.4H16.8Z"
          fill="#FFFFFF"
        />
      </svg>
    )
  }
  if (id === 'usdt_trc20') {
    return (
      <svg width={size} height={size} viewBox="0 0 32 32" fill="none">
        <circle cx="16" cy="16" r="16" fill="#26A17B" />
        <path
          d="M17.8 17.1V17.1C17.7 17.1 17 17.15 16 17.15C15.1 17.15 14.4 17.1 14.2 17.1C10.9 16.95 8.5 16.35 8.5 15.6C8.5 14.85 10.9 14.25 14.2 14.1V16.5C14.4 16.5 15.1 16.55 16.05 16.55C17.15 16.55 17.7 16.5 17.8 16.5V14.1C21.1 14.25 23.5 14.85 23.5 15.6C23.5 16.35 21.1 16.95 17.8 17.1ZM17.8 13.85V11.7H22.1V8.6H9.9V11.7H14.2V13.85C10.45 14.03 7.6 14.77 7.6 15.67C7.6 16.57 10.45 17.31 14.2 17.49V23.8H17.8V17.49C21.55 17.31 24.4 16.57 24.4 15.67C24.4 14.77 21.55 14.03 17.8 13.85Z"
          fill="#FFFFFF"
        />
      </svg>
    )
  }
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" fill="none">
      <defs>
        <linearGradient id="solGradIcon" x1="6" y1="26" x2="26" y2="6" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#9945FF" />
          <stop offset="50%" stopColor="#43B4CA" />
          <stop offset="100%" stopColor="#14F195" />
        </linearGradient>
      </defs>
      <circle cx="16" cy="16" r="16" fill="#13141F" />
      <path d="M9.6 20.6C9.8 20.4 10 20.3 10.3 20.3H23.1C23.5 20.3 23.7 20.8 23.4 21.1L21.3 23.2C21.1 23.4 20.9 23.5 20.6 23.5H7.8C7.4 23.5 7.2 23 7.5 22.7L9.6 20.6Z" fill="url(#solGradIcon)" />
      <path d="M9.6 8.8C9.8 8.6 10 8.5 10.3 8.5H23.1C23.5 8.5 23.7 9 23.4 9.3L21.3 11.4C21.1 11.6 20.9 11.7 20.6 11.7H7.8C7.4 11.7 7.2 11.2 7.5 10.9L9.6 8.8Z" fill="url(#solGradIcon)" />
      <path d="M21.3 14.7C21.1 14.5 20.9 14.4 20.6 14.4H7.8C7.4 14.4 7.2 14.9 7.5 15.2L9.6 17.3C9.8 17.5 10 17.6 10.3 17.6H23.1C23.5 17.6 23.7 17.1 23.4 16.8L21.3 14.7Z" fill="url(#solGradIcon)" />
    </svg>
  )
}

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

function PrivacyCard({ ru }: { ru: boolean }): JSX.Element {
  const profile = useSocial((s) => s.status?.profile)
  const [busy, setBusy] = useState(false)
  const save = (patch: { shareActivity?: boolean; hideWall?: boolean }): void => {
    if (busy) return
    setBusy(true)
    window.soundhub.social
      .updateProfile(patch)
      .catch((e: Error) => toast(e.message || (ru ? 'Не удалось сохранить' : 'Could not save'), 'error'))
      .finally(() => setBusy(false))
  }
  return (
    <Card
      title={ru ? 'Приватность' : 'Privacy'}
      description={profile ? undefined : ru ? 'Войди в аккаунт во вкладке «Друзья и чат», чтобы настроить' : 'Sign in on the Friends & Chat tab to change this'}
    >
      {profile && (
        <div className="-mx-3">
          <Toggle
            checked={!profile.shareActivity}
            onChange={(v) => save({ shareActivity: !v })}
            label={ru ? 'Скрыть, что я слушаю' : 'Hide what I listen to'}
            description={ru ? 'Если выключено, друзья видят текущий трек и у вас есть общий микс из лайков обоих' : 'When off, friends see your live track and share a mix made of likes of both'}
          />
          <Toggle
            checked={Boolean(profile.hideWall)}
            onChange={(v) => save({ hideWall: v })}
            label={ru ? 'Скрыть мою стену' : 'Hide my wall'}
            description={ru ? 'Записи видишь только ты, другие не смогут писать' : 'Only you see the notes, nobody else can post'}
          />
        </div>
      )}
    </Card>
  )
}

export function SettingsView({ initialTab }: { initialTab?: SettingsTab }): JSX.Element {
  const { t, lang, setLang } = useT()
  const ru = lang === 'ru'
  const navigate = useUI((s) => s.navigate)

  const [tab, setTab] = useState<SettingsTab>(initialTab ?? 'general')

  useEffect(() => {
    if (initialTab) setTab(initialTab)
  }, [initialTab])

  const soundInputRef = useRef<HTMLInputElement>(null)
  const [payOpen, setPayOpen] = useState(false)
  const [payTier, setPayTier] = useState<'vip' | 'boss'>('vip')
  const [network, setNetwork] = useState<CryptoNetwork>('gram')
  const [copiedAddr, setCopiedAddr] = useState(false)
  const [donators, setDonators] = useState<DonatorEntry[]>([])
  const [loadingDonators, setLoadingDonators] = useState(false)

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
  const offlineEntriesCount = useOffline((s) => s.entryList.length)
  const offlineTotalBytes = useOffline((s) => s.totalBytes)
  const offlineSettings = useOffline((s) => s.settings)
  const setOfflineSettings = useOffline((s) => s.setSettings)
  const clearOfflineAll = useOffline((s) => s.clearAll)
  const scAuth = useImporter((s) => s.scAuth)
  const scSigningIn = useImporter((s) => s.scSigningIn)
  const signInSc = useImporter((s) => s.signInSc)
  const signOutSc = useImporter((s) => s.signOutSc)

  const spOAuth = useSpotify((s) => s.oauth)
  const spAuthorizing = useSpotify((s) => s.authorizing)
  const { startOAuth, signOutOAuth, setPlaylistsModalOpen, importMyLiked } = useSpotify.getState()

  const [behavior, setBehavior] = useState<AppBehaviorSettings>({
    closeToTray: true,
    globalHotkeys: true,
    autoCheckUpdates: true,
    autoInstallUpdates: true,
    updateUrl: DEFAULT_UPDATE_URL,
    desktopNotifications: true,
    notificationSound: true,
    customNotificationSound: null,
    customNotificationSoundName: null,
    discordRpc: true,
    discordClientId: '1585918381075333293'
  })
  const [discordIdDraft, setDiscordIdDraft] = useState('1585918381075333293')
  const [discordStatus, setDiscordStatus] = useState<DiscordRpcStatus>({
    connected: false,
    enabled: true,
    clientId: '1585918381075333293'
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
    window.soundhub.app
      .getSettings()
      .then((s) => {
        setBehavior(s)
        setUrlDraft(s.updateUrl || '')
        setDiscordIdDraft(s.discordClientId || '')
      })
      .catch(() => undefined)
    window.soundhub.discord
      .getStatus()
      .then((st) => setDiscordStatus(st))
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

  // Mac that cannot replace itself (not in Applications): the update is a manual download
  const macManual = isMac && !autoUpdateState.filePath

  const handleInstallUpdate = async (): Promise<void> => {
    if (!updateResult?.manifest) return
    setUpdateBusy(true)
    setUpdateProgress({ phase: 'downloading', received: 0, total: updateResult.manifest.sizeBytes ?? 0, percent: 0 })
    const res = await window.soundhub.updater.downloadAndInstall(updateResult.manifest)
    setUpdateBusy(false)
    if (!res.ok) {
      toast(res.error || (ru ? 'Не удалось скачать обновление' : 'Failed to download update'), 'error')
    } else {
      setUpdateProgress(null)
      toast(res.opened ? (ru ? 'Загрузка открылась в браузере' : 'Download opened in the browser') : ru ? 'Запускаем установщик обновления…' : 'Launching update installer…', 'success')
    }
  }


  useEffect(() => {
    if (tab !== 'donate') return
    setLoadingDonators(true)
    window.soundhub.social
      .getDonatorsWall()
      .then((list) => setDonators(list))
      .catch(() => setDonators([]))
      .finally(() => setLoadingDonators(false))
  }, [tab])

  const handleUploadCustomSound = async (file: File | undefined): Promise<void> => {
    if (!file) return
    try {
      const encoded = await validateAndEncodeCustomSound(file)
      await updateBehavior({
        customNotificationSound: encoded.dataUrl,
        customNotificationSoundName: encoded.name,
        notificationSound: true
      })
      playNotificationSound(encoded.dataUrl)
      toast(
        ru
          ? `Звук сохранён: ${encoded.name} (${encoded.duration.toFixed(1)} сек)`
          : `Sound saved: ${encoded.name}`,
        'success'
      )
    } catch (e) {
      toast((e as Error).message, 'error')
    }
  }

  const TABS: { id: SettingsTab; label: string; icon: ReactNode }[] = [
    { id: 'general', label: ru ? 'Общие' : 'General', icon: <SlidersHorizontal size={15} /> },
    { id: 'accounts', label: ru ? 'Аккаунты' : 'Accounts', icon: <Users size={15} /> },
    { id: 'library', label: ru ? 'Музыка и движок' : 'Library & Engine', icon: <HardDrive size={15} /> },
    { id: 'updates', label: ru ? 'Обновления' : 'Updates', icon: <Sparkles size={15} /> },
    { id: 'donate', label: ru ? 'Донат' : 'Donate', icon: <Heart size={15} /> }
  ]

  const ctrl = isMac ? '⌘' : 'Ctrl'
  const SHORTCUTS: [string, string][] = [
    ['Space', t('sc.playPause')],
    [`${ctrl} + → / ←`, t('sc.nextPrev')],
    [`${ctrl} + ↑ / ↓`, t('sc.volume')],
    ['M', t('sc.mute')],
    [`${ctrl} + F  or  /`, t('sc.search')],
    [`${isMac ? '⌥' : 'Alt'} + ← / →`, t('sc.history')],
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

            <PrivacyCard ru={ru} />

            <BlockedArtists ru={ru} />

            <Card title={t('set.system')} description={t('set.systemDesc')}>
              <div className="-mx-3 space-y-1">
                <Toggle
                  checked={behavior.closeToTray}
                  onChange={(v) => void updateBehavior({ closeToTray: v })}
                  label={t('set.tray')}
                  description={t('set.trayDesc')}
                />
                {!isMac && <Toggle
                  checked={behavior.globalHotkeys}
                  onChange={(v) => void updateBehavior({ globalHotkeys: v })}
                  label={t('set.hotkeys')}
                  description={t('set.hotkeysDesc')}
                />}
              </div>
            </Card>

            <Card
              title={ru ? 'Уведомления и звук (ЛС и поддержка)' : 'Notifications & Sound'}
              description={
                ru
                  ? 'Быстрый фирменный сигнал в стиле Discord при новых сообщениях — можно заменить на свой звук до 3 секунд.'
                  : 'Discord-style ping for DMs & support — or upload your own sound (up to 3s).'
              }
            >
              <div className="-mx-3 space-y-1">
                <Toggle
                  checked={behavior.desktopNotifications !== false}
                  onChange={(v) => void updateBehavior({ desktopNotifications: v })}
                  label={ru ? (isMac ? 'Уведомления на Mac' : 'Уведомления на ПК (Windows)') : 'Desktop notifications'}
                  description={
                    ru
                      ? 'Показывать системное уведомление при новом ЛС или ответе поддержки'
                      : 'Show OS toast on incoming DMs or support replies'
                  }
                />
                <Toggle
                  checked={behavior.notificationSound !== false}
                  onChange={(v) => void updateBehavior({ notificationSound: v })}
                  label={ru ? 'Звук уведомления' : 'Notification sound'}
                  description={
                    behavior.customNotificationSoundName
                      ? ru
                        ? `Свой звук: ${behavior.customNotificationSoundName}`
                        : `Custom: ${behavior.customNotificationSoundName}`
                      : ru
                        ? 'Фирменный быстрый пинг SoundHub (в стиле Discord)'
                        : 'Built-in SoundHub chime'
                  }
                />
              </div>
              <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-fg/10 pt-3">
                <button
                  onClick={() => playNotificationSound(behavior.customNotificationSound)}
                  className="flex h-9 items-center gap-1.5 rounded-full bg-surface2/70 px-4 text-xs font-bold transition hover:bg-surface2"
                >
                  <Volume2 size={14} className="text-accent" />
                  {ru ? 'Проверить звук' : 'Test sound'}
                </button>
                <button
                  onClick={() => soundInputRef.current?.click()}
                  className="flex h-9 items-center gap-1.5 rounded-full bg-surface2/70 px-4 text-xs font-bold transition hover:bg-surface2"
                >
                  <Upload size={14} />
                  {ru ? 'Загрузить свой звук (до 3 сек)' : 'Upload custom (max 3s)'}
                </button>
                {behavior.customNotificationSound && (
                  <button
                    onClick={async () => {
                      await updateBehavior({
                        customNotificationSound: null,
                        customNotificationSoundName: null
                      })
                      toast(ru ? 'Возвращён стандартный звук' : 'Reset to default ping', 'info')
                    }}
                    className="h-9 rounded-full bg-red-500/15 px-3.5 text-xs font-bold text-red-300 hover:bg-red-500/25"
                  >
                    {ru ? 'Сбросить' : 'Reset'}
                  </button>
                )}
                <button
                  onClick={() => {
                    void window.soundhub.app.notify({
                      title: 'SoundHub',
                      body: ru ? 'Тест уведомления работает!' : 'Notification test works!',
                      navigate: { name: 'settings', tab: 'general' }
                    })
                  }}
                  className="flex h-9 items-center gap-1.5 rounded-full bg-surface2/50 px-3.5 text-xs font-semibold text-muted transition hover:text-fg"
                >
                  <Bell size={13} />
                  {ru ? 'Тест уведомления' : 'Test toast'}
                </button>
                <input
                  ref={soundInputRef}
                  type="file"
                  accept="audio/*"
                  hidden
                  onChange={(e) => {
                    void handleUploadCustomSound(e.target.files?.[0])
                    e.target.value = ''
                  }}
                />
              </div>
            </Card>

            <Card
              title="Discord Rich Presence"
              description={
                ru
                  ? 'Показывает в твоём профиле Discord текущий трек, исполнителя, обложку и полоску прогресса.'
                  : 'Displays your current track, artist, cover art and progress bar in your Discord profile.'
              }
              action={
                <span
                  className={cx(
                    'rounded-full px-3 py-1 text-xs font-bold',
                    discordStatus.connected
                      ? 'bg-emerald-500/20 text-emerald-400'
                      : behavior.discordClientId
                        ? 'bg-amber-500/15 text-amber-300'
                        : 'bg-surface2/70 text-muted'
                  )}
                >
                  {discordStatus.connected
                    ? ru
                      ? 'Подключён к Discord'
                      : 'Connected'
                    : behavior.discordClientId
                      ? ru
                        ? 'Discord не запущен'
                        : 'Waiting for Discord'
                      : ru
                        ? 'Укажи Application ID'
                        : 'Set Application ID'}
                </span>
              }
            >
              <div className="space-y-3">
                <Toggle
                  checked={behavior.discordRpc !== false}
                  onChange={async (v) => {
                    await updateBehavior({ discordRpc: v })
                    const st = await window.soundhub.discord.getStatus().catch(() => null)
                    if (st) setDiscordStatus(st)
                  }}
                  label={ru ? 'Включить статус «Слушает SoundHub» в Discord' : 'Enable Discord Rich Presence'}
                />
                <div className="flex flex-wrap items-center gap-2">
                  <input
                    value={discordIdDraft}
                    onChange={(e) => setDiscordIdDraft(e.target.value.replace(/\D/g, '').slice(0, 22))}
                    placeholder={ru ? 'Discord Application ID (17–20 цифр)' : 'Discord Application ID (17–20 digits)'}
                    className="field h-9 min-w-[240px] flex-1 rounded-xl px-3 font-mono text-xs outline-none focus:ring-2 focus:ring-accent/50"
                  />
                  <button
                    onClick={async () => {
                      await updateBehavior({ discordClientId: discordIdDraft.trim(), discordRpc: true })
                      toast(ru ? 'Discord Application ID сохранён!' : 'Discord Application ID saved!', 'success')
                      setTimeout(() => {
                        void window.soundhub.discord.getStatus().then(setDiscordStatus).catch(() => undefined)
                      }, 1200)
                    }}
                    className="accent-btn flex h-9 items-center gap-1.5 rounded-full px-4 text-xs font-bold"
                  >
                    <Save size={13} /> {ru ? 'Сохранить' : 'Save'}
                  </button>
                  <button
                    onClick={() =>
                      void window.soundhub.shell.openExternal('https://discord.com/developers/applications')
                    }
                    className="flex h-9 items-center gap-1.5 rounded-full bg-surface2/70 px-3.5 text-xs font-semibold text-fg transition hover:bg-surface2"
                  >
                    <ExternalLink size={13} /> {ru ? 'Discord Portal' : 'Discord Portal'}
                  </button>
                </div>
                <p className="text-[11px] leading-relaxed text-muted">
                  {ru
                    ? 'Официальный Discord Application ID SoundHub уже встроен по умолчанию — статус работает сразу из коробки. По желанию можно указать свой ID.'
                    : 'The official SoundHub Discord Application ID is built in by default so Rich Presence works out of the box. You can optionally enter a custom ID.'}
                </p>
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
              title={ru ? 'Spotify' : 'Spotify'}
              description={
                ru
                  ? 'Открытые плейлисты переносятся по ссылке и без входа. Вход нужен для любимых треков и закрытых плейлистов. До 1000 треков за раз.'
                  : 'Public playlists import by link without sign-in. Sign in for Liked Songs and private playlists. Up to 1000 tracks at a time.'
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
                  <SourceIcon source="spotify" size={34} />
                  <div className="min-w-0 flex-1 text-sm font-bold text-fg">{ru ? 'Вход выполнен' : 'Signed in'}</div>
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
                <button
                  onClick={() => void startOAuth()}
                  disabled={spAuthorizing}
                  className="accent-btn flex h-9 items-center gap-2 rounded-full px-5 text-xs font-bold disabled:opacity-50"
                >
                  {spAuthorizing ? <Loader2 size={14} className="animate-spin" /> : <LogIn size={14} />}
                  {ru ? 'Войти в Spotify' : 'Sign in to Spotify'}
                </button>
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
              title={ru ? 'Офлайн-режим и хранилище' : 'Offline mode & storage'}
              description={
                ru
                  ? `${plural(offlineEntriesCount, 'track')} • ${formatBytes(offlineTotalBytes)}`
                  : `${plural(offlineEntriesCount, 'track')} • ${formatBytes(offlineTotalBytes)}`
              }
              action={
                <div className="flex gap-2">
                  <button
                    onClick={() => navigate({ name: 'downloads' })}
                    className="flex h-9 items-center gap-2 rounded-full bg-surface2/60 px-4 text-sm font-semibold transition hover:bg-surface2"
                  >
                    <Download size={15} /> {ru ? 'Скачанное' : 'Downloads'}
                  </button>
                  <button
                    disabled={offlineEntriesCount === 0}
                    onClick={() => {
                      if (window.confirm(ru ? 'Удалить все скачанные треки?' : 'Delete all downloaded tracks?')) {
                        void clearOfflineAll()
                      }
                    }}
                    className="flex h-9 items-center gap-2 rounded-full bg-surface2/60 px-4 text-sm font-semibold text-fg/80 transition hover:bg-red-500/15 hover:text-red-400 disabled:opacity-40"
                  >
                    <Trash2 size={15} /> {ru ? 'Очистить' : 'Clear'}
                  </button>
                </div>
              }
            >
              <div className="-mx-3">
                <Toggle
                  checked={offlineSettings.offlineMode}
                  onChange={(v) => void setOfflineSettings({ offlineMode: v })}
                  label={ru ? 'Офлайн-режим' : 'Offline mode'}
                  description={
                    ru
                      ? 'Блокирует онлайн-запросы: играют только скачанные и локальные файлы'
                      : 'Block online requests: play only downloaded & local tracks'
                  }
                />
                <Toggle
                  checked={offlineSettings.autoDownloadLikes}
                  onChange={(v) => void setOfflineSettings({ autoDownloadLikes: v })}
                  label={ru ? 'Автоскачивание лайков' : 'Auto-download likes'}
                  description={
                    ru
                      ? 'Сохранять новые лайкнутые треки на устройство автоматически'
                      : 'Automatically download newly liked tracks'
                  }
                />
              </div>
              <div className="mt-3 flex flex-wrap items-center gap-2">
                <span className="mr-1 text-xs font-semibold text-muted">{ru ? 'Качество:' : 'Quality:'}</span>
                {(
                  [
                    ['economy', ru ? 'Эконом (128 kbps)' : 'Economy (128 kbps)'],
                    ['high', ru ? 'Высокое' : 'High']
                  ] as ['economy' | 'high', string][]
                ).map(([q, label]) => (
                  <button
                    key={q}
                    onClick={() => void setOfflineSettings({ quality: q })}
                    className={cx(
                      'h-8 rounded-full px-4 text-xs font-semibold transition',
                      offlineSettings.quality === q
                        ? 'bg-accent/20 text-accent ring-1 ring-accent/50'
                        : 'bg-surface2/70 text-fg/75 hover:bg-surface2'
                    )}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </Card>

            <Card
              title={ru ? 'Откуда играет музыка' : 'Where music plays from'}
              description={
                ru
                  ? 'Вместе: берём песню там, где она нашлась. Если выбрать один сервис, песни, которых там нет, пропускаются.'
                  : 'Both: a song plays from wherever it is found. With one service only, songs it does not have are skipped.'
              }
            >
              <div className="flex flex-wrap gap-2">
                {(
                  [
                    ['auto', ru ? 'Вместе' : 'Both'],
                    ['soundcloud', ru ? 'Только SoundCloud' : 'SoundCloud only'],
                    ['youtube', ru ? 'Только YouTube Music' : 'YouTube Music only']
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
                'Облачная синхронизация лайкнутых треков и плейлистов между ПК и iPhone/Android (через твой аккаунт SoundHub Social в Supabase).',
                'При ошибке потока трек больше НЕ перескакивает на следующий — SoundHub автоматически переключает этот же трек между YouTube Music и SoundCloud.',
                'Переключатель версии аудио (YT Music ↔ SoundCloud) доступен на любом онлайн-треке в меню (ПКМ) и в панели «Сейчас играет».',
                'Исправлен автоперезапуск SoundHub после тихого обновления и добавлена полная поддержка фитов.'
              ]
            : [
                'Cloud sync of liked tracks & playlists between Windows PC and iPhone/Android via your SoundHub Social account.',
                'Stream errors auto-switch the SAME track between YouTube Music and SoundCloud without skipping.',
                'Manual audio version switcher available on every online track.',
                'Fixed silent auto-update relaunch and full feats support.'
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
                    <Logo size={56} />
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
                          ? `${isMac ? 'macOS' : 'Windows x64'} • YouTube Music, SoundCloud, плейлисты Spotify и локальные файлы`
                          : `${isMac ? 'macOS' : 'Windows x64'} • YouTube Music, SoundCloud, Spotify playlists & local files`}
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
                        {isMac && !updateResult?.manifest?.pageUrl ? (ru ? 'Скачать' : 'Download') : ru ? 'Скачать и установить' : 'Download & Install'}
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
                          ? macManual ? `Вышла версия v${autoUpdateState.version}` : `Версия v${autoUpdateState.version} уже скачана и готова`
                          : macManual ? `Version v${autoUpdateState.version} is out` : `Version v${autoUpdateState.version} is downloaded and ready`}
                      </div>
                      <p className="mt-0.5 text-xs text-fg/80">
                        {ru
                          ? macManual ? 'Скачай файл и перетащи SoundHub в «Программы» с заменой.' : 'Обновится тихо без мастера установки при перезапуске или автоматически при закрытии приложения.'
                          : macManual ? 'Download it and drag SoundHub into Applications, replacing the old one.' : 'Installs silently with no wizard on restart or automatically when you close SoundHub.'}
                      </p>
                    </div>
                    <button
                      onClick={() => void window.soundhub.updater.installNow()}
                      className="accent-btn flex h-9 items-center gap-2 rounded-full px-4 text-xs font-bold"
                    >
                      <RefreshCw size={14} />
                      {macManual ? (ru ? 'Скачать' : 'Download') : ru ? 'Перезапустить' : 'Restart now'}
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
                  {<Toggle
                    checked={behavior.autoInstallUpdates}
                    onChange={(v) => void updateBehavior({ autoInstallUpdates: v })}
                    label={ru ? 'Автозагрузка и тихая установка (как в Spotify)' : 'Auto-download & silent install (Spotify-style)'}
                    description={
                      ru
                        ? 'Сам скачивает обновления в фоне и тихо ставит их при закрытии или по кнопке «Перезапустить»'
                        : 'Automatically downloads updates in background and installs silently on exit or restart'
                    }
                  />}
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

        {tab === 'donate' && (() => {
          const activeNet = CRYPTO_NETWORKS.find((n) => n.id === network) ?? CRYPTO_NETWORKS[0]
          return (
            <div className="space-y-5">
              {/* Hero */}
              <section className="relative overflow-hidden rounded-3xl border border-amber-400/25 bg-gradient-to-br from-amber-500/15 via-red-500/10 to-purple-600/15 p-6">
                <div className="flex flex-wrap items-center justify-between gap-4">
                  <div className="max-w-lg">
                    <div className="inline-flex items-center gap-1.5 rounded-full bg-amber-400/20 px-3 py-1 text-[11px] font-black text-amber-300">
                      <Heart size={12} fill="currentColor" />
                      {ru ? 'Поддержать SoundHub' : 'Support SoundHub'}
                    </div>
                    <h2 className="mt-3 text-2xl font-black tracking-tight text-fg">
                      {ru ? 'Получи уникальную галочку в профиль' : 'Get a unique profile badge'}
                    </h2>
                    <p className="mt-1.5 text-sm leading-relaxed text-fg/80">
                      {ru
                        ? 'SoundHub бесплатный и без рекламы. Любой донат помогает развивать проект, а ты получаешь вечную галочку и попадаешь на стену благодарности.'
                        : 'SoundHub is free and ad-free. Support development to unlock a permanent badge and appear on our Thank You wall.'}
                    </p>
                  </div>
                </div>
              </section>

              {/* Two Tiers: VIP ($5+) and BOSS ($10+) */}
              <div className="grid gap-4 md:grid-cols-2">
                {/* VIP Card */}
                <section className="flex flex-col rounded-3xl border border-amber-400/35 bg-gradient-to-b from-amber-500/10 to-surface2/25 p-5">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <BadgeList badges={['vip']} size="md" ru={ru} />
                      <div>
                        <h3 className="text-lg font-black text-fg">VIP</h3>
                        <p className="text-xs font-bold text-amber-300">{ru ? 'от $5' : 'from $5'}</p>
                      </div>
                    </div>
                    <Zap size={22} className="text-amber-300" />
                  </div>

                  <div className="mt-4 flex items-center gap-3 rounded-2xl bg-black/25 p-3">
                    <FramedAvatar name="VIP" size={44} badges={['vip']} ringColor="#fbbf24" />
                    <div>
                      <div className="flex items-center gap-1.5 text-sm font-black text-fg">
                        Твой Ник <BadgeList badges={['vip']} size="sm" ru={ru} />
                      </div>
                      <div className="text-[11px] text-muted">
                        {ru ? 'Наведи на молнию — покажет статус' : 'Hover badge to see status'}
                      </div>
                    </div>
                  </div>

                  <ul className="mt-4 flex-1 space-y-2 text-xs text-fg/85">
                    <li className="flex items-center gap-2">
                      <CheckCircle2 size={14} className="shrink-0 text-amber-300" />
                      {ru ? 'Круглая молния возле ника везде (профиль, чат, стена)' : 'Round lightning badge next to your name'}
                    </li>
                    <li className="flex items-center gap-2">
                      <CheckCircle2 size={14} className="shrink-0 text-amber-300" />
                      {ru ? 'Подсказка при наведении на значок' : 'Hover tooltip description'}
                    </li>
                    <li className="flex items-center gap-2">
                      <CheckCircle2 size={14} className="shrink-0 text-amber-300" />
                      {ru ? 'Твой профиль на стене «Спасибо за донат»' : 'Featured on Donators Wall'}
                    </li>
                  </ul>

                  <button
                    onClick={() => {
                      setPayTier('vip')
                      setPayOpen(true)
                    }}
                    className="mt-5 flex h-10 w-full items-center justify-center gap-2 rounded-full bg-gradient-to-r from-amber-300 to-orange-500 text-xs font-black text-black shadow-lg transition hover:brightness-110"
                  >
                    <Zap size={14} fill="currentColor" />
                    {ru ? 'Оплата • VIP (от $5)' : 'Pay • VIP ($5+)'}
                  </button>
                </section>

                {/* BOSS Card */}
                <section className="flex flex-col rounded-3xl border border-red-500/45 bg-gradient-to-b from-red-500/15 to-surface2/25 p-5 shadow-[0_0_24px_rgba(239,68,68,0.14)]">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <BadgeList badges={['boss']} size="md" ru={ru} />
                      <div>
                        <h3 className="text-lg font-black text-fg">BOSS</h3>
                        <p className="text-xs font-bold text-red-400">{ru ? 'от $10' : 'from $10'}</p>
                      </div>
                    </div>
                    <Crown size={22} className="text-red-400" />
                  </div>

                  <div className="mt-4 flex items-center gap-3 rounded-2xl bg-black/25 p-3">
                    <FramedAvatar name="B" size={46} badges={['boss']} />
                    <div>
                      <div className="flex items-center gap-1.5 text-sm font-black text-fg">
                        Твой Ник <BadgeList badges={['boss']} size="sm" ru={ru} />
                      </div>
                      <div className="text-[11px] text-muted">
                        {ru ? 'Рамка-корона + красная корона' : 'Crown avatar frame + red crown'}
                      </div>
                    </div>
                  </div>

                  <ul className="mt-4 flex-1 space-y-2 text-xs text-fg/85">
                    <li className="flex items-center gap-2">
                      <CheckCircle2 size={14} className="shrink-0 text-red-400" />
                      {ru ? 'Круглая красная корона возле ника с тултипом' : 'Round red crown badge with tooltip'}
                    </li>
                    <li className="flex items-center gap-2">
                      <CheckCircle2 size={14} className="shrink-0 text-red-400" />
                      {ru ? 'Уникальная рамка в виде короны для аватарки' : 'Exclusive Crown Frame around your avatar'}
                    </li>
                    <li className="flex items-center gap-2">
                      <CheckCircle2 size={14} className="shrink-0 text-red-400" />
                      {ru ? 'Топ-место в блоке «Спасибо за донат»' : 'Top spot on Donators Wall'}
                    </li>
                  </ul>

                  <button
                    onClick={() => {
                      setPayTier('boss')
                      setPayOpen(true)
                    }}
                    className="mt-5 flex h-10 w-full items-center justify-center gap-2 rounded-full bg-gradient-to-r from-red-500 via-rose-600 to-amber-500 text-xs font-black text-white shadow-lg transition hover:brightness-110"
                  >
                    <Crown size={14} fill="currentColor" />
                    {ru ? 'Оплата • BOSS (от $10)' : 'Pay • BOSS ($10+)'}
                  </button>
                </section>
              </div>

              {/* Crypto Payment Panel */}
              <section className={cx('rounded-3xl border bg-surface2/30 p-5 transition', payOpen ? 'border-accent/50 shadow-xl' : 'border-fg/10')}>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="text-base font-black text-fg">
                      {ru
                        ? `Оплата криптовалютой — ${payTier === 'boss' ? 'BOSS (от $10)' : 'VIP (от $5)'}`
                        : `Crypto Payment — ${payTier === 'boss' ? 'BOSS ($10+)' : 'VIP ($5+)'}`}
                    </h3>
                    <p className="text-xs text-muted">
                      {ru ? 'Выбери удобную сеть и переведи нужную сумму:' : 'Choose a network and copy the wallet address:'}
                    </p>
                  </div>
                  <div className="flex gap-1 rounded-full bg-black/25 p-1">
                    {(['vip', 'boss'] as const).map((tierId) => (
                      <button
                        key={tierId}
                        onClick={() => setPayTier(tierId)}
                        className={cx(
                          'rounded-full px-3 py-1 text-[11px] font-black uppercase transition',
                          payTier === tierId ? 'bg-surface2 text-fg' : 'text-muted'
                        )}
                      >
                        {tierId === 'vip' ? 'VIP $5+' : 'BOSS $10+'}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Network buttons with icons */}
                <div className="mt-4 grid gap-2.5 sm:grid-cols-3">
                  {CRYPTO_NETWORKS.map((net) => {
                    const selected = network === net.id
                    return (
                      <button
                        key={net.id}
                        onClick={() => {
                          setNetwork(net.id)
                          setCopiedAddr(false)
                        }}
                        className={cx(
                          'flex items-center gap-3 rounded-2xl border p-3 text-left transition',
                          selected
                            ? `bg-gradient-to-br ${net.accent} text-fg shadow-md`
                            : 'border-fg/10 bg-black/20 text-fg/80 hover:border-fg/25'
                        )}
                      >
                        <CryptoIcon id={net.id} size={28} />
                        <div className="min-w-0">
                          <div className="text-sm font-black">{net.name}</div>
                          <div className="truncate text-[10px] text-muted">{net.sub}</div>
                        </div>
                      </button>
                    )
                  })}
                </div>

                {/* Selected Address */}
                <div className="mt-4 rounded-2xl border border-fg/15 bg-black/35 p-4">
                  <div className="flex items-center gap-2 text-xs font-bold text-muted">
                    <CryptoIcon id={activeNet.id} size={18} />
                    <span>
                      {ru ? 'Адрес для перевода' : 'Wallet address'} ({activeNet.name}):
                    </span>
                  </div>
                  <div className="mt-2 flex flex-wrap items-center gap-2">
                    <code className="min-w-0 flex-1 select-all break-all rounded-xl bg-black/40 px-3 py-2.5 font-mono text-xs font-bold text-fg">
                      {activeNet.address}
                    </code>
                    <button
                      onClick={() => {
                        void navigator.clipboard.writeText(activeNet.address)
                        setCopiedAddr(true)
                        toast(ru ? `Адрес ${activeNet.name} скопирован!` : `${activeNet.name} address copied!`, 'success')
                        setTimeout(() => setCopiedAddr(false), 2500)
                      }}
                      className="accent-btn flex h-10 shrink-0 items-center gap-1.5 rounded-full px-5 text-xs font-bold"
                    >
                      {copiedAddr ? <Check size={14} /> : <Copy size={14} />}
                      {copiedAddr ? (ru ? 'Скопировано!' : 'Copied!') : ru ? 'Скопировать' : 'Copy'}
                    </button>
                  </div>
                  <p className="mt-2.5 text-[11px] leading-relaxed text-amber-200/90">
                    {ru
                      ? `Отправляй строго через сеть ${activeNet.sub}. После перевода напиши в чат поддержки свой @username и хэш/скрин транзакции — выдам галочку и добавлю на стену ниже!`
                      : `Send strictly via ${activeNet.sub}. After transfer, message Support with your @username and tx hash.`}
                  </p>
                </div>

                <div className="mt-3 flex flex-wrap items-center gap-2">
                  <button
                    onClick={() => navigate({ name: 'social', tab: 'support' })}
                    className="flex h-9 items-center gap-2 rounded-full bg-surface2/80 px-4 text-xs font-bold text-fg transition hover:bg-surface2"
                  >
                    <Headphones size={14} className="text-accent" />
                    {ru ? 'Написать в поддержку после оплаты' : 'Message Support after payment'}
                  </button>
                </div>
              </section>

              {/* Thank You Wall */}
              <section className="rounded-3xl border border-fg/10 bg-surface2/25 p-5">
                <h3 className="flex items-center gap-2 text-base font-black text-fg">
                  <Heart size={17} className="text-pink-400" fill="currentColor" />
                  {ru ? 'Спасибо за донат этим людям' : 'Thank you to our supporters'}
                </h3>
                {loadingDonators ? (
                  <div className="flex items-center gap-2 py-6 text-xs text-muted">
                    <Loader2 size={14} className="animate-spin text-accent" />
                    {ru ? 'Загружаем список…' : 'Loading supporters…'}
                  </div>
                ) : donators.length === 0 ? (
                  <p className="py-5 text-xs text-muted">
                    {ru
                      ? 'Стань первым на стене благодарности SoundHub!'
                      : 'Be the first on the SoundHub supporter wall!'}
                  </p>
                ) : (
                  <div className="mt-4 grid gap-3 sm:grid-cols-2">
                    {donators.map((d) => (
                      <button
                        key={d.id}
                        onClick={() => navigate({ name: 'social', tab: 'profile', peerId: d.userId })}
                        className="flex items-center gap-3 rounded-2xl border border-fg/10 bg-black/25 p-3 text-left transition hover:border-accent/40 hover:bg-surface2/40"
                      >
                        <FramedAvatar
                          src={d.avatarData}
                          name={d.displayName}
                          size={46}
                          badges={d.badges}
                          ringColor={d.profileAccent}
                        />
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="truncate text-sm font-black text-fg">{d.displayName}</span>
                            <BadgeList badges={d.badges} size="xs" ru={ru} />
                          </div>
                          <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-muted">
                            <span>@{d.username}</span>
                            {d.amountLabel && (
                              <span className="rounded-full bg-accent/15 px-2 py-0.5 text-[10px] font-bold text-accent">
                                {d.amountLabel}
                              </span>
                            )}
                          </div>
                          {d.note && <div className="mt-0.5 truncate text-[11px] text-fg/80">{d.note}</div>}
                        </div>
                      </button>
                    ))}
                  </div>
                )}
              </section>
            </div>
          )
        })()}
      </div>

      <p className="pt-8 text-center text-xs text-muted">
        SoundHub {appVersion} • YouTube Music + SoundCloud + Spotify Playlists + {isMac ? 'Mac' : 'Local PC'}
      </p>
    </div>
  )
}

/** Artists hidden with "Don't recommend artist"; absent while the list is empty. */
function BlockedArtists({ ru }: { ru: boolean }): JSX.Element | null {
  const blocked = useTaste((s) => s.blocked)
  if (!blocked.length) return null
  return (
    <Card
      title={ru ? 'Артисты, которых не советовать' : 'Artists not recommended'}
      description={ru ? 'Их нет в волне, миксах и радио. В поиске и твоих плейлистах они остаются. Нажми, чтобы вернуть.' : 'Kept out of the wave, mixes and radio. Search and your playlists still have them. Click to restore.'}
    >
      <div className="flex flex-wrap gap-2">
        {blocked.map((name) => (
          <button
            key={name}
            onClick={() => useTaste.getState().unblock(name)}
            aria-label={ru ? `Вернуть: ${name}` : `Restore ${name}`}
            className="flex h-9 items-center gap-2 rounded-full bg-surface2/70 px-4 text-sm font-semibold text-fg transition hover:bg-surface2"
          >
            {name} <span className="text-muted">×</span>
          </button>
        ))}
      </div>
    </Card>
  )
}
