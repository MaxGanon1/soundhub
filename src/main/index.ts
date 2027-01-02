import { buildMoodMix } from '../shared/moodMix'
import { loadMood } from '../shared/moods'
import { loadSongList, lookupSong } from '../shared/songList'
import {
  app,
  BrowserWindow,
  dialog,
  globalShortcut,
  ipcMain,
  Menu,
  nativeImage,
  Notification,
  screen,
  session,
  shell,
  Tray
} from 'electron'
import fs from 'fs'
import path from 'path'
import { pathToFileURL } from 'url'
import { CatalogService, type FreshReleaseItem } from './catalog'
import { DiscordRpcService } from './discordRpc'
import { runE2eeSelfTest } from './e2ee'
import { Library } from './library'
import { LyricsService } from './lyrics'
import { OfflineService } from './offline'
import { handleMediaProtocol, registerMediaScheme } from './protocol'
import { SocialService } from './social'
import { SoundCloudService } from './soundcloud'
import { SpotifyService } from './spotify'
import { dataPath, readJson, writeJson } from './store'
import {
  checkForUpdates,
  cleanupOldUpdates,
  downloadAndInstallUpdate,
  downloadUpdateFile,
  launchSilentInstaller,
  macCanSelfUpdate
} from './updater'
import { isSourceUrl, isYouTubeUrl, writeNetscapeCookies, YtDlpService } from './ytdlp'
import {
  findYouTubeMusicMatches,
  getYouTubeMusicNewReleases,
  getYouTubeMusicArtistTop,
  getYouTubeMusicRadio,
  importYouTubeMusicLiked,
  importYouTubeMusicPlaylist,
  isFreshReleaseDate,
  listYouTubeMusicPlaylists,
  searchYouTubeMusic
} from './ytmusic'
import type {
  AlbumSummary,
  AppBehaviorSettings,
  ArtistSummary,
  AutoUpdateState,
  DesktopNotificationPayload,
  DiscordActivityPayload,
  DiscoverMixRequest,
  MatchCandidate,
  MatchPreference,
  MediaKeyAction,
  MiniPlayerAction,
  MiniPlayerState,
  OfflineSettings,
  OnlineSearchRequest,
  OnlineSearchResponse,
  RadioRequest,
  ResolvedStream,
  ScanProgress,
  DeviceCommand,
  SharedTrackPayload,
  SoundCloudAuthStatus,
  StreamResolveRequest,
  TitleBarOverlayOptions,
  Track,
  UpdateManifest,
  UserBadge,
  YouTubeAuthConfig,
  MonthRow
} from '../shared/types'

const TITLEBAR_HEIGHT = 48
const IS_MAC = process.platform === 'darwin'

// --- Smoke-test mode (used to verify that the app builds & renders) -------------------------
const SMOKE = process.env.SOUNDHUB_SMOKE === '1'
// A window nobody can see (tray, minimized, fully covered) stops drawing, as in a browser,
// but its timers and priority stay as they are: playback, crossfade and the sleep timer depend on them.
app.commandLine.appendSwitch('disable-background-timer-throttling')
app.commandLine.appendSwitch('disable-renderer-backgrounding')
if (SMOKE && process.env.SOUNDHUB_USERDATA) app.setPath('userData', process.env.SOUNDHUB_USERDATA)

registerMediaScheme()

let mainWindow: BrowserWindow | null = null
let miniWindow: BrowserWindow | null = null
let latestMiniState: MiniPlayerState | null = null
let tray: Tray | null = null
let isQuitting = false
let library: Library
let ytdlp: YtDlpService
let soundcloud: SoundCloudService
let spotify: SpotifyService
let catalog: CatalogService
let lyrics: LyricsService
let offline: OfflineService
let social: SocialService
let discordRpc: DiscordRpcService
const DEFAULT_UPDATE_URL = `https://maxganon1.github.io/soundhub/${IS_MAC ? 'mac-latest' : 'latest'}.json`
const DEFAULT_DISCORD_CLIENT_ID = '1585918381075333293'

let appSettings: AppBehaviorSettings = {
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
  discordClientId: DEFAULT_DISCORD_CLIENT_ID
}

let autoUpdateState: AutoUpdateState = { phase: 'idle' }
let silentInstallLaunched = false

function setAutoUpdateState(next: AutoUpdateState): void {
  autoUpdateState = next
  mainWindow?.webContents.send('updater:state', next)
}

async function runBackgroundAutoUpdate(): Promise<void> {
  if (SMOKE || !appSettings.autoCheckUpdates || !appSettings.updateUrl) return
  if (autoUpdateState.phase === 'downloading' || autoUpdateState.phase === 'verifying' || autoUpdateState.phase === 'ready') return
  setAutoUpdateState({ phase: 'checking' })
  try {
    const res = await checkForUpdates(app.getVersion(), appSettings.updateUrl)
    if (res.manifest && typeof res.manifest.socialEnabled === 'boolean') {
      social?.applyRemoteFlags(res.manifest.socialEnabled, res.manifest.socialDisabledReason)
    }
    if (!res.updateAvailable || !res.manifest) {
      setAutoUpdateState({ phase: 'idle' })
      return
    }
    if (IS_MAC && !macCanSelfUpdate(res.manifest)) {
      // Not in Applications or no zip in the manifest: the button opens the download page
      setAutoUpdateState({ phase: 'ready', version: res.latestVersion, manifest: res.manifest })
      return
    }
    if (!appSettings.autoInstallUpdates) {
      setAutoUpdateState({ phase: 'idle', version: res.latestVersion, manifest: res.manifest })
      return
    }
    const manifest = res.manifest
    setAutoUpdateState({ phase: 'downloading', version: manifest.version, percent: 0, manifest })
    const dl = await downloadUpdateFile(manifest, (p) => {
      if (p.phase === 'downloading') {
        setAutoUpdateState({ phase: 'downloading', version: manifest.version, percent: p.percent, manifest })
      } else if (p.phase === 'verifying') {
        setAutoUpdateState({ phase: 'verifying', version: manifest.version, percent: 100, manifest })
      }
    })
    if (dl.ok && dl.filePath) {
      setAutoUpdateState({
        phase: 'ready',
        version: manifest.version,
        percent: 100,
        filePath: dl.filePath,
        manifest
      })
    } else {
      setAutoUpdateState({ phase: 'error', version: manifest.version, error: dl.error })
    }
  } catch (e) {
    setAutoUpdateState({ phase: 'error', error: (e as Error).message })
  }
}

/** The 32px logo; regenerate with scripts/make-icon.mjs (32px entry of icon.ico). */
function createTrayIcon(): Electron.NativeImage {
  return nativeImage.createFromDataURL(
    'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAACAAAAAgCAYAAABzenr0AAABMElEQVR42u2XrQ7CMBDH+wR7uxp8FbYo5CySF8A1QSAwCMRCSMChQBMcarIMWEqu2UdoMnYHLUzQ5J9curb32/XryhTXzFGkuJaK60RxnSquzYdKi7FkMfaTP9e58OT0FYxoAogDOnYVuwDii85LiRIgChz2V9MRsWJxoDrN+xdz2tytwPYAIVmxQlEdwHFZwPYAkDBK+M/7vAIA28c0MEoHDMC0p81ymFmB3TamV4DD7GbyW9XE2lD3FYDjql4fboFvZIDFILPCAKxHV9NWoA0aYDep4wh2G4D799vx1QoTBUYJta/6P8AfoPsATduQut3eBmg6iKgHzkcATaIcuUEAKJdOMADstYsFCJYPIgBSUkpGFSKFS0hJKVWIJFZ2Ii3/+cOkE0+zTjxOf/I8fwDBPV/Jio0vHQAAAABJRU5ErkJggg=='
  )
}

function sendMediaKey(action: MediaKeyAction): void {
  mainWindow?.webContents.send('player:media-key', action)
}

/** A soundhub:// link given to the app before its window could take it */
let pendingLink: string | null = null

