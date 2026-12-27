import type { FriendTaste } from '../lib/friendMix'
import { create } from 'zustand'
import { mobileSocial } from '../lib/social'

const FRESH = 10 * 60_000
const at = new Map<string, number>()

/** Every friend has their own mix and percentage. */
export const useFriendMix = create<{ byId: Record<string, FriendTaste> }>()(() => ({ byId: {} }))

export async function loadFriendTaste(id: string, force = false): Promise<FriendTaste | undefined> {
  const have = useFriendMix.getState().byId[id]
  if (have && !force && Date.now() - (at.get(id) ?? 0) < FRESH) return have
  const taste = await mobileSocial.friendMix(id)
  if (!taste) return undefined
  at.set(id, Date.now())
  useFriendMix.setState((s) => ({ byId: { ...s.byId, [id]: taste } }))
  return taste
}
