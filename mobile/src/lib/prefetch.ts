import * as FileSystem from 'expo-file-system'
import type { PreferredAudioSource, ResolvedStream, Track } from '../types'
import { resolveMobileStream } from './ytmusic'

// Buffers the next track while the current one plays, so a weak connection does not cut the music.
// Only one upcoming track is kept; the file is dropped as soon as another one is buffered.
const DIR = `${FileSystem.cacheDirectory ?? ''}next-track/`
const URL_TTL_MS = 4 * 60 * 1000 // SoundCloud links stop working after about 6 minutes

interface Slot {
  key: string
  stream: ResolvedStream
  at: number
  file?: string
}

let slot: Slot | null = null
let playingFile: string | null = null
let busyKey = ''
let resolving: Promise<unknown> = Promise.resolve()
let counter = 0

const keyOf = (t: Track, pref: PreferredAudioSource): string => `${t.id}|${t.matchedSourceUrl ?? ''}|${pref}`

function fileExt(st: ResolvedStream): string | null {
  if (st.isHls) return null
  if (/mime=audio(%2F|\/)mp4|\.m4a|\.mp4/i.test(st.url)) return 'm4a'
  if (/\.mp3/i.test(st.url)) return 'mp3'
  return null
}

async function dropOldFiles(): Promise<void> {
  const names = await FileSystem.readDirectoryAsync(DIR).catch(() => [] as string[])
  await Promise.all(
    names
      .filter((n) => DIR + n !== playingFile)
      .map((n) => FileSystem.deleteAsync(DIR + n, { idempotent: true }).catch(() => undefined))
  )
}

export async function prefetchNext(track: Track, pref: PreferredAudioSource): Promise<void> {
  const key = keyOf(track, pref)
  if (slot?.key === key || busyKey === key) return
  busyKey = key
  slot = null
  try {
    const pending = resolveMobileStream(track, false, pref)
    resolving = pending.catch(() => undefined)
    const stream = await pending
    if (busyKey !== key) return
    slot = { key, stream, at: Date.now() }
    const ext = fileExt(stream)
    if (!ext || !FileSystem.cacheDirectory) return
    await FileSystem.makeDirectoryAsync(DIR, { intermediates: true }).catch(() => undefined)
    await dropOldFiles()
    const path = `${DIR}${Date.now()}-${++counter}.${ext}`
    const res = await FileSystem.downloadAsync(stream.url, path, { headers: stream.headers })
    if (res.status === 200 && slot?.key === key) slot.file = path
    else await FileSystem.deleteAsync(path, { idempotent: true })
  } catch {
    /* the track is simply resolved the usual way when it starts */
  } finally {
    if (busyKey === key) busyKey = ''
  }
}

/** Hands over the buffered stream once; null when there is none for this track. */
export async function takePrefetched(track: Track, pref: PreferredAudioSource): Promise<ResolvedStream | null> {
  // Already being prepared: wait for that instead of asking a second time.
  if (!slot && busyKey === keyOf(track, pref)) await resolving
  const s = slot
  const hit = s && s.key === keyOf(track, pref) ? s : null
  if (hit) slot = null
  playingFile = hit?.file ?? null
  if (!hit) return null
  if (hit.file) return { ...hit.stream, url: hit.file, headers: undefined }
  return Date.now() - hit.at < URL_TTL_MS ? hit.stream : null
}