/** Windows hands the link over as a command-line argument */
function openLinkFrom(argv: string[]): void {
  const url = argv.find((a) => /^soundhub:\/\//i.test(a))
  if (!url) return
  pendingLink = url.slice(0, 300)
  mainWindow?.webContents.send('app:open-link', pendingLink)
}

function showMainWindow(): void {
  if (!mainWindow) return
  if (mainWindow.isMinimized()) mainWindow.restore()
  mainWindow.show()
  mainWindow.focus()
}

function setupTray(): void {
  if (SMOKE || tray) return
  // The Mac menu bar is 22pt high: show the 32px picture as 16pt
  tray = new Tray(IS_MAC ? nativeImage.createFromBuffer(createTrayIcon().toPNG(), { scaleFactor: 2 }) : createTrayIcon())
  tray.setToolTip('SoundHub')
  const menu = Menu.buildFromTemplate([
    { label: 'Show SoundHub', click: showMainWindow },
    { type: 'separator' },
    { label: 'Play / Pause', click: () => sendMediaKey('toggle') },
    { label: 'Next track', click: () => sendMediaKey('next') },
    { label: 'Previous track', click: () => sendMediaKey('prev') },
    { type: 'separator' },
    {
      label: 'Quit',
      click: () => {
        isQuitting = true
        app.quit()
      }
    }
  ])
  tray.setContextMenu(menu)
  if (IS_MAC) return // a click there opens the menu
  tray.on('click', () => {
    if (!mainWindow) return
    if (mainWindow.isVisible() && mainWindow.isFocused()) mainWindow.hide()
    else showMainWindow()
  })
}

function syncGlobalHotkeys(): void {
  globalShortcut.unregisterAll()
  // On a Mac the media keys already reach the player through the system's Now Playing
  if (SMOKE || IS_MAC || !appSettings.globalHotkeys) return
  const map: [string, MediaKeyAction][] = [
    ['MediaPlayPause', 'toggle'],
    ['MediaNextTrack', 'next'],
    ['MediaPreviousTrack', 'prev'],
    ['MediaStop', 'stop']
  ]
  for (const [acc, action] of map) {
    try {
      globalShortcut.register(acc, () => sendMediaKey(action))
    } catch {
      /* key may already be owned by another app */
    }
  }
}

function sendProgress(p: ScanProgress): void {
  mainWindow?.webContents.send('library:scan-progress', p)
}

async function openYouTubeSignInWindow(): Promise<YouTubeAuthConfig> {
  const ytSession = session.fromPartition('persist:youtube')
  const win = new BrowserWindow({
    width: 540,
    height: 740,
    parent: mainWindow ?? undefined,
    modal: false,
    title: 'Sign in to YouTube Music',
    autoHideMenuBar: true,
    webPreferences: {
      partition: 'persist:youtube',
      nodeIntegration: false,
      contextIsolation: true
    }
  })

  const exportIfLoggedIn = async (): Promise<boolean> => {
    try {
      const cookies = await ytSession.cookies.get({})
      const hasAuth = cookies.some((c) => {
        const d = (c.domain ?? '').toLowerCase()
        return (
          (d.includes('youtube.') || d.includes('google.')) &&
          (c.name === 'SAPISID' || c.name === '__Secure-3PSID' || c.name === 'LOGIN_INFO')
        )
      })
      if (!hasAuth) return false
      const count = writeNetscapeCookies(cookies, ytdlp.getSessionCookiesPath())
      if (count > 0) {
        ytdlp.setYouTubeAuth({ mode: 'session' })
        return true
      }
    } catch {
      /* ignore */
    }
    return false
  }

  return new Promise<YouTubeAuthConfig>((resolve) => {
    let closed = false
    let autoCloseTimer: ReturnType<typeof setTimeout> | null = null

    const finish = async (): Promise<void> => {
      if (closed) return
      closed = true
      if (autoCloseTimer) clearTimeout(autoCloseTimer)
      await exportIfLoggedIn()
      resolve(ytdlp.getYouTubeAuth())
    }

    win.webContents.on('did-navigate', async (_e, url) => {
      if (!/^https:\/\/music\.youtube\.com/i.test(url) && !/^https:\/\/(www\.)?youtube\.com/i.test(url)) return
      const ok = await exportIfLoggedIn()
      if (ok && !autoCloseTimer) {
        autoCloseTimer = setTimeout(() => {
          if (!win.isDestroyed()) win.close()
        }, 1200)
      }
    })

    win.on('closed', () => {
      void finish()
    })

    void win.loadURL('https://music.youtube.com')
  })
}

async function getActiveYtCookiesPath(): Promise<string | undefined> {
  const auth = ytdlp.getYouTubeAuth()
  if (auth.mode === 'file' && auth.cookiesFile && fs.existsSync(auth.cookiesFile)) {
    return auth.cookiesFile
  }
  try {
    const ytSession = session.fromPartition('persist:youtube')
    const cookies = await ytSession.cookies.get({})
    const hasAuth = cookies.some((c) => {
      const d = (c.domain ?? '').toLowerCase()
      return (
        (d.includes('youtube.') || d.includes('google.')) &&
        (c.name === 'SAPISID' || c.name === '__Secure-3PSID' || c.name === 'LOGIN_INFO')
      )
    })
    if (hasAuth) {
      writeNetscapeCookies(cookies, ytdlp.getSessionCookiesPath())
      return ytdlp.getSessionCookiesPath()
    }
  } catch {
    /* fallback to disk file */
  }
  const sessionPath = ytdlp.getSessionCookiesPath()
  if (fs.existsSync(sessionPath)) return sessionPath
  return undefined
}

async function getSoundCloudToken(): Promise<string | null> {
  try {
    const scSession = session.fromPartition('persist:soundcloud')
    const cookies = await scSession.cookies.get({ name: 'oauth_token' })
    const hit = cookies.find((c) => (c.domain ?? '').toLowerCase().includes('soundcloud.com') && c.value)
    return hit?.value || null
  } catch {
    return null
  }
}

async function openSoundCloudSignInWindow(): Promise<SoundCloudAuthStatus> {
  const win = new BrowserWindow({
    width: 540,
    height: 740,
    parent: mainWindow ?? undefined,
    modal: false,
    title: 'Sign in to SoundCloud',
    autoHideMenuBar: true,
    webPreferences: {
      partition: 'persist:soundcloud',
      nodeIntegration: false,
      contextIsolation: true
    }
  })

  return new Promise<SoundCloudAuthStatus>((resolve) => {
    let closed = false
    let autoCloseTimer: ReturnType<typeof setTimeout> | null = null

    const checkAndFinish = async (): Promise<boolean> => {
      const token = await getSoundCloudToken()
      if (!token) return false
      if (!autoCloseTimer) {
        autoCloseTimer = setTimeout(() => {
          if (!win.isDestroyed()) win.close()
        }, 1000)
      }
      return true
    }

    const finish = async (): Promise<void> => {
      if (closed) return
      closed = true
      if (autoCloseTimer) clearTimeout(autoCloseTimer)
      const token = await getSoundCloudToken()
      if (!token) {
        resolve({ signedIn: false })
        return
      }
      try {
        const user = await soundcloud.getMe(token)
        resolve({ signedIn: true, user })
      } catch {
        resolve({ signedIn: false })
      }
    }

    win.webContents.on('did-navigate', () => {
      void checkAndFinish()
    })
    win.webContents.on('did-finish-load', () => {
      void checkAndFinish()
    })
    win.on('closed', () => {
      void finish()
    })

    void win.loadURL('https://soundcloud.com/signin')
  })
}

async function resolveSoundCloudFast(url: string): Promise<ResolvedStream> {
  if (!isSourceUrl('soundcloud', url)) throw new Error('Not a soundcloud link')
  try {
    return await soundcloud.resolveStream(url)
  } catch {
    return ytdlp.resolveSoundCloudStream(url)
  }
}

async function resolveCandidateStream(source: 'soundcloud' | 'youtube', url: string): Promise<ResolvedStream> {
  if (source === 'youtube') return ytdlp.resolveYouTubeStream(url)
  return resolveSoundCloudFast(url)
}

const fridayDropsCache = new Map<string, { at: number; tracks: Track[] }>()
const CLICKBAIT_RE = /bass\s*boosted|1\s*hour|10\s*hours|reaction|type\s*beat|karaoke/i
const FRIDAY_MAX_AGE_DAYS = 14
const MIN_FRIDAY_TRACKS = 5

/**
 * Releases drop Thursday 22:00 Warsaw (CET) / Friday 00:00 Moscow (UTC+3) = Thursday 21:00 UTC.
 * Returns the YYYY-MM-DD of the most recent Friday 00:00 MSK drop window so cache rolls over automatically.
 */
function getLatestFridayWindowKey(nowMs = Date.now()): string {
  const msk = new Date(nowMs + 3 * 3600 * 1000)
  const daysSinceFri = (msk.getUTCDay() - 5 + 7) % 7
  const fri = new Date(msk.getTime() - daysSinceFri * 86_400_000)
  return fri.toISOString().slice(0, 10)
}

async function buildFridayDrops(seedArtists: string[], limit = 20, force = false, lang = 'ru'): Promise<Track[]> {
  const cleanSeeds = [...new Set(seedArtists.map((a) => a.trim()).filter(Boolean))].slice(0, 6)
  let cookiesPath = await getActiveYtCookiesPath()
  if (!cookiesPath && SMOKE && process.env.SOUNDHUB_SMOKE_YT_COOKIES && fs.existsSync(process.env.SOUNDHUB_SMOKE_YT_COOKIES)) {
    cookiesPath = process.env.SOUNDHUB_SMOKE_YT_COOKIES
  }
  const cacheKey = `${getLatestFridayWindowKey()}:${cookiesPath ? 'auth' : 'anon'}:${lang}:${limit}:${cleanSeeds
    .map((s) => s.toLowerCase())
    .sort()
    .join('|')}`
  if (!force) {
    const hit = fridayDropsCache.get(cacheKey)
    if (hit && Date.now() - hit.at < 15 * 60 * 1000) return hit.tracks
  }

  const norm = (s: string): string => s.toLowerCase().replace(/[^a-z0-9а-яё]+/gi, '')
  const out: Track[] = []
  const seenIds = new Set<string>()
  const seenKeys = new Set<string>()

  const pushTrack = (tr: Track): void => {
    if (!tr?.id || !tr.title || CLICKBAIT_RE.test(tr.title)) return
    if (!isFreshReleaseDate(tr.releaseDate, FRIDAY_MAX_AGE_DAYS)) return
    if (seenIds.has(tr.id)) return
    const key = `${norm(tr.artist)}|${norm(tr.title)}`
    if (seenKeys.has(key)) return
    seenIds.add(tr.id)
    seenKeys.add(key)
    out.push(tr)
  }

  // Run all 3 strictly-14-day sources in parallel:
  // 1. Authenticated YouTube Music new releases (primary)
  // 2. Deezer 2-hop personalized scene releases
  // 3. SoundCloud fresh uploads by user's artists
  const [ytFresh, dzItems, scFresh] = await Promise.all([
    // without a login this feed is random uploads, not the user's taste
    cookiesPath ? getYouTubeMusicNewReleases(cookiesPath, limit, FRIDAY_MAX_AGE_DAYS).catch(() => []) : [],
    catalog.getPersonalizedNewReleases(cleanSeeds, limit, FRIDAY_MAX_AGE_DAYS).catch(() => []),
    soundcloud.getRecentUploadsByArtists(cleanSeeds, Math.min(limit, 10), FRIDAY_MAX_AGE_DAYS).catch(() => [])
  ])

  const resolveItem = async (item: FreshReleaseItem): Promise<Track | null> => {
      const q = `${item.artist} ${item.title}`.trim()
      try {
        const yt = await searchYouTubeMusic(q, 3)
        const bestYt = yt.find((t) => !CLICKBAIT_RE.test(t.title))
        if (bestYt) {
          return {
            ...bestYt,
            title: item.title,
            artist: item.artist,
            album: item.album,
            releaseDate: item.releaseDate,
            year: item.year,
            cover: item.cover ?? bestYt.cover,
            duration: bestYt.duration || item.duration || 0
          }
        }
      } catch {
        /* try soundcloud */
      }
      try {
        const sc = await soundcloud.searchTracks(q, 3)
        const bestSc = sc.find((t) => !CLICKBAIT_RE.test(t.title))
        if (bestSc) {
          return {
            ...bestSc,
            title: item.title,
            artist: item.artist,
            album: item.album,
            releaseDate: item.releaseDate,
            year: item.year,
            cover: item.cover ?? bestSc.cover,
            duration: bestSc.duration || item.duration || 0
          }
        }
      } catch {
        /* skip */
      }
      return null
    }
  const resolvedDz = await Promise.all(dzItems.map(resolveItem))

  for (const tr of ytFresh) pushTrack(tr)
  for (const r of resolvedDz) {
    if (r) pushTrack(r)
  }
  for (const tr of scFresh) pushTrack(tr)

  // Unknown taste, or the user's artists released next to nothing: popular releases instead
  if (out.length < MIN_FRIDAY_TRACKS) {
    const popular = await catalog.getPopularNewReleases(lang, limit - out.length, FRIDAY_MAX_AGE_DAYS).catch(() => [])
    for (const r of await Promise.all(popular.map(resolveItem))) {
      if (r) pushTrack(r)
    }
  }

  out.sort((a, b) => (b.releaseDate ?? '').localeCompare(a.releaseDate ?? ''))
  const finalList = out.slice(0, limit)

  if (finalList.length) fridayDropsCache.set(cacheKey, { at: Date.now(), tracks: finalList })
  return finalList
}

/** The windows show the app itself and nothing else: a dropped file or a link must not replace it. */
function lockNavigation(win: BrowserWindow): void {
  const own = new URL(
    !app.isPackaged && process.env.ELECTRON_RENDERER_URL
      ? process.env.ELECTRON_RENDERER_URL
      : pathToFileURL(path.join(__dirname, '../renderer/index.html')).href
  )
  const guard = (e: Electron.Event, url: string): void => {
    try {
      const u = new URL(url)
      const same =
        u.protocol === own.protocol &&
        u.host === own.host &&
        (u.protocol !== 'file:' || decodeURIComponent(u.pathname).toLowerCase() === decodeURIComponent(own.pathname).toLowerCase())
      if (!same) e.preventDefault()
    } catch {
      e.preventDefault()
    }
  }
  win.webContents.on('will-navigate', guard)
  win.webContents.on('will-redirect', guard)
}

function createWindow(): void {
  mainWindow = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 1040,
    minHeight: 660,
    show: false,
    backgroundColor: '#0c0c0c',
    title: 'SoundHub',
    icon: createTrayIcon(),
    titleBarStyle: 'hidden',
    ...(IS_MAC
      ? { trafficLightPosition: { x: 18, y: 17 } }
      : { titleBarOverlay: { color: '#00000000', symbolColor: '#e8e8e8', height: TITLEBAR_HEIGHT } }),
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, '../preload/index.js'),
      sandbox: false,
      contextIsolation: true,
      nodeIntegration: false
    }
  })

  mainWindow.once('ready-to-show', () => mainWindow?.show())
  // ready-to-show is sometimes never fired on this machine; show anyway once the page has loaded
  mainWindow.webContents.once('did-finish-load', () => {
    setTimeout(() => mainWindow && !mainWindow.isVisible() && mainWindow.show(), 400)
  })
  mainWindow.on('close', (e) => {
    if (!isQuitting && !SMOKE && appSettings.closeToTray) {
      e.preventDefault()
      mainWindow?.hide()
    }
  })
  mainWindow.on('closed', () => {
    mainWindow = null
  })
  lockNavigation(mainWindow)
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:/.test(url)) shell.openExternal(url)
    return { action: 'deny' }
  })

  if (!app.isPackaged && process.env.ELECTRON_RENDERER_URL) {
    mainWindow.loadURL(process.env.ELECTRON_RENDERER_URL)
  } else {
    mainWindow.loadFile(path.join(__dirname, '../renderer/index.html'))
  }

  // Check on a real Mac: swap the app for the given zip and reopen, without a download
  if (SMOKE && IS_MAC && process.env.SOUNDHUB_SMOKE_APPLY_ZIP) {
    console.log('[smoke] apply zip:', JSON.stringify(launchSilentInstaller(process.env.SOUNDHUB_SMOKE_APPLY_ZIP, true)))
    isQuitting = true
    app.quit()
    return
  }
  if (SMOKE) runSmokeTest(mainWindow)
}

