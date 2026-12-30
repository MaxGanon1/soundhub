import { useFonts } from 'expo-font'
import { StatusBar } from 'expo-status-bar'
import { ArrowLeft, Home, Library, Search, ShoppingBag, Users, WifiOff } from 'lucide-react-native'
import React, { useEffect, useRef, useState } from 'react'
import { ActivityIndicator, AppState, BackHandler, Linking, StyleSheet, Text, TouchableOpacity, View } from 'react-native'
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
import { openSharedPlaylist } from './src/lib/shareLink'
import { AdminScreen } from './src/screens/AdminScreen'
import { DownloadsScreen } from './src/screens/DownloadsScreen'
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
import { useOffline } from './src/store/offline'
import { initRecap } from './src/store/recap'
import { usePlayer } from './src/store/player'
import { useSocial } from './src/store/social'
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
  const offlineMode = useOffline((s) => s.settings.offlineMode)
  const activeDownloads = useOffline((s) => s.queue.filter((j) => j.status === 'queued' || j.status === 'downloading').length)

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

  // soundhub://playlist/<id>: the app was opened by a playlist link, cold or while running
  useEffect(() => {
    const open = (url: string | null): void => {
      if (url && /^soundhub:\/\/playlist\//i.test(url)) void openSharedPlaylist(url)
    }
    void Linking.getInitialURL().then(open).catch(() => undefined)
    const sub = Linking.addEventListener('url', (e) => open(e.url))
    return () => sub.remove()
  }, [])

  useEffect(() => {
    void initNotifications()
    void useOffline.getState().init()
    if (!useOffline.getState().settings.offlineMode) {
      void ensureClientId().catch(() => undefined) // so the first SoundCloud song does not wait for it
    }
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
    const unsubOffline = useOffline.subscribe((st, prev) => {
      if (prev.settings.offlineMode && !st.settings.offlineMode) {
        void ensureClientId().catch(() => undefined)
        if (useSocial.getState().status?.signedIn) {
          void useSocial.getState().syncAccountLikes(false)
          void useSocial.getState().syncLibrary(false)
        }
      }
    })
    const updTimer = setTimeout(() => {
      if (!useOffline.getState().settings.offlineMode) void useUpdater.getState().checkForUpdates(true)
    }, 3000)
    let syncTimer: ReturnType<typeof setTimeout> | null = null
    const unsubLib = useLibrary.subscribe((st, prev) => {
      if (st.likedIds !== prev.likedIds || st.playlists !== prev.playlists) {
        const removed =
          prev.likedIds.some((id) => !st.likedIds.includes(id)) ||
          prev.playlists.some((p) => !st.playlists.some((np) => np.id === p.id))
        if (syncTimer) clearTimeout(syncTimer)
        syncTimer = setTimeout(() => {
          if (!useOffline.getState().settings.offlineMode) void useSocial.getState().syncLibrary(removed)
        }, 1800)
      }
    })
    // the app started without network: the stored session is tried again
    const retrySignIn = (): void => {
      if (useOffline.getState().settings.offlineMode) return
      void mobileSocial.init().then((st) => st.signedIn && useSocial.getState().setStatus(st))
    }
    const pullSyncTimer = setInterval(() => {
      if (useOffline.getState().settings.offlineMode) return
      if (useSocial.getState().status?.signedIn) {
        void useSocial.getState().syncAccountLikes(false)
        void useSocial.getState().syncLibrary(false)
      } else retrySignIn()
    }, 30_000)
    const appStateSub = AppState.addEventListener('change', (nextState) => {
      if (useOffline.getState().settings.offlineMode) return
      if (nextState === 'active' && useSocial.getState().status?.signedIn) {
        void useSocial.getState().syncAccountLikes(false)
        void useSocial.getState().syncLibrary(false)
      } else if (nextState === 'active') retrySignIn()
    })
    // listening seconds, points and the report to other devices are counted in the playback service

    return () => {
      clearTimeout(updTimer)
      clearInterval(pullSyncTimer)
      appStateSub.remove()
      offTap()
      unsubOffline()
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

  const navItems: { id: AppScreen; label: string; Icon: typeof Home }[] = [
    { id: 'home', label: ru ? 'Главная' : 'Home', Icon: Home },
    { id: 'search', label: ru ? 'Поиск' : 'Search', Icon: Search },
    { id: 'library', label: ru ? 'Медиатека' : 'Library', Icon: Library },
    { id: 'social', label: ru ? 'Друзья' : 'Friends', Icon: Users },
    { id: 'market', label: ru ? 'Маркет' : 'Market', Icon: ShoppingBag }
  ]

  const isSecondary = !PRIMARY_TABS.has(tab)
  const secondaryTitle: Record<Exclude<AppScreen, PrimaryTab>, string> = {
    downloads: ru ? 'Скачанное' : 'Downloads',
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
          {tab === 'library' && (
            <LibraryScreen
              onOpenDrawer={() => setDrawerOpen(true)}
              onOpenDownloads={() => navigateTo('downloads')}
              onOpenRecent={() => navigateTo('recent')}
            />
          )}
          {tab === 'downloads' && <DownloadsScreen />}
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
        {(offlineMode || activeDownloads > 0) && tab !== 'downloads' && (
          <TouchableOpacity
            activeOpacity={0.85}
            onPress={() => navigateTo('downloads')}
            style={[
              styles.offlineBar,
              {
                backgroundColor: offlineMode ? 'rgba(245, 158, 11, 0.16)' : `${c.accent}1f`,
                borderColor: offlineMode ? 'rgba(251, 191, 36, 0.4)' : `${c.accent}44`
              }
            ]}
          >
            {offlineMode ? (
              <WifiOff size={14} color="#fbbf24" />
            ) : (
              <ActivityIndicator size="small" color={c.accent} />
            )}
            <Text
              numberOfLines={1}
              style={{
                flex: 1,
                fontSize: 12,
                fontWeight: '700',
                color: offlineMode ? '#fcd34d' : c.accent
              }}
            >
              {offlineMode
                ? ru
                  ? 'Офлайн-режим • играют только скачанные треки'
                  : 'Offline mode • downloaded tracks only'
                : ru
                  ? `Скачивается треков: ${activeDownloads}`
                  : `Downloading tracks: ${activeDownloads}`}
            </Text>
          </TouchableOpacity>
        )}
        <OtherDeviceBar />
        <MiniPlayer />

        <View style={[styles.tabBar, { backgroundColor: c.surface, borderColor: c.border }]}>
          {navItems.map(({ id, label, Icon }) => {
            const active = tab === id
            return (
              <TouchableOpacity
                key={id}
                onPress={() => {
                  usePlayer.getState().openDetail(null)
                  navigateTo(id)
                }}
                accessibilityLabel={label}
                accessibilityRole="tab"
                accessibilityState={{ selected: active }}
                style={styles.tabItem}
              >
                <View style={[styles.tabPill, active && { backgroundColor: `${c.accent}33` }]}>
                  <Icon size={21} color={active ? c.accent : c.muted} />
                </View>
                <Text numberOfLines={1} style={{ fontSize: 10, fontWeight: '600', color: active ? c.fg : c.muted }}>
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
  // floating pill with every main section in it
  tabBar: {
    flexDirection: 'row',
    marginHorizontal: 12,
    marginTop: 2,
    marginBottom: 6,
    height: 62,
    borderRadius: 31,
    borderWidth: 1,
    paddingHorizontal: 6
  },
  tabItem: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 2 },
  tabPill: { width: 48, height: 30, borderRadius: 15, alignItems: 'center', justifyContent: 'center' },
  offlineBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginHorizontal: 10,
    marginBottom: 6,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 10,
    borderWidth: 1
  }
})
