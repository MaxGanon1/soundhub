import { execFile, spawn } from 'child_process'
import crypto from 'crypto'
import type { Cookie } from 'electron'
import fs from 'fs'
import path from 'path'
import type {
  CookieBrowser,
  DownloadProgress,
  MatchCandidate,
  MatchPreference,
  ResolvedStream,
  Track,
  YouTubeAuthConfig,
  YtDlpStatus
} from '../shared/types'
import { registerProxyStream, toImageProxyUrl, toMediaUrl } from './protocol'
import { dataPath, readJson, writeJson } from './store'

const SEARCH_CACHE_TTL = 5 * 60 * 1000
const STREAM_CACHE_TTL = 90 * 60 * 1000
const SC_LINK_TTL = 4 * 60 * 1000
const MAX_CACHE_BYTES = 500 * 1024 * 1024
const ALLOWED_BROWSERS = new Set<CookieBrowser>(['chrome', 'edge', 'firefox', 'brave', 'opera', 'vivaldi'])

const AUDIO_MIME: Record<string, string> = {
  m4a: 'audio/mp4',
  mp4: 'audio/mp4',
  webm: 'audio/webm',
  opus: 'audio/webm',
  mp3: 'audio/mpeg',
  ogg: 'audio/ogg',
  oga: 'audio/ogg',
  flac: 'audio/flac',
  wav: 'audio/wav',
  aac: 'audio/aac'
}

/** Skips leftovers of an interrupted download, which would otherwise play as a cut-off song. */
function isFinishedFile(name: string, hash: string): boolean {
  return name.startsWith(`${hash}.`) && !/\.(part|ytdl|temp)\b|\.part-/i.test(name)
}

interface YtDlpThumb {
  url?: string
  width?: number
  height?: number
}

interface YtDlpEntry {
  _type?: string
  id?: string | number
  title?: string
  channel?: string
  uploader?: string
  artist?: string
  duration?: number
  url?: string
  webpage_url?: string
  thumbnail?: string
  thumbnails?: YtDlpThumb[]
  protocol?: string
  ext?: string
  acodec?: string
  abr?: number
  asr?: number
  http_headers?: Record<string, string>
}

interface PersistedYtConfig {
  auth: YouTubeAuthConfig
  matchPref: MatchPreference
}

const sha1 = (s: string): string => crypto.createHash('sha1').update(s).digest('hex')

const normPath = (p: string): string => {
  const n = path.normalize(p)
  return process.platform === 'win32' ? n.toLowerCase() : n
}

