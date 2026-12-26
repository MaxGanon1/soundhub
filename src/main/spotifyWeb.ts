import { BrowserWindow, session } from 'electron'
import { spotifyPageScript, spotifyPageUrl, type PageMessage, type SpotifyRequest } from './spotifyPage'

const PARTITION = 'persist:spotify'
const LOGIN_URL = 'https://accounts.spotify.com/login?continue=https%3A%2F%2Fopen.spotify.com%2F'
const LOAD_TIMEOUT_MS = 40_000

function createSpotifyWindow(options: Electron.BrowserWindowConstructorOptions): BrowserWindow {
  const win = new BrowserWindow({
    ...options,
    autoHideMenuBar: true,
    webPreferences: { partition: PARTITION, nodeIntegration: false, contextIsolation: true, sandbox: true, backgroundThrottling: false }
  })
  // Spotify's player refuses the Electron user agent
  win.webContents.setUserAgent(win.webContents.getUserAgent().replace(/ (Electron|soundhub)\/\S+/gi, ''))
  win.webContents.setAudioMuted(true)
  return win
}

export async function isSpotifySignedIn(): Promise<boolean> {
  const cookies = await session.fromPartition(PARTITION).cookies.get({ name: 'sp_dc' })
  return cookies.some((c) => Boolean(c.value) && (c.domain ?? '').endsWith('spotify.com'))
}

export async function signOutSpotify(): Promise<void> {
  await session.fromPartition(PARTITION).clearStorageData()
}

/** Regular Spotify sign-in page in its own window. The password goes to Spotify only. */
export function openSpotifySignIn(parent?: BrowserWindow): Promise<boolean> {
  const win = createSpotifyWindow({ width: 540, height: 760, parent, title: 'Spotify' })
  win.webContents.on('did-navigate', (_e, url) => {
    if (!url.startsWith('https://open.spotify.com')) return
    void isSpotifySignedIn().then((ok) => {
      if (ok && !win.isDestroyed()) win.close()
    })
  })
  return new Promise((resolve) => {
    win.on('closed', () => void isSpotifySignedIn().then(resolve, () => resolve(false)))
    void win.loadURL(LOGIN_URL).catch(() => undefined)
  })
}

/** Opens the Spotify page in a hidden window and collects the whole list. */
export async function loadSpotifyList(req: SpotifyRequest): Promise<Extract<PageMessage, { type: 'done' }>> {
  const win = createSpotifyWindow({ show: false, width: 1200, height: 900 })
  const dbg = win.webContents.debugger
  try {
    await win.loadURL('about:blank') // debugger commands hang until some page exists
    dbg.attach('1.3')
    const result = new Promise<Extract<PageMessage, { type: 'done' }>>((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('Spotify did not answer')), LOAD_TIMEOUT_MS)
      dbg.on('message', (_e, method, params: { name?: string; payload?: string }) => {
        if (method !== 'Runtime.bindingCalled' || params.name !== 'shPost') return
        clearTimeout(timer)
        const msg = JSON.parse(params.payload ?? '{}') as PageMessage
        if (msg.type === 'done') resolve(msg)
        else reject(new Error(msg.message))
      })
    })
    result.catch(() => undefined) // handled by the await below even if loading fails first
    await dbg.sendCommand('Page.enable')
    await dbg.sendCommand('Runtime.enable')
    await dbg.sendCommand('Runtime.addBinding', { name: 'shPost' })
    await dbg.sendCommand('Page.addScriptToEvaluateOnNewDocument', { source: spotifyPageScript(req) })
    void win.loadURL(spotifyPageUrl(req)).catch(() => undefined)
    return await result
  } finally {
    if (!win.isDestroyed()) win.destroy()
  }
}