function openMiniWindow(): BrowserWindow {
  if (miniWindow && !miniWindow.isDestroyed()) {
    miniWindow.show()
    miniWindow.focus()
    return miniWindow
  }
  const wa = screen.getPrimaryDisplay().workArea
  const mw = 356
  const mh = 132
  miniWindow = new BrowserWindow({
    width: mw,
    height: mh,
    x: wa.x + wa.width - mw - 20,
    y: wa.y + wa.height - mh - 20,
    alwaysOnTop: true,
    frame: false,
    transparent: true,
    resizable: false,
    maximizable: false,
    minimizable: false,
    skipTaskbar: false,
    backgroundColor: '#00000000',
    title: 'SoundHub Mini',
    icon: createTrayIcon(),
    webPreferences: {
      preload: path.join(__dirname, '../preload/index.js'),
      sandbox: false,
      contextIsolation: true,
      nodeIntegration: false
    }
  })
  miniWindow.setAlwaysOnTop(true, 'floating')
  lockNavigation(miniWindow)
  miniWindow.webContents.once('did-finish-load', () => {
    if (latestMiniState && miniWindow && !miniWindow.isDestroyed()) {
      miniWindow.webContents.send('mini:state', latestMiniState)
    }
  })
  miniWindow.on('closed', () => {
    miniWindow = null
  })
  if (!app.isPackaged && process.env.ELECTRON_RENDERER_URL) {
    const sep = process.env.ELECTRON_RENDERER_URL.includes('?') ? '&' : '?'
    void miniWindow.loadURL(`${process.env.ELECTRON_RENDERER_URL}${sep}mini=1`)
  } else {
    void miniWindow.loadFile(path.join(__dirname, '../renderer/index.html'), { query: { mini: '1' } })
  }
  return miniWindow
}

