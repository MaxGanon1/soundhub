import { mixLists, shuffle } from './tasteCore'
import type { SharedTrackPayload, Track } from '../types'

/** What the server tells about one friend. Kept identical on desktop and mobile. */
export interface FriendTaste {
  /** 0..100 */
  match?: number
  common?: string[]
  tracks?: SharedTrackPayload[]
  /** One of the two hides what they listen to */
  hidden?: boolean
  /** Too few likes to compare; `mine` tells whose */
  few?: boolean
  mine?: boolean
}

/** Songs of both in turns; by artists both like first. */
export function blend(liked: Track[], taste: FriendTaste): Track[] {
  const common = taste.common ?? []
  const shared = (t: Track): boolean => common.some((a) => t.artist.toLowerCase().includes(a))
  const theirs = (taste.tracks ?? []).map((t) => ({ ...t, addedAt: Date.now() }) as Track)
  const mine = shuffle(liked).sort((a, b) => Number(shared(b)) - Number(shared(a)))
  return mixLists([theirs, mine], new Set(), 36)
}

const cap = (s: string): string => s.replace(/(^|\s)\p{L}/gu, (m) => m.toUpperCase())

/** One line under the title: the percentage and the artists in common, or why there is no mix. */
export function friendNote(taste: FriendTaste | undefined, name: string, ru: boolean): string {
  if (!taste) return ''
  if (taste.hidden) return ru ? 'Микса нет: кто-то из вас скрыл, что слушает. Это меняется в настройках приватности' : 'No mix: one of you hides what they listen to. See privacy settings'
  if (taste.few) return taste.mine ? (ru ? 'Лайкни хотя бы 5 песен, и микс появится' : 'Like at least 5 songs to get the mix') : ru ? `${name} пока почти ничего не лайкает` : `${name} has too few likes yet`
  const both = (taste.common ?? []).slice(0, 3).map(cap).join(', ')
  return `${ru ? 'Совпадение' : 'Match'} ${taste.match}%${both ? ` · ${ru ? 'оба слушаете' : 'you both like'} ${both}` : ''}`
}
