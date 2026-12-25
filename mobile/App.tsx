import { StatusBar } from 'expo-status-bar'
import { Home, Library, Search, Settings, Shield, ShoppingBag, Users } from 'lucide-react-native'
import React, { useEffect, useState } from 'react'
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native'
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context'
import { FullPlayerModal } from './src/components/FullPlayerModal'
import { LaunchIntro } from './src/components/LaunchIntro'
import { MiniPlayer } from './src/components/MiniPlayer'
import { NotificationBanner } from './src/components/NotificationBanner'
import { SnowOverlay } from './src/components/SnowOverlay'
import { TrackActionSheet } from './src/components/TrackActionSheet'
import { UpdateBanner } from './src/components/UpdateBanner'
import { initNotifications, subscribeNotificationTap } from './src/lib/notifications'
import { mobileSocial } from './src/lib/social'
import { AdminScreen } from './src/screens/AdminScreen'
import { HomeScreen } from './src/screens/HomeScreen'
import { LibraryScreen } from './src/screens/LibraryScreen'
import { MarketScreen } from './src/screens/MarketScreen'
import { SearchScreen } from './src/screens/SearchScreen'
import { SettingsScreen } from './src/screens/SettingsScreen'
import { SocialScreen } from './src/screens/SocialScreen'
import { useLibrary } from './src/store/library'
import { usePlayer } from './src/store/player'
import { useSocial } from './src/store/social'
import { useColors, useTheme } from './src/store/theme'
import { useUpdater } from './src/store/updater'

type Tab = 'home' | 'search' | 'library' | 'social' | 'market' | 'settings' | 'admin'

function Shell(): JSX.Element {
  const c = useColors()
  const ru = useTheme((s) => s.lang) === 'ru'
  const [tab, setTab] = useState<Tab>('home')
  const isAdmin = useSocial((s) => Boolean(s.status?.isAdmin))
  const badge = useSocial(
    (s) => Object.values(s.unreadByPeer).reduce((a, b) => a + b, 0) + s.incoming.length + s.unreadSupport
  )
  const pendingNavTab = useSocial((s) => s.pendingNavTab)

  useEffect(() => {
    void initNotifications()
    const offTap = subscribeNotificationTap((data) => {
      if (data.kind === 'message' || data.kind === 'request') {
        useSocial.getState().requestNavSocial(data.peerId)
      } else if (data.kind === 'support') {
        useSocial.getState().requestNavSocial(undefined, 'support')
      } else if (data.kind === 'support-admin') {
        useSocial.getState().requestNavAdmin('support')
      }
    })
    void useSocial.getState().init()
    const updTimer = setTimeout(() => void useUpdater.getState().checkForUpdates(true), 3000)
    let syncTimer: ReturnType<typeof setTimeout> | null = null
    const unsubLib = useLibrary.subscribe((st, prev) => {
      if (st.likedIds !== prev.likedIds || st.playlists !== prev.playlists) {
        if (syncTimer) clearTimeout(syncTimer)
        syncTimer = setTimeout(() => void useSocial.getState().syncLibrary(true), 2000)
      }
    })
    const pointsTimer = setInterval(() => {
      const soc = useSocial.getState()
      const pl = usePlayer.getState()
      if (!soc.status?.signedIn || !soc.status.enabled || !pl.playing) return
      void mobileSocial
        .claimListeningPoints()
        .then((res) => {
          const curStatus = useSocial.getState().status
          if (curStatus?.profile && (res.granted || curStatus.profile.pointsBalance !== res.balance)) {
            useSocial.getState().setStatus({
              ...curStatus,
              profile: {
                ...curStatus.profile,
                pointsBalance: res.balance,
                pointsEarnedTotal: res.earnedTotal
              }
            })
          }
        })
        .catch(() => undefined)
    }, 20_000)

    return () => {
      clearTimeout(updTimer)
      clearInterval(pointsTimer)
      offTap()
      unsubLib()
      if (syncTimer) clearTimeout(syncTimer)
    }
  }, [])

  useEffect(() => {
    if (!pendingNavTab) return
    setTab(pendingNavTab.tab)
    if (pendingNavTab.tab === 'social' && pendingNavTab.peerId && (!pendingNavTab.socialTab || pendingNavTab.socialTab === 'chat')) {
      void useSocial.getState().openChat(pendingNavTab.peerId)
    }
    const timer = setTimeout(() => useSocial.getState().clearPendingNav(), 150)
    return () => clearTimeout(timer)
  }, [pendingNavTab])

  const navItems: { id: Tab; label: string; Icon: typeof Home }[] = [
    { id: 'home', label: ru ? 'Главная' : 'Home', Icon: Home },
    { id: 'search', label: ru ? 'Поиск' : 'Search', Icon: Search },
    { id: 'library', label: ru ? 'Медиатека' : 'Library', Icon: Library },
    { id: 'social', label: ru ? 'Друзья' : 'Friends', Icon: Users },
    { id: 'market', label: ru ? 'Маркет' : 'Market', Icon: ShoppingBag },
    ...(isAdmin ? [{ id: 'admin' as Tab, label: ru ? 'Админ' : 'Admin', Icon: Shield }] : []),
    { id: 'settings', label: ru ? 'Настройки' : 'Settings', Icon: Settings }
  ]

  return (
    <View style={[styles.outer, { backgroundColor: c.bg }]}>
      <SafeAreaView style={styles.root} edges={['top', 'bottom']}>
        <StatusBar style={c.isLight ? 'dark' : 'light'} />
        <View style={styles.content}>
          {tab === 'home' && <HomeScreen />}
          {tab === 'search' && <SearchScreen />}
          {tab === 'library' && <LibraryScreen />}
          {tab === 'social' && <SocialScreen />}
          {tab === 'market' && <MarketScreen />}
          {tab === 'admin' && isAdmin && <AdminScreen />}
          {tab === 'settings' && <SettingsScreen />}
        </View>

        <UpdateBanner />
        <MiniPlayer />

        <View style={[styles.tabBar, { backgroundColor: c.surface, borderTopColor: c.border }]}>
          {navItems.map(({ id, label, Icon }) => {
            const active = tab === id
            return (
              <TouchableOpacity key={id} onPress={() => setTab(id)} style={styles.tabItem}>
                <View>
                  <Icon size={21} color={active ? c.accent : c.muted} />
                  {id === 'social' && badge > 0 && <View style={[styles.dot, { backgroundColor: c.accent }]} />}
                </View>
                <Text style={{ fontSize: 10, fontWeight: active ? '800' : '600', color: active ? c.accent : c.muted }}>
                  {label}
                </Text>
              </TouchableOpacity>
            )
          })}
        </View>
      </SafeAreaView>

      <FullPlayerModal />
      <TrackActionSheet />
      <SnowOverlay />
      <NotificationBanner />
      <LaunchIntro />
    </View>
  )
}

export default function App(): JSX.Element {
  return (
    <SafeAreaProvider>
      <Shell />
    </SafeAreaProvider>
  )
}

const styles = StyleSheet.create({
  outer: { flex: 1 },
  root: { flex: 1 },
  content: { flex: 1 },
  tabBar: {
    flexDirection: 'row',
    borderTopWidth: 1,
    paddingTop: 8,
    paddingBottom: 6
  },
  tabItem: { flex: 1, alignItems: 'center', gap: 3 },
  dot: { position: 'absolute', top: -2, right: -4, width: 8, height: 8, borderRadius: 4 }
})