function registerIpc(): void {
  ipcMain.handle('library:get', () => library.snapshot())
  ipcMain.handle('library:add-folder', async () => {
    const opts: Electron.OpenDialogOptions = {
      title: 'Add music folder',
      properties: ['openDirectory', 'multiSelections']
    }
    const res = mainWindow ? await dialog.showOpenDialog(mainWindow, opts) : await dialog.showOpenDialog(opts)
    if (res.canceled || res.filePaths.length === 0) return library.snapshot()
    return library.addFolders(res.filePaths, sendProgress)
  })
  ipcMain.handle('library:remove-folder', (_e, p: string) => library.removeFolder(p))
  ipcMain.handle('library:rescan', () => library.scan(sendProgress))

  ipcMain.handle('ytdlp:status', () => ytdlp.getStatus())
  ipcMain.handle('ytdlp:download', () =>
    ytdlp.download((p) => {
      mainWindow?.webContents.send('ytdlp:download-progress', p)
    })
  )

  ipcMain.handle('youtube:get-auth', () => ytdlp.getYouTubeAuth())
  ipcMain.handle('youtube:set-auth', (_e, patch: Partial<YouTubeAuthConfig>) => ytdlp.setYouTubeAuth(patch))
  ipcMain.handle('youtube:open-signin', () => openYouTubeSignInWindow())
  ipcMain.handle('youtube:sign-out', async () => {
    try {
      await session.fromPartition('persist:youtube').clearStorageData()
    } catch {
      /* ignore */
    }
    try {
      fs.rmSync(ytdlp.getSessionCookiesPath(), { force: true })
    } catch {
      /* ignore */
    }
    return ytdlp.setYouTubeAuth({ mode: 'none' })
  })
  ipcMain.handle('youtube:pick-cookies', async () => {
    const opts: Electron.OpenDialogOptions = {
      title: 'Select cookies.txt (Netscape format)',
      properties: ['openFile'],
      filters: [{ name: 'Cookies file', extensions: ['txt'] }]
    }
    const res = mainWindow ? await dialog.showOpenDialog(mainWindow, opts) : await dialog.showOpenDialog(opts)
    if (res.canceled || res.filePaths.length === 0) return null
    return res.filePaths[0]
  })
  ipcMain.handle('youtube:test-stream', () => ytdlp.testYouTubeStream())
  ipcMain.handle('youtube:get-match-pref', () => ytdlp.getMatchPref())
  ipcMain.handle('youtube:set-match-pref', (_e, pref: MatchPreference) => ytdlp.setMatchPref(pref))
  ipcMain.handle('youtube:my-playlists', async () => listYouTubeMusicPlaylists(await getActiveYtCookiesPath()))
  ipcMain.handle('youtube:import-playlist', async (_e, idOrUrl: string) =>
    importYouTubeMusicPlaylist(idOrUrl, await getActiveYtCookiesPath())
  )
  ipcMain.handle('youtube:import-liked', async () => importYouTubeMusicLiked(await getActiveYtCookiesPath()))

  ipcMain.handle('soundcloud:get-auth', async (): Promise<SoundCloudAuthStatus> => {
    const token = await getSoundCloudToken()
    if (!token) return { signedIn: false }
    try {
      const user = await soundcloud.getMe(token)
      return { signedIn: true, user }
    } catch {
      return { signedIn: false }
    }
  })
  ipcMain.handle('soundcloud:open-signin', () => openSoundCloudSignInWindow())
  ipcMain.handle('soundcloud:sign-out', async (): Promise<SoundCloudAuthStatus> => {
    try {
      await session.fromPartition('persist:soundcloud').clearStorageData()
    } catch {
      /* ignore */
    }
    return { signedIn: false }
  })
  ipcMain.handle('soundcloud:resolve-profile', async (_e, input: string) => {
    const token = (await getSoundCloudToken()) ?? undefined
    const user = await soundcloud.resolveUser(input, token)
    const playlists = await soundcloud.listUserPlaylists(user.id, token)
    return { user, playlists }
  })
  ipcMain.handle('soundcloud:my-playlists', async () => {
    const token = await getSoundCloudToken()
    if (!token) throw new Error('Sign in to SoundCloud first')
    const me = await soundcloud.getMe(token)
    return soundcloud.listUserPlaylists(me.id, token)
  })
  ipcMain.handle('soundcloud:import-liked', async (_e, userId?: number) => {
    const token = (await getSoundCloudToken()) ?? undefined
    let uid = userId
    if (!uid) {
      if (!token) throw new Error('Sign in to SoundCloud or enter a profile URL first')
      uid = (await soundcloud.getMe(token)).id
    }
    return soundcloud.getUserLikedTracks(uid, token)
  })
  ipcMain.handle('soundcloud:import-playlist', async (_e, idOrUrl: string) => {
    const token = (await getSoundCloudToken()) ?? undefined
    return soundcloud.importPlaylist(idOrUrl, token)
  })

  ipcMain.handle('spotify:import-url', (_e, url: string) => spotify.importUrl(url))
  ipcMain.handle('spotify:get-config', () => spotify.getConfig())
  ipcMain.handle('spotify:set-config', (_e, cfg: { clientId: string; clientSecret: string }) => spotify.setConfig(cfg))
  ipcMain.handle('spotify:clear-config', () => spotify.clearConfig())
  ipcMain.handle('spotify:oauth-status', () => spotify.getOAuthStatus())
  ipcMain.handle('spotify:oauth-start', () => spotify.startOAuth(mainWindow ?? undefined))
  ipcMain.handle('spotify:oauth-signout', () => spotify.signOutOAuth())
  ipcMain.handle('spotify:my-playlists', () => spotify.listMyPlaylists())
  ipcMain.handle('spotify:import-my-playlist', (_e, playlistId: string) => spotify.importMyPlaylist(playlistId))
  ipcMain.handle('spotify:import-my-liked', () => spotify.importMyLiked())

  ipcMain.handle(
    'spotify:find-matches',
    async (
      _e,
      req: { title: string; artist: string; duration?: number; source?: 'all' | 'youtube' | 'soundcloud' }
    ): Promise<MatchCandidate[]> => {
      const only = ytdlp.getMatchPref()
      const src = only === 'auto' ? (req.source ?? 'all') : only
      if (src === 'youtube') {
        const fastYt = await findYouTubeMusicMatches(req.title, req.artist, req.duration, 8).catch(() => [])
        if (fastYt.length > 0) return fastYt
        return ytdlp.findYouTubeMatches(req.title, req.artist, req.duration, 8)
      }
      if (src === 'soundcloud') {
        try {
          const fast = await soundcloud.findMatches(req.title, req.artist, req.duration, 8)
          if (fast.length > 0) return fast
        } catch {
          /* fallback */
        }
        return ytdlp.findSoundCloudMatches(req.title, req.artist, req.duration, 8)
      }

      const wantYt = ytdlp.isYouTubeAuthActive() || ytdlp.getMatchPref() === 'youtube'
      const [scRes, ytRes] = await Promise.all([
        soundcloud.findMatches(req.title, req.artist, req.duration, 6).catch(() => ytdlp.findSoundCloudMatches(req.title, req.artist, req.duration, 6).catch(() => [])),
        wantYt
          ? findYouTubeMusicMatches(req.title, req.artist, req.duration, 6).catch(() => ytdlp.findYouTubeMatches(req.title, req.artist, req.duration, 6).catch(() => []))
          : Promise.resolve([])
      ])
      return [...ytRes, ...scRes].sort((a, b) => b.score - a.score).slice(0, 12)
    }
  )

  ipcMain.handle('catalog:artist', (_e, req: { id?: string; name: string }) => catalog.getArtistProfile(req))
  ipcMain.handle('catalog:artist-top', (_e, name: string) => getYouTubeMusicArtistTop(String(name ?? '')))
  ipcMain.handle('catalog:album', (_e, albumId: string) => catalog.getAlbum(albumId))
  ipcMain.handle('discover:friday-drops', (_e, req?: number | { seedArtists?: string[]; limit?: number }) => {
    if (typeof req === 'number') return buildFridayDrops([], req)
    return buildFridayDrops(req?.seedArtists ?? [], req?.limit ?? 20)
  })
  ipcMain.handle('discover:mix', async (_e, req: DiscoverMixRequest): Promise<Track[]> => {
    const limit = Math.min(Math.max(req.limit ?? 20, 6), 30)
    const norm = (s: string): string => s.toLowerCase().replace(/[^a-z0-9а-яё]+/gi, '')
    const seenIds = new Set<string>()
    const seenKeys = new Set<string>()
    const out: Track[] = []

    const pushAll = (list: Track[]): void => {
      for (const tr of list) {
        if (!tr?.id || !tr.title || seenIds.has(tr.id)) continue
        const k = `${norm(tr.artist)}|${norm(tr.title)}`
        if (seenKeys.has(k)) continue
        seenIds.add(tr.id)
        seenKeys.add(k)
        out.push(tr)
      }
    }

    if (req.kind === 'friday') {
      return buildFridayDrops(req.seedArtists, limit, Boolean(req.force), req.lang)
    }

    if (req.kind === 'radio') {
      const id = req.seedTrackIds?.[0] ?? ''
      if (!/^[\w-]{11}$/.test(id) || !/^RDA[A-Z]{1,2}[\w-]{10,20}$/.test(req.list ?? '')) return []
      return getYouTubeMusicRadio(id, 25, req.list)
    }
    if (req.kind === 'mood') {
      const mix = await buildMoodMix(req.mood ?? '', req.seedTrackIds ?? [], req.seedArtists, {
        playlist: (id) => importYouTubeMusicPlaylist(id, undefined, 100).then((p) => p.tracks),
        radio: (id, list) => getYouTubeMusicRadio(id, 30, list),
        top: (a) => getYouTubeMusicArtistTop(a).then((r) => r.tracks[0])
      })
      if (!mix.length) throw new Error('No songs for this mood')
      return mix
    }

    if (req.kind === 'this-is') {
      const artist = req.seedArtists[0]?.trim()
      if (!artist) return []
      const [ytRes, scRes] = await Promise.allSettled([
        searchYouTubeMusic(artist, 16),
        soundcloud.searchTracks(artist, 12)
      ])
      if (ytRes.status === 'fulfilled') pushAll(ytRes.value)
      if (scRes.status === 'fulfilled') pushAll(scRes.value)
      return out.slice(0, limit)
    }

    // daily / discover mixes: blend radio seeds + artist searches
    const tasks: Promise<Track[]>[] = []
    for (const seedId of (req.seedTrackIds ?? []).slice(0, 2)) {
      if (seedId.startsWith('yt:')) {
        tasks.push(getYouTubeMusicRadio(seedId.slice(3), 15).catch(() => []))
      } else if (seedId.startsWith('sc:')) {
        tasks.push(soundcloud.getRelatedTracks(seedId, 15).catch(() => []))
      }
    }
    for (const artist of req.seedArtists.slice(0, 3)) {
      if (!artist.trim()) continue
      tasks.push(searchYouTubeMusic(artist.trim(), 10).catch(() => []))
      tasks.push(soundcloud.searchTracks(artist.trim(), 8).catch(() => []))
    }
    const results = await Promise.all(tasks)
    const buckets = results.filter((b) => b.length > 0)
    const maxLen = Math.max(0, ...buckets.map((b) => b.length))
    for (let i = 0; i < maxLen && out.length < limit * 2; i++) {
      for (const b of buckets) {
        if (b[i]) pushAll([b[i]])
      }
    }

    if (req.kind === 'discover') {
      const seedSet = new Set(req.seedTrackIds ?? [])
      const fresh = out.filter((t) => !seedSet.has(t.id))
      for (let i = fresh.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1))
        ;[fresh[i], fresh[j]] = [fresh[j], fresh[i]]
      }
      return fresh.slice(0, limit)
    }

    for (let i = out.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1))
      ;[out[i], out[j]] = [out[j], out[i]]
    }
    return out.slice(0, limit)
  })
  ipcMain.handle('catalog:song-list', (_e, text: string) => loadSongList(String(text ?? '').slice(0, 400_000), 1000))
  ipcMain.handle('catalog:mood', (_e, id: string, lang: string) => loadMood(String(id), lang === 'ru' ? 'ru' : 'en'))
  ipcMain.handle('catalog:radio', async (_e, req: RadioRequest): Promise<Track[]> => {
    const limit = Math.min(Math.max(req.limit ?? 12, 3), 25)
    const excludedIds = new Set<string>(req.excludeIds ?? [])
    excludedIds.add(req.track.id)
    const normKey = (artist: string, title: string): string =>
      `${artist.toLowerCase().replace(/[^a-z0-9а-яё]+/gi, '')}|${title.toLowerCase().replace(/[^a-z0-9а-яё]+/gi, '')}`
    const excludedKeys = new Set<string>(req.excludeKeys ?? [])
    excludedKeys.add(normKey(req.track.artist, req.track.title))

    const seenIds = new Set<string>()
    const seenKeys = new Set<string>()
    const collect = (list: Track[]): Track[] => {
      const out: Track[] = []
      for (const tr of list) {
        if (!tr?.id || !tr.title) continue
        if (excludedIds.has(tr.id) || seenIds.has(tr.id)) continue
        const k = normKey(tr.artist, tr.title)
        if (excludedKeys.has(k) || seenKeys.has(k)) continue
        seenIds.add(tr.id)
        seenKeys.add(k)
        out.push(tr)
      }
      return out
    }

    const pool: Track[] = []
    if (req.track.source === 'soundcloud') {
      const related = await soundcloud.getRelatedTracks(req.track.id, 25).catch(() => [])
      pool.push(...collect(related))
      if (pool.length < 6) {
        const scMore = await soundcloud.searchTracks(req.track.artist, 15).catch(() => [])
        pool.push(...collect(scMore))
      }
    } else if (req.track.source === 'youtube') {
      const videoId = req.track.id.startsWith('yt:')
        ? req.track.id.slice(3)
        : /[?&]v=([a-zA-Z0-9_-]{11})/.exec(req.track.sourceUrl ?? '')?.[1] ?? ''
      if (videoId) {
        const ytRadio = await getYouTubeMusicRadio(videoId, 25).catch(() => [])
        pool.push(...collect(ytRadio))
      }
      if (pool.length < 6) {
        const ytMore = await searchYouTubeMusic(req.track.artist, 15).catch(() => [])
        pool.push(...collect(ytMore))
      }
    } else {
      const [ytRes, scRes] = await Promise.all([
        searchYouTubeMusic(req.track.artist, 15).catch(() => []),
        soundcloud.searchTracks(req.track.artist, 15).catch(() => [])
      ])
      pool.push(...collect(ytRes))
      pool.push(...collect(scRes))
      if (pool.length < 5) {
        const dz = await catalog
          .getArtistRadio({ artistId: req.track.artistId, artistName: req.track.artist, limit: 15 })
          .catch(() => [])
        pool.push(...collect(dz))
      }
    }

    // Light shuffle for variety while preserving relevant artists
    for (let i = pool.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1))
      ;[pool[i], pool[j]] = [pool[j], pool[i]]
    }
    return pool.slice(0, limit)
  })
  ipcMain.handle('lyrics:get', (_e, req: { artist: string; title: string; album?: string; duration?: number }) => {
    const local = offline.getLocalLyrics(req)
    if (local) return local
    if (offline.isOfflineMode()) return { synced: false, lines: [], plain: null, source: 'none' as const }
    return lyrics.get(req)
  })

  ipcMain.handle('offline:get-snapshot', () => offline.getSnapshot())
  ipcMain.handle('offline:download-tracks', (_e, tracks: Track[]) => offline.downloadTracks(Array.isArray(tracks) ? tracks : []))
  ipcMain.handle('offline:remove-track', (_e, id: string) => offline.removeTrack(String(id)))
  ipcMain.handle('offline:remove-tracks', (_e, ids: string[]) => offline.removeTracks(Array.isArray(ids) ? ids.map(String) : []))
  ipcMain.handle('offline:retry-failed', () => offline.retryFailed())
  ipcMain.handle('offline:cancel-all', () => offline.cancelAll())
  ipcMain.handle('offline:clear-all', () => offline.clearAll())
  ipcMain.handle('offline:set-settings', (_e, patch: Partial<OfflineSettings>) => offline.setSettings(patch ?? {}))

  ipcMain.handle('app:get-settings', () => appSettings)
  ipcMain.handle('app:set-settings', (_e, patch: Partial<AppBehaviorSettings>) => {
    let customSound = appSettings.customNotificationSound ?? null
    let customSoundName = appSettings.customNotificationSoundName ?? null
    if (patch.customNotificationSound === null) {
      customSound = null
      customSoundName = null
    } else if (typeof patch.customNotificationSound === 'string') {
      if (
        patch.customNotificationSound.startsWith('data:audio/') &&
        Buffer.byteLength(patch.customNotificationSound, 'utf8') <= 1_500_000
      ) {
        customSound = patch.customNotificationSound
        if (typeof patch.customNotificationSoundName === 'string') {
          customSoundName = patch.customNotificationSoundName.slice(0, 80)
        }
      }
    }
    appSettings = {
      closeToTray: typeof patch.closeToTray === 'boolean' ? patch.closeToTray : appSettings.closeToTray,
      globalHotkeys: typeof patch.globalHotkeys === 'boolean' ? patch.globalHotkeys : appSettings.globalHotkeys,
      autoCheckUpdates:
        typeof patch.autoCheckUpdates === 'boolean' ? patch.autoCheckUpdates : appSettings.autoCheckUpdates,
      autoInstallUpdates:
        typeof patch.autoInstallUpdates === 'boolean' ? patch.autoInstallUpdates : appSettings.autoInstallUpdates,
      updateUrl:
        typeof patch.updateUrl === 'string' && /^(https:\/\/.*)?$/i.test(patch.updateUrl.trim())
          ? patch.updateUrl.trim()
          : appSettings.updateUrl,
      desktopNotifications:
        typeof patch.desktopNotifications === 'boolean'
          ? patch.desktopNotifications
          : appSettings.desktopNotifications,
      notificationSound:
        typeof patch.notificationSound === 'boolean' ? patch.notificationSound : appSettings.notificationSound,
      customNotificationSound: customSound,
      customNotificationSoundName: customSoundName,
      discordRpc: typeof patch.discordRpc === 'boolean' ? patch.discordRpc : appSettings.discordRpc,
      discordClientId:
        typeof patch.discordClientId === 'string'
          ? patch.discordClientId.replace(/\D/g, '').slice(0, 22) || DEFAULT_DISCORD_CLIENT_ID
          : appSettings.discordClientId || DEFAULT_DISCORD_CLIENT_ID
    }
    writeJson(dataPath('app-settings.json'), appSettings)
    syncGlobalHotkeys()
    discordRpc?.configure(Boolean(appSettings.discordRpc), appSettings.discordClientId ?? '')
    return appSettings
  })
  ipcMain.handle('app:notify', (_e, payload: DesktopNotificationPayload) => {
    if (SMOKE || !appSettings.desktopNotifications) return
    if (!Notification.isSupported()) return
    try {
      const notif = new Notification({
        title: String(payload.title || 'SoundHub').slice(0, 100),
        body: String(payload.body || '').slice(0, 220),
        silent: true,
        icon: createTrayIcon()
      })
      notif.on('click', () => {
        showMainWindow()
        if (payload.navigate) {
          mainWindow?.webContents.send('app:navigate', payload.navigate)
        }
      })
      notif.show()
    } catch {
      /* ignore OS notification errors */
    }
  })

  ipcMain.handle('updater:version', () => app.getVersion())
  ipcMain.handle('updater:check', async (_e, customUrl?: string) => {
    const res = await checkForUpdates(app.getVersion(), customUrl ?? appSettings.updateUrl)
    if (res.manifest && typeof res.manifest.socialEnabled === 'boolean') {
      social.applyRemoteFlags(res.manifest.socialEnabled, res.manifest.socialDisabledReason)
    }
    return res
  })
  ipcMain.handle('updater:state', () => autoUpdateState)
  ipcMain.handle('updater:install-now', async () => {
    if (IS_MAC && autoUpdateState.manifest && !autoUpdateState.filePath) {
      await shell.openExternal(autoUpdateState.manifest.pageUrl ?? autoUpdateState.manifest.downloadUrl)
      return { ok: true }
    }
    if (autoUpdateState.phase !== 'ready' || !autoUpdateState.filePath) {
      return { ok: false, error: 'No update ready to install' }
    }
    silentInstallLaunched = true
    setAutoUpdateState({ ...autoUpdateState, phase: 'installing' })
    const res = launchSilentInstaller(autoUpdateState.filePath, true)
    if (res.ok) {
      setTimeout(() => {
        isQuitting = true
        app.quit()
      }, 300)
    }
    return res
  })
  ipcMain.handle('updater:download-install', async (_e, manifest: UpdateManifest) => {
    if (IS_MAC && !macCanSelfUpdate(manifest)) {
      const page = manifest.pageUrl ?? manifest.downloadUrl
      if (!/^https:\/\//i.test(page)) return { ok: false, error: 'Invalid download URL' }
      await shell.openExternal(page)
      return { ok: true, opened: true }
    }
    const res = await downloadAndInstallUpdate(manifest, (p) => {
      mainWindow?.webContents.send('updater:progress', p)
    })
    if (res.ok) {
      silentInstallLaunched = true
      setTimeout(() => {
        isQuitting = true
        app.quit()
      }, 300)
    }
    return res
  })

  ipcMain.handle('search:online', async (_e, req: OnlineSearchRequest): Promise<OnlineSearchResponse> => {
    const q = req.query.trim()
    if (!q) return { tracks: [], errors: {} }

    if (spotify.parseUrl(q)) {
      try {
        const imported = await spotify.importUrl(q)
        return { tracks: imported.tracks, errors: {}, spotifyImport: imported }
      } catch (e) {
        return { tracks: [], errors: { spotify: (e as Error).message } }
      }
    }

    if (isYouTubeUrl(q)) {
      try {
        return { tracks: await ytdlp.searchYouTube(q, 1), errors: {} }
      } catch (e) {
        return { tracks: [], errors: { youtube: (e as Error).message } }
      }
    }

    const limit = Math.min(Math.max(req.limit ?? 20, 1), 30)
    const errors: Partial<Record<'soundcloud' | 'spotify' | 'youtube', string>> = {}
    const perSource = new Map<'soundcloud' | 'spotify' | 'youtube', Track[]>()
    let artists: ArtistSummary[] | undefined
    let albums: AlbumSummary[] | undefined

    const tasks: Promise<void>[] = req.sources.map(async (source) => {
      try {
        if (source === 'soundcloud') {
          try {
            perSource.set('soundcloud', await soundcloud.searchTracks(q, limit))
          } catch {
            perSource.set('soundcloud', await ytdlp.searchSoundCloud(q, limit))
          }
        } else if (source === 'youtube') {
          try {
            const fastYt = await searchYouTubeMusic(q, limit)
            if (fastYt.length > 0) perSource.set('youtube', fastYt)
            else perSource.set('youtube', await ytdlp.searchYouTube(q, limit))
          } catch {
            perSource.set('youtube', await ytdlp.searchYouTube(q, limit))
          }
        } else if (source === 'spotify') {
          if (spotify.getConfig().configured) {
            try {
              perSource.set('spotify', await spotify.searchCatalog(q, limit))
            } catch {
              perSource.set('spotify', await catalog.searchTracks(q, limit))
            }
          } else {
            perSource.set('spotify', await catalog.searchTracks(q, limit))
          }
        }
      } catch (e) {
        errors[source] = (e as Error).message
      }
    })

    tasks.push(
      catalog
        .searchArtists(q, 8)
        .then((res) => {
          artists = res
        })
        .catch(() => {
          artists = []
        })
    )
    tasks.push(
      catalog
        .searchAlbums(q, 10)
        .then((res) => {
          albums = res
        })
        .catch(() => {
          albums = []
        })
    )

    await Promise.all(tasks)

    const tracks: Track[] = []
    if (req.sources.length > 1) {
      const lists = req.sources.map((s) => perSource.get(s) ?? [])
      const maxLen = Math.max(0, ...lists.map((l) => l.length))
      for (let i = 0; i < maxLen; i++) {
        for (const l of lists) {
          if (l[i]) tracks.push(l[i])
        }
      }
    } else {
      tracks.push(...(perSource.get(req.sources[0]) ?? []))
    }
    return { tracks, artists, albums, errors }
  })

  const resolveAlternateSource = async (
    target: 'youtube' | 'soundcloud',
    title: string,
    artist: string,
    duration?: number,
    minScore = 0
  ): Promise<ResolvedStream> => {
    if (target === 'youtube') {
      let ytCands = await findYouTubeMusicMatches(title, artist, duration, 5).catch(() => [])
      if (!ytCands.length) {
        ytCands = await ytdlp.findYouTubeMatches(title, artist, duration, 5).catch(() => [])
      }
      let lastErr: Error | null = null
      for (const best of ytCands.slice(0, 2)) {
        try {
          const stream = await ytdlp.resolveYouTubeStream(best.sourceUrl)
          return {
            ...stream,
            matchedTrack: {
              source: 'youtube' as const,
              sourceUrl: best.sourceUrl,
              title: best.title,
              artist: best.artist,
              duration: best.duration,
              cover: best.cover
            }
          }
        } catch (err) {
          lastErr = err as Error
        }
      }
      throw lastErr ?? new Error('No working YouTube Music stream found')
    }

    let scCands = await soundcloud.findMatches(title, artist, duration, 6).catch(() => [])
    if (!scCands.length) {
      scCands = await ytdlp.findSoundCloudMatches(title, artist, duration, 6).catch(() => [])
    }
    let lastErr: Error | null = null
    for (const best of scCands.filter((m) => m.score >= minScore).slice(0, 3)) {
      try {
        const stream = await resolveSoundCloudFast(best.sourceUrl)
        return {
          ...stream,
          matchedTrack: {
            source: 'soundcloud' as const,
            sourceUrl: best.sourceUrl,
            title: best.title,
            artist: best.artist,
            duration: best.duration,
            cover: best.cover
          }
        }
      } catch (err) {
        lastErr = err as Error
      }
    }
    throw lastErr ?? new Error('No working SoundCloud stream found')
  }

  /** The user wants one service only. A song it does not have is skipped, a wrong song is worse than none. */
  const resolveOnly = async (only: 'youtube' | 'soundcloud', req: StreamResolveRequest): Promise<ResolvedStream> => {
    const matchSource = req.matchSource ?? (req.matchUrl && isYouTubeUrl(req.matchUrl) ? 'youtube' : 'soundcloud')
    for (const url of [matchSource === only && req.matchUrl, req.source === only && req.sourceUrl]) {
      if (!url) continue
      try {
        return await resolveCandidateStream(only, url)
      } catch (err) {
        if (!req.title) throw err
        console.warn(`${only} link failed, looking for another copy:`, (err as Error).message)
      }
    }
    return resolveAlternateSource(only, req.title ?? '', req.artist ?? '', req.duration, 60)
  }

  ipcMain.handle('stream:resolve', async (_e, req: StreamResolveRequest) => {
    const local = offline.getLocalStream(req.id)
    if (local && !req.fresh && !req.tryAlternate) return local
    if (offline.isOfflineMode()) {
      if (local) return local
      throw new Error('Офлайн-режим: трек не скачан на устройство')
    }
    if (req.id.startsWith('sp:txt:') && !req.duration && !req.matchUrl && req.title) {
      const info = await lookupSong(req.artist ?? '', req.title)
      // YouTube Music has the originals; SoundCloud search by name alone often finds re-uploads
      const stream =
        ytdlp.getMatchPref() !== 'auto'
          ? await resolveRequest({ ...req, duration: info.duration })
          : await resolveAlternateSource('youtube', req.title, req.artist ?? '', info.duration).catch(() =>
              resolveRequest({ ...req, duration: info.duration })
            )
      return { ...stream, duration: stream.duration ?? info.duration, cover: info.cover ?? stream.cover }
    }
    return resolveRequest(req)
  })
  const resolveRequest = async (req: StreamResolveRequest): Promise<ResolvedStream> => {
    if (req.fresh) {
      for (const u of [req.sourceUrl, req.matchUrl]) {
        if (!u) continue
        soundcloud.dropStream(u)
        ytdlp.dropStream(u)
      }
    }
    const only = ytdlp.getMatchPref()
    if (only !== 'auto') return resolveOnly(only, req)
    if (req.source === 'youtube' || req.source === 'soundcloud') {
      const activeSrc: 'youtube' | 'soundcloud' = req.matchSource ?? req.source
      const altSrc: 'youtube' | 'soundcloud' = activeSrc === 'youtube' ? 'soundcloud' : 'youtube'

      if (req.tryAlternate && req.title) {
        return resolveAlternateSource(altSrc, req.title, req.artist ?? '', req.duration)
      }

      if (req.matchUrl && req.matchSource) {
        try {
          return await resolveCandidateStream(req.matchSource, req.matchUrl)
        } catch (err) {
          if (req.title) {
            console.warn('Saved alternate match failed, trying fallback:', (err as Error).message)
            return resolveAlternateSource(altSrc, req.title, req.artist ?? '', req.duration)
          }
          throw err
        }
      }

      if (!req.sourceUrl) {
        if (req.title) return resolveAlternateSource(altSrc, req.title, req.artist ?? '', req.duration)
        throw new Error(`Missing ${req.source} URL`)
      }

      try {
        return req.source === 'youtube'
          ? await ytdlp.resolveYouTubeStream(req.sourceUrl)
          : await resolveSoundCloudFast(req.sourceUrl)
      } catch (primaryErr) {
        if (req.title) {
          console.warn(`${req.source} stream failed, falling back to ${altSrc}:`, (primaryErr as Error).message)
          try {
            return await resolveAlternateSource(altSrc, req.title, req.artist ?? '', req.duration)
          } catch {
            throw primaryErr
          }
        }
        throw primaryErr
      }
    }
    if (req.source === 'spotify') {
      const coverPromise =
        req.id.startsWith('sp:') && !req.id.startsWith('sp:dz:') && !req.id.startsWith('sp:it:') && !req.id.startsWith('sp:txt:')
          ? spotify.fetchTrackCover(req.id.slice(3))
          : Promise.resolve(undefined)

      if (req.matchUrl) {
        const inferredSrc: 'youtube' | 'soundcloud' =
          req.matchSource ?? (isYouTubeUrl(req.matchUrl) ? 'youtube' : 'soundcloud')
        try {
          const [stream, spCover] = await Promise.all([resolveCandidateStream(inferredSrc, req.matchUrl), coverPromise])
          return { ...stream, cover: spCover ?? stream.cover }
        } catch (err) {
          console.warn('Saved matchUrl failed, re-matching:', (err as Error).message)
        }
      }

      const ytActive = ytdlp.isYouTubeAuthActive()
      let lastErr: Error | null = null

      const trySoundCloud = async (cands: MatchCandidate[]): Promise<ResolvedStream | null> => {
        for (const best of cands.slice(0, 3)) {
          try {
            const [stream, spCover] = await Promise.all([resolveSoundCloudFast(best.sourceUrl), coverPromise])
            return {
              ...stream,
              cover: spCover ?? stream.cover,
              matchedTrack: {
                source: 'soundcloud' as const,
                sourceUrl: best.sourceUrl,
                title: best.title,
                artist: best.artist,
                duration: best.duration,
                cover: best.cover
              }
            }
          } catch (err) {
            lastErr = err as Error
          }
        }
        return null
      }

      const tryYouTube = async (): Promise<ResolvedStream | null> => {
        let ytCands = await findYouTubeMusicMatches(req.title ?? '', req.artist ?? '', req.duration, 5).catch(() => [])
        if (!ytCands.length) {
          ytCands = await ytdlp.findYouTubeMatches(req.title ?? '', req.artist ?? '', req.duration, 5).catch(() => [])
        }
        for (const best of ytCands.slice(0, 2)) {
          try {
            const [stream, spCover] = await Promise.all([ytdlp.resolveYouTubeStream(best.sourceUrl), coverPromise])
            return {
              ...stream,
              cover: spCover ?? stream.cover,
              matchedTrack: {
                source: 'youtube' as const,
                sourceUrl: best.sourceUrl,
                title: best.title,
                artist: best.artist,
                duration: best.duration,
                cover: best.cover
              }
            }
          } catch (err) {
            lastErr = err as Error
          }
        }
        return null
      }

      // Fast SoundCloud match (~180ms)
      let scCands = await soundcloud.findMatches(req.title ?? '', req.artist ?? '', req.duration, 6).catch(() => [])
      if (!scCands.length) {
        scCands = await ytdlp.findSoundCloudMatches(req.title ?? '', req.artist ?? '', req.duration, 6).catch(() => [])
      }

      // If SoundCloud has a clean studio original, start IMMEDIATELY (~300ms total)!
      // Only fall back to slower yt-dlp YouTube resolution when SoundCloud doesn't have an exact match.
      const topSc = scCands[0]
      const scExact =
        topSc &&
        topSc.score >= 85 &&
        (!req.duration || req.duration <= 0 || Math.abs(topSc.duration - req.duration) <= 6)

      if (scExact || !ytActive) {
        const scHit = await trySoundCloud(scCands)
        if (scHit) return scHit
      }

      if (ytActive) {
        const ytHit = await tryYouTube()
        if (ytHit) return ytHit
      }

      const finalSc = await trySoundCloud(scCands)
      if (finalSc) return finalSc

      throw lastErr ?? new Error('No matching audio found for this track')
    }
    throw new Error(`Unsupported stream source: ${String(req.source)}`)
  }

  // ─── Social & E2EE Chat IPC ──────────────────────────────────────────────────
  ipcMain.handle('social:status', () => social.getStatus())
  ipcMain.handle('social:set-config', (_e, cfg: { url: string; anonKey: string }) => social.setServerConfig(cfg))
  ipcMain.handle(
    'social:sign-up',
    (_e, req: { email: string; password: string; username: string; displayName: string }) => social.signUp(req)
  )
  ipcMain.handle('social:sign-in', (_e, req: { email: string; password: string }) => social.signIn(req))
  ipcMain.handle('social:reset-request', (_e, email: string) => social.requestPasswordReset(String(email)))
  ipcMain.handle('social:reset-confirm', (_e, req: { email: string; code: string; password: string }) =>
    social.confirmPasswordReset({ email: String(req?.email), code: String(req?.code), password: String(req?.password) })
  )
  ipcMain.handle('social:unlock-recovery', (_e, code: string) => social.unlockWithRecoveryCode(code))
  ipcMain.handle('social:change-password', (_e, current: string, next: string) => social.changePassword(String(current), String(next)))
  ipcMain.handle('social:email-change-request', (_e, password: string, email: string) => social.requestEmailChange(String(password), String(email)))
  ipcMain.handle('social:email-change-confirm', (_e, email: string, code: string) => social.confirmEmailChange(String(email), String(code)))
  ipcMain.handle('social:new-recovery-code', (_e, password: string) => social.newRecoveryCode(String(password)))
  ipcMain.handle('social:sign-out', () => social.signOut())
  ipcMain.handle(
    'social:update-profile',
    (
      _e,
      patch: {
        displayName?: string
        bio?: string
        avatarData?: string | null
        bannerPreset?: string
        bannerData?: string | null
        profileAccent?: string | null
        statusText?: string
        favoriteArtists?: { name: string; cover?: string; id?: string }[]
        shareActivity?: boolean
        hideWall?: boolean
      }
    ) => social.updateProfile(patch)
  )
  ipcMain.handle('social:get-profile', (_e, userId: string) => social.getUserProfile(userId))
  ipcMain.handle('social:add-comment', (_e, profileId: string, body: string) =>
    social.addProfileComment(profileId, body)
  )
  ipcMain.handle('social:delete-comment', (_e, commentId: string) => social.deleteProfileComment(commentId))
  ipcMain.handle('social:search-users', (_e, query: string) => social.searchUsers(query))
  ipcMain.handle('social:friends', () => social.getFriends())
  ipcMain.handle('social:friend-request', (_e, userId: string) => social.sendFriendRequest(userId))
  ipcMain.handle('social:friend-accept', (_e, friendshipId: string) => social.acceptFriendRequest(friendshipId))
  ipcMain.handle('social:friend-remove', (_e, friendshipId: string) => social.removeFriendship(friendshipId))
  ipcMain.handle('social:block', (_e, userId: string) => social.blockUser(userId))
  ipcMain.handle('social:unblock', (_e, userId: string) => social.unblockUser(userId))
  ipcMain.handle('social:activity', (_e, act: { isPlaying: boolean; track?: SharedTrackPayload | null }) =>
    social.updateActivity(act)
  )
  ipcMain.handle(
    'social:publish-playback',
    (_e, state: { isPlaying: boolean; positionSec: number; tracks: SharedTrackPayload[] }) =>
      social.publishPlayback(state)
  )
  ipcMain.handle('social:devices', () => social.listDevices())
  ipcMain.handle('social:sync-months', (_e, rows: MonthRow[], reset: boolean) => social.syncMonths(rows, reset))
  ipcMain.handle('social:pause-device', (_e, deviceId: string) => social.pauseDevice(deviceId))
  ipcMain.handle('social:command-device', (_e, deviceId: string, command: DeviceCommand, positionSec: number) =>
    social.commandDevice(deviceId, command, positionSec)
  )
  ipcMain.handle('social:messages', (_e, peerUserId: string, limit?: number) => social.getMessages(peerUserId, limit))
  ipcMain.handle(
    'social:send-message',
    (_e, peerUserId: string, payload: { text?: string; track?: SharedTrackPayload }) =>
      social.sendMessage(peerUserId, payload)
  )
  ipcMain.handle('social:delete-message', (_e, messageId: string) => social.deleteMessage(messageId))
  ipcMain.handle('social:set-reaction', (_e, messageId: string, emoji: string) => social.setReaction(String(messageId), String(emoji)))
  ipcMain.handle('social:library-pull', () => social.pullLibrarySync())
  ipcMain.handle('social:library-push', (_e, payload) => social.pushLibrarySync(payload))
  ipcMain.handle('social:share-playlist', (_e, req) => social.sharePlaylist(req))
  ipcMain.handle('social:shared-playlist', (_e, id: string) => social.getSharedPlaylist(String(id)))
  ipcMain.handle('app:take-pending-link', () => {
    const url = pendingLink
    pendingLink = null
    return url
  })
  ipcMain.handle('social:likes-get', (_e, onlyIfChanged?: boolean) => social.getAccountLikes(onlyIfChanged === true))
  ipcMain.handle('social:likes-set', (_e, track, liked: boolean) => social.setAccountLike(track, liked))
  ipcMain.handle('social:friend-mix', (_e, peerId: string) => social.friendMix(peerId))
  ipcMain.handle('social:likes-remove', (_e, ids: string[]) => social.removeAccountLikes(ids))
  ipcMain.handle('social:likes-restore', (_e, rows) => social.restoreAccountLikes(rows))
  ipcMain.handle('social:likes-bulk', (_e, tracks) => social.bulkUpsertAccountLikes(tracks))
  ipcMain.handle('social:donators-wall', () => social.getDonatorsWall())
  ipcMain.handle('social:support-messages', (_e, userId?: string) => social.getSupportMessages(userId))
  ipcMain.handle('social:support-send', (_e, body: string, targetUserId?: string) =>
    social.sendSupportMessage(body, targetUserId)
  )
  ipcMain.handle('social:admin-list-users', (_e, query?: string) => social.adminListUsers(query))
  ipcMain.handle('social:admin-set-badges', (_e, userId: string, badges: UserBadge[]) =>
    social.adminSetBadges(userId, badges)
  )
  ipcMain.handle('social:admin-set-extra-usernames', (_e, userId: string, extraUsernames: string[]) =>
    social.adminSetExtraUsernames(userId, extraUsernames)
  )
  ipcMain.handle(
    'social:admin-set-ban',
    (_e, req: { userId: string; scope: 'chat' | 'profile'; durationMinutes: number; reason?: string }) =>
      social.adminSetBan(req)
  )
  ipcMain.handle(
    'social:admin-reset-profile',
    (_e, req: { userId: string; resetAvatar?: boolean; resetBanner?: boolean; resetBio?: boolean }) =>
      social.adminResetProfile(req)
  )
  ipcMain.handle(
    'social:admin-upsert-donator',
    (_e, req: { userId: string; tier: 'vip' | 'boss' | 'supporter'; amountLabel?: string; note?: string }) =>
      social.adminUpsertDonator(req)
  )
  ipcMain.handle('social:admin-remove-donator', (_e, userId: string) => social.adminRemoveDonator(userId))
  ipcMain.handle('social:admin-support-threads', () => social.adminListSupportThreads())
  ipcMain.handle('social:points-claim', () => social.claimListeningPoints())
  ipcMain.handle('social:market-catalog', () => social.getMarketCatalog())
  ipcMain.handle('social:referral-state', () => social.getReferralState())
  ipcMain.handle('social:friend-streaks', () => social.getFriendStreaks())
  ipcMain.handle('social:set-inviter', (_e, username: string) => social.setInviter(String(username)))
  ipcMain.handle('social:set-contest-telegram', (_e, tg: string) => social.setContestTelegram(String(tg)))
  ipcMain.handle('social:market-leaderboard', (_e, limit?: number) => social.getPointsLeaderboard(limit))
  ipcMain.handle('social:profile-gifts', (_e, userId: string) => social.getProfileGifts(userId))
  ipcMain.handle('social:equip-gift', (_e, giftId: string | null) => social.equipProfileGift(giftId))
  ipcMain.handle('social:market-purchase', (_e, req: { itemId: string; recipientId?: string; note?: string }) =>
    social.purchaseMarketItem(req)
  )
  ipcMain.handle('social:set-my-extra-usernames', (_e, extraUsernames: string[]) =>
    social.setMyExtraUsernames(extraUsernames)
  )
  ipcMain.handle('social:market-my-orders', () => social.getMyMarketOrders())
  ipcMain.handle('social:admin-market-upsert', (_e, req) => social.adminUpsertMarketItem(req))
  ipcMain.handle('social:admin-market-delete', (_e, itemId: string) => social.adminDeleteMarketItem(itemId))
  ipcMain.handle('social:admin-market-orders', (_e, statusFilter?: string) =>
    social.adminListMarketOrders(statusFilter)
  )
  ipcMain.handle('social:admin-market-order-update', (_e, req) => social.adminUpdateMarketOrder(req))
  ipcMain.handle('social:admin-adjust-points', (_e, userId: string, delta: number) =>
    social.adminAdjustUserPoints(userId, delta)
  )

  ipcMain.handle('discord:update', (_e, payload: DiscordActivityPayload | null) => {
    discordRpc?.setActivity(payload)
  })
  ipcMain.handle('discord:status', () =>
    discordRpc ? discordRpc.getStatus() : { connected: false, enabled: false, clientId: '' }
  )

  ipcMain.handle('mini:toggle', () => {
    if (miniWindow && !miniWindow.isDestroyed()) {
      miniWindow.close()
      miniWindow = null
      return false
    }
    openMiniWindow()
    return true
  })
  ipcMain.handle('mini:close', () => {
    if (miniWindow && !miniWindow.isDestroyed()) {
      miniWindow.close()
      miniWindow = null
    }
  })
  ipcMain.on('mini:push-state', (_e, state: MiniPlayerState) => {
    latestMiniState = state
    if (miniWindow && !miniWindow.isDestroyed()) {
      miniWindow.webContents.send('mini:state', state)
    }
  })
  ipcMain.on('mini:action', (_e, action: MiniPlayerAction) => {
    if (action.type === 'close') {
      if (miniWindow && !miniWindow.isDestroyed()) miniWindow.close()
      miniWindow = null
      return
    }
    if (action.type === 'focus-main') {
      showMainWindow()
      return
    }
    mainWindow?.webContents.send('mini:action', action)
  })

  ipcMain.handle('window:set-titlebar', (_e, o: TitleBarOverlayOptions) => {
    try {
      mainWindow?.setTitleBarOverlay({ color: o.color, symbolColor: o.symbolColor, height: TITLEBAR_HEIGHT })
    } catch {
      /* not supported on this platform */
    }
  })
  ipcMain.handle('shell:show-item', (_e, p: string) => {
    if (library.isAllowed(p)) shell.showItemInFolder(p)
  })
  ipcMain.handle('shell:open-external', (_e, url: string) => {
    if (/^https?:\/\//i.test(url)) return shell.openExternal(url)
    return undefined
  })
}

function runSmokeTest(win: BrowserWindow): void {
  // SOUNDHUB_SMOKE_HOLD=1: no script, no exit — the window stays open for a test driven from outside
  if (process.env.SOUNDHUB_SMOKE_HOLD === '1') return
  const errors: string[] = []
  win.webContents.on('console-message', (_e, level, message, line, sourceId) => {
    if (level >= 3) errors.push(`${message} (${sourceId}:${line})`)
  })
  win.webContents.on('render-process-gone', (_e, d) => errors.push(`renderer gone: ${d.reason}`))
  win.webContents.once('did-finish-load', async () => {
    const folder = process.env.SOUNDHUB_TEST_FOLDER
    if (folder) await library.addFolders([folder], () => undefined)
    await win.webContents.executeJavaScript('window.__soundhubReload && window.__soundhubReload()', true).catch(() => undefined)
    await new Promise((r) => setTimeout(r, 2000))

    if (process.env.SOUNDHUB_SMOKE_FAST_YT === '1') {
      try {
        const t0 = Date.now()
        const ytList = await searchYouTubeMusic('Miyagi Kosandra remix', 15)
        const ms = Date.now() - t0
        console.log(
          `[smoke] native ytmusic search: ${ytList.length} tracks in ${ms}ms | top="${ytList[0]?.title}" by "${ytList[0]?.artist}" (${ytList[0]?.duration}s)`
        )
        if (ytList.length === 0) errors.push('native ytmusic search returned 0 tracks')
        if (ms > 5000) errors.push(`native ytmusic search too slow: ${ms}ms`)
        const hasVariant = ytList.some((t) => /remix|speed|slowed|cover/i.test(t.title))
        console.log(`[smoke] native ytmusic variants included: ${hasVariant}`)
        if (!hasVariant) errors.push('native ytmusic search missing remix/variant results')

        const t1 = Date.now()
        const ytRadio = await getYouTubeMusicRadio('fVuaUwL9CVk', 15)
        console.log(
          `[smoke] native ytmusic radio: ${ytRadio.length} tracks in ${Date.now() - t1}ms | sample="${ytRadio[0]?.artist} - ${ytRadio[0]?.title}"`
        )
        if (ytRadio.length < 10) errors.push(`native ytmusic radio too short: ${ytRadio.length}`)
        if (!ytRadio.every((t) => t.source === 'youtube')) errors.push('native ytmusic radio contains non-youtube tracks')
      } catch (e) {
        errors.push(`fast yt smoke failed: ${(e as Error).message}`)
      }
    }

    if (process.env.SOUNDHUB_SMOKE_RADIO === '1') {
      try {
        const ytRadio = await getYouTubeMusicRadio('fVuaUwL9CVk', 12)
        console.log(`[smoke] yt radio=${ytRadio.length} sample="${ytRadio[0]?.artist} - ${ytRadio[0]?.title}"`)
        if (ytRadio.length < 5) errors.push(`yt radio too short: ${ytRadio.length}`)

        const scList = await soundcloud.searchTracks('code 80 idol', 3)
        const scSeed = scList[0]?.id
        if (!scSeed) {
          errors.push('no sc seed for radio test')
        } else {
          const rel = await soundcloud.getRelatedTracks(scSeed, 12)
          console.log(`[smoke] sc related=${rel.length} sample="${rel[0]?.artist} - ${rel[0]?.title}"`)
          if (rel.length < 5) errors.push(`sc related too short: ${rel.length}`)
        }
      } catch (e) {
        errors.push(`radio smoke failed: ${(e as Error).message}`)
      }
    }

    if (process.env.SOUNDHUB_SMOKE_IMPORT === '1') {
      try {
        const realYtCookies = path.join(process.env.APPDATA || '', 'soundhub', 'yt-cookies.txt')
        if (fs.existsSync(realYtCookies)) {
          const ytPls = await listYouTubeMusicPlaylists(realYtCookies)
          const ytLiked = await importYouTubeMusicLiked(realYtCookies, 20)
          console.log(`[smoke] yt import: playlists=${ytPls.length} liked=${ytLiked.length}`)
          if (ytPls.length === 0) errors.push('yt playlists empty')
          if (ytLiked.length === 0) errors.push('yt liked empty')
        } else {
          console.log('[smoke] yt import skipped (no yt-cookies.txt)')
        }

        const scUser = await soundcloud.resolveUser('soundcloud')
        const scPls = await soundcloud.listUserPlaylists(scUser.id)
        const scLiked = await soundcloud.getUserLikedTracks(scUser.id, undefined, 10)
        console.log(`[smoke] sc import: user=${scUser.username} playlists=${scPls.length} liked=${scLiked.length}`)
        if (scPls.length === 0) errors.push('sc playlists empty')
        if (scLiked.length === 0) errors.push('sc liked empty')
        if (scPls[0]) {
          const pl = await soundcloud.importPlaylist(scPls[0].id)
          console.log(`[smoke] sc playlist hydrated: tracks=${pl.tracks.length}`)
          if (pl.tracks.length <= 5) errors.push(`sc playlist too small: ${pl.tracks.length}`)
        }
      } catch (e) {
        errors.push(`import smoke failed: ${(e as Error).message}`)
      }
    }

    if (process.env.SOUNDHUB_SMOKE_DISCOVER === '1') {
      try {
        const realYtCookies = path.join(process.env.APPDATA || '', 'soundhub', 'yt-cookies.txt')
        if (!process.env.SOUNDHUB_SMOKE_YT_COOKIES && fs.existsSync(realYtCookies)) {
          process.env.SOUNDHUB_SMOKE_YT_COOKIES = realYtCookies
        }
        const drops = await buildFridayDrops(['CMH', 'Kai Angel', '9mice', 'CODE80'], 20, true)
        console.log(`[smoke] friday window=${getLatestFridayWindowKey()} drops=${drops.length} cookies=${Boolean(process.env.SOUNDHUB_SMOKE_YT_COOKIES)}`)
        for (const t of drops) {
          console.log(`[smoke]   [${t.releaseDate ?? 'NO-DATE'}] [${t.source}] ${t.artist} - ${t.title}`)
        }
        if (drops.length < 4) errors.push(`friday drops too short: ${drops.length}`)
        const stale = drops.filter((t) => !isFreshReleaseDate(t.releaseDate, FRIDAY_MAX_AGE_DAYS))
        if (stale.length > 0) errors.push(`friday drops contain stale/undated tracks: ${stale.length}`)
        if (drops.some((t) => CLICKBAIT_RE.test(t.title))) errors.push('friday drops contain clickbait!')
        const artistProf = await catalog.getArtistProfile({ name: 'CMH' })
        console.log(`[smoke] artist albums (${artistProf.name})=${artistProf.albums.length}`)
        if (artistProf.albums.length === 0) errors.push('artist albums empty for CMH')
      } catch (e) {
        errors.push(`discover smoke failed: ${(e as Error).message}`)
      }
    }

    if (process.env.SOUNDHUB_SMOKE_PLAY_QUERY) {
      const q = JSON.stringify(process.env.SOUNDHUB_SMOKE_PLAY_QUERY)
      const res = (await win.webContents
        .executeJavaScript(`window.__soundhubSmokePlayQuery ? window.__soundhubSmokePlayQuery(${q}) : { ok: false, error: 'no-hook' }`, true)
        .catch((e: Error) => ({ ok: false, error: e.message }))) as Record<string, unknown>
      console.log('[smoke] live play:', JSON.stringify(res))
      if (!res.ok) errors.push(`live play failed: ${String(res.error ?? JSON.stringify(res))}`)
    }

    if (process.env.SOUNDHUB_SMOKE_PLAY_YT_QUERY) {
      const q = JSON.stringify(process.env.SOUNDHUB_SMOKE_PLAY_YT_QUERY)
      const res = (await win.webContents
        .executeJavaScript(`window.__soundhubSmokePlayYouTube ? window.__soundhubSmokePlayYouTube(${q}) : { ok: false, error: 'no-yt-hook' }`, true)
        .catch((e: Error) => ({ ok: false, error: e.message }))) as Record<string, unknown>
      console.log('[smoke] live yt play:', JSON.stringify(res))
      if (!res.ok) errors.push(`live yt play failed: ${String(res.error ?? JSON.stringify(res))}`)
    }

    if (process.env.SOUNDHUB_SMOKE_SOCIAL === '1') {
      try {
        const e2eeRes = await runE2eeSelfTest()
        console.log(`[smoke] e2ee self-test: ${e2eeRes.ok ? 'PASSED' : 'FAILED'} ${e2eeRes.error ?? ''}`.trim())
        if (!e2eeRes.ok) errors.push(`e2ee self-test failed: ${e2eeRes.error ?? 'unknown'}`)
        const st = await social.getStatus()
        console.log(
          `[smoke] social status: configured=${st.configured} enabled=${st.enabled} signedIn=${st.signedIn} keyUnlocked=${st.keyUnlocked}`
        )
      } catch (e) {
        errors.push(`social smoke failed: ${(e as Error).message}`)
      }
    }

    // SOUNDHUB_SMOKE_VIEW={"name":"library"} opens that screen before the screenshot
    if (process.env.SOUNDHUB_SMOKE_VIEW) {
      await win.webContents.executeJavaScript(`window.__soundhubNav && window.__soundhubNav(${process.env.SOUNDHUB_SMOKE_VIEW})`, true).catch(() => undefined)
      await new Promise((r) => setTimeout(r, 2500))
    }
    const shot = process.env.SOUNDHUB_SCREENSHOT
    if (shot) {
      const img = await win.webContents.capturePage()
      fs.writeFileSync(shot, img.toPNG())
    }
    console.log(`[smoke] tracks=${library.snapshot().tracks.length} errors=${errors.length}`)
    errors.forEach((e) => console.log('[smoke] renderer error:', e))
    app.exit(errors.length ? 1 : 0)
  })
}

if (!app.requestSingleInstanceLock() && !SMOKE) {
  app.quit()
} else {
  app.on('second-instance', (_e, argv) => {
    showMainWindow()
    openLinkFrom(argv)
  })
  // ponytail: Windows only; the Mac build needs the scheme in its Info.plist, add `protocols` to the build config when Mac gets this
  if (!IS_MAC && app.isPackaged && !SMOKE) app.setAsDefaultProtocolClient('soundhub')
  openLinkFrom(process.argv)
  app.on('before-quit', () => {
    isQuitting = true
    if (!SMOKE && !silentInstallLaunched && autoUpdateState.phase === 'ready' && autoUpdateState.filePath) {
      silentInstallLaunched = true
      launchSilentInstaller(autoUpdateState.filePath, false)
    }
    if (miniWindow && !miniWindow.isDestroyed()) {
      miniWindow.close()
      miniWindow = null
    }
    discordRpc?.dispose()
    offline?.dispose()
    void social?.dispose()
  })
  app.on('will-quit', () => {
    globalShortcut.unregisterAll()
  })

  app.whenReady().then(() => {
    app.setAppUserModelId('com.soundhub.app')
    const loadedSettings = readJson<Partial<AppBehaviorSettings>>(dataPath('app-settings.json'), {})
    appSettings = {
      closeToTray: typeof loadedSettings.closeToTray === 'boolean' ? loadedSettings.closeToTray : true,
      globalHotkeys: typeof loadedSettings.globalHotkeys === 'boolean' ? loadedSettings.globalHotkeys : true,
      autoCheckUpdates: typeof loadedSettings.autoCheckUpdates === 'boolean' ? loadedSettings.autoCheckUpdates : true,
      autoInstallUpdates:
        typeof loadedSettings.autoInstallUpdates === 'boolean' ? loadedSettings.autoInstallUpdates : true,
      updateUrl:
        typeof loadedSettings.updateUrl === 'string' && /^https:\/\//i.test(loadedSettings.updateUrl.trim())
          ? loadedSettings.updateUrl.trim()
          : DEFAULT_UPDATE_URL,
      desktopNotifications:
        typeof loadedSettings.desktopNotifications === 'boolean' ? loadedSettings.desktopNotifications : true,
      notificationSound:
        typeof loadedSettings.notificationSound === 'boolean' ? loadedSettings.notificationSound : true,
      customNotificationSound:
        typeof loadedSettings.customNotificationSound === 'string' ? loadedSettings.customNotificationSound : null,
      customNotificationSoundName:
        typeof loadedSettings.customNotificationSoundName === 'string'
          ? loadedSettings.customNotificationSoundName
          : null,
      discordRpc: typeof loadedSettings.discordRpc === 'boolean' ? loadedSettings.discordRpc : true,
      discordClientId:
        typeof loadedSettings.discordClientId === 'string' && loadedSettings.discordClientId.trim()
          ? loadedSettings.discordClientId.trim()
          : DEFAULT_DISCORD_CLIENT_ID
    }
    library = new Library()
    ytdlp = new YtDlpService()
    soundcloud = new SoundCloudService()
    spotify = new SpotifyService()
    catalog = new CatalogService()
    lyrics = new LyricsService()
    const resolveOfflineSource = async (
      track: Track
    ): Promise<{ source: 'soundcloud' | 'youtube'; sourceUrl: string; cover?: string }> => {
      const only = ytdlp.getMatchPref()
      if (track.matchedSource && track.matchedSourceUrl && (only === 'auto' || only === track.matchedSource)) {
        return { source: track.matchedSource, sourceUrl: track.matchedSourceUrl, cover: track.cover }
      }
      if ((track.source === 'soundcloud' || track.source === 'youtube') && track.sourceUrl && (only === 'auto' || only === track.source)) {
        return { source: track.source, sourceUrl: track.sourceUrl, cover: track.cover }
      }
      let duration = track.duration || undefined
      let cover = track.cover
      if (track.id.startsWith('sp:txt:') && !duration && track.title) {
        const info = await lookupSong(track.artist ?? '', track.title).catch(() => ({ duration: undefined, cover: undefined }))
        duration = info.duration ?? duration
        cover = info.cover ?? cover
      }
      const tryYt = async (): Promise<{ source: 'soundcloud' | 'youtube'; sourceUrl: string; cover?: string } | null> => {
        let ytCands = await findYouTubeMusicMatches(track.title, track.artist, duration, 5).catch(() => [])
        if (!ytCands.length) ytCands = await ytdlp.findYouTubeMatches(track.title, track.artist, duration, 5).catch(() => [])
        const top = ytCands[0]
        return top ? { source: 'youtube', sourceUrl: top.sourceUrl, cover: cover ?? top.cover } : null
      }
      const trySc = async (): Promise<{ source: 'soundcloud' | 'youtube'; sourceUrl: string; cover?: string } | null> => {
        let scCands = await soundcloud.findMatches(track.title, track.artist, duration, 6).catch(() => [])
        if (!scCands.length) scCands = await ytdlp.findSoundCloudMatches(track.title, track.artist, duration, 6).catch(() => [])
        const top = scCands[0]
        return top ? { source: 'soundcloud', sourceUrl: top.sourceUrl, cover: cover ?? top.cover } : null
      }
      if (only === 'youtube') {
        const hit = await tryYt()
        if (hit) return hit
        throw new Error('Не найден подходящий трек в YouTube Music')
      }
      if (only === 'soundcloud') {
        const hit = await trySc()
        if (hit) return hit
        throw new Error('Не найден подходящий трек в SoundCloud')
      }
      if (track.source === 'youtube') {
        const hit = (await tryYt()) ?? (await trySc())
        if (hit) return hit
      } else {
        const hit = (await trySc()) ?? (await tryYt())
        if (hit) return hit
      }
      throw new Error('Не удалось найти аудиоисточник для скачивания')
    }
    const resolveOfflineAltSource = async (
      track: Track,
      failedSource: 'soundcloud' | 'youtube'
    ): Promise<{ source: 'soundcloud' | 'youtube'; sourceUrl: string; cover?: string } | null> => {
      if (ytdlp.getMatchPref() !== 'auto') return null
      const duration = track.duration || undefined
      const cover = track.cover
      if (failedSource === 'youtube') {
        let scCands = await soundcloud.findMatches(track.title, track.artist, duration, 6).catch(() => [])
        if (!scCands.length) scCands = await ytdlp.findSoundCloudMatches(track.title, track.artist, duration, 6).catch(() => [])
        const top = scCands[0]
        return top ? { source: 'soundcloud', sourceUrl: top.sourceUrl, cover: cover ?? top.cover } : null
      }
      let ytCands = await findYouTubeMusicMatches(track.title, track.artist, duration, 5).catch(() => [])
      if (!ytCands.length) ytCands = await ytdlp.findYouTubeMatches(track.title, track.artist, duration, 5).catch(() => [])
      const top = ytCands[0]
      return top ? { source: 'youtube', sourceUrl: top.sourceUrl, cover: cover ?? top.cover } : null
    }
    offline = new OfflineService({
      ytdlp,
      resolveSource: resolveOfflineSource,
      resolveAlternateSource: resolveOfflineAltSource,
      fetchLyrics: (req) => lyrics.get(req),
      onUpdated: (snapshot) => {
        mainWindow?.webContents.send('offline:updated', snapshot)
      }
    })
    social = new SocialService()
    discordRpc = new DiscordRpcService()
    if (!SMOKE) discordRpc.configure(Boolean(appSettings.discordRpc), appSettings.discordClientId ?? '')
    social.onEvent((ev) => {
      mainWindow?.webContents.send('social:event', ev)
    })
    if (!SMOKE) cleanupOldUpdates()
    if (!SMOKE) setTimeout(() => void runBackgroundAutoUpdate(), 3000)
    soundcloud.ensureClientId().catch(() => undefined)
    ytdlp.warmUp().catch(() => undefined)
    handleMediaProtocol((p) => library.isAllowed(p) || ytdlp.isCacheFile(p) || offline.isOfflineFile(p))
    registerIpc()
    createWindow()
    setupTray()
    syncGlobalHotkeys()
    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) createWindow()
      else showMainWindow()
    })
  })

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin' && !appSettings.closeToTray) app.quit()
  })
}
