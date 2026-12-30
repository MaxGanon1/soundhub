import { useEffect } from 'react'
import { openSharedPlaylist } from './lib/sharedPlaylist'
import { Ambient } from './components/Ambient'
import { ContextMenu } from './components/ContextMenu'
import { FriendsPanel } from './components/FriendsPanel'
import { FullscreenPlayer } from './components/FullscreenPlayer'
import { LaunchIntro } from './components/LaunchIntro'
import { LibraryImportModal } from './components/LibraryImportModal'
import { MatchPickerModal } from './components/MatchPickerModal'
import { NowPlayingPanel } from './components/NowPlayingPanel'
import { OtherDeviceBar } from './components/OtherDeviceBar'
import { PlayerBar } from './components/PlayerBar'
import { QueuePanel } from './components/QueuePanel'
import { SaveTrackPopover } from './components/SaveTrackPopover'
import { ShareTrackModal } from './components/ShareTrackModal'
import { StoryCard } from './components/StoryCard'
import { Sidebar } from './components/Sidebar'
import { SnowOverlay } from './components/SnowOverlay'
import { SoundFxPanel } from './components/SoundFxPanel'
import { SpotifyImportModal } from './components/SpotifyImportModal'
import { SpotifyPlaylistsModal } from './components/SpotifyPlaylistsModal'
import { ThemeApplier } from './components/ThemeApplier'
import { ThemePanel } from './components/ThemePanel'
import { Toasts } from './components/Toasts'
import { TopBar } from './components/TopBar'
import { audio, hasAudioSource } from './lib/audio'
import { useGlobalShortcuts } from './hooks/useGlobalShortcuts'
import { initDevices } from './store/devices'
import { initRecap } from './store/recap'
import { useLibrary } from './store/library'
import { useOffline } from './store/offline'
import { useImporter } from './store/importer'
import { initPlayer, usePlayer } from './store/player'
import { useSocial } from './store/social'
import { useSpotify } from './store/spotify'
import { useStats } from './store/stats'
import { useUI, useView } from './store/ui'
import { useYouTube } from './store/youtube'
import { useYtDlp } from './store/ytdlp'
import { AdminView } from './views/AdminView'
import { ArtistView } from './views/ArtistView'
import { CollectionView } from './views/CollectionView'
import { DownloadsView } from './views/DownloadsView'
import { HomeView } from './views/HomeView'
import { LibraryView } from './views/LibraryView'
import { MarketView } from './views/MarketView'
import { MixView } from './views/MixView'
import { MoodView } from './views/MoodView'
import { OnlineAlbumView } from './views/OnlineAlbumView'
import { RecentView } from './views/RecentView'
import { RemotePlaylistView } from './views/RemotePlaylistView'
import { SearchView } from './views/SearchView'
import { SettingsView } from './views/SettingsView'
import { SocialView } from './views/SocialView'
import { StatsView } from './views/StatsView'

function ViewRouter(): JSX.Element {
  const view = useView()
  return (
    <div key={JSON.stringify(view)} className="h-full animate-fade-in overflow-y-auto">
      {view.name === 'home' && <HomeView />}
      {view.name === 'search' && <SearchView />}
      {view.name === 'library' && <LibraryView tab={view.tab} />}
      {view.name === 'collection' && <CollectionView id={view.id} />}
      {view.name === 'remote-playlist' && (
        <RemotePlaylistView
          source={view.source}
          playlistId={view.playlistId}
          title={view.title}
          cover={view.cover}
        />
      )}
      {view.name === 'mix' && <MixView mix={view.mix} />}
      {view.name === 'mood' && <MoodView id={view.id} />}
      {view.name === 'artist' && <ArtistView artistId={view.artistId} artistName={view.artistName} />}
      {view.name === 'online-album' && <OnlineAlbumView albumId={view.albumId} />}
      {view.name === 'social' && <SocialView initialTab={view.tab} initialPeerId={view.peerId} />}
      {view.name === 'market' && <MarketView initialTab={view.tab} giftTo={view.giftTo} />}
      {view.name === 'recent' && <RecentView />}
      {view.name === 'downloads' && <DownloadsView />}
      {view.name === 'stats' && <StatsView />}
      {view.name === 'settings' && <SettingsView initialTab={view.tab} />}
      {view.name === 'admin' && <AdminView initialTab={view.tab} />}
    </div>
  )
}

