import type { PersistStorage, StorageValue } from 'zustand/middleware'

const flushers: (() => void)[] = []

/** Writes everything that waits for its turn; called on pause and before the window closes. */
export function flushStores(): void {
  for (const f of flushers) f()
}
window.addEventListener('beforeunload', flushStores)

/** localStorage that cannot throw. */
export function safeSetItem(name: string, value: string): void {
  try {
    localStorage.setItem(name, value)
  } catch {
    /* storage is full: the app goes on with what is in memory */
  }
}

/**
 * Storage for persisted stores: a full disk quota never breaks the action that changed the store.
 * With delayMs the store is written at most that often (and on pause / quit) instead of on every change.
 */
export function safeStorage<S>(delayMs = 0): PersistStorage<S> {
  const waiting = new Map<string, StorageValue<S>>()
  let timer: ReturnType<typeof setTimeout> | null = null
  const flush = (): void => {
    if (timer) clearTimeout(timer)
    timer = null
    for (const [name, value] of waiting) safeSetItem(name, JSON.stringify(value))
    waiting.clear()
  }
  if (delayMs) flushers.push(flush)
  return {
    getItem: (name) => {
      try {
        const raw = localStorage.getItem(name)
        return raw ? (JSON.parse(raw) as StorageValue<S>) : null
      } catch {
        return null
      }
    },
    setItem: (name, value) => {
      if (!delayMs) return safeSetItem(name, JSON.stringify(value))
      waiting.set(name, value)
      timer ??= setTimeout(flush, delayMs)
    },
    removeItem: (name) => {
      waiting.delete(name)
      localStorage.removeItem(name)
    }
  }
}
