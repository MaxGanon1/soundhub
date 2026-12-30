import React from 'react'
import { Text, View } from 'react-native'
import { streakVisible, type FriendStreak } from '../lib/streak'
import { useColors } from '../store/theme'

// Fire with the day count; an hourglass while today's exchange is still missing.
export function StreakBadge({ streak }: { streak?: FriendStreak }): JSX.Element | null {
  const c = useColors()
  if (!streakVisible(streak)) return null
  const pending = !streak.todayDone
  return (
    <View
      style={{
        height: 22,
        paddingHorizontal: 8,
        borderRadius: 11,
        justifyContent: 'center',
        backgroundColor: pending ? c.surface2 : 'rgba(249,115,22,0.16)'
      }}
    >
      <Text style={{ fontSize: 11.5, fontWeight: '700', color: pending ? c.muted : '#f97316' }}>
        {pending ? '⏳' : '🔥'} {streak.days}
      </Text>
    </View>
  )
}
