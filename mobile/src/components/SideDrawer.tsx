import { tx } from '../lib/i18n'
import {
  ArrowDownCircle,
  ChevronRight,
  Clock,
  Coins,
  MessageCircle,
  Settings,
  Shield,
  ShoppingBag,
  TrendingUp,
  UserPlus,
  Users,
  WifiOff
} from 'lucide-react-native'
import React, { useEffect, useMemo, useRef, useState } from 'react'
import {
  Animated,
  BackHandler,
  Dimensions,
  PanResponder,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TouchableOpacity,
  View
} from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { hapticLight } from '../lib/haptics'
import { useLibrary } from '../store/library'
import { useOffline } from '../store/offline'
import { useSocial } from '../store/social'
import { useColors, useTheme } from '../store/theme'
import { BadgeList, EquippedGiftBadge, FramedAvatar } from './UserBadges'

export type AppScreen =
  | 'home'
  | 'search'
  | 'library'
  | 'downloads'
  | 'stats'
  | 'recent'
  | 'market'
  | 'social'
  | 'settings'
  | 'admin'

export interface DrawerNavOpts {
  socialTab?: 'friends' | 'chat' | 'profile' | 'support'
  peerId?: string
  settingsTab?: 'settings' | 'donate'
}

const { width: SCREEN_W } = Dimensions.get('window')
const DRAWER_W = Math.min(Math.round(SCREEN_W * 0.84), 336)

