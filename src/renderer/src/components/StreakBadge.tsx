import type { FriendStreak } from '@shared/streak'
import { streakHoursLeft, streakVisible } from '@shared/streak'
import { cx } from '@renderer/lib/format'
import { tx } from '@renderer/lib/i18n'

// Fire with the day count; an hourglass while today's exchange is still missing.
export function StreakBadge({ streak, className }: { streak?: FriendStreak; className?: string }): JSX.Element | null {
  if (!streakVisible(streak)) return null
  const pending = !streak.todayDone
  return (
    <span
      title={
        pending
          ? tx('Серия сгорит через {0} ч. Напишите друг другу или скиньте трек', 'The streak burns in {0} h. Message each other or share a track', streakHoursLeft())
          : tx('Серия: {0} дн. подряд', 'Streak: {0} days in a row', streak.days)
      }
      className={cx(
        'inline-flex h-[20px] shrink-0 items-center gap-1 rounded-full px-1.5 text-[11px] font-bold tabular-nums',
        pending ? 'bg-fg/10 text-muted' : 'bg-orange-400/15 text-orange-300',
        className
      )}
    >
      {pending ? '⏳' : '🔥'} {streak.days}
    </span>
  )
}
