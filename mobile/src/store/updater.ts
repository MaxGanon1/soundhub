import { sha256 } from '@noble/hashes/sha256'
import * as FileSystem from 'expo-file-system'
import * as IntentLauncher from 'expo-intent-launcher'
import { Linking, Platform } from 'react-native'
import { create } from 'zustand'
import { useTheme } from './theme'
import appConfig from '../../app.json'

export const MOBILE_VERSION: string = appConfig.expo.version

const MOBILE_MANIFEST_URL = 'https://maxganon1.github.io/soundhub/mobile-latest.json'
const ALTSTORE_FALLBACK_URL = 'https://maxganon1.github.io/soundhub/altstore-source.json'
const IOS_GUIDE_URL = 'https://soundhubapp.com/#ios-guide'

export type UpdateStatus =
  | 'idle'
  | 'checking'
  | 'available'
  | 'downloading'
  | 'ready'
  | 'up-to-date'
  | 'error'

interface MobileManifest {
  version: string
  androidUrl?: string
  androidSizeBytes?: number
  androidSha256?: string
  iosUrl?: string
  notes?: string[]
}

interface UpdaterState {
  status: UpdateStatus
  latestVersion: string | null
  notes: string[]
  androidUrl: string | null
  androidSizeBytes: number | null
  androidSha256: string | null
  iosUrl: string | null
  progress: number
  downloadedUri: string | null
  error: string | null
  dismissed: boolean

  checkForUpdates: (silent?: boolean) => Promise<void>
  downloadUpdate: () => Promise<void>
  installUpdate: () => Promise<void>
  dismiss: () => void
}

let downloadingLock = false

/** The APK may only come from the project's own places, over https. */
export function trustedApkUrl(url: unknown): url is string {
  const m = typeof url === 'string' ? /^https:\/\/([a-z0-9.-]+)(?::443)?\//i.exec(url) : null
  return Boolean(m && /^(?:github\.com|(?:[a-z0-9-]+\.)*githubusercontent\.com|(?:[a-z0-9-]+\.)*soundhubapp\.com)$/i.test(m[1]))
}

/** SHA-256 of a file as hex. Read in parts: the whole APK does not fit in memory as text. */
async function fileSha256(uri: string, size: number): Promise<string> {
  const PART = 512 * 1024
  const hash = sha256.create()
  for (let at = 0; at < size; at += PART) {
    const text = atob(await FileSystem.readAsStringAsync(uri, { encoding: FileSystem.EncodingType.Base64, position: at, length: PART }))
    const bytes = new Uint8Array(text.length)
    for (let i = 0; i < text.length; i++) bytes[i] = text.charCodeAt(i)
    hash.update(bytes)
  }
  return Array.from(hash.digest(), (b) => b.toString(16).padStart(2, '0')).join('')
}

function parseVer(v: string): number[] {
  return v
    .replace(/^v/i, '')
    .split('.')
    .map((p) => Number.parseInt(p, 10) || 0)
}

function isNewerVersion(remote: string, current: string): boolean {
  const a = parseVer(remote)
  const b = parseVer(current)
  const len = Math.max(a.length, b.length)
  for (let i = 0; i < len; i++) {
    const x = a[i] ?? 0
    const y = b[i] ?? 0
    if (x > y) return true
    if (x < y) return false
  }
  return false
}

async function fetchJsonWithTimeout(url: string, ms = 10000): Promise<any> {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), ms)
  try {
    const res = await fetch(url, {
      signal: controller.signal,
      headers: { 'Cache-Control': 'no-cache' }
    })
    if (!res.ok) throw new Error(`HTTP ${res.status}`)
    return await res.json()
  } finally {
    clearTimeout(timer)
  }
}

