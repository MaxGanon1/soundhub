import { MessageCircle, UserPlus, X } from 'lucide-react-native'
import React, { useEffect, useMemo, useRef } from 'react'
import { Animated, PanResponder, StyleSheet, Text, TouchableOpacity, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { useSocial } from '../store/social'
import { useColors } from '../store/theme'

export function NotificationBanner(): JSX.Element | null {
  const c = useColors()
  const insets = useSafeAreaInsets()
  const banner = useSocial((s) => s.banner)
  const translateY = useRef(new Animated.Value(-140)).current

  useEffect(() => {
    if (!banner) return
    translateY.setValue(-140)
    Animated.spring(translateY, {
      toValue: 0,
      damping: 20,
      stiffness: 240,
      useNativeDriver: true
    }).start()
    const timer = setTimeout(() => {
      Animated.timing(translateY, {
        toValue: -140,
        duration: 220,
        useNativeDriver: true
      }).start(() => useSocial.getState().dismissBanner())
    }, 4500)
    return () => clearTimeout(timer)
  }, [banner?.id, translateY])

  const pan = useMemo(
    () =>
      PanResponder.create({
        onMoveShouldSetPanResponderCapture: (_, g) => g.dy < -8 && Math.abs(g.dy) > Math.abs(g.dx),
        onPanResponderMove: (_, g) => {
          if (g.dy < 0) translateY.setValue(g.dy)
        },
        onPanResponderRelease: (_, g) => {
          if (g.dy < -25 || g.vy < -0.4) {
            Animated.timing(translateY, {
              toValue: -140,
              duration: 160,
              useNativeDriver: true
            }).start(() => useSocial.getState().dismissBanner())
          } else {
            Animated.spring(translateY, { toValue: 0, useNativeDriver: true }).start()
          }
        }
      }),
    [translateY]
  )

  if (!banner) return null
  const Icon = banner.kind === 'request' ? UserPlus : MessageCircle

  return (
    <Animated.View
      {...pan.panHandlers}
      style={[
        styles.wrap,
        {
          top: Math.max(insets.top + 8, 16),
          transform: [{ translateY }]
        }
      ]}
    >
      <TouchableOpacity
        activeOpacity={0.9}
        onPress={() => {
          const peerId = banner.peerId
          useSocial.getState().dismissBanner()
          useSocial.getState().requestNavSocial(peerId)
        }}
        style={[
          styles.card,
          {
            backgroundColor: c.isLight ? '#ffffff' : c.surface2,
            borderColor: `${c.accent}55`
          }
        ]}
      >
        <View style={[styles.iconWrap, { backgroundColor: `${c.accent}24` }]}>
          <Icon size={18} color={c.accent} />
        </View>
        <View style={{ flex: 1 }}>
          <Text numberOfLines={1} style={[styles.title, { color: c.fg }]}>{banner.title}</Text>
          <Text numberOfLines={1} style={[styles.body, { color: c.muted }]}>{banner.body}</Text>
        </View>
        <TouchableOpacity
          onPress={(e) => {
            e.stopPropagation()
            useSocial.getState().dismissBanner()
          }}
          hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
        >
          <X size={16} color={c.muted} />
        </TouchableOpacity>
      </TouchableOpacity>
    </Animated.View>
  )
}

const styles = StyleSheet.create({
  wrap: {
    position: 'absolute',
    left: 12,
    right: 12,
    zIndex: 180,
    elevation: 30
  },
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 11,
    paddingVertical: 11,
    paddingHorizontal: 13,
    borderRadius: 10,
    borderWidth: 1,
    shadowColor: '#000',
    shadowOpacity: 0.45,
    shadowRadius: 16,
    shadowOffset: { width: 0, height: 8 }
  },
  iconWrap: {
    width: 36,
    height: 36,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center'
  },
  title: { fontSize: 13.5, fontWeight: '800' },
  body: { fontSize: 12, marginTop: 1 }
})
