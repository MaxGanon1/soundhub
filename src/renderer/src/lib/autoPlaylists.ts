import { AUTO_IDS, forgotten, isAutoId, recentlyAdded, topMonth, type AutoId } from '@shared/autoPlaylists'
import { monthKey } from '@shared/recap'
import type { Track } from '@shared/types'
import { useLibrary } from '@renderer/store/library'
import { allMonths } from '@renderer/store/recap'
import { useStats } from '@renderer/store/stats'
import type { Collection } from './collections'
import { plural } from './format'
import { tx } from './i18n'

export { AUTO_IDS, isAutoId }

export const autoName = (id: AutoId): string =>
  id === 'auto:top-month' ? tx('Топ месяца', 'Top of the month') : id === 'auto:forgotten' ? tx('Давно не слушал', 'Not played lately') : tx('Недавно добавленные', 'Recently added')

/** Counted when a screen opens, from what the stores hold right now; nothing is saved. */
function autoTracks(id: AutoId): Track[] {
  const lib = useLibrary.getState()
  const known = (tid: string): Track | undefined => lib.byId[tid] ?? lib.remoteTracks[tid]
  if (id === 'auto:top-month') {
    // this device plus the account's other devices
    const sum = new Map<string, { track: Track; plays: number; seconds: number }>()
    for (const months of allMonths())
      for (const r of Object.values(months[monthKey()]?.tracks ?? {})) {
        const row = sum.get(r.track.id) ?? { track: known(r.track.id) ?? ({ ...r.track, addedAt: 0 } as Track), plays: 0, seconds: 0 }
        row.plays += r.plays
        row.seconds += r.seconds
        sum.set(r.track.id, row)
      }
    return topMonth([...sum.values()])
  }
  const liked = lib.likedIds.map(known).filter((t): t is Track => Boolean(t))
  if (id === 'auto:forgotten') {
    const plays = useStats.getState().trackPlays
    return forgotten(liked, (tid) => plays[tid]?.lastPlayedAt ?? 0)
  }
  const inPlaylists = lib.playlists.flatMap((p) => p.trackIds.map(known)).filter((t): t is Track => Boolean(t))
  return recentlyAdded([...lib.tracks, ...liked, ...inPlaylists])
}

export function autoCollection(id: AutoId): Collection {
  const tracks = autoTracks(id)
  const sources = new Set(tracks.map((t) => t.source))
  return {
    id,
    kind: 'playlist',
    auto: true,
    name: autoName(id),
    subtitle: plural(tracks.length, 'track'),
    cover: tracks.find((t) => t.cover)?.cover,
    source: sources.size === 1 ? [...sources][0] : sources.size ? 'mixed' : 'local',
    tracks,
    updatedAt: 0
  }
}
