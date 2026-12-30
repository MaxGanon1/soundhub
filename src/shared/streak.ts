// Friend streak: consecutive UTC days on which both sides wrote to each other (a shared track counts).
export interface FriendStreak {
  peerId: string
  days: number
  todayDone: boolean
  best: number
}

export function mapStreaks(data: unknown): FriendStreak[] {
  return (Array.isArray(data) ? data : []).map((r) => ({
    peerId: String(r.peer_id),
    days: Number(r.days) || 0,
    todayDone: !!r.today_done,
    best: Number(r.best) || 0
  }))
}

// One mutual day is just a chat, so the fire shows from the second day.
export const streakVisible = (s?: FriendStreak): s is FriendStreak => !!s && s.days >= 2

// 3, 10, 30, then every hundred
export const isStreakMilestone = (n: number): boolean => n === 3 || n === 10 || n === 30 || (n >= 100 && n % 100 === 0)

// Whole hours left before the UTC day ends and an unfinished streak burns
export const streakHoursLeft = (now = Date.now()): number => Math.max(1, Math.ceil((86400000 - (now % 86400000)) / 3600000))
