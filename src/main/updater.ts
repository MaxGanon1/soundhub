import { spawn } from 'child_process'
import crypto from 'crypto'
import { shell } from 'electron'
import fs from 'fs'
import path from 'path'
import type { UpdateCheckResult, UpdateDownloadProgress, UpdateManifest } from '../shared/types'
import { dataPath } from './store'

export function isNewerVersion(latest: string, current: string): boolean {
  const parse = (v: string): number[] =>
    v
      .trim()
      .replace(/^v/i, '')
      .split('.')
      .map((n) => parseInt(n, 10) || 0)
  const a = parse(latest)
  const b = parse(current)
  const len = Math.max(a.length, b.length)
  for (let i = 0; i < len; i++) {
    const av = a[i] ?? 0
    const bv = b[i] ?? 0
    if (av !== bv) return av > bv
  }
  return false
}

function normalizeManifestUrl(rawUrl: string): string {
  const trimmed = rawUrl.trim()
  if (!trimmed) return ''
  if (/\.json(\?.*)?$/i.test(trimmed)) return trimmed
  return trimmed.replace(/\/+$/, '') + '/latest.json'
}

export async function checkForUpdates(currentVersion: string, rawUrl: string): Promise<UpdateCheckResult> {
  const url = normalizeManifestUrl(rawUrl)
  if (!url) {
    return {
      currentVersion,
      latestVersion: currentVersion,
      updateAvailable: false,
      notConfigured: true
    }
  }
  if (!/^https?:\/\//i.test(url)) {
    return {
      currentVersion,
      latestVersion: currentVersion,
      updateAvailable: false,
      error: 'Update URL must start with https:// or http://'
    }
  }

  try {
    const res = await fetch(url, {
      headers: { Accept: 'application/json', 'Cache-Control': 'no-cache' },
      signal: AbortSignal.timeout(10000)
    })
    if (!res.ok) throw new Error(`HTTP ${res.status}`)
    const data = (await res.json()) as Partial<UpdateManifest>
    if (!data?.version || !data.downloadUrl || !/^https?:\/\//i.test(data.downloadUrl)) {
      throw new Error('Invalid update manifest (missing version or downloadUrl)')
    }
    const manifest: UpdateManifest = {
      version: String(data.version).replace(/^v/i, ''),
      releaseDate: data.releaseDate,
      downloadUrl: data.downloadUrl,
      sha256: data.sha256,
      sizeBytes: typeof data.sizeBytes === 'number' ? data.sizeBytes : undefined,
      notes: Array.isArray(data.notes) ? data.notes.map(String) : [],
      history: Array.isArray(data.history) ? data.history : [],
      socialEnabled: typeof data.socialEnabled === 'boolean' ? data.socialEnabled : undefined,
      socialDisabledReason: typeof data.socialDisabledReason === 'string' ? data.socialDisabledReason : undefined
    }
    return {
      currentVersion,
      latestVersion: manifest.version,
      updateAvailable: isNewerVersion(manifest.version, currentVersion),
      manifest
    }
  } catch (err) {
    return {
      currentVersion,
      latestVersion: currentVersion,
      updateAvailable: false,
      error: (err as Error).message
    }
  }
}

export function cleanupOldUpdates(keepFile?: string): void {
  const dir = dataPath('updates')
  if (!fs.existsSync(dir)) return
  const keepName = keepFile ? path.basename(keepFile).toLowerCase() : null
  try {
    for (const name of fs.readdirSync(dir)) {
      if (!/\.(exe|part|cmd)$/i.test(name)) continue
      if (keepName && name.toLowerCase() === keepName) continue
      try {
        fs.rmSync(path.join(dir, name), { force: true })
      } catch {
        /* file may still be locked by installer */
      }
    }
  } catch {
    /* ignore */
  }
}

async function fileSha256(filePath: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const hash = crypto.createHash('sha256')
    const stream = fs.createReadStream(filePath)
    stream.on('data', (chunk) => hash.update(chunk))
    stream.on('end', () => resolve(hash.digest('hex').toLowerCase()))
    stream.on('error', reject)
  })
}

