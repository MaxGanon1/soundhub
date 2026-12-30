import { spawn } from 'child_process'
import crypto from 'crypto'
import { app, shell } from 'electron'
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

const DOWNLOAD_HOSTS = ['github.com', 'objects.githubusercontent.com', 'release-assets.githubusercontent.com']
const DOWNLOAD_DOMAINS = ['github.io', 'soundhubapp.com']

function isAllowedDownloadUrl(raw: unknown): boolean {
  if (typeof raw !== 'string') return false
  try {
    const u = new URL(raw)
    const host = u.hostname.toLowerCase()
    return (
      u.protocol === 'https:' &&
      (DOWNLOAD_HOSTS.includes(host) || DOWNLOAD_DOMAINS.some((d) => host === d || host.endsWith(`.${d}`)))
    )
  } catch {
    return false
  }
}

const isSha256 = (s: unknown): s is string => typeof s === 'string' && /^[0-9a-f]{64}$/i.test(s.trim())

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
  if (!/^https:\/\//i.test(url)) {
    return {
      currentVersion,
      latestVersion: currentVersion,
      updateAvailable: false,
      error: 'Update URL must start with https://'
    }
  }

  try {
    const res = await fetch(url, {
      headers: { Accept: 'application/json', 'Cache-Control': 'no-cache' },
      signal: AbortSignal.timeout(10000)
    })
    if (!res.ok) throw new Error(`HTTP ${res.status}`)
    const data = (await res.json()) as Partial<UpdateManifest>
    if (!data?.version || !isAllowedDownloadUrl(data.downloadUrl)) {
      throw new Error('Invalid update manifest (missing version or downloadUrl)')
    }
    if (process.platform === 'win32' && !isSha256(data.sha256)) {
      throw new Error('Invalid update manifest (missing sha256)')
    }
    // Mac: the manifest lists a zip per processor; without one the app only opens the download page
    const zip = process.platform === 'darwin' ? (data as { mac?: Record<string, MacZip | undefined> }).mac?.[process.arch] : undefined
    const useZip = !!zip && isAllowedDownloadUrl(zip.url) && isSha256(zip.sha256)
    const manifest: UpdateManifest = {
      version: String(data.version).replace(/^v/i, ''),
      releaseDate: data.releaseDate,
      downloadUrl: useZip ? (zip.url as string) : (data.downloadUrl as string),
      pageUrl: useZip ? (data.downloadUrl as string) : undefined,
      sha256: useZip ? zip.sha256 : data.sha256,
      sizeBytes: useZip ? zip.sizeBytes : typeof data.sizeBytes === 'number' ? data.sizeBytes : undefined,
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

interface MacZip {
  url?: string
  sha256?: string
  sizeBytes?: number
}

/** /Applications/SoundHub.app, or null when the app runs from a place it cannot replace (the dmg, a quarantine copy) */
function macBundlePath(): string | null {
  const bundle = path.resolve(process.execPath, '..', '..', '..')
  if (!bundle.endsWith('.app') || bundle.startsWith('/Volumes/') || bundle.includes('/AppTranslocation/')) return null
  try {
    fs.accessSync(bundle, fs.constants.W_OK)
    fs.accessSync(path.dirname(bundle), fs.constants.W_OK)
    return bundle
  } catch {
    return null
  }
}

/** A Mac build updates itself when it got a checked zip and sits in a folder it may write to */
export function macCanSelfUpdate(manifest: UpdateManifest | undefined): boolean {
  return process.platform === 'darwin' && !!manifest?.pageUrl && isSha256(manifest.sha256) && macBundlePath() !== null
}

export function cleanupOldUpdates(keepFile?: string): void {
  const dir = dataPath('updates')
  if (!fs.existsSync(dir)) return
  const keepName = keepFile ? path.basename(keepFile).toLowerCase() : null
  try {
    for (const name of fs.readdirSync(dir)) {
      if (!/\.(exe|zip|part|cmd|sh)$/i.test(name)) continue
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
  // The manifest may come from the window, so it is checked again here
  const fail = (error: string): { ok: boolean; error: string } => {
    onProgress({ phase: 'error', received: 0, total: 0, percent: 0, error })
    return { ok: false, error }
  }
  if (typeof manifest?.version !== 'string' || !isNewerVersion(manifest.version, app.getVersion())) {
    return fail('This update is not newer than the installed version')
  }
  if (!isAllowedDownloadUrl(manifest.downloadUrl)) return fail('Update download address is not allowed')
  if (!isSha256(manifest.sha256)) return fail('Update has no SHA-256 checksum')
  const expected = manifest.sha256.trim().toLowerCase()
  const safeVersion = manifest.version.replace(/[^0-9a-zA-Z._-]/g, '') || 'latest'
  const dir = dataPath('updates')
  fs.mkdirSync(dir, { recursive: true })
  const dest = path.join(dir, process.platform === 'darwin' ? `SoundHub-${safeVersion}.zip` : `SoundHub Setup ${safeVersion}.exe`)
  const tmp = `${dest}.part`

  // Reuse already-downloaded verified installer if present
  if (fs.existsSync(dest)) {
    try {
      const actual = await fileSha256(dest)
      if (actual === expected) {
        cleanupOldUpdates(dest)
        onProgress({ phase: 'ready', received: 0, total: 0, percent: 100 })
        return { ok: true, filePath: dest }
      }
    } catch {
      /* re-download */
    }
  }

  cleanupOldUpdates()

  let out: fs.WriteStream | undefined
  try {
    const res = await fetch(manifest.downloadUrl, { redirect: 'follow' })
    if (!res.ok || !res.body) throw new Error(`Download failed (HTTP ${res.status})`)

    const total = Number(res.headers.get('content-length')) || manifest.sizeBytes || 0
    let received = 0
    let lastEmit = 0
    const hasher = crypto.createHash('sha256')
    const file = (out = fs.createWriteStream(tmp))
    const failed = new Promise<never>((_, reject) => file.once('error', reject))
    failed.catch(() => undefined)
    const reader = res.body.getReader()

    while (true) {
      const { done, value } = await reader.read()
      if (done) break
      if (value) {
        received += value.byteLength
        hasher.update(value)
        if (!file.write(value)) {
          await Promise.race([new Promise<void>((resolve) => file.once('drain', resolve)), failed])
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

    await Promise.race([new Promise<void>((resolve) => file.end(() => resolve())), failed])

    onProgress({ phase: 'verifying', received, total: total || received, percent: 100 })
    if (hasher.digest('hex').toLowerCase() !== expected) {
      throw new Error('SHA-256 checksum mismatch — download aborted')
    }

    fs.renameSync(tmp, dest)
    onProgress({ phase: 'ready', received, total: total || received, percent: 100 })
    return { ok: true, filePath: dest }
  } catch (err) {
    out?.destroy()
    try {
      fs.rmSync(tmp, { force: true })
    } catch {
      /* removed by the next cleanup */
    }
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
    if (process.platform === 'darwin') return launchMacSwap(filePath, relaunch, dir)
    const scriptPath = path.join(dir, 'apply-update.cmd')
    // cmd reads the file in the console code page and expands %..%: both break paths with such user names
    const q = (p: string): string => `"${p.replace(/%/g, '%%')}"`
    const lines = [
      '@echo off',
      'chcp 65001 >nul',
      'ping -n 3 127.0.0.1 >nul',
      `start "" /wait ${q(filePath)} /S`,
      'ping -n 2 127.0.0.1 >nul',
      relaunch ? `start "" ${q(process.execPath)}` : 'rem no relaunch',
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

/** Mac: after the app quits, unpack the zip, swap the app folder (the old one comes back if the swap fails) and open it again. */
function launchMacSwap(zipPath: string, relaunch: boolean, dir: string): { ok: boolean; error?: string } {
  const bundle = macBundlePath()
  if (!bundle) return { ok: false, error: 'SoundHub must be in the Applications folder to update itself' }
  const q = (p: string): string => `'${p.replace(/'/g, `'\\''`)}'`
  const reopen = relaunch ? 'reopen' : 'true'
  const lines = [
    '#!/bin/sh',
    `APP=${q(bundle)}`,
    `ZIP=${q(zipPath)}`,
    `TMP=${q(path.join(dir, 'unpack'))}`,
    // Right after the old copy quits macOS may still count it as running and ignore the request, so ask again until the app is really up
    'reopen() { n=0; while [ $n -lt 4 ]; do /usr/bin/open -n "$APP"; sleep 5; /usr/bin/pgrep -f "$APP/Contents/MacOS/" >/dev/null && return 0; n=$((n+1)); done; }',
    `fail() { rm -rf "$TMP"; ${reopen}; exit 1; }`,
    'i=0',
    `while kill -0 ${process.pid} 2>/dev/null && [ $i -lt 60 ]; do sleep 0.5; i=$((i+1)); done`,
    'rm -rf "$TMP"; mkdir -p "$TMP" || fail',
    '/usr/bin/ditto -x -k "$ZIP" "$TMP" || fail',
    `NEW="$TMP"/${q(path.basename(bundle))}`,
    '[ -d "$NEW/Contents/MacOS" ] || fail',
    '/usr/bin/xattr -dr com.apple.quarantine "$NEW" 2>/dev/null',
    'rm -rf "$APP.old"',
    'mv "$APP" "$APP.old" || fail',
    'if mv "$NEW" "$APP"; then rm -rf "$APP.old"; else mv "$APP.old" "$APP"; fail; fi',
    'rm -rf "$TMP" "$ZIP"',
    reopen,
    'rm -f "$0"'
  ]
  const scriptPath = path.join(dir, 'apply-update.sh')
  fs.writeFileSync(scriptPath, lines.join('\n') + '\n', { encoding: 'utf8', mode: 0o755 })
  // `open` hands this environment to the app it starts: the self-test switches must not reach the reopened copy, or it quits again
  const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => !k.startsWith('SOUNDHUB_SMOKE')))
  const child = spawn('/bin/sh', [scriptPath], { detached: true, stdio: 'ignore', env })
  child.unref()
  return { ok: true }
}

export async function downloadAndInstallUpdate(
  manifest: UpdateManifest,
  onProgress: (p: UpdateDownloadProgress) => void
): Promise<{ ok: boolean; filePath?: string; error?: string }> {
  const res = await downloadUpdateFile(manifest, onProgress)
  if (!res.ok || !res.filePath) return res
  const launch = launchSilentInstaller(res.filePath, true)
  if (!launch.ok && process.platform === 'darwin') return { ok: false, error: launch.error }
  if (!launch.ok) {
    const openErr = await shell.openPath(res.filePath)
    if (openErr) {
      const child = spawn(res.filePath, ['/S'], { detached: true, stdio: 'ignore' })
      child.unref()
    }
  }
  return { ok: true, filePath: res.filePath }
}