export default function App(): JSX.Element {
  useGlobalShortcuts()

  useEffect(() => {
    initPlayer()
    const offOfflineInit = useOffline.getState().init()
    const lib = useLibrary.getState()
    lib.load().catch((e) => console.error('library load failed', e))
    useYtDlp.getState().check().catch(() => undefined)
    Promise.all([
      useYouTube.getState().load().catch(() => undefined),
      useImporter.getState().loadScAuth().catch(() => undefined)
    ])
      .then(() => useImporter.getState().syncPlaylists(true))
      .catch(() => undefined)
    useSpotify.getState().loadConfig().catch(() => undefined)
    initDevices()
    initRecap()
    useSocial.getState().init().catch(() => undefined)
    const unsubActivity = usePlayer.subscribe((state, prev) => {
      const cur = state.queue[state.index]
      const old = prev.queue[prev.index]
      if (cur?.id !== old?.id || state.playing !== prev.playing) {
        useSocial.getState().syncPlayerActivity(cur, state.playing)
        if (cur) {
          void window.soundhub.discord.update({
            title: cur.title,
            artist: cur.artist,
            album: cur.album,
            coverUrl: cur.cover,
            playing: state.playing,
            elapsedSec: audio.currentTime || 0,
            durationSec: state.duration || cur.duration || 0
          })
        } else {
          void window.soundhub.discord.update(null)
        }
      }
    })
    const pushMini = (): void => {
      const p = usePlayer.getState()
      const cur = p.queue[p.index] ?? null
      const liked = cur ? useLibrary.getState().likedIds.includes(cur.id) : false
      window.soundhub.mini.pushState({
        track: cur
          ? { id: cur.id, title: cur.title, artist: cur.artist, cover: cur.cover, source: cur.source }
          : null,
        playing: p.playing,
        time: Number.isFinite(audio.currentTime) ? audio.currentTime : 0,
        duration: p.duration || cur?.duration || 0,
        liked
      })
    }
    pushMini()
    const miniTimer = window.setInterval(() => {
      if (usePlayer.getState().playing) pushMini()
    }, 300)
    const unsubMiniPlayer = usePlayer.subscribe(pushMini)
    const unsubMiniLib = useLibrary.subscribe((s, prev) => {
      if (s.likedIds !== prev.likedIds) pushMini()
    })
    const offMiniAction = window.soundhub.mini.onAction((action) => {
      const p = usePlayer.getState()
      if (action.type === 'toggle') p.toggle()
      else if (action.type === 'next') p.next()
      else if (action.type === 'prev') p.prev()
      else if (action.type === 'seek') p.seek(action.time)
      else if (action.type === 'like') {
        const cur = p.queue[p.index]
        if (cur) useLibrary.getState().toggleLike(cur)
      }
    })
    let syncLibTimer: ReturnType<typeof setTimeout> | null = null
    const unsubLibSync = useLibrary.subscribe((state, prev) => {
      if (state.likedIds !== prev.likedIds || state.playlists !== prev.playlists) {
        if (syncLibTimer) clearTimeout(syncLibTimer)
        syncLibTimer = setTimeout(() => {
          void useSocial.getState().syncLibrary()
        }, 1800)
      }
    })
    // Bilateral library sync: pull+merge likes & playlists from mobile every 30s and on window focus
    const onFocusSync = (): void => {
      if (useOffline.getState().isEffectiveOffline()) return
      if (useSocial.getState().status?.signedIn) {
        void useSocial.getState().syncAccountLikes(false)
        void useSocial.getState().syncLibrary()
      }
    }
    window.addEventListener('focus', onFocusSync)
    const pullSyncTimer = window.setInterval(onFocusSync, 30_000)

    // Listening Stats heartbeat: +10s while music plays
    const statsTimer = window.setInterval(() => {
      const pl = usePlayer.getState()
      const cur = pl.queue[pl.index]
      if (!pl.playing || !cur || !hasAudioSource()) return
      useStats.getState().addListeningSeconds(cur, 10)
    }, 10_000)

    // Listening Points heartbeat: +1 point every 20s while music plays unmuted
    const pointsTimer = window.setInterval(() => {
      const soc = useSocial.getState()
      const pl = usePlayer.getState()
      if (useOffline.getState().isEffectiveOffline()) return
      if (!soc.status?.signedIn || !soc.status.enabled) return
      if (!pl.playing || pl.muted || pl.volume <= 0 || !hasAudioSource()) return
      void window.soundhub.social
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

    const offScan = window.soundhub.library.onScanProgress((p) => useLibrary.setState({ scan: p.phase === 'done' ? null : p }))
    const offDl = window.soundhub.ytdlp.onDownloadProgress((p) =>
      useYtDlp.getState().setProgress(p.phase === 'done' ? null : p)
    )
    const offMedia = window.soundhub.app.onMediaKey((action) => {
      const p = usePlayer.getState()
      if (action === 'toggle') p.toggle()
      else if (action === 'next') p.next()
      else if (action === 'prev') p.prev()
      else if (action === 'stop') p.pause()
    })
    // soundhub://playlist/<id>: the app was opened by a playlist link, now or before this window was ready
    const takeLink = (): void =>
      void window.soundhub.app.takePendingLink().then((url) => {
        if (url) void openSharedPlaylist(url)
      })
    takeLink()
    const offOpenLink = window.soundhub.app.onOpenLink(takeLink)
    const offNavigate = window.soundhub.app.onNavigate((target) => {
      const nav = useUI.getState().navigate
      if (target.name === 'social') {
        nav({
          name: 'social',
          tab: (target.tab as 'chat' | 'friends' | 'profile' | 'support') ?? 'friends',
          peerId: target.peerId
        })
      } else if (target.name === 'admin') {
        nav({ name: 'admin', tab: (target.tab as 'users' | 'support' | 'donators') ?? 'support' })
      } else if (target.name === 'settings') {
        nav({
          name: 'settings',
          tab: (target.tab as 'general' | 'accounts' | 'library' | 'updates' | 'donate') ?? 'general'
        })
      }
    })
    // hooks used by the automated smoke test
    window.__soundhubReload = () => useLibrary.getState().load()
    window.__soundhubNav = (v) => useUI.getState().navigate(v)
    window.__soundhubSmokePlay = () => {
      const tracks = useLibrary.getState().tracks
      if (!tracks.length) return 'no-tracks'
      usePlayer.getState().playQueue(tracks, 0, { name: 'Smoke test' })
      return `playing ${tracks[0].title}`
    }
    window.__soundhubSmokePlayQuery = async (query: string) => {
      const t0 = Date.now()
      audio.muted = true
      const res = await window.soundhub.search.online({ query, sources: ['soundcloud'], limit: 5 })
      const track = res.tracks[0]
      if (!track) return { ok: false, error: 'no soundcloud track found' }
      usePlayer.getState().playQueue([track], 0, { name: 'Smoke live' })
      const deadline = Date.now() + 7000
      while (Date.now() < deadline) {
        await new Promise((r) => setTimeout(r, 150))
        if (!audio.paused && audio.currentTime > 0.3) {
          const cur = usePlayer.getState().queue[usePlayer.getState().index]
          audio.pause()
          return {
            ok: true,
            elapsedMs: Date.now() - t0,
            currentTime: Number(audio.currentTime.toFixed(2)),
            duration: Number((audio.duration || cur?.duration || 0).toFixed(1)),
            title: `${cur?.artist} - ${cur?.title}`,
            source: cur?.source,
            quality: cur?.streamQuality
          }
        }
      }
      const cur = usePlayer.getState().queue[usePlayer.getState().index]
      return {
        ok: false,
        elapsedMs: Date.now() - t0,
        currentTime: Number(audio.currentTime.toFixed(2)),
        paused: audio.paused,
        readyState: audio.readyState,
        title: `${cur?.artist} - ${cur?.title}`,
        matchedTitle: cur?.matchedTitle,
        error: 'timed out waiting for playback'
      }
    }
    window.__soundhubSmokePlayYouTube = async (query: string) => {
      const t0 = Date.now()
      audio.muted = true
      const res = await window.soundhub.search.online({ query, sources: ['youtube'], limit: 5 })
      const track = res.tracks[0]
      if (!track) return { ok: false, error: 'no youtube track found' }
      usePlayer.getState().playQueue([track], 0, { name: 'Smoke YT live' })
      const deadline = Date.now() + 20000
      while (Date.now() < deadline) {
        await new Promise((r) => setTimeout(r, 150))
        if (!audio.paused && audio.currentTime > 0.3) {
          const cur = usePlayer.getState().queue[usePlayer.getState().index]
          audio.pause()
          return {
            ok: true,
            elapsedMs: Date.now() - t0,
            currentTime: Number(audio.currentTime.toFixed(2)),
            duration: Number((audio.duration || cur?.duration || 0).toFixed(1)),
            title: `${cur?.artist} - ${cur?.title}`,
            source: cur?.source,
            quality: cur?.streamQuality
          }
        }
      }
      const cur = usePlayer.getState().queue[usePlayer.getState().index]
      return {
        ok: false,
        elapsedMs: Date.now() - t0,
        currentTime: Number(audio.currentTime.toFixed(2)),
        paused: audio.paused,
        readyState: audio.readyState,
        title: `${cur?.artist} - ${cur?.title}`,
        source: cur?.source,
        error: 'timed out waiting for youtube playback'
      }
    }
    return () => {
      unsubActivity()
      unsubLibSync()
      unsubMiniPlayer()
      unsubMiniLib()
      offMiniAction()
      offOfflineInit()
      window.clearInterval(miniTimer)
      window.clearInterval(pointsTimer)
      window.clearInterval(pullSyncTimer)
      window.clearInterval(statsTimer)
      window.removeEventListener('focus', onFocusSync)
      if (syncLibTimer) clearTimeout(syncLibTimer)
      offScan()
      offDl()
      offMedia()
      offNavigate()
      offOpenLink()
    }
  }, [])

  return (
    <div className="relative flex h-screen flex-col overflow-hidden">
      <ThemeApplier />
      <Ambient />
      <TopBar />
      <div className="relative z-10 flex min-h-0 flex-1 gap-2 px-2">
        <Sidebar />
        <main className="stage relative min-w-0 flex-1 overflow-hidden">
          <ViewRouter />
        </main>
        <NowPlayingPanel />
        <QueuePanel />
        <FriendsPanel />
      </div>
      <OtherDeviceBar />
      <PlayerBar />
      <ThemePanel />
      <FullscreenPlayer />
      <LibraryImportModal />
      <SpotifyImportModal />
      <SpotifyPlaylistsModal />
      <MatchPickerModal />
      <ShareTrackModal />
      <StoryCard />
      <SoundFxPanel />
      <SaveTrackPopover />
      <ContextMenu />
      <Toasts />
      <SnowOverlay />
      <LaunchIntro />
    </div>
  )
}
