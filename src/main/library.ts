import fs from 'fs'
import path from 'path'
import crypto from 'crypto'
import { parseFile } from 'music-metadata'
import type { LibraryFolder, LibrarySnapshot, ScanProgress, Track } from '../shared/types'
import { dataPath, readJson, writeJson } from './store'
import { toMediaUrl } from './protocol'

const AUDIO_EXT = new Set(['.mp3', '.flac', '.wav', '.ogg', '.oga', '.m4a', '.opus', '.aac'])
const IMG_EXT = new Set(['.jpg', '.jpeg', '.png', '.webp'])
const COVER_NAMES = ['cover', 'folder', 'front', 'album', 'albumart', 'albumartsmall', 'artwork']
const PARSE_CONCURRENCY = 4

interface StoredTrack extends Track {
  mtime: number
  size: number
  coverFile?: string
}

interface LibraryData {
  version: number
  folders: LibraryFolder[]
  tracks: StoredTrack[]
}

type ProgressFn = (p: ScanProgress) => void

const sha1 = (s: string | Uint8Array): string => crypto.createHash('sha1').update(s).digest('hex')
const norm = (p: string): string => {
  const n = path.normalize(p)
  return process.platform === 'win32' ? n.toLowerCase() : n
}
const isInside = (file: string, folder: string): boolean => {
  const f = norm(folder)
  const p = norm(file)
  return p === f || p.startsWith(f.endsWith(path.sep) ? f : f + path.sep)
}

async function walk(dir: string, out: string[], depth = 0): Promise<void> {
  if (depth > 24) return
  let entries: fs.Dirent[]
  try {
    entries = await fs.promises.readdir(dir, { withFileTypes: true })
  } catch {
    return
  }
  for (const e of entries) {
    const full = path.join(dir, e.name)
    if (e.isDirectory()) {
      if (!e.name.startsWith('.') && e.name !== '$RECYCLE.BIN' && e.name !== 'System Volume Information') {
        await walk(full, out, depth + 1)
      }
    } else if (e.isFile() && AUDIO_EXT.has(path.extname(e.name).toLowerCase())) {
      out.push(full)
    }
  }
}

export class Library {
  private file = dataPath('library.json')
  private coversDir = dataPath('covers')
  private data: LibraryData
  private allowed = new Set<string>()
  private scanning: Promise<LibrarySnapshot> | null = null

  constructor() {
    this.data = readJson<LibraryData>(this.file, { version: 1, folders: [], tracks: [] })
    fs.mkdirSync(this.coversDir, { recursive: true })
    this.rebuildAllowed()
  }

  private save(): void {
    writeJson(this.file, this.data)
  }

  private rebuildAllowed(): void {
    this.allowed = new Set(this.data.tracks.map((t) => norm(t.path ?? '')))
  }

  /** Only library files and cached covers can be served through the media protocol. */
  isAllowed(filePath: string): boolean {
    if (this.allowed.has(norm(filePath))) return true
    return isInside(filePath, this.coversDir)
  }

  snapshot(): LibrarySnapshot {
    return {
      folders: this.data.folders,
      tracks: this.data.tracks.map(({ mtime: _m, size: _s, coverFile, ...t }) => ({
        ...t,
        url: t.path ? toMediaUrl(t.path) : undefined,
        cover: coverFile ? toMediaUrl(coverFile) : undefined
      }))
    }
  }

  async addFolders(paths: string[], onProgress: ProgressFn): Promise<LibrarySnapshot> {
    const added: string[] = []
    for (const p of paths) {
      if (this.data.folders.some((f) => norm(f.path) === norm(p))) continue
      this.data.folders.push({ path: p, addedAt: Date.now(), trackCount: 0 })
      added.push(p)
    }
    this.save()
    if (added.length === 0) return this.snapshot()
    return this.scan(onProgress, added)
  }

  removeFolder(folder: string): LibrarySnapshot {
    this.data.folders = this.data.folders.filter((f) => norm(f.path) !== norm(folder))
    const stillCovered = (p: string): boolean => this.data.folders.some((f) => isInside(p, f.path))
    this.data.tracks = this.data.tracks.filter((t) => !t.path || !isInside(t.path, folder) || stillCovered(t.path))
    this.save()
    this.rebuildAllowed()
    return this.snapshot()
  }

  scan(onProgress: ProgressFn, only?: string[]): Promise<LibrarySnapshot> {
    if (this.scanning) return this.scanning
    this.scanning = this.doScan(onProgress, only).finally(() => {
      this.scanning = null
    })
    return this.scanning
  }