async function fetchMobileManifest(): Promise<MobileManifest | null> {
  const bust = `?t=${Date.now()}`
  try {
    const m = await fetchJsonWithTimeout(`${MOBILE_MANIFEST_URL}${bust}`)
    if (m?.version && typeof m.version === 'string') {
      return {
        // a release may be for Android only
        version: Platform.OS === 'ios' && typeof m.iosVersion === 'string' ? m.iosVersion : m.version,
        androidUrl:
          trustedApkUrl(m.androidUrl)
            ? m.androidUrl
            : `https://github.com/MaxGanon1/soundhub/releases/download/mobile-v${m.version}/SoundHub-Mobile-Android.apk`,
        androidSizeBytes:
          typeof m.androidSizeBytes === 'number' && m.androidSizeBytes > 0
            ? m.androidSizeBytes
            : undefined,
        androidSha256: typeof m.androidSha256 === 'string' && /^[0-9a-f]{64}$/i.test(m.androidSha256) ? m.androidSha256.toLowerCase() : undefined,
        iosUrl:
          typeof m.iosUrl === 'string'
            ? m.iosUrl
            : `https://github.com/MaxGanon1/soundhub/releases/download/mobile-v${m.version}/SoundHub-Mobile-iOS.ipa`,
        notes: Array.isArray(m.notes) ? m.notes : []
      }
    }
  } catch {
    /* fallback below */
  }

  try {
    const alt = await fetchJsonWithTimeout(`${ALTSTORE_FALLBACK_URL}${bust}`)
    const latest = alt?.apps?.[0]?.versions?.[0]
    if (latest?.version && typeof latest.version === 'string') {
      return {
        version: latest.version,
        androidUrl: `https://github.com/MaxGanon1/soundhub/releases/download/mobile-v${latest.version}/SoundHub-Mobile-Android.apk`,
        iosUrl:
          typeof latest.downloadURL === 'string'
            ? latest.downloadURL
            : `https://github.com/MaxGanon1/soundhub/releases/download/mobile-v${latest.version}/SoundHub-Mobile-iOS.ipa`,
        notes: latest.localizedDescription ? [String(latest.localizedDescription)] : []
      }
    }
  } catch {
    /* unreachable */
  }
  return null
}

async function cleanupOldApks(keepVersion?: string | null): Promise<void> {
  if (Platform.OS !== 'android' || !FileSystem.cacheDirectory) return
  try {
    const entries = await FileSystem.readDirectoryAsync(FileSystem.cacheDirectory)
    for (const name of entries) {
      if (!name.startsWith('soundhub-update-') || !/\.apk(\.part)?$/.test(name)) continue
      if (name === `soundhub-update-${MOBILE_VERSION}.apk`) {
        await FileSystem.deleteAsync(`${FileSystem.cacheDirectory}${name}`, { idempotent: true })
        continue
      }
      if (keepVersion && name === `soundhub-update-${keepVersion}.apk`) continue
      await FileSystem.deleteAsync(`${FileSystem.cacheDirectory}${name}`, { idempotent: true })
    }
  } catch {
    /* ignore cleanup errors */
  }
}