export function isYouTubeUrl(q: string): boolean {
  if (!/^https?:\/\//i.test(q.trim())) return false
  try {
    const host = new URL(q.trim()).hostname.toLowerCase().replace(/^www\./, '')
    return host === 'youtu.be' || host === 'youtube.com' || host === 'music.youtube.com' || host === 'm.youtube.com'
  } catch {
    return false
  }
}

const SOURCE_HOSTS = {
  youtube: ['youtube.com', 'youtu.be'],
  soundcloud: ['soundcloud.com']
} as const

/** Every address handed to yt-dlp goes through here: an https link to the service it claims to be from. */
export function isSourceUrl(source: 'soundcloud' | 'youtube', raw: unknown): raw is string {
  if (typeof raw !== 'string' || !/^https:\/\//i.test(raw)) return false
  try {
    const u = new URL(raw)
    const host = u.hostname.toLowerCase()
    return u.protocol === 'https:' && SOURCE_HOSTS[source].some((d) => host === d || host.endsWith(`.${d}`))
  } catch {
    return false
  }
}

export function writeNetscapeCookies(cookies: Cookie[], dest: string): number {
  const relevant = cookies.filter((c) => {
    const d = (c.domain ?? '').toLowerCase()
    return d.includes('youtube.') || d.includes('google.') || d.includes('googlevideo.') || d.includes('ytimg.')
  })
  const lines = ['# Netscape HTTP Cookie File']
  for (const c of relevant) {
    const domain = c.domain ?? ''
    const includeSubdomains = domain.startsWith('.') ? 'TRUE' : 'FALSE'
    const cPath = c.path || '/'
    const secure = c.secure ? 'TRUE' : 'FALSE'
    const exp = c.expirationDate ? Math.max(0, Math.floor(c.expirationDate)) : 0
    lines.push([domain, includeSubdomains, cPath, secure, String(exp), c.name, c.value].join('\t'))
  }
  fs.mkdirSync(path.dirname(dest), { recursive: true })
  const tmp = `${dest}.tmp`
  fs.writeFileSync(tmp, lines.join('\n') + '\n', 'utf8')
  fs.renameSync(tmp, dest)
  return relevant.length
}

function getReleaseUrl(): string {
  if (process.platform === 'win32') return 'https://github.com/yt-dlp/yt-dlp/releases/latest/download/yt-dlp.exe'
  if (process.platform === 'darwin') return 'https://github.com/yt-dlp/yt-dlp/releases/latest/download/yt-dlp_macos'
  return 'https://github.com/yt-dlp/yt-dlp/releases/latest/download/yt-dlp'
}

function childEnv(): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = { ...process.env, PYTHONIOENCODING: 'utf-8' }
  const extra: string[] = []
  // yt-dlp runs our own helper as Node there, see ytJsArgs
  if (process.platform === 'darwin') env.ELECTRON_RUN_AS_NODE = '1'
  if (process.platform === 'win32') {
    const nodeDir = 'C:\\Program Files\\nodejs'
    if (fs.existsSync(nodeDir)) extra.push(nodeDir)
    if (process.env.LOCALAPPDATA) {
      const wingetLinks = path.join(process.env.LOCALAPPDATA, 'Microsoft', 'WinGet', 'Links')
      if (fs.existsSync(wingetLinks)) extra.push(wingetLinks)
    }
  }
  if (extra.length) {
    const sep = process.platform === 'win32' ? ';' : ':'
    const pathKey = Object.keys(env).find((k) => k.toLowerCase() === 'path') ?? 'PATH'
    env[pathKey] = `${extra.join(sep)}${sep}${env[pathKey] ?? ''}`
  }
  return env
}

function pickSoundCloudCover(entry: YtDlpEntry): string | undefined {
  const thumbs = (entry.thumbnails ?? []).filter(
    (t): t is YtDlpThumb & { url: string } => typeof t.url === 'string' && t.url.startsWith('https://')
  )
  let url: string | undefined
  if (thumbs.length) {
    const ideal =
      thumbs.find((t) => (t.width ?? 0) === 500) ??
      thumbs.filter((t) => (t.width ?? 0) >= 300).sort((a, b) => (a.width ?? 0) - (b.width ?? 0))[0] ??
      thumbs[thumbs.length - 1]
    url = ideal?.url
  } else if (entry.thumbnail?.startsWith('https://')) {
    url = entry.thumbnail
  }
  if (!url) return undefined
  return toImageProxyUrl(url.replace('-large.', '-t500x500.'))
}

function pickYouTubeCover(entry: YtDlpEntry): string | undefined {
  const thumbs = (entry.thumbnails ?? []).filter(
    (t): t is YtDlpThumb & { url: string } => typeof t.url === 'string' && t.url.startsWith('https://')
  )
  const mid = thumbs.filter((t) => (t.width ?? 0) >= 300 && (t.width ?? 0) <= 800)
  const picked =
    mid[mid.length - 1]?.url ??
    thumbs[thumbs.length - 1]?.url ??
    (entry.thumbnail?.startsWith('https://') ? entry.thumbnail : undefined)
  const fallback = entry.id ? `https://i.ytimg.com/vi/${String(entry.id)}/hqdefault.jpg` : undefined
  const url = picked ?? fallback
  return url ? toImageProxyUrl(url) : undefined
}

function parseSoundCloudEntry(entry: YtDlpEntry): Track | null {
  if (!entry.title || entry._type === 'playlist') return null
  const rawUrl = entry.webpage_url || entry.url
  if (!rawUrl || !/^https?:\/\//.test(rawUrl)) return null
  const scId = entry.id ? String(entry.id) : sha1(rawUrl).slice(0, 12)
  return {
    id: `sc:${scId}`,
    source: 'soundcloud',
    title: entry.title,
    artist: entry.artist || entry.uploader || 'SoundCloud',
    duration: Number(entry.duration) || 0,
    sourceUrl: rawUrl,
    cover: pickSoundCloudCover(entry),
    addedAt: Date.now()
  }
}

function parseYouTubeEntry(entry: YtDlpEntry): Track | null {
  if (!entry.title || entry._type === 'playlist') return null
  const id = entry.id ? String(entry.id) : ''
  if (!id) return null
  const rawUrl = entry.webpage_url || entry.url
  if (rawUrl && (/\/channel\//.test(rawUrl) || /\/@/.test(rawUrl))) return null
  const sourceUrl = rawUrl && /^https?:\/\//.test(rawUrl) ? rawUrl : `https://www.youtube.com/watch?v=${id}`
  return {
    id: `yt:${id}`,
    source: 'youtube',
    title: entry.title,
    artist: (entry.artist || entry.channel || entry.uploader || 'YouTube').replace(/\s*-\s*Topic$/i, ''),
    duration: Number(entry.duration) || 0,
    sourceUrl,
    cover: pickYouTubeCover(entry),
    addedAt: Date.now()
  }
}

function isSoundCloudUrl(q: string): boolean {
  if (!/^https?:\/\//i.test(q)) return false
  try {
    const host = new URL(q).hostname.toLowerCase().replace(/^www\./, '')
    return host === 'soundcloud.com' || host.endsWith('.soundcloud.com')
  } catch {
    return false
  }
}

function conciseError(stderr: string, fallback: string): string {
  if (/sign in to confirm|not a bot/i.test(stderr)) {
    return 'YouTube requires sign-in. Open Settings → YouTube to connect your account.'
  }
  const line = stderr
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l && /^ERROR:/i.test(l))
    .pop()
  if (line) return line.replace(/^ERROR:\s*/i, '').slice(0, 220)
  const last = stderr
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean)
    .pop()
  return (last || fallback).slice(0, 220)
}

/** On a Mac the first start of the file is slow: the system checks it. */
function execVersion(bin: string): Promise<string | null> {
  return new Promise((resolve) => {
    execFile(bin, ['--version'], { env: childEnv(), timeout: process.platform === 'darwin' ? 40000 : 8000, windowsHide: true }, (err, stdout) => {
      if (err) return resolve(null)
      const v = stdout.trim().split(/\r?\n/)[0]
      resolve(v || null)
    })
  })
}

function normalizeMatchText(s: string): string {
  return s
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[\u00a0]/g, ' ')
    .replace(/[^a-z0-9а-яё\s]+/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

function tokenize(s: string): string[] {
  return normalizeMatchText(s).split(' ').filter(Boolean)
}

function cleanTrackTitle(title: string): string {
  return (
    title
      .replace(/\s*\((?:feat\.?|ft\.?|with|official|audio|video|lyric|lyrics|remaster(?:ed)?|radio edit)[^)]*\)/gi, '')
      .replace(/\s*\[(?:feat\.?|ft\.?|official|audio|video|lyric|lyrics|remaster(?:ed)?)[^\]]*\]/gi, '')
      .replace(/\s*-\s*(?:\d{4}\s*)?remaster(?:ed)?.*$/i, '')
      .replace(/\s+/g, ' ')
      .trim() || title
  )
}

function scoreCandidate(
  targetTitle: string,
  targetArtist: string,
  targetDuration: number | undefined,
  cand: Track,
  isTopicChannel = false
): number {
  const normTargetTitle = normalizeMatchText(cleanTrackTitle(targetTitle))
  const normCandTitle = normalizeMatchText(cand.title)
  const normCandArtist = normalizeMatchText(cand.artist)
  const candTokens = new Set(tokenize(`${normCandArtist} ${normCandTitle}`))
  const titleTokens = tokenize(cleanTrackTitle(targetTitle))

  let score = 0
  if (titleTokens.length > 0) {
    const matched = titleTokens.filter((tok) => candTokens.has(tok)).length
    score += Math.round((matched / titleTokens.length) * 38)
    if (normCandTitle.includes(normTargetTitle)) score += 5
  }
  const primaryArtist = normalizeMatchText(targetArtist.split(/[,&]/)[0] || targetArtist)
  if (primaryArtist && (normCandArtist.includes(primaryArtist) || normCandTitle.includes(primaryArtist))) {
    score += 25
  }
  if (isTopicChannel) score += 10

  if (targetDuration && targetDuration > 0 && cand.duration > 0) {
    const diff = Math.abs(cand.duration - targetDuration)
    if (targetDuration > 60 && cand.duration <= 35) score -= 45
    else if (diff <= 4) score += 27
    else if (diff <= 12) score += 18
    else if (diff <= 25) score += 8
    else if (diff > 50) score -= 22
  }
  return Math.max(0, Math.min(100, score))
}

export class YtDlpService {
  private managedPath = dataPath('bin', process.platform === 'win32' ? 'yt-dlp.exe' : 'yt-dlp')
  private bundledPath = path.join(
    process.resourcesPath || '',
    'bin',
    process.platform === 'win32' ? 'yt-dlp.exe' : 'yt-dlp'
  )
  private cacheDir = dataPath('stream-cache')
  private configFile = dataPath('youtube-config.json')
  private sessionCookiesFile = dataPath('yt-cookies.txt')
  private cfg: PersistedYtConfig
  private downloadPromise: Promise<YtDlpStatus> | null = null
  /** Verified binary; checking its version takes over a second, so it is not repeated for every song. */
  private binPath: string | null = null
  private searchCache = new Map<string, { at: number; tracks: Track[] }>()
  private streamCache = new Map<string, { resolved: ResolvedStream; expiresAt: number }>()
  private inflightStreams = new Map<string, Promise<ResolvedStream>>()
  private searchAborts = new Map<'soundcloud' | 'youtube', AbortController>()

  constructor() {
    fs.mkdirSync(this.cacheDir, { recursive: true })
    this.cfg = readJson<PersistedYtConfig>(this.configFile, { auth: { mode: 'none' }, matchPref: 'auto' })
  }

  getSessionCookiesPath(): string {
    return this.sessionCookiesFile
  }

  getStreamCacheDir(): string {
    return this.cacheDir
  }

  isCacheFile(filePath: string): boolean {
    const dir = normPath(this.cacheDir)
    const target = normPath(filePath)
    return target.startsWith(dir.endsWith(path.sep) ? dir : dir + path.sep)
  }

  getYouTubeAuth(): YouTubeAuthConfig {
    let sessionReady = false
    try {
      sessionReady = fs.existsSync(this.sessionCookiesFile) && fs.statSync(this.sessionCookiesFile).size > 40
    } catch {
      sessionReady = false
    }
    return { ...this.cfg.auth, sessionReady }
  }

  setYouTubeAuth(patch: Partial<YouTubeAuthConfig>): YouTubeAuthConfig {
    const mode =
      patch.mode === 'session' || patch.mode === 'browser' || patch.mode === 'file' || patch.mode === 'none'
        ? patch.mode
        : this.cfg.auth.mode
    const browser =
      patch.browser && ALLOWED_BROWSERS.has(patch.browser)
        ? patch.browser
        : this.cfg.auth.browser
    const cookiesFile =
      patch.cookiesFile !== undefined
        ? patch.cookiesFile.trim() || undefined
        : this.cfg.auth.cookiesFile

    this.cfg.auth = { mode, browser, cookiesFile }
    writeJson(this.configFile, this.cfg)
    this.streamCache.clear()
    this.searchCache.clear()
    return this.getYouTubeAuth()
  }

  getMatchPref(): MatchPreference {
    return this.cfg.matchPref ?? 'auto'
  }

  setMatchPref(pref: MatchPreference): MatchPreference {
    this.cfg.matchPref = pref === 'youtube' || pref === 'soundcloud' ? pref : 'auto'
    writeJson(this.configFile, this.cfg)
    return this.cfg.matchPref
  }

  isYouTubeAuthActive(): boolean {
    const auth = this.getYouTubeAuth()
    if (auth.mode === 'session') return Boolean(auth.sessionReady)
    if (auth.mode === 'browser') return Boolean(auth.browser && ALLOWED_BROWSERS.has(auth.browser))
    if (auth.mode === 'file') return Boolean(auth.cookiesFile && fs.existsSync(auth.cookiesFile))
    return false
  }

  private hasNodeRuntime(): boolean {
    if (process.platform !== 'win32') return true
    if (fs.existsSync('C:\\Program Files\\nodejs\\node.exe')) return true
    const pathKey = Object.keys(process.env).find((k) => k.toLowerCase() === 'path')
    const rawPath = pathKey ? process.env[pathKey] ?? '' : ''
    for (const dir of rawPath.split(';')) {
      const trimmed = dir.trim()
      if (trimmed && fs.existsSync(path.join(trimmed, 'node.exe'))) return true
    }
    return false
  }

  private ytJsArgs(): string[] {
    // Few Macs have Node installed; Electron's helper can act as one
    if (process.platform === 'darwin') {
      return ['--js-runtimes', `node:${(process as { helperExecPath?: string }).helperExecPath ?? process.execPath}`, '--remote-components', 'ejs:github']
    }
    if (this.hasNodeRuntime()) {
      return ['--js-runtimes', 'node', '--remote-components', 'ejs:github']
    }
    return ['--remote-components', 'ejs:github']
  }

  private ytAuthArgs(): string[] {
    const auth = this.getYouTubeAuth()
    if (auth.mode === 'session' && auth.sessionReady) {
      return ['--cookies', this.sessionCookiesFile]
    }
    if (auth.mode === 'browser' && auth.browser && ALLOWED_BROWSERS.has(auth.browser)) {
      return ['--cookies-from-browser', auth.browser]
    }
    if (auth.mode === 'file' && auth.cookiesFile && fs.existsSync(auth.cookiesFile)) {
      return ['--cookies', auth.cookiesFile]
    }
    return []
  }

  async getStatus(): Promise<YtDlpStatus> {
    if (fs.existsSync(this.managedPath)) {
      const version = await execVersion(this.managedPath)
      if (version) return { installed: true, source: 'managed', path: this.managedPath, version }
    }
    if (this.bundledPath && fs.existsSync(this.bundledPath)) {
      const version = await execVersion(this.bundledPath)
      if (version) return { installed: true, source: 'managed', path: this.bundledPath, version }
    }
    const sysVersion = await execVersion('yt-dlp')
    if (sysVersion) return { installed: true, source: 'system', path: 'yt-dlp', version: sysVersion }
    return { installed: false, source: 'none' }
  }

  download(onProgress: (p: DownloadProgress) => void): Promise<YtDlpStatus> {
    if (this.downloadPromise) return this.downloadPromise
    this.downloadPromise = this.doDownload(onProgress).finally(() => {
      this.downloadPromise = null
    })
    return this.downloadPromise
  }

  private async doDownload(onProgress: (p: DownloadProgress) => void): Promise<YtDlpStatus> {
    fs.mkdirSync(path.dirname(this.managedPath), { recursive: true })
    const tmp = `${this.managedPath}.tmp`
    const res = await fetch(getReleaseUrl(), { redirect: 'follow' })
    if (!res.ok || !res.body) throw new Error(`Failed to download yt-dlp (HTTP ${res.status})`)

    const total = Number(res.headers.get('content-length')) || 0
    let received = 0
    let lastEmit = 0
    const out = fs.createWriteStream(tmp)
    const failed = new Promise<never>((_, reject) => out.once('error', reject))
    failed.catch(() => undefined)
    const reader = res.body.getReader()
    try {
      while (true) {
        const { done, value } = await reader.read()
        if (done) break
        if (value) {
          received += value.byteLength
          if (!out.write(value)) await Promise.race([new Promise<void>((resolve) => out.once('drain', resolve)), failed])
          const now = Date.now()
          if (now - lastEmit > 100) {
            lastEmit = now
            const percent = total > 0 ? Math.min(99, Math.round((received / total) * 100)) : 0
            onProgress({ phase: 'downloading', received, total, percent })
          }
        }
      }
      await Promise.race([new Promise<void>((resolve) => out.end(() => resolve())), failed])
    } catch (err) {
      void reader.cancel().catch(() => undefined)
      out.destroy()
      fs.rmSync(tmp, { force: true })
      throw err
    }

    if (process.platform !== 'win32') fs.chmodSync(tmp, 0o755)
    fs.renameSync(tmp, this.managedPath)
    this.binPath = null
    onProgress({ phase: 'verifying', received, total: total || received, percent: 100 })
    const status = await this.getStatus()
    if (!status.installed) throw new Error('Downloaded yt-dlp binary failed verification')
    onProgress({ phase: 'done', received, total: total || received, percent: 100 })
    return status
  }

  private async runYtDlp(args: string[], timeoutMs = 25000, signal?: AbortSignal): Promise<string> {
    if (!this.binPath) {
      const status = await this.getStatus()
      if (!status.installed || !status.path) throw new Error('yt-dlp is not installed')
      this.binPath = status.path
    }
    const bin = this.binPath
    return new Promise((resolve, reject) => {
      if (signal?.aborted) return reject(Object.assign(new Error('Aborted'), { name: 'AbortError' }))
      const proc = spawn(bin, args, { windowsHide: true, env: childEnv() })
      let stdout = ''
      let stderr = ''
      let settled = false

      const finish = (err?: Error): void => {
        if (settled) return
        settled = true
        clearTimeout(timer)
        signal?.removeEventListener('abort', onAbort)
        if (err) reject(err)
        else resolve(stdout)
      }

      const killProc = (): void => {
        try {
          proc.kill('SIGTERM')
        } catch {
          /* ignore */
        }
      }

      const onAbort = (): void => {
        killProc()
        finish(Object.assign(new Error('Aborted'), { name: 'AbortError' }))
      }
      signal?.addEventListener('abort', onAbort, { once: true })

      const timer = setTimeout(() => {
        killProc()
        finish(new Error('yt-dlp timed out'))
      }, timeoutMs)

      proc.stdout.setEncoding('utf8')
      proc.stderr.setEncoding('utf8')
      proc.stdout.on('data', (chunk: string) => {
        stdout += chunk
      })
      proc.stderr.on('data', (chunk: string) => {
        stderr += chunk
      })
      proc.on('error', (err) => {
        this.binPath = null
        finish(err)
      })
      proc.on('close', (code) => {
        if (code === 0 || (stdout.trim().startsWith('{') && args.includes('--ignore-errors'))) {
          finish()
        } else {
          finish(new Error(conciseError(stderr, `yt-dlp exited with code ${code}`)))
        }
      })
    })
  }

  private parseJsonLines(stdout: string, source: 'soundcloud' | 'youtube'): { track: Track; raw: YtDlpEntry }[] {
    const out: { track: Track; raw: YtDlpEntry }[] = []
    for (const line of stdout.split(/\r?\n/)) {
      const trimmed = line.trim()
      if (!trimmed || !trimmed.startsWith('{')) continue
      try {
        const raw = JSON.parse(trimmed) as YtDlpEntry
        const track = source === 'youtube' ? parseYouTubeEntry(raw) : parseSoundCloudEntry(raw)
        if (track) out.push({ track, raw })
      } catch {
        /* skip malformed line */
      }
    }
    return out
  }

  private async searchSource(
    source: 'soundcloud' | 'youtube',
    rawQuery: string,
    limit: number,
    cancelPrevious: boolean
  ): Promise<{ track: Track; raw: YtDlpEntry }[]> {
    const query = rawQuery.trim()
    const capped = Math.min(Math.max(limit, 1), 30)
    if (!query) return []

    const directMatch = source === 'youtube' ? isYouTubeUrl(query) : isSoundCloudUrl(query)
    if (directMatch) {
      const url = query.replace(/^http:/i, 'https:')
      if (!isSourceUrl(source, url)) return []
      const extra = source === 'youtube' ? [...this.ytAuthArgs(), ...this.ytJsArgs()] : []
      const stdout = await this.runYtDlp([...extra, '--dump-json', '--no-playlist', '--no-warnings', '--', url], 25000)
      return this.parseJsonLines(stdout, source)
    }

    let ac: AbortController | undefined
    if (cancelPrevious) {
      this.searchAborts.get(source)?.abort()
      ac = new AbortController()
      this.searchAborts.set(source, ac)
    }

    const prefix = source === 'youtube' ? 'ytsearch' : 'scsearch'
    const auth = source === 'youtube' ? this.ytAuthArgs() : []
    try {
      const stdout = await this.runYtDlp(
        [...auth, '--flat-playlist', '--dump-json', '--no-warnings', '--ignore-errors', '--', `${prefix}${capped}:${query}`],
        25000,
        ac?.signal
      )
      if (ac?.signal.aborted) return []
      return this.parseJsonLines(stdout, source)
    } catch (e) {
      if ((e as Error).name === 'AbortError') return []
      throw e
    } finally {
      if (ac && this.searchAborts.get(source) === ac) this.searchAborts.delete(source)
    }
  }

  async searchSoundCloud(rawQuery: string, limit = 12, cancelPrevious = true): Promise<Track[]> {
    const key = `sc:${limit}:${rawQuery.trim().toLowerCase()}`
    const hit = this.searchCache.get(key)
    if (hit && Date.now() - hit.at < SEARCH_CACHE_TTL) return hit.tracks
    const tracks = (await this.searchSource('soundcloud', rawQuery, limit, cancelPrevious)).map((x) => x.track)
    this.searchCache.set(key, { at: Date.now(), tracks })
    return tracks
  }

  async searchYouTube(rawQuery: string, limit = 12, cancelPrevious = true): Promise<Track[]> {
    const key = `yt:${limit}:${rawQuery.trim().toLowerCase()}`
    const hit = this.searchCache.get(key)
    if (hit && Date.now() - hit.at < SEARCH_CACHE_TTL) return hit.tracks
    const tracks = (await this.searchSource('youtube', rawQuery, limit, cancelPrevious)).map((x) => x.track)
    this.searchCache.set(key, { at: Date.now(), tracks })
    return tracks
  }

  async findSoundCloudMatches(
    title: string,
    artist: string,
    targetDuration?: number,
    limit = 6
  ): Promise<MatchCandidate[]> {
    const q = `${artist.split(/[,&]/)[0]?.trim() || artist} ${cleanTrackTitle(title)}`.trim()
    const rows = await this.searchSource('soundcloud', q, 10, false)
    const scored = rows.map(({ track }) => ({
      id: track.id,
      source: 'soundcloud' as const,
      title: track.title,
      artist: track.artist,
      duration: track.duration,
      cover: track.cover,
      sourceUrl: track.sourceUrl as string,
      score: scoreCandidate(title, artist, targetDuration, track, false)
    }))
    scored.sort((a, b) => b.score - a.score)
    return scored.slice(0, limit)
  }

  async findYouTubeMatches(
    title: string,
    artist: string,
    targetDuration?: number,
    limit = 6
  ): Promise<MatchCandidate[]> {
    const q = `${artist.split(/[,&]/)[0]?.trim() || artist} ${cleanTrackTitle(title)} audio`.trim()
    const rows = await this.searchSource('youtube', q, 8, false)
    const scored = rows.map(({ track, raw }) => {
      const ch = raw.channel || raw.uploader || ''
      const isTopic = /\s*-\s*Topic$/i.test(ch)
      return {
        id: track.id,
        source: 'youtube' as const,
        title: track.title,
        artist: track.artist,
        duration: track.duration,
        cover: track.cover,
        sourceUrl: track.sourceUrl as string,
        score: scoreCandidate(title, artist, targetDuration, track, isTopic)
      }
    })
    scored.sort((a, b) => b.score - a.score)
    return scored.slice(0, limit)
  }

  resolveSoundCloudStream(sourceUrl: string): Promise<ResolvedStream> {
    return this.resolveBySource('soundcloud', sourceUrl)
  }

  resolveYouTubeStream(sourceUrl: string): Promise<ResolvedStream> {
    return this.resolveBySource('youtube', sourceUrl)
  }

  /** Finds the binary ahead of the first song. */
  async warmUp(): Promise<void> {
    if (!this.binPath) this.binPath = (await this.getStatus()).path ?? null
  }

  /** Forgets a link or a cached file that failed to play. */
  dropStream(sourceUrl: string): void {
    for (const source of ['soundcloud', 'youtube'] as const) {
      this.streamCache.delete(`${source}:${sourceUrl}`)
      const hash = sha1(`${source}:${sourceUrl}`).slice(0, 16)
      try {
        for (const f of fs.readdirSync(this.cacheDir)) {
          if (isFinishedFile(f, hash)) fs.rmSync(path.join(this.cacheDir, f), { force: true })
        }
      } catch {
        /* the file is in use or already gone */
      }
    }
  }

  async testYouTubeStream(): Promise<{ ok: boolean; message: string }> {
    try {
      const st = await this.resolveYouTubeStream('https://www.youtube.com/watch?v=dQw4w9WgXcQ')
      return { ok: true, message: `OK (${st.format ?? 'audio'}${st.bitrate ? ` • ${st.bitrate} kbps` : ''})` }
    } catch (e) {
      return { ok: false, message: (e as Error).message }
    }
  }

  private resolveBySource(source: 'soundcloud' | 'youtube', sourceUrl: string): Promise<ResolvedStream> {
    if (!isSourceUrl(source, sourceUrl)) return Promise.reject(new Error(`Not a ${source} link`))
    const key = `${source}:${sourceUrl}`
    const cached = this.streamCache.get(key)
    if (cached && cached.expiresAt > Date.now()) return Promise.resolve(cached.resolved)
    const inflight = this.inflightStreams.get(key)
    if (inflight) return inflight

    const promise = this.doResolve(source, sourceUrl)
      .then((resolved) => {
        this.streamCache.set(key, { resolved, expiresAt: Date.now() + (source === 'soundcloud' ? SC_LINK_TTL : STREAM_CACHE_TTL) })
        return resolved
      })
      .finally(() => {
        this.inflightStreams.delete(key)
      })
    this.inflightStreams.set(key, promise)
    return promise
  }

  private async doResolve(source: 'soundcloud' | 'youtube', sourceUrl: string): Promise<ResolvedStream> {
    if (source === 'youtube') {
      return this.resolveYouTubeToCache(sourceUrl)
    }

    const formatSel =
      'bestaudio[protocol^=http][protocol!=m3u8_native][protocol!=m3u8][ext=m4a]/' +
      'bestaudio[protocol^=http][protocol!=m3u8_native][protocol!=m3u8][ext=webm]/' +
      'bestaudio[protocol^=http][protocol!=m3u8_native][protocol!=m3u8]/bestaudio'

    const stdout = await this.runYtDlp(
      ['-f', formatSel, '--dump-json', '--no-playlist', '--no-warnings', '--', sourceUrl],
      30000
    )
    const firstLine = stdout.split(/\r?\n/).find((l) => l.trim().startsWith('{'))
    if (!firstLine) throw new Error('yt-dlp returned no stream info')

    const info = JSON.parse(firstLine) as YtDlpEntry
    const protocol = (info.protocol ?? '').toLowerCase()
    const ext = (info.ext ?? '').toLowerCase()
    const cover = pickSoundCloudCover(info)

    const meta = {
      duration: Number(info.duration) || undefined,
      codec: info.acodec && info.acodec !== 'none' ? info.acodec : undefined,
      bitrate: info.abr ? Math.round(info.abr) : undefined,
      sampleRate: info.asr || undefined,
      format: ext ? ext.toUpperCase() : undefined,
      cover
    }

    const isHls = protocol.includes('m3u8') || (info.url ?? '').includes('.m3u8')
    if (!isHls && info.url && /^https?:\/\//.test(info.url)) {
      const proxyUrl = registerProxyStream({
        url: info.url,
        headers: info.http_headers,
        contentType: AUDIO_MIME[ext] ?? 'audio/mpeg'
      })
      return { url: proxyUrl, isHls: false, ...meta }
    }

    const filePath = await this.downloadToCache(source, sourceUrl, sha1(`${source}:${sourceUrl}`).slice(0, 16))
    const actualExt = path.extname(filePath).slice(1).toUpperCase()
    return { url: toMediaUrl(filePath), isHls: false, ...meta, format: actualExt || meta.format }
  }

  private async resolveYouTubeToCache(sourceUrl: string): Promise<ResolvedStream> {
    fs.mkdirSync(this.cacheDir, { recursive: true })
    const hash = sha1(`youtube:${sourceUrl}`).slice(0, 16)
    const existing = fs.readdirSync(this.cacheDir).find((f) => isFinishedFile(f, hash))
    if (existing) {
      const cachedPath = path.join(this.cacheDir, existing)
      try {
        const now = new Date()
        fs.utimesSync(cachedPath, now, now)
      } catch {
        /* ignore */
      }
      const ext = path.extname(cachedPath).slice(1).toUpperCase()
      return {
        url: toMediaUrl(cachedPath),
        isHls: false,
        format: ext || undefined
      }
    }

    const template = path.join(this.cacheDir, `${hash}.%(ext)s`)
    const stdout = await this.runYtDlp(
      [
        ...this.ytAuthArgs(),
        ...this.ytJsArgs(),
        '-f',
        'bestaudio[ext=webm]/bestaudio[ext=m4a]/bestaudio',
        '--no-playlist',
        '--no-warnings',
        '-o',
        template,
        '--print',
        'after_move:%(filepath)s\t%(duration)s\t%(ext)s\t%(acodec)s\t%(abr)s\t%(asr)s',
        '--',
        sourceUrl
      ],
      60000
    )

    const line = stdout
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean)
      .pop()
    const [printedPath, durStr, extStr, acodecStr, abrStr, asrStr] = (line ?? '').split('\t')

    let filePath = printedPath && fs.existsSync(printedPath) ? printedPath : ''
    if (!filePath) {
      const produced = fs.readdirSync(this.cacheDir).find((f) => isFinishedFile(f, hash))
      if (!produced) throw new Error('Failed to cache YouTube audio stream')
      filePath = path.join(this.cacheDir, produced)
    }

    this.pruneCache()

    const actualExt = (extStr && extStr !== 'NA' ? extStr : path.extname(filePath).slice(1)).toLowerCase()
    const durNum = Number(durStr)
    const abrNum = Number(abrStr)
    const asrNum = Number(asrStr)
    const codec = acodecStr && acodecStr !== 'NA' && acodecStr !== 'none' ? acodecStr : undefined

    return {
      url: toMediaUrl(filePath),
      isHls: false,
      duration: Number.isFinite(durNum) && durNum > 0 ? durNum : undefined,
      format: actualExt ? actualExt.toUpperCase() : undefined,
      codec,
      bitrate: Number.isFinite(abrNum) && abrNum > 0 ? Math.round(abrNum) : undefined,
      sampleRate: Number.isFinite(asrNum) && asrNum > 0 ? asrNum : undefined
    }
  }

  /** Downloads a track directly into the offline folder with the chosen quality preset. */
  async downloadForOffline(
    source: 'soundcloud' | 'youtube',
    sourceUrl: string,
    destDir: string,
    fileStem: string,
    quality: 'economy' | 'high',
    signal?: AbortSignal
  ): Promise<{
    filePath: string
    duration?: number
    format?: string
    codec?: string
    bitrate?: number
    sampleRate?: number
  }> {
    if (!isSourceUrl(source, sourceUrl)) throw new Error(`Not a ${source} link`)
    fs.mkdirSync(destDir, { recursive: true })

    // Remove any stale partial or previous files for this stem
    try {
      for (const f of fs.readdirSync(destDir)) {
        if (f.startsWith(`${fileStem}.`)) fs.rmSync(path.join(destDir, f), { force: true })
      }
    } catch {
      /* ignore */
    }

    const formatSel =
      quality === 'economy'
        ? 'bestaudio[abr<=128]/bestaudio[ext=m4a]/bestaudio'
        : 'bestaudio[ext=m4a]/bestaudio[ext=webm]/bestaudio'
    const extra = source === 'youtube' ? [...this.ytAuthArgs(), ...this.ytJsArgs()] : []
    const template = path.join(destDir, `${fileStem}.%(ext)s`)

    const stdout = await this.runYtDlp(
      [
        ...extra,
        '-f',
        formatSel,
        '--http-chunk-size',
        '524288',
        '--retries',
        '3',
        '--fragment-retries',
        '3',
        '--no-playlist',
        '--no-warnings',
        '-o',
        template,
        '--print',
        'after_move:%(filepath)s\t%(duration)s\t%(ext)s\t%(acodec)s\t%(abr)s\t%(asr)s',
        '--',
        sourceUrl
      ],
      120_000,
      signal
    )

    const line = stdout
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean)
      .pop()
    const [printedPath, durStr, extStr, acodecStr, abrStr, asrStr] = (line ?? '').split('\t')

    let filePath = printedPath && fs.existsSync(printedPath) ? printedPath : ''
    if (!filePath) {
      const produced = fs.readdirSync(destDir).find((f) => isFinishedFile(f, fileStem))
      if (!produced) throw new Error('Failed to download offline audio file')
      filePath = path.join(destDir, produced)
    }

    const actualExt = (extStr && extStr !== 'NA' ? extStr : path.extname(filePath).slice(1)).toLowerCase()
    const durNum = Number(durStr)
    const abrNum = Number(abrStr)
    const asrNum = Number(asrStr)
    const codec = acodecStr && acodecStr !== 'NA' && acodecStr !== 'none' ? acodecStr : undefined

    return {
      filePath,
      duration: Number.isFinite(durNum) && durNum > 0 ? durNum : undefined,
      format: actualExt ? actualExt.toUpperCase() : undefined,
      codec,
      bitrate: Number.isFinite(abrNum) && abrNum > 0 ? Math.round(abrNum) : undefined,
      sampleRate: Number.isFinite(asrNum) && asrNum > 0 ? asrNum : undefined
    }
  }

  private async downloadToCache(source: 'soundcloud' | 'youtube', sourceUrl: string, hash: string): Promise<string> {
    fs.mkdirSync(this.cacheDir, { recursive: true })
    const existing = fs.readdirSync(this.cacheDir).find((f) => isFinishedFile(f, hash))
    if (existing) return path.join(this.cacheDir, existing)

    const extra = source === 'youtube' ? [...this.ytAuthArgs(), ...this.ytJsArgs()] : []
    const template = path.join(this.cacheDir, `${hash}.%(ext)s`)
    await this.runYtDlp([...extra, '-f', 'bestaudio', '--no-playlist', '--no-warnings', '-o', template, '--', sourceUrl], 90000)

    const produced = fs.readdirSync(this.cacheDir).find((f) => isFinishedFile(f, hash))
    if (!produced) throw new Error('Failed to cache audio stream')
    this.pruneCache()
    return path.join(this.cacheDir, produced)
  }

  private pruneCache(): void {
    try {
      const entries = fs
        .readdirSync(this.cacheDir)
        .map((name) => {
          const full = path.join(this.cacheDir, name)
          const st = fs.statSync(full)
          return { full, size: st.size, mtime: st.mtimeMs }
        })
        .sort((a, b) => a.mtime - b.mtime)

      let total = entries.reduce((sum, e) => sum + e.size, 0)
      while (total > MAX_CACHE_BYTES && entries.length > 0) {
        const oldest = entries.shift()
        if (!oldest) break
        fs.rmSync(oldest.full, { force: true })
        total -= oldest.size
      }
    } catch {
      /* ignore */
    }
  }
}