  private async doScan(onProgress: ProgressFn, only?: string[]): Promise<LibrarySnapshot> {
    const folders = only ?? this.data.folders.map((f) => f.path)
    onProgress({ phase: 'listing', scanned: 0, total: 0 })

    const files: string[] = []
    for (const f of folders) await walk(f, files)

    const existing = new Map(this.data.tracks.map((t) => [norm(t.path ?? ''), t]))
    const result = new Map<string, StoredTrack>()
    const dirCovers = new Map<string, Promise<string | undefined>>()
    const total = files.length
    let scanned = 0
    let cursor = 0
    let lastEmit = 0

    const worker = async (): Promise<void> => {
      while (cursor < files.length) {
        const file = files[cursor++]
        try {
          const st = await fs.promises.stat(file)
          const prev = existing.get(norm(file))
          if (prev && prev.mtime === st.mtimeMs && prev.size === st.size) {
            result.set(norm(file), prev)
          } else {
            result.set(norm(file), await this.readTrack(file, st, prev, dirCovers))
          }
        } catch {
          /* unreadable file - skip */
        }
        scanned++
        const now = Date.now()
        if (now - lastEmit > 120) {
          lastEmit = now
          onProgress({ phase: 'reading', scanned, total, current: path.basename(file) })
        }
      }
    }
    await Promise.all(Array.from({ length: PARSE_CONCURRENCY }, worker))

    const inScanned = (p: string): boolean => folders.some((f) => isInside(p, f))
    const kept = this.data.tracks.filter((t) => !t.path || !inScanned(t.path))
    this.data.tracks = [...kept, ...result.values()]
    for (const f of this.data.folders) {
      f.trackCount = this.data.tracks.filter((t) => t.path && isInside(t.path, f.path)).length
    }
    this.save()
    this.rebuildAllowed()
    onProgress({ phase: 'done', scanned: total, total })
    return this.snapshot()
  }

  private async readTrack(
    file: string,
    st: fs.Stats,
    prev: StoredTrack | undefined,
    dirCovers: Map<string, Promise<string | undefined>>
  ): Promise<StoredTrack> {
    const ext = path.extname(file)
    const track: StoredTrack = {
      id: 'local:' + sha1(norm(file)).slice(0, 16),
      source: 'local',
      title: path.basename(file, ext),
      artist: 'Unknown Artist',
      album: path.basename(path.dirname(file)),
      duration: 0,
      path: file,
      addedAt: prev?.addedAt ?? Date.now(),
      mtime: st.mtimeMs,
      size: st.size,
      format: ext.slice(1).toUpperCase()
    }

    try {
      const meta = await parseFile(file, { duration: true })
      const c = meta.common
      const f = meta.format
      if (c.title) track.title = c.title
      if (c.artist) track.artist = c.artist
      else if (c.albumartist) track.artist = c.albumartist
      if (!c.title && !c.artist) {
        // "Artist - Title.mp3" fallback
        const parts = track.title.split(' - ')
        if (parts.length >= 2) {
          track.artist = parts[0].trim()
          track.title = parts.slice(1).join(' - ').trim()
        }
      }
      if (c.album) track.album = c.album
      if (c.albumartist) track.albumArtist = c.albumartist
      track.duration = f.duration ?? 0
      track.bitrate = f.bitrate ? Math.round(f.bitrate / 1000) : undefined
      track.sampleRate = f.sampleRate
      track.lossless = f.lossless
      track.codec = f.codec
      track.year = c.year
      track.trackNo = c.track?.no ?? undefined
      track.discNo = c.disk?.no ?? undefined

      const pictures = c.picture ?? []
      const pic = pictures.find((p) => /front/i.test(p.type ?? '')) ?? pictures[0]
      if (pic && pic.data?.length) {
        const imgExt = pic.format.includes('png') ? '.png' : pic.format.includes('webp') ? '.webp' : '.jpg'
        const out = path.join(this.coversDir, sha1(pic.data) + imgExt)
        if (!fs.existsSync(out)) {
          try {
            await fs.promises.writeFile(out, pic.data)
          } catch {
            /* concurrent write of the same cover - ignore */
          }
        }
        track.coverFile = out
      }
    } catch {
      /* tags unreadable - keep filename-based defaults */
    }

    if (!track.coverFile) {
      const dir = path.dirname(file)
      let p = dirCovers.get(dir)
      if (!p) {
        p = this.folderCover(dir)
        dirCovers.set(dir, p)
      }
      track.coverFile = await p
    }
    return track
  }

  /** Looks for cover.jpg / folder.png / ... next to the audio file and caches a copy. */
  private async folderCover(dir: string): Promise<string | undefined> {
    let names: string[]
    try {
      names = await fs.promises.readdir(dir)
    } catch {
      return undefined
    }
    const images = names.filter((n) => IMG_EXT.has(path.extname(n).toLowerCase()))
    if (images.length === 0) return undefined
    const pick =
      images.find((n) => COVER_NAMES.includes(path.basename(n, path.extname(n)).toLowerCase())) ??
      (images.length === 1 ? images[0] : undefined)
    if (!pick) return undefined
    const out = path.join(this.coversDir, sha1('dir:' + norm(dir)) + path.extname(pick).toLowerCase())
    try {
      if (!fs.existsSync(out)) await fs.promises.copyFile(path.join(dir, pick), out)
      return out
    } catch {
      return undefined
    }
  }
}