export const useUpdater = create<UpdaterState>()((set, get) => ({
  status: 'idle',
  latestVersion: null,
  notes: [],
  androidUrl: null,
  androidSizeBytes: null,
  androidSha256: null,
  iosUrl: null,
  progress: 0,
  downloadedUri: null,
  error: null,
  dismissed: false,

  checkForUpdates: async (silent = false) => {
    if (downloadingLock || get().status === 'checking') return
    if (!silent) set({ status: 'checking', error: null })

    const manifest = await fetchMobileManifest()
    if (!manifest) {
      set({
        status: silent ? 'idle' : 'error',
        error: silent ? null : 'Не удалось проверить обновления'
      })
      return
    }

    if (isNewerVersion(manifest.version, MOBILE_VERSION)) {
      // the APK of this version may be here from the last launch: it is kept, not downloaded again
      await cleanupOldApks(manifest.version)
      set({
        status: 'available',
        latestVersion: manifest.version,
        notes: manifest.notes ?? [],
        androidUrl: manifest.androidUrl ?? null,
        androidSizeBytes: manifest.androidSizeBytes ?? null,
        androidSha256: manifest.androidSha256 ?? null,
        iosUrl: manifest.iosUrl ?? null,
        dismissed: false,
        error: null
      })
      if (
        Platform.OS === 'android' &&
        useTheme.getState().autoDownloadUpdates &&
        manifest.androidUrl
      ) {
        void get().downloadUpdate()
      }
    } else {
      void cleanupOldApks(null)
      set({
        status: silent ? 'idle' : 'up-to-date',
        latestVersion: manifest.version,
        error: null
      })
    }
  },

  downloadUpdate: async () => {
    if (Platform.OS !== 'android') return
    const { androidUrl, androidSizeBytes, androidSha256, latestVersion } = get()
    if (!androidUrl || !latestVersion || downloadingLock || !FileSystem.cacheDirectory) return

    const isValidSize = (size: unknown): boolean =>
      typeof size === 'number' &&
      size > 10_000_000 &&
      (!androidSizeBytes || size === androidSizeBytes)

    downloadingLock = true
    const target = `${FileSystem.cacheDirectory}soundhub-update-${latestVersion}.apk`
    try {
      const info = await FileSystem.getInfoAsync(target)
      if (info.exists) {
        if (isValidSize(info.size)) {
          set({ status: 'ready', progress: 100, downloadedUri: target, error: null })
          return
        }
        await FileSystem.deleteAsync(target, { idempotent: true }).catch(() => undefined)
      }

      set({ status: 'downloading', progress: 0, error: null })
      // under another name until it is checked: a file with the final name is one that passed
      const part = `${target}.part`
      const resumable = FileSystem.createDownloadResumable(
        androidUrl,
        part,
        {},
        (p) => {
          if (p.totalBytesExpectedToWrite > 0) {
            const pct = Math.min(
              100,
              Math.round((p.totalBytesWritten / p.totalBytesExpectedToWrite) * 100)
            )
            set({ progress: pct })
          }
        }
      )
      const res = await resumable.downloadAsync()
      if (!res?.uri || res.status !== 200) {
        await FileSystem.deleteAsync(part, { idempotent: true }).catch(() => undefined)
        throw new Error(`Ошибка загрузки APK (HTTP ${res?.status ?? '?'})`)
      }
      const after = await FileSystem.getInfoAsync(res.uri)
      if (!after.exists || !isValidSize(after.size) || (androidSha256 && (await fileSha256(res.uri, after.size)) !== androidSha256)) {
        await FileSystem.deleteAsync(res.uri, { idempotent: true }).catch(() => undefined)
        throw new Error('Файл APK скачался не полностью — попробуй ещё раз')
      }
      await FileSystem.moveAsync({ from: res.uri, to: target })
      set({ status: 'ready', progress: 100, downloadedUri: target, error: null })
    } catch (e) {
      set({
        status: 'error',
        error: (e as Error)?.message || 'Ошибка загрузки APK'
      })
    } finally {
      downloadingLock = false
    }
  },

  installUpdate: async () => {
    if (Platform.OS === 'ios') {
      await Linking.openURL(IOS_GUIDE_URL)
      return
    }
    const { androidSizeBytes } = get()
    let uri = get().downloadedUri
    if (uri) {
      const check = await FileSystem.getInfoAsync(uri).catch(() => null)
      const valid =
        check?.exists &&
        typeof check.size === 'number' &&
        check.size > 10_000_000 &&
        (!androidSizeBytes || check.size === androidSizeBytes)
      if (!valid) {
        await FileSystem.deleteAsync(uri, { idempotent: true }).catch(() => undefined)
        uri = null
        set({ downloadedUri: null })
      }
    }
    if (!uri) {
      await get().downloadUpdate()
      uri = get().downloadedUri
    }
    if (!uri) return
    try {
      const contentUri = await FileSystem.getContentUriAsync(uri)
      // Strictly FLAG_GRANT_READ_URI_PERMISSION (1) — do NOT add FLAG_ACTIVITY_NEW_TASK,
      // as startActivityForResult drops the temporary URI read grant on modern Android.
      await IntentLauncher.startActivityAsync('android.intent.action.VIEW', {
        data: contentUri,
        type: 'application/vnd.android.package-archive',
        flags: 1
      })
    } catch (e) {
      set({
        status: 'error',
        error: (e as Error)?.message || 'Не удалось открыть установщик Android'
      })
    }
  },

  dismiss: () => set({ dismissed: true })
}))
