import crypto from 'crypto'
import { app } from 'electron'
import fs from 'fs'
import path from 'path'
import type {
  LyricsResult,
  OfflineEntry,
  OfflineJob,
  OfflineSettings,
  OfflineSnapshot,
  ResolvedStream,
  Track
} from '../shared/types'
import { MEDIA_SCHEME, toMediaUrl } from './protocol'
import { readJson, writeJson } from './store'
import type { YtDlpService } from './ytdlp'

const MAX_QUEUE = 500
const CONCURRENCY = 2
const MAX_COVER_BYTES = 3 * 1024 * 1024

interface OfflineManifest {
  settings: OfflineSettings
  entries: Record<string, OfflineEntry>
}

const DEFAULT_SETTINGS: OfflineSettings = {
  offlineMode: false,
  quality: 'economy',
  autoDownloadLikes: false
}

const sha1 = (s: string): string => crypto.createHash('sha1').update(s).digest('hex').slice(0, 16)

const normPath = (p: string): string => {
  const n = path.normalize(p)
  return process.platform === 'win32' ? n.toLowerCase() : n
}

const normTextKey = (artist: string, title: string): string =>
  `${(artist || '').toLowerCase().replace(/[^a-z0-9а-яё]+/gi, '')}|${(title || '').toLowerCase().replace(/[^a-z0-9а-яё]+/gi, '')}`

