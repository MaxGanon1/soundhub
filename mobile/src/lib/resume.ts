import AsyncStorage from '@react-native-async-storage/async-storage'
import type { Track } from '../types'

/** The queue and the place in the song survive closing the app. */
const QUEUE = 'soundhub-queue'
const PLACE = 'soundhub-queue-place'
const AROUND = 200

export interface SavedQueue {
  queue: Track[]
  index: number
  wave: boolean
  auto: boolean
  shuffle: boolean
  repeat: 'off' | 'all' | 'one'
}

export function cutQueue<T>(queue: T[], index: number, around = AROUND): { queue: T[]; index: number } {
  const from = Math.max(0, index - around / 4)
  return { queue: queue.slice(from, index + around), index: index - from }
}

export function saveQueue(s: SavedQueue): void {
  void AsyncStorage.setItem(QUEUE, JSON.stringify({ ...s, ...cutQueue(s.queue, s.index) })).catch(() => undefined)
}

export function savePlace(id: string, position: number): void {
  void AsyncStorage.setItem(PLACE, JSON.stringify({ id, position })).catch(() => undefined)
}

export async function loadQueue(): Promise<(SavedQueue & { position: number }) | null> {
  try {
    const [q, p] = await Promise.all([AsyncStorage.getItem(QUEUE), AsyncStorage.getItem(PLACE)])
    const saved = JSON.parse(q ?? 'null') as SavedQueue | null
    const track = saved?.queue[saved.index]
    if (!saved || !track) return null
    const place = JSON.parse(p ?? 'null') as { id: string; position: number } | null
    const position = place?.id === track.id && (!track.duration || place.position < track.duration - 5) ? place.position : 0
    return { ...saved, position }
  } catch {
    return null
  }
}