export async function downloadUpdateFile(
  manifest: UpdateManifest,
  onProgress: (p: UpdateDownloadProgress) => void
): Promise<{ ok: boolean; filePath?: string; error?: string }> {
  const safeVersion = manifest.version.replace(/[^0-9a-zA-Z._-]/g, '') || 'latest'
  const dir = dataPath('updates')
  fs.mkdirSync(dir, { recursive: true })
  const dest = path.join(dir, `SoundHub Setup ${safeVersion}.exe`)
  const tmp = `${dest}.part`

  // Reuse already-downloaded verified installer if present
  if (fs.existsSync(dest)) {
    try {
      if (!manifest.sha256) {
        cleanupOldUpdates(dest)
        onProgress({ phase: 'ready', received: 0, total: 0, percent: 100 })
        return { ok: true, filePath: dest }
      }
      const actual = await fileSha256(dest)
      if (actual === manifest.sha256.trim().toLowerCase()) {
        cleanupOldUpdates(dest)
        onProgress({ phase: 'ready', received: 0, total: 0, percent: 100 })
        return { ok: true, filePath: dest }
      }
    } catch {
      /* re-download */
    }
  }

  cleanupOldUpdates()

  try {
    const res = await fetch(manifest.downloadUrl, { redirect: 'follow' })
    if (!res.ok || !res.body) throw new Error(`Download failed (HTTP ${res.status})`)

    const total = Number(res.headers.get('content-length')) || manifest.sizeBytes || 0
    let received = 0
    let lastEmit = 0
    const hasher = crypto.createHash('sha256')
    const out = fs.createWriteStream(tmp)
    const reader = res.body.getReader()

    while (true) {
      const { done, value } = await reader.read()
      if (done) break
      if (value) {
        received += value.byteLength
        hasher.update(value)
        if (!out.write(value)) {
          await new Promise<void>((resolve) => out.once('drain', resolve))
        }
        const now = Date.now()
        if (now - lastEmit > 150) {
          lastEmit = now
          onProgress({
            phase: 'downloading',
            received,
            total,
            percent: total > 0 ? Math.min(99, Math.round((received / total) * 100)) : 0
          })
        }
      }
    }

    await new Promise<void>((resolve, reject) => {
      out.end(() => resolve())
      out.on('error', reject)
    })

    onProgress({ phase: 'verifying', received, total: total || received, percent: 100 })
    if (manifest.sha256) {
      const actual = hasher.digest('hex').toLowerCase()
      const expected = manifest.sha256.trim().toLowerCase()
      if (actual !== expected) {
        fs.rmSync(tmp, { force: true })
        throw new Error('SHA-256 checksum mismatch — download aborted')
      }
    }

    fs.renameSync(tmp, dest)
    onProgress({ phase: 'ready', received, total: total || received, percent: 100 })
    return { ok: true, filePath: dest }
  } catch (err) {
    fs.rmSync(tmp, { force: true })
    const message = (err as Error).message
    onProgress({ phase: 'error', received: 0, total: 0, percent: 0, error: message })
    return { ok: false, error: message }
  }
}

export function launchSilentInstaller(filePath: string, relaunch: boolean): { ok: boolean; error?: string } {
  try {
    if (!fs.existsSync(filePath)) return { ok: false, error: 'Installer file not found' }
    const dir = dataPath('updates')
    fs.mkdirSync(dir, { recursive: true })
    const scriptPath = path.join(dir, 'apply-update.cmd')
    const lines = [
      '@echo off',
      'ping -n 3 127.0.0.1 >nul',
      `start "" /wait "${filePath}" /S`,
      'ping -n 2 127.0.0.1 >nul',
      relaunch ? `start "" "${process.execPath}"` : 'rem no relaunch',
      'del /f /q "%~f0"'
    ]
    fs.writeFileSync(scriptPath, lines.join('\r\n') + '\r\n', 'utf8')
    const child = spawn('cmd.exe', ['/c', scriptPath], {
      detached: true,
      windowsHide: true,
      stdio: 'ignore'
    })
    child.unref()
    return { ok: true }
  } catch (err) {
    return { ok: false, error: (err as Error).message }
  }
}

export async function downloadAndInstallUpdate(
  manifest: UpdateManifest,
  onProgress: (p: UpdateDownloadProgress) => void
): Promise<{ ok: boolean; filePath?: string; error?: string }> {
  const res = await downloadUpdateFile(manifest, onProgress)
  if (!res.ok || !res.filePath) return res
  const launch = launchSilentInstaller(res.filePath, true)
  if (!launch.ok) {
    const openErr = await shell.openPath(res.filePath)
    if (openErr) {
      const child = spawn(res.filePath, ['/S'], { detached: true, stdio: 'ignore' })
      child.unref()
    }
  }
  return { ok: true, filePath: res.filePath }
}