function unwrapCoverUrl(raw?: string): string | null {
  if (!raw) return null
  if (/^https:\/\//i.test(raw)) return raw
  if (raw.startsWith(`${MEDIA_SCHEME}://image/`)) {
    try {
      const u = new URL(raw).searchParams.get('u')
      if (u && /^https:\/\//i.test(u)) return u
    } catch {
      return null
    }
  }
  return null
}

function extFromContentType(ct: string | null, url: string): string {
  const low = (ct || '').toLowerCase()
  if (low.includes('png')) return '.png'
  if (low.includes('webp')) return '.webp'
  if (low.includes('gif')) return '.gif'
  if (low.includes('jpeg') || low.includes('jpg')) return '.jpg'
  try {
    const ext = path.extname(new URL(url).pathname).toLowerCase()
    if (ext === '.png' || ext === '.webp' || ext === '.gif' || ext === '.jpg' || ext === '.jpeg') {
      return ext === '.jpeg' ? '.jpg' : ext
    }
  } catch {
    /* ignore */
  }
  return '.jpg'
}

function isInsideDir(filePath: string, dirPath: string): boolean {
  const rel = path.relative(normPath(dirPath), normPath(filePath))
  return Boolean(rel) && !rel.startsWith('..') && !path.isAbsolute(rel)
}

export interface OfflineDeps {
  ytdlp: YtDlpService
  resolveSource: (track: Track) => Promise<{ source: 'soundcloud' | 'youtube'; sourceUrl: string; cover?: string }>
  resolveAlternateSource?: (
    track: Track,
    failedSource: 'soundcloud' | 'youtube'
  ) => Promise<{ source: 'soundcloud' | 'youtube'; sourceUrl: string; cover?: string } | null>
  fetchLyrics: (req: { artist: string; title: string; album?: string; duration?: number }) => Promise<LyricsResult>
  onUpdated?: (snapshot: OfflineSnapshot) => void
}

export class OfflineService {
  private readonly rootDir: string
  private readonly audioDir: string
  private readonly coversDir: string
  private readonly lyricsDir: string
  private readonly manifestFile: string

  private settings: OfflineSettings = { ...DEFAULT_SETTINGS }
  private entries: Record<string, OfflineEntry> = {}
  private queue: OfflineJob[] = []
  private activeControllers = new Map<string, AbortController>()
  private runningCount = 0
  private emitTimer: ReturnType<typeof setTimeout> | null = null
  private disposed = false

  constructor(private readonly deps: OfflineDeps) {
    this.rootDir = path.join(app.getPath('userData'), 'offline')
    this.audioDir = path.join(this.rootDir, 'audio')
    this.coversDir = path.join(this.rootDir, 'covers')
    this.lyricsDir = path.join(this.rootDir, 'lyrics')
    this.manifestFile = path.join(this.rootDir, 'manifest.json')
    this.load()
  }

  private load(): void {
    fs.mkdirSync(this.audioDir, { recursive: true })
    fs.mkdirSync(this.coversDir, { recursive: true })
    fs.mkdirSync(this.lyricsDir, { recursive: true })

    // Clean stray partial download files left from an earlier crash/exit
    try {
      for (const f of fs.readdirSync(this.audioDir)) {
        if (/\.(part|ytdl|temp)\b|\.part-/i.test(f)) {
          fs.rmSync(path.join(this.audioDir, f), { force: true })
        }
      }
    } catch {
      /* ignore */
    }

    const raw = readJson<Partial<OfflineManifest>>(this.manifestFile, {})
    if (raw.settings) {
      this.settings = {
        offlineMode: Boolean(raw.settings.offlineMode),
        quality: raw.settings.quality === 'high' ? 'high' : 'economy',
        autoDownloadLikes: Boolean(raw.settings.autoDownloadLikes)
      }
    }

    let dirty = false
    const next: Record<string, OfflineEntry> = {}
    for (const [id, entry] of Object.entries(raw.entries ?? {})) {
      if (!entry?.audioPath || !isInsideDir(entry.audioPath, this.audioDir) || !fs.existsSync(entry.audioPath)) {
        dirty = true
        continue
      }
      const clean: OfflineEntry = { ...entry }
      if (clean.coverPath && (!isInsideDir(clean.coverPath, this.coversDir) || !fs.existsSync(clean.coverPath))) {
        delete clean.coverPath
        delete clean.coverUrl
        dirty = true
      } else if (clean.coverPath) {
        clean.coverUrl = toMediaUrl(clean.coverPath)
      }
      if (clean.lyricsPath && (!isInsideDir(clean.lyricsPath, this.lyricsDir) || !fs.existsSync(clean.lyricsPath))) {
        delete clean.lyricsPath
        dirty = true
      }
      try {
        const size = fs.statSync(clean.audioPath).size
        if (size <= 0) {
          fs.rmSync(clean.audioPath, { force: true })
          dirty = true
          continue
        }
        clean.sizeBytes = size
      } catch {
        dirty = true
        continue
      }
      next[id] = clean
    }
    this.entries = next
    if (dirty) this.save()
  }

  private save(): void {
    try {
      const data: OfflineManifest = { settings: this.settings, entries: this.entries }
      writeJson(this.manifestFile, data)
    } catch {
      /* ignore write failures */
    }
  }

  isOfflineFile(filePath: string): boolean {
    if (!filePath) return false
    return isInsideDir(filePath, this.audioDir) || isInsideDir(filePath, this.coversDir)
  }

  getSettings(): OfflineSettings {
    return { ...this.settings }
  }

  isOfflineMode(): boolean {
    return this.settings.offlineMode
  }

  setSettings(patch: Partial<OfflineSettings>): OfflineSnapshot {
    this.settings = {
      offlineMode: typeof patch.offlineMode === 'boolean' ? patch.offlineMode : this.settings.offlineMode,
      quality: patch.quality === 'high' ? 'high' : patch.quality === 'economy' ? 'economy' : this.settings.quality,
      autoDownloadLikes:
        typeof patch.autoDownloadLikes === 'boolean' ? patch.autoDownloadLikes : this.settings.autoDownloadLikes
    }
    this.save()
    this.emitNow()
    return this.getSnapshot()
  }

  getSnapshot(): OfflineSnapshot {
    const entries = Object.values(this.entries)
      .map((e) => ({
        ...e,
        coverUrl: e.coverPath && fs.existsSync(e.coverPath) ? toMediaUrl(e.coverPath) : undefined
      }))
      .sort((a, b) => b.downloadedAt - a.downloadedAt)
    const totalBytes = entries.reduce((sum, e) => sum + (e.sizeBytes || 0), 0)
    return {
      entries,
      queue: this.queue.map((j) => ({ ...j })),
      settings: { ...this.settings },
      totalBytes
    }
  }

  getLocalStream(trackId: string): ResolvedStream | null {
    const entry = this.entries[trackId]
    if (!entry || !fs.existsSync(entry.audioPath)) return null
    return {
      url: toMediaUrl(entry.audioPath),
      isHls: false,
      duration: entry.duration ?? (entry.track.duration || undefined),
      format: entry.format,
      codec: entry.codec,
      bitrate: entry.bitrate,
      sampleRate: entry.sampleRate,
      cover: entry.coverPath && fs.existsSync(entry.coverPath) ? toMediaUrl(entry.coverPath) : undefined
    }
  }

  getLocalLyrics(req: { artist: string; title: string; album?: string; duration?: number }): LyricsResult | null {
    const key = normTextKey(req.artist, req.title)
    if (!key || key === '|') return null
    const targetDur = req.duration && req.duration > 0 ? req.duration : 0
    for (const entry of Object.values(this.entries)) {
      if (!entry.lyricsPath || !fs.existsSync(entry.lyricsPath)) continue
      if (normTextKey(entry.track.artist, entry.track.title) !== key) continue
      if (targetDur > 0 && entry.track.duration > 0 && Math.abs(entry.track.duration - targetDur) > 15) continue
      try {
        return JSON.parse(fs.readFileSync(entry.lyricsPath, 'utf8')) as LyricsResult
      } catch {
        return null
      }
    }
    return null
  }

  private pendingTracks = new Map<string, Track>()

  downloadTracks(tracks: Track[]): OfflineSnapshot {
    let added = false
    for (const tr of tracks) {
      if (!tr?.id || tr.source === 'local') continue
      const existing = this.entries[tr.id]
      if (existing && fs.existsSync(existing.audioPath)) continue
      const existingJob = this.queue.find((j) => j.id === tr.id)
      if (existingJob) {
        if (existingJob.status === 'error') {
          existingJob.status = 'queued'
          existingJob.error = undefined
          existingJob.queuedAt = Date.now()
          this.pendingTracks.set(tr.id, tr)
          added = true
        }
        continue
      }
      if (this.queue.length >= MAX_QUEUE) break
      this.pendingTracks.set(tr.id, tr)
      this.queue.push({
        id: tr.id,
        title: tr.title,
        artist: tr.artist,
        cover: tr.cover,
        status: 'queued',
        queuedAt: Date.now()
      })
      added = true
    }
    if (added) {
      this.emitSoon()
      this.pump()
    }
    return this.getSnapshot()
  }

  removeTrack(id: string): OfflineSnapshot {
    this.removeInternal(id)
    this.save()
    this.emitNow()
    return this.getSnapshot()
  }

  removeTracks(ids: string[]): OfflineSnapshot {
    for (const id of ids) this.removeInternal(id)
    this.save()
    this.emitNow()
    return this.getSnapshot()
  }

  private removeInternal(id: string): void {
    const ac = this.activeControllers.get(id)
    if (ac) {
      ac.abort()
      this.activeControllers.delete(id)
    }
    this.pendingTracks.delete(id)
    this.queue = this.queue.filter((j) => j.id !== id)
    const entry = this.entries[id]
    if (!entry) return
    for (const f of [entry.audioPath, entry.coverPath, entry.lyricsPath]) {
      if (!f) continue
      try {
        if (fs.existsSync(f)) fs.rmSync(f, { force: true })
      } catch {
        /* ignore if temporarily locked */
      }
    }
    delete this.entries[id]
  }

  retryFailed(): OfflineSnapshot {
    let changed = false
    for (const job of this.queue) {
      if (job.status === 'error' && this.pendingTracks.has(job.id)) {
        job.status = 'queued'
        job.error = undefined
        job.queuedAt = Date.now()
        changed = true
      }
    }
    if (changed) {
      this.emitSoon()
      this.pump()
    }
    return this.getSnapshot()
  }

  cancelAll(): OfflineSnapshot {
    for (const ac of this.activeControllers.values()) ac.abort()
    this.activeControllers.clear()
    this.pendingTracks.clear()
    this.queue = []
    this.emitNow()
    return this.getSnapshot()
  }

  clearAll(): OfflineSnapshot {
    for (const ac of this.activeControllers.values()) ac.abort()
    this.activeControllers.clear()
    this.pendingTracks.clear()
    this.queue = []
    for (const dir of [this.audioDir, this.coversDir, this.lyricsDir]) {
      try {
        for (const f of fs.readdirSync(dir)) {
          fs.rmSync(path.join(dir, f), { force: true })
        }
      } catch {
        /* ignore */
      }
    }
    this.entries = {}
    this.save()
    this.emitNow()
    return this.getSnapshot()
  }

  dispose(): void {
    this.disposed = true
    if (this.emitTimer) {
      clearTimeout(this.emitTimer)
      this.emitTimer = null
    }
    for (const ac of this.activeControllers.values()) ac.abort()
    this.activeControllers.clear()
  }

  private emitSoon(): void {
    if (this.emitTimer || this.disposed) return
    this.emitTimer = setTimeout(() => {
      this.emitTimer = null
      this.emitNow()
    }, 120)
  }

  private emitNow(): void {
    if (this.disposed) return
    this.deps.onUpdated?.(this.getSnapshot())
  }

  private pump(): void {
    while (this.runningCount < CONCURRENCY && !this.disposed) {
      const job = this.queue.find((j) => j.status === 'queued')
      if (!job) break
      const track = this.pendingTracks.get(job.id)
      if (!track) {
        this.queue = this.queue.filter((j) => j.id !== job.id)
        continue
      }
      this.runningCount++
      job.status = 'downloading'
      job.error = undefined
      this.emitSoon()
      void this.runJob(job, track).finally(() => {
        this.runningCount--
        this.activeControllers.delete(job.id)
        this.pump()
      })
    }
  }

  private async runJob(job: OfflineJob, track: Track): Promise<void> {
    const ac = new AbortController()
    this.activeControllers.set(job.id, ac)
    const stem = sha1(track.id)
    const quality = this.settings.quality

    try {
      let resolved = await this.deps.resolveSource(track)
      if (ac.signal.aborted || this.disposed) return

      let dl: Awaited<ReturnType<YtDlpService['downloadForOffline']>>
      try {
        dl = await this.deps.ytdlp.downloadForOffline(
          resolved.source,
          resolved.sourceUrl,
          this.audioDir,
          stem,
          quality,
          ac.signal
        )
      } catch (primaryErr) {
        if (ac.signal.aborted || (primaryErr as Error).name === 'AbortError' || this.disposed) throw primaryErr
        const alt = this.deps.resolveAlternateSource
          ? await this.deps.resolveAlternateSource(track, resolved.source).catch(() => null)
          : null
        if (!alt || ac.signal.aborted || this.disposed) throw primaryErr
        resolved = alt
        dl = await this.deps.ytdlp.downloadForOffline(
          alt.source,
          alt.sourceUrl,
          this.audioDir,
          stem,
          quality,
          ac.signal
        )
      }
      if (ac.signal.aborted || this.disposed) {
        try {
          fs.rmSync(dl.filePath, { force: true })
        } catch {
          /* ignore */
        }
        return
      }

      const audioSize = fs.statSync(dl.filePath).size
      if (audioSize <= 0) throw new Error('Скачан пустой файл')

      // Cover image (best effort, non-fatal)
      let coverPath: string | undefined
      let coverBytes = 0
      const coverHttp = unwrapCoverUrl(resolved.cover ?? track.cover)
      if (coverHttp) {
        try {
          const res = await fetch(coverHttp, {
            signal: AbortSignal.any([ac.signal, AbortSignal.timeout(10_000)])
          })
          if (res.ok) {
            const len = Number(res.headers.get('content-length') || 0)
            if (!len || len <= MAX_COVER_BYTES) {
              const buf = Buffer.from(await res.arrayBuffer())
              if (buf.length > 0 && buf.length <= MAX_COVER_BYTES) {
                const ext = extFromContentType(res.headers.get('content-type'), coverHttp)
                const target = path.join(this.coversDir, `${stem}${ext}`)
                fs.writeFileSync(target, buf)
                coverPath = target
                coverBytes = buf.length
              }
            }
          }
        } catch {
          /* non-fatal */
        }
      }

      // Lyrics cache (best effort, non-fatal)
      let lyricsPath: string | undefined
      let lyricsBytes = 0
      if (!ac.signal.aborted && !this.disposed) {
        try {
          const lyr = await this.deps.fetchLyrics({
            artist: track.artist,
            title: track.title,
            album: track.album,
            duration: dl.duration ?? (track.duration || undefined)
          })
          if (lyr.source === 'lrclib' && (lyr.synced || lyr.plain || lyr.instrumental)) {
            const target = path.join(this.lyricsDir, `${stem}.json`)
            const payload = JSON.stringify(lyr)
            fs.writeFileSync(target, payload, 'utf8')
            lyricsPath = target
            lyricsBytes = Buffer.byteLength(payload, 'utf8')
          }
        } catch {
          /* non-fatal */
        }
      }

      const { url: _u, ...cleanTrack } = track
      const entry: OfflineEntry = {
        id: track.id,
        track: {
          ...cleanTrack,
          duration: cleanTrack.duration || dl.duration || 0,
          matchedSource: resolved.source,
          matchedSourceUrl: resolved.sourceUrl
        },
        audioPath: dl.filePath,
        coverPath,
        coverUrl: coverPath ? toMediaUrl(coverPath) : undefined,
        lyricsPath,
        sizeBytes: audioSize + coverBytes + lyricsBytes,
        quality,
        format: dl.format,
        codec: dl.codec,
        bitrate: dl.bitrate,
        sampleRate: dl.sampleRate,
        duration: dl.duration,
        downloadedAt: Date.now()
      }

      this.entries[track.id] = entry
      this.pendingTracks.delete(track.id)
      this.queue = this.queue.filter((j) => j.id !== track.id)
      this.save()
      this.emitNow()
    } catch (err) {
      if (ac.signal.aborted || (err as Error).name === 'AbortError' || this.disposed) {
        this.queue = this.queue.filter((j) => j.id !== job.id)
        this.pendingTracks.delete(job.id)
        this.emitSoon()
        return
      }
      job.status = 'error'
      job.error = (err as Error).message?.slice(0, 180) || 'Ошибка загрузки'
      this.emitNow()
    }
  }
}
