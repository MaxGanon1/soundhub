import { useFonts } from 'expo-font'
import { StatusBar } from 'expo-status-bar'
import { ArrowLeft, Home, Library, Search } from 'lucide-react-native'
import React, { useEffect, useRef, useState } from 'react'
import { AppState, BackHandler, StyleSheet, Text, TouchableOpacity, View } from 'react-native'
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context'
import { AccountWebHost } from './src/components/AccountWebHost'
import { ArtistAlbumOverlay } from './src/components/ArtistAlbumOverlay'
import { DrawerAvatarButton } from './src/components/DrawerAvatarButton'
import { DialogHost } from './src/components/DialogHost'
import { Feed } from './src/components/Feed'
import { FullPlayerModal } from './src/components/FullPlayerModal'
import { SpotifyWebHost } from './src/components/SpotifyWebHost'
import { LaunchIntro } from './src/components/LaunchIntro'
import { MiniPlayer } from './src/components/MiniPlayer'
import { NotificationBanner } from './src/components/NotificationBanner'
import { type AppScreen, type DrawerNavOpts, SideDrawer } from './src/components/SideDrawer'
import { OtherDeviceBar } from './src/components/OtherDeviceBar'
import { SnackBar } from './src/components/SnackBar'
import { startWidget } from './src/lib/widget'
import { ShareTrackSheet } from './src/components/ShareTrackSheet'
import { StoryCard } from './src/components/StoryCard'
import { SnowOverlay } from './src/components/SnowOverlay'
import { TrackActionSheet } from './src/components/TrackActionSheet'
import { UpdateBanner } from './src/components/UpdateBanner'
import { applyAppFont, FONTS } from './src/lib/fonts'
import { initNotifications, subscribeNotificationTap } from './src/lib/notifications'
import { ensureClientId } from './src/lib/soundcloud'
import { mobileSocial } from './src/lib/social'
import { AdminScreen } from './src/screens/AdminScreen'
import { HomeScreen } from './src/screens/HomeScreen'
import { LibraryScreen } from './src/screens/LibraryScreen'
import { MarketScreen } from './src/screens/MarketScreen'
import { RecentScreen } from './src/screens/RecentScreen'
import { SearchScreen } from './src/screens/SearchScreen'
import { SettingsScreen } from './src/screens/SettingsScreen'
import { SocialScreen } from './src/screens/SocialScreen'
import { StatsScreen } from './src/screens/StatsScreen'
import { initDevices } from './src/store/devices'
import { useLibrary } from './src/store/library'
import { initRecap } from './src/store/recap'
import { usePlayer } from './src/store/player'
import { useSocial } from './src/store/social'
import { useStats } from './src/store/stats'
import { useColors, useTheme } from './src/store/theme'
import { useUpdater } from './src/store/updater'

type PrimaryTab = 'home' | 'search' | 'library'

applyAppFont()

const PRIMARY_TABS = new Set<AppScreen>(['home', 'search', 'library'])

