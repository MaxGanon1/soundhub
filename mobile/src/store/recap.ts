import AsyncStorage from '@react-native-async-storage/async-storage'
import { useMemo } from 'react'
import { create } from 'zustand'
import { createJSONStorage, persist } from 'zustand/middleware'
import { addArtist, addTrack, countListening, emptyMonth, trimMonth, type Months, type MonthStats } from '../lib/recap'
import { mobileSocial } from '../lib/social'
import type { Track } from '../types'
import { useSocial } from './social'
import { useStats } from './stats'

interface RecapState {
  /** What was played on this device. */
  months: Months
  /** Other devices of the account, loaded from the server. */
  others: Months[]
  /** Account the months belong to. */
  owner: string | null
  /** Seconds + plays of each month already on the server. */
  sent: Record<string, number>
  baselineDone: boolean
  resetPending: boolean
}

const empty = { months: {}, others: [], owner: null, sent: {}, baselineDone: false, resetPending: false }

export const useRecap = create<RecapState>()(
  persist((): RecapState => empty, {
    name: 'soundhub-mobile-recap',
    storage: createJSONStorage(() => AsyncStorage),
    partialize: ({ others: _others, ...rest }) => rest
  })
)

/** Everything counted before this version goes into the year without a month. */
function ensureBaseline(): void {
  if (useRecap.getState().baselineDone) return
  const s = useStats.getState()
  const m: MonthStats = { ...emptyMonth(), seconds: s.totalSeconds, plays: s.totalPlays }
  for (const a of Object.values(s.artistPlays)) addArtist(m, a.name, a.cover, a.seconds, a.plays)
  for (const t of Object.values(s.trackPlays)) addTrack(m, t.track, t.seconds, t.plays)
  // ponytail: the app is from 2026, so older listening is counted as 2026 whenever the update is installed
  useRecap.setState((r) => ({
    baselineDone: true,
    months: s.totalSeconds > 0 ? { ...r.months, '2026-00': trimMonth(m) } : r.months
  }))
}

/** Called by the stats store before it adds the same listening to its own totals. */
export function countRecap(track: Track, seconds: number, plays: number): void {
  if (!useRecap.persist.hasHydrated() || !useStats.persist.hasHydrated()) return
  ensureBaseline()
  useRecap.setState((r) => ({ months: countListening(r.months, track, seconds, plays) }))
}

export function clearRecap(): void {
  useRecap.setState({ months: {}, sent: {}, baselineDone: true, resetPending: true })
  void syncRecap()
}

const size = (m: MonthStats): number => m.seconds + m.plays

let running = false
/** Uploads what changed here and loads the other devices. */
export async function syncRecap(): Promise<void> {
  if (running || !useRecap.persist.hasHydrated() || !useStats.persist.hasHydrated()) return
  ensureBaseline()
  const user = useSocial.getState().status?.profile?.id
  if (!user) {
    useRecap.setState({ others: [] })
    return
  }
  running = true
  try {
    if (useRecap.getState().owner !== user) {
      // another account signed in here: its own months replace the previous account's
      const own = (await mobileSocial.syncMonths([], false)).filter((r) => r.own)
      useRecap.setState((r) => {
        const months = Object.fromEntries(own.map((x) => [x.month, x.data]))
        return r.owner || own.length
          ? { owner: user, months, sent: Object.fromEntries(own.map((x) => [x.month, size(x.data)])), resetPending: false }
          : { owner: user }
      })
    }
    const { months, sent, resetPending } = useRecap.getState()
    const changed = Object.keys(months).filter((k) => sent[k] !== size(months[k]))
    const rows = await mobileSocial.syncMonths(changed.map((month) => ({ month, data: trimMonth(months[month]) })), resetPending)
    if (useSocial.getState().status?.profile?.id !== user) return
    useRecap.setState((r) => ({
      others: rows.filter((x) => !x.own).map((x) => ({ [x.month]: x.data })),
      // a reset pressed meanwhile starts over
      ...(r.months === months || !r.resetPending || resetPending
        ? { resetPending: false, sent: { ...r.sent, ...Object.fromEntries(changed.map((k) => [k, size(months[k])])) } }
        : {})
    }))
  } catch {
    /* offline: next time */
  } finally {
    running = false
  }
}

let started = false
export function initRecap(): void {
  if (started) return
  started = true
  setInterval(() => void syncRecap(), 10 * 60_000)
  useSocial.subscribe((s, p) => {
    if (s.status?.profile?.id !== p.status?.profile?.id) void syncRecap()
  })
}

export const allMonths = (): Months[] => [useRecap.getState().months, ...useRecap.getState().others]

/** All devices together; the list is stable between changes. */
export function useAllMonths(): Months[] {
  const months = useRecap((s) => s.months)
  const others = useRecap((s) => s.others)
  return useMemo(() => [months, ...others], [months, others])
}