export function SideDrawer({
  open,
  activeTab,
  onClose,
  onNavigate
}: {
  open: boolean
  activeTab: AppScreen
  onClose: () => void
  onNavigate: (screen: AppScreen, opts?: DrawerNavOpts) => void
}): JSX.Element | null {
  const c = useColors()
  const insets = useSafeAreaInsets()
  const ru = useTheme((s) => s.lang) === 'ru'
  const status = useSocial((s) => s.status)
  const friends = useSocial((s) => s.friends)
  const unreadByPeer = useSocial((s) => s.unreadByPeer)
  const incomingCount = useSocial((s) => s.incoming.length)
  const unreadSupport = useSocial((s) => s.unreadSupport)
  const recentCount = useLibrary((s) => s.recentIds.length)
  const downloadedCount = useOffline((s) => Object.keys(s.entries).length)
  const offlineMode = useOffline((s) => s.settings.offlineMode)

  const profile = status?.profile
  const isAdmin = Boolean(status?.isAdmin)
  const socialBadge =
    Object.values(unreadByPeer).reduce((a, b) => a + b, 0) + incomingCount + unreadSupport

  const [mounted, setMounted] = useState(open)
  const slideX = useRef(new Animated.Value(-DRAWER_W)).current
  const backdropOp = useRef(new Animated.Value(0)).current
  const closingRef = useRef(false)

  const closeWithAnim = useRef(() => {
    if (closingRef.current) return
    closingRef.current = true
    Animated.parallel([
      Animated.timing(slideX, { toValue: -DRAWER_W, duration: 200, useNativeDriver: true }),
      Animated.timing(backdropOp, { toValue: 0, duration: 180, useNativeDriver: true })
    ]).start(() => {
      closingRef.current = false
      setMounted(false)
      onClose()
    })
  })
  closeWithAnim.current = () => {
    if (closingRef.current) return
    closingRef.current = true
    Animated.parallel([
      Animated.timing(slideX, { toValue: -DRAWER_W, duration: 200, useNativeDriver: true }),
      Animated.timing(backdropOp, { toValue: 0, duration: 180, useNativeDriver: true })
    ]).start(() => {
      closingRef.current = false
      setMounted(false)
      onClose()
    })
  }

  useEffect(() => {
    if (open) {
      closingRef.current = false
      setMounted(true)
      slideX.setValue(-DRAWER_W)
      backdropOp.setValue(0)
      Animated.parallel([
        Animated.spring(slideX, {
          toValue: 0,
          damping: 26,
          stiffness: 280,
          mass: 0.9,
          useNativeDriver: true
        }),
        Animated.timing(backdropOp, { toValue: 1, duration: 220, useNativeDriver: true })
      ]).start()
    } else if (mounted && !closingRef.current) {
      Animated.parallel([
        Animated.timing(slideX, { toValue: -DRAWER_W, duration: 180, useNativeDriver: true }),
        Animated.timing(backdropOp, { toValue: 0, duration: 160, useNativeDriver: true })
      ]).start(() => setMounted(false))
    }
  }, [open, mounted, slideX, backdropOp])

  useEffect(() => {
    if (!open) return
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      closeWithAnim.current()
      return true
    })
    return () => sub.remove()
  }, [open])

  const swipePan = useMemo(
    () =>
      PanResponder.create({
        onMoveShouldSetPanResponderCapture: (_, g) => g.dx < -12 && Math.abs(g.dx) > Math.abs(g.dy) * 1.2,
        onPanResponderMove: (_, g) => {
          slideX.setValue(Math.min(0, g.dx))
        },
        onPanResponderRelease: (_, g) => {
          if (g.dx < -70 || g.vx < -0.5) {
            closeWithAnim.current()
          } else {
            Animated.spring(slideX, { toValue: 0, damping: 24, stiffness: 260, useNativeDriver: true }).start()
          }
        },
        onPanResponderTerminate: () => {
          Animated.spring(slideX, { toValue: 0, useNativeDriver: true }).start()
        }
      }),
    [slideX]
  )

  const quickFriends = useMemo(() => {
    return [...friends]
      .sort((a, b) => {
        const ua = unreadByPeer[a.profile.id] ?? 0
        const ub = unreadByPeer[b.profile.id] ?? 0
        if (ua !== ub) return ub - ua
        const pa = a.activity?.isPlaying ? 1 : 0
        const pb = b.activity?.isPlaying ? 1 : 0
        if (pa !== pb) return pb - pa
        return a.profile.displayName.localeCompare(b.profile.displayName)
      })
      .slice(0, 3)
  }, [friends, unreadByPeer])

  if (!mounted) return null

  const go = (screen: AppScreen, opts?: DrawerNavOpts): void => {
    hapticLight()
    onClose()
    onNavigate(screen, opts)
  }

  const menuRows: {
    id: AppScreen
    label: string
    Icon: typeof Settings
    right?: JSX.Element | null
    color?: string
  }[] = [
    {
      id: 'downloads',
      label: tx('Скачанное', 'Downloads'),
      Icon: ArrowDownCircle,
      right: offlineMode ? (
        <WifiOff size={15} color="#fbbf24" />
      ) : downloadedCount > 0 ? (
        <Text style={{ color: c.muted, fontSize: 12, fontWeight: '700' }}>{downloadedCount}</Text>
      ) : null
    },
    {
      id: 'stats',
      label: tx('Статистика прослушивания', 'Listening stats'),
      Icon: TrendingUp
    },
    {
      id: 'recent',
      label: tx('Недавние', 'Recents'),
      Icon: Clock,
      right:
        recentCount > 0 ? (
          <Text style={{ color: c.muted, fontSize: 12, fontWeight: '700' }}>{recentCount}</Text>
        ) : null
    },
    {
      id: 'market',
      label: tx('Маркет', 'Market'),
      Icon: ShoppingBag,
      right: profile ? (
        <View style={styles.pointsPill}>
          <Coins size={12} color="#fbbf24" />
          <Text style={{ color: '#fbbf24', fontSize: 12, fontWeight: '900' }}>
            {(profile.pointsBalance ?? 0).toLocaleString('ru-RU')}
          </Text>
        </View>
      ) : null
    },
    {
      id: 'social',
      label: tx('Друзья', 'Friends'),
      Icon: Users,
      right:
        socialBadge > 0 ? (
          <View style={[styles.badgePill, { backgroundColor: c.accent }]}>
            <Text style={{ color: c.onAccent, fontSize: 11, fontWeight: '900' }}>{socialBadge}</Text>
          </View>
        ) : null
    },
    {
      id: 'settings',
      label: tx('Настройки', 'Settings'),
      Icon: Settings
    },
    ...(isAdmin
      ? [
          {
            id: 'admin' as AppScreen,
            label: tx('Админ-панель', 'Admin panel'),
            Icon: Shield,
            color: '#f59e0b'
          }
        ]
      : [])
  ]

  const drawerBg = c.isLight ? '#f4f4f8' : c.surface

  return (
    <View style={styles.overlay} pointerEvents="box-none">
      <Animated.View style={[styles.backdrop, { opacity: backdropOp }]}>
        <TouchableOpacity
          activeOpacity={1}
          style={StyleSheet.absoluteFillObject}
          onPress={() => closeWithAnim.current()}
        />
      </Animated.View>

      <Animated.View
        {...swipePan.panHandlers}
        style={[
          styles.drawer,
          {
            backgroundColor: drawerBg,
            paddingTop: Math.max(insets.top + 14, 24),
            paddingBottom: Math.max(insets.bottom + 14, 20),
            transform: [{ translateX: slideX }]
          }
        ]}
      >
        <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingBottom: 16 }}>
          {/* Spotify-style Profile Header */}
          <TouchableOpacity
            activeOpacity={0.85}
            onPress={() => go('social', { socialTab: profile ? 'profile' : 'friends' })}
            style={styles.profileCard}
          >
            <FramedAvatar
              src={profile?.avatarData}
              name={profile?.displayName || profile?.username || 'S'}
              size={52}
              badges={profile?.badges}
              ringColor={profile?.profileAccent || c.accent}
            />
            <View style={{ flex: 1 }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
                <Text numberOfLines={1} style={{ color: c.fg, fontSize: 17, fontWeight: '900', flexShrink: 1 }}>
                  {profile ? profile.displayName || profile.username : 'SoundHub'}
                </Text>
                {profile && <BadgeList badges={profile.badges} size="xs" ru={ru} />}
                {profile && (
                  <EquippedGiftBadge
                    imageKey={profile.equippedGiftKey}
                    imageData={profile.equippedGiftData}
                    title={profile.equippedGiftTitle}
                    serial={profile.equippedGiftSerial}
                    size="xs"
                  />
                )}
              </View>
              <Text style={{ color: c.muted, fontSize: 12, marginTop: 2 }}>
                {profile
                  ? tx('Мой профиль', 'View profile')
                  : tx('Войти в SoundHub Social', 'Sign in to Social')}
              </Text>
            </View>
            <ChevronRight size={18} color={c.muted} />
          </TouchableOpacity>

          {/* Menu Rows */}
          <View style={styles.menuList}>
            {menuRows.map(({ id, label, Icon, right, color }) => {
              const active = activeTab === id
              const iconCol = active ? c.accent : color || c.fg
              return (
                <TouchableOpacity
                  key={id}
                  activeOpacity={0.75}
                  onPress={() => go(id, id === 'social' ? { socialTab: 'friends' } : undefined)}
                  style={[
                    styles.menuRow,
                    active && { backgroundColor: c.surface2 }
                  ]}
                >
                  <Icon size={21} color={iconCol} />
                  <Text
                    numberOfLines={1}
                    style={{
                      color: c.fg,
                      fontSize: 16,
                      fontWeight: active ? '600' : '500',
                      flex: 1
                    }}
                  >
                    {label}
                  </Text>
                  {right}
                </TouchableOpacity>
              )
            })}
          </View>

          <View style={[styles.menuRow, { marginTop: 4 }]}>
            <WifiOff size={20} color={offlineMode ? '#fbbf24' : c.muted} />
            <Text style={{ color: c.fg, fontSize: 15, fontWeight: '600', flex: 1 }}>
              {tx('Офлайн-режим', 'Offline mode')}
            </Text>
            <Switch
              value={offlineMode}
              trackColor={{ true: '#f59e0b' }}
              onValueChange={(v) => useOffline.getState().setSettings({ offlineMode: v })}
            />
          </View>

          <View style={[styles.divider, { backgroundColor: c.border }]} />

          {/* Spotify-style Messages Preview Section */}
          <TouchableOpacity
            activeOpacity={0.75}
            onPress={() => go('social', { socialTab: 'chat' })}
            style={styles.msgHeader}
          >
            <Text style={{ color: c.fg, fontSize: 20, fontWeight: '700', letterSpacing: -0.3 }}>
              {tx('Сообщения', 'Messages')}
            </Text>
            <ChevronRight size={18} color={c.muted} />
          </TouchableOpacity>

          {!status?.signedIn ? (
            <TouchableOpacity
              onPress={() => go('social', { socialTab: 'friends' })}
              style={styles.emptyMsg}
            >
              <UserPlus size={18} color={c.accent} />
              <Text style={{ color: c.muted, fontSize: 13, flex: 1 }}>
                {tx('Войди, чтобы писать друзьям в чате', 'Sign in to message friends')}
              </Text>
            </TouchableOpacity>
          ) : quickFriends.length === 0 ? (
            <TouchableOpacity
              onPress={() => go('social', { socialTab: 'friends' })}
              style={styles.emptyMsg}
            >
              <MessageCircle size={18} color={c.accent} />
              <Text style={{ color: c.muted, fontSize: 13, flex: 1 }}>
                {tx('Добавить друзей и начать чат', 'Add friends to start chatting')}
              </Text>
            </TouchableOpacity>
          ) : (
            <View style={{ gap: 6 }}>
              {quickFriends.map((f) => {
                const unread = unreadByPeer[f.profile.id] ?? 0
                const trackTitle = f.activity?.isPlaying && f.activity.trackTitle ? f.activity.trackTitle : null
                return (
                  <TouchableOpacity
                    key={f.profile.id}
                    activeOpacity={0.78}
                    onPress={() => go('social', { socialTab: 'chat', peerId: f.profile.id })}
                    style={[styles.friendRow, { backgroundColor: unread > 0 ? `${c.accent}14` : 'transparent' }]}
                  >
                    <FramedAvatar
                      src={f.profile.avatarData}
                      name={f.profile.displayName || f.profile.username}
                      size={40}
                      badges={f.profile.badges}
                      ringColor={f.profile.profileAccent}
                    />
                    <View style={{ flex: 1 }}>
                      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
                        <Text numberOfLines={1} style={{ color: c.fg, fontSize: 14, fontWeight: '800', flexShrink: 1 }}>
                          {f.profile.displayName || f.profile.username}
                        </Text>
                        <BadgeList badges={f.profile.badges} size="xs" ru={ru} />
                        <EquippedGiftBadge
                          imageKey={f.profile.equippedGiftKey}
                          imageData={f.profile.equippedGiftData}
                          title={f.profile.equippedGiftTitle}
                          serial={f.profile.equippedGiftSerial}
                          size="xs"
                        />
                      </View>
                      <Text numberOfLines={1} style={{ color: c.muted, fontSize: 13, marginTop: 1 }}>
                        {trackTitle ? `${tx('Слушает', 'Listening to')} ${trackTitle}` : `@${f.profile.username}`}
                      </Text>
                    </View>
                    {unread > 0 && (
                      <View style={[styles.badgePill, { backgroundColor: c.accent }]}>
                        <Text style={{ color: c.onAccent, fontSize: 11, fontWeight: '900' }}>{unread}</Text>
                      </View>
                    )}
                  </TouchableOpacity>
                )
              })}
            </View>
          )}
        </ScrollView>
      </Animated.View>
    </View>
  )
}

const styles = StyleSheet.create({
  overlay: { ...StyleSheet.absoluteFillObject, zIndex: 90, elevation: 16 },
  backdrop: { ...StyleSheet.absoluteFillObject, backgroundColor: 'rgba(0,0,0,0.62)' },
  drawer: {
    position: 'absolute',
    left: 0,
    top: 0,
    bottom: 0,
    width: DRAWER_W,
    paddingHorizontal: 14,
    shadowColor: '#000',
    shadowOpacity: 0.45,
    shadowRadius: 20,
    shadowOffset: { width: 6, height: 0 }
  },
  profileCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 8,
    paddingVertical: 6,
    marginBottom: 14
  },
  menuList: { gap: 4 },
  menuRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    paddingHorizontal: 12,
    paddingVertical: 13,
    borderRadius: 8
  },
  pointsPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingVertical: 3
  },
  badgePill: {
    minWidth: 20,
    height: 20,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 6
  },
  divider: { height: 1, marginVertical: 14 },
  msgHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 8,
    marginBottom: 8
  },
  emptyMsg: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 8,
    paddingVertical: 6
  },
  friendRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 8,
    paddingVertical: 8,
    borderRadius: 8
  }
})
