import { User } from 'lucide-react-native'
import React from 'react'
import { StyleSheet, TouchableOpacity, View } from 'react-native'
import { hapticLight } from '../lib/haptics'
import { useSocial } from '../store/social'
import { useColors } from '../store/theme'
import { FramedAvatar } from './UserBadges'

export function DrawerAvatarButton({ onPress }: { onPress: () => void }): JSX.Element {
  const c = useColors()
  const profile = useSocial((s) => s.status?.profile)
  const badge = useSocial(
    (s) => Object.values(s.unreadByPeer).reduce((a, b) => a + b, 0) + s.incoming.length + s.unreadSupport
  )

  return (
    <TouchableOpacity
      activeOpacity={0.8}
      hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
      onPress={() => {
        hapticLight()
        onPress()
      }}
      style={styles.wrap}
    >
      {profile ? (
        <FramedAvatar
          src={profile.avatarData}
          name={profile.displayName || profile.username}
          size={36}
          badges={profile.badges}
          ringColor={profile.profileAccent || c.accent}
        />
      ) : (
        <View style={[styles.fallback, { backgroundColor: `${c.accent}28`, borderColor: c.accent }]}>
          <User size={18} color={c.accent} />
        </View>
      )}
      {badge > 0 && <View style={[styles.dot, { backgroundColor: c.accent, borderColor: c.bg }]} />}
    </TouchableOpacity>
  )
}

const styles = StyleSheet.create({
  wrap: { width: 38, height: 38, alignItems: 'center', justifyContent: 'center' },
  fallback: {
    width: 36,
    height: 36,
    borderRadius: 18,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center'
  },
  dot: {
    position: 'absolute',
    top: -1,
    right: -1,
    width: 11,
    height: 11,
    borderRadius: 5.5,
    borderWidth: 2
  }
})