function Shell(): JSX.Element {
  const c = useColors()
  const ru = useTheme((s) => s.lang) === 'ru'
  const [tab, setTab] = useState<AppScreen>('home')
  const [drawerOpen, setDrawerOpen] = useState(false)
  const lastPrimaryRef = useRef<PrimaryTab>('home')
  const detailOpen = usePlayer((s) => s.detailTarget !== null)
  const isAdmin = useSocial((s) => Boolean(s.status?.isAdmin))
  const pendingNavTab = useSocial((s) => s.pendingNavTab)

  const navigateTo = (screen: AppScreen, opts?: DrawerNavOpts): void => {
    if (PRIMARY_TABS.has(screen)) {
      lastPrimaryRef.current = screen as PrimaryTab
    }
    if (screen === 'admin' && !useSocial.getState().status?.isAdmin) {
      return
    }
    usePlayer.getState().openDetail(null)
    setTab(screen)
    if (screen === 'social' && (opts?.socialTab || opts?.peerId)) {
      useSocial.getState().requestNavSocial(opts.peerId, opts.socialTab)
    }
  }

  useEffect(() => {
    void initNotifications()
    void ensureClientId().catch(() => undefined) // so the first SoundCloud song does not wait for it
    const offTap = subscribeNotificationTap((data) => {
      if (data.kind === 'message' || data.kind === 'request') {
        useSocial.getState().requestNavSocial(data.peerId)
      } else if (data.kind === 'support') {
        useSocial.getState().requestNavSocial(undefined, 'support')
      } else if (data.kind === 'support-admin') {
        useSocial.getState().requestNavAdmin('support')
      }
    })
    void usePlayer.getState().restore().then(startWidget)
    initDevices()
    initRecap()
    void useSocial.getState().init()
    const updTimer = setTimeout(() => void useUpdater.getState().checkForUpdates(true), 3000)
    let syncTimer: ReturnType<typeof setTimeout> | null = null
    const unsubLib = useLibrary.subscribe((st, prev) => {
      if (st.likedIds !== prev.likedIds || st.playlists !== prev.playlists) {
        const removed =
          prev.likedIds.some((id) => !st.likedIds.includes(id)) ||
          prev.playlists.some((p) => !st.playlists.some((np) => np.id === p.id))
        if (syncTimer) clearTimeout(syncTimer)
        syncTimer = setTimeout(() => void useSocial.getState().syncLibrary(removed), 1800)
      }
    })
    const pullSyncTimer = setInterval(() => {
      if (useSocial.getState().status?.signedIn) {
        void useSocial.getState().syncAccountLikes(false)
        void useSocial.getState().syncLibrary(false)
      }
    }, 30_000)
    const appStateSub = AppState.addEventListener('change', (nextState) => {
      if (nextState === 'active' && useSocial.getState().status?.signedIn) {
        void useSocial.getState().syncAccountLikes(false)
        void useSocial.getState().syncLibrary(false)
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

    const statsTimer = setInterval(() => {
      const pl = usePlayer.getState()
      const cur = pl.queue[pl.index]
      if (!pl.playing || !cur) return
      useStats.getState().addListeningSeconds(cur, 10)
    }, 10_000)

    return () => {
      clearTimeout(updTimer)
      clearInterval(pointsTimer)
      clearInterval(statsTimer)
      clearInterval(pullSyncTimer)
      appStateSub.remove()
      offTap()
      unsubLib()
      if (syncTimer) clearTimeout(syncTimer)
    }
  }, [])

  // Going to another screen closes the artist/album page above it.
  useEffect(() => usePlayer.getState().openDetail(null), [tab])

  useEffect(() => {
    if (!pendingNavTab) return
    usePlayer.getState().openDetail(null)
    setTab(pendingNavTab.tab)
    if (pendingNavTab.tab === 'social' && pendingNavTab.peerId && (!pendingNavTab.socialTab || pendingNavTab.socialTab === 'chat')) {
      void useSocial.getState().openChat(pendingNavTab.peerId)
    }
    const timer = setTimeout(() => useSocial.getState().clearPendingNav(), 150)
    return () => clearTimeout(timer)
  }, [pendingNavTab])

  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (usePlayer.getState().fullPlayerOpen || usePlayer.getState().detailTarget) return false
      if (drawerOpen) {
        setDrawerOpen(false)
        return true
      }
      if (!PRIMARY_TABS.has(tab)) {
        setTab(lastPrimaryRef.current)
        return true
      }
      return false
    })
    return () => sub.remove()
  }, [drawerOpen, tab])

  const navItems: { id: PrimaryTab; label: string; Icon: typeof Home }[] = [
    { id: 'home', label: ru ? 'Главная' : 'Home', Icon: Home },
    { id: 'search', label: ru ? 'Поиск' : 'Search', Icon: Search },
    { id: 'library', label: ru ? 'Медиатека' : 'Library', Icon: Library }
  ]

  const isSecondary = !PRIMARY_TABS.has(tab)
  const secondaryTitle: Record<Exclude<AppScreen, PrimaryTab>, string> = {
    stats: ru ? 'Статистика' : 'Listening stats',
    recent: ru ? 'Недавние' : 'Recents',
    market: ru ? 'Маркет' : 'Market',
    social: ru ? 'Друзья и чат' : 'Friends & Chat',
    settings: ru ? 'Настройки' : 'Settings',
    admin: ru ? 'Админ-панель' : 'Admin panel'
  }

  return (
    <View style={[styles.outer, { backgroundColor: c.bg }]}>
      <SafeAreaView style={styles.root} edges={['top', 'bottom']}>
        <StatusBar style={c.isLight ? 'dark' : 'light'} />

        {isSecondary && !detailOpen && (
          <View style={[styles.topHeader, { backgroundColor: c.bg }]}>
            <TouchableOpacity
              hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
              onPress={() => setTab(lastPrimaryRef.current)}
              style={styles.backBtn}
            >
              <ArrowLeft size={22} color={c.fg} />
            </TouchableOpacity>
            <DrawerAvatarButton onPress={() => setDrawerOpen(true)} />
            <Text numberOfLines={1} style={[styles.topTitle, { color: c.fg }]}>
              {secondaryTitle[tab as Exclude<AppScreen, PrimaryTab>]}
            </Text>
          </View>
        )}

        <View style={styles.content}>
          {tab === 'home' && <HomeScreen onOpenDrawer={() => setDrawerOpen(true)} />}
          {tab === 'search' && <SearchScreen onOpenDrawer={() => setDrawerOpen(true)} />}
          {tab === 'library' && <LibraryScreen onOpenDrawer={() => setDrawerOpen(true)} />}
          {tab === 'stats' && <StatsScreen />}
          {tab === 'recent' && <RecentScreen />}
          {tab === 'social' && <SocialScreen />}
          {tab === 'market' && <MarketScreen />}
          {tab === 'admin' && isAdmin && <AdminScreen />}
          {tab === 'settings' && <SettingsScreen />}
          <ArtistAlbumOverlay />
          <SnackBar />
        </View>

        <UpdateBanner />
        <OtherDeviceBar />
        <MiniPlayer />

        <View style={styles.tabBar}>
          {navItems.map(({ id, label, Icon }) => {
            const active = tab === id
            return (
              <TouchableOpacity
                key={id}
                onPress={() => {
                  lastPrimaryRef.current = id
                  usePlayer.getState().openDetail(null)
                  setTab(id)
                }}
                accessibilityRole="tab"
                accessibilityState={{ selected: active }}
                style={[styles.tabItem, active && { backgroundColor: c.surface }]}
              >
                <Icon size={21} color={active ? c.accent : c.muted} />
                <Text numberOfLines={1} style={{ fontSize: 14, fontWeight: active ? '600' : '500', color: active ? c.fg : c.muted }}>
                  {label}
                </Text>
              </TouchableOpacity>
            )
          })}
        </View>
      </SafeAreaView>

      <SideDrawer
        open={drawerOpen}
        activeTab={tab}
        onClose={() => setDrawerOpen(false)}
        onNavigate={navigateTo}
      />
      <SpotifyWebHost />
      <AccountWebHost />
      <FullPlayerModal />
      <Feed />
      <TrackActionSheet />
      <StoryCard />
      <ShareTrackSheet />
      <SnowOverlay />
      <NotificationBanner />
      <DialogHost />
      <LaunchIntro />
    </View>
  )
}

export default function App(): JSX.Element {
  const [fontsReady, fontError] = useFonts(FONTS)
  // The native splash has the same background, so waiting for the font is not visible.
  if (!fontsReady && !fontError) return <View style={{ flex: 1, backgroundColor: '#09090b' }} />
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
  topHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 14,
    paddingVertical: 10
  },
  backBtn: {
    width: 34,
    height: 34,
    alignItems: 'center',
    justifyContent: 'center'
  },
  topTitle: {
    fontSize: 19,
    fontWeight: '900',
    flex: 1
  },
  tabBar: {
    flexDirection: 'row',
    paddingHorizontal: 10,
    paddingTop: 2,
    paddingBottom: 4
  },
  tabItem: { flex: 1, height: 44, borderRadius: 22, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 }
})
