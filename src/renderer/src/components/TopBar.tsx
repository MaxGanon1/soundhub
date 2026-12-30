import { openSharedPlaylist, shareIdFromLink } from '@renderer/lib/sharedPlaylist'
import { tx } from '@renderer/lib/i18n'
import { ArrowDown, ChevronLeft, ChevronRight, Paintbrush, Search, Sparkles, Users, WifiOff, X } from 'lucide-react'
import { FramedAvatar } from './UserBadges'
import { Logo } from './Logo'
import { IconButton } from './ui'
import { cx, isMac } from '@renderer/lib/format'
import { useT } from '@renderer/lib/i18n'
import { useOffline } from '@renderer/store/offline'
import { useSocial } from '@renderer/store/social'
import { useTheme } from '@renderer/store/theme'
import { useUI, useView } from '@renderer/store/ui'

export function TopBar(): JSX.Element {
  const { t, lang } = useT()
  const ru = lang === 'ru'
  const cursor = useUI((s) => s.cursor)
  const historyLen = useUI((s) => s.history.length)
  const back = useUI((s) => s.back)
  const forward = useUI((s) => s.forward)
  const navigate = useUI((s) => s.navigate)
  const query = useUI((s) => s.searchQuery)
  const setSearch = useUI((s) => s.setSearch)
  const triggerSearch = useUI((s) => s.triggerSearch)
  const filter = useUI((s) => s.filter)
  const view = useView()
  const panelOpen = useTheme((s) => s.panelOpen)
  const togglePanel = useTheme((s) => s.togglePanel)
  const friendsOpen = useUI((s) => s.friendsOpen)
  const toggleFriends = useUI((s) => s.toggleFriends)
  const hasLiveFriend = useSocial((s) => s.friends.some((f) => f.activity?.isPlaying && f.activity.trackTitle))
  const offlineMode = useOffline((s) => s.settings.offlineMode)
  const networkOnline = useOffline((s) => s.networkOnline)
  const activeJobs = useOffline((s) => s.queue.filter((j) => j.status === 'queued' || j.status === 'downloading').length)
  const toggleOfflineMode = useOffline((s) => s.toggleOfflineMode)
  const effectiveOffline = offlineMode || !networkOnline
  const profile = useSocial((s) => (s.status?.signedIn ? s.status.profile : undefined))

  const placeholder =
    filter === 'youtube'
      ? t('search.ph.youtube')
      : filter === 'spotify'
        ? t('search.ph.spotify')
        : filter === 'soundcloud'
          ? t('search.ph.soundcloud')
          : filter === 'local'
            ? t('search.ph.local')
            : t('search.ph.all')

  return (
    <header className={cx('drag relative z-30 flex h-14 shrink-0 items-center gap-2.5', isMac ? 'pl-[88px] pr-4' : 'pl-4 pr-[150px]')}>
      <div className={cx('flex shrink-0 items-center gap-2', isMac ? 'w-[144px]' : 'w-[170px]')}>
        <Logo size={30} />
        <span className="text-[17px] font-bold tracking-tight">SoundHub</span>
      </div>

      <div className="no-drag flex items-center gap-1">
        <IconButton onClick={back} disabled={cursor === 0} className="h-8 w-8 bg-transparent" aria-label={t('topbar.back')}>
          <ChevronLeft size={18} />
        </IconButton>
        <IconButton
          onClick={forward}
          disabled={cursor >= historyLen - 1}
          className="h-8 w-8 bg-transparent"
          aria-label={t('topbar.forward')}
        >
          <ChevronRight size={18} />
        </IconButton>
      </div>

      <div className="flex flex-1 justify-center">
        <div className="no-drag group relative w-full max-w-[520px]">
          <Search
            size={17}
            className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-muted transition group-focus-within:text-fg"
          />
          <input
            id="global-search"
            value={query}
            placeholder={placeholder}
            spellCheck={false}
            onChange={(e) => {
              // a pasted playlist link opens the playlist instead of searching for the address
              if (shareIdFromLink(e.target.value)) {
                setSearch('')
                void openSharedPlaylist(e.target.value)
                return
              }
              setSearch(e.target.value)
              if (view.name !== 'search') navigate({ name: 'search' })
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                if (view.name !== 'search') navigate({ name: 'search' })
                triggerSearch()
              }
            }}
            onFocus={() => {
              if (query && view.name !== 'search') navigate({ name: 'search' })
            }}
            className="h-10 w-full rounded-full bg-surface2/60 pl-11 pr-10 text-sm outline-none transition placeholder:text-muted focus:ring-2 focus:ring-accent/60"
          />
          {query && (
            <button
              onClick={() => setSearch('')}
              className="absolute right-3 top-1/2 -translate-y-1/2 text-muted hover:text-fg"
              aria-label={t('topbar.clear')}
            >
              <X size={16} />
            </button>
          )}
        </div>
      </div>

      {activeJobs > 0 && (
        <button
          onClick={() => navigate({ name: 'downloads' })}
          title={tx('Открыть очередь загрузки', 'Open download queue')}
          className="no-drag flex h-8 shrink-0 items-center gap-1 rounded-full bg-accent/20 px-2.5 text-xs font-bold tabular-nums text-accent ring-1 ring-accent/40 transition hover:bg-accent/30"
        >
          <ArrowDown size={13} className="animate-bounce" />
          {activeJobs}
        </button>
      )}

      {profile && (
        <button
          onClick={() => navigate({ name: 'market', tab: 'shop' })}
          title={tx('Поинты', 'Points')}
          className="no-drag flex h-9 shrink-0 items-center gap-1.5 rounded-full bg-surface2/60 px-3 text-[13px] font-bold tabular-nums text-fg transition hover:bg-surface2"
        >
          <Sparkles size={15} className="text-accent" />
          {(profile.pointsBalance ?? 0).toLocaleString('ru-RU')}
        </button>
      )}

      <button
        onClick={() => void toggleOfflineMode()}
        title={
          effectiveOffline
            ? !networkOnline && !offlineMode
              ? tx('Нет подключения к сети (офлайн)', 'No internet connection (offline)')
              : tx('Выключить офлайн-режим', 'Disable offline mode')
            : tx('Включить офлайн-режим', 'Enable offline mode')
        }
        className={cx(
          'no-drag flex h-8 shrink-0 items-center gap-1.5 rounded-full px-2.5 text-xs font-semibold transition',
          effectiveOffline
            ? 'bg-amber-500/20 text-amber-300 ring-1 ring-amber-400/40 hover:bg-amber-500/30'
            : 'bg-transparent text-muted hover:bg-surface2/50 hover:text-fg'
        )}
      >
        <WifiOff size={14} />
        {effectiveOffline && <span>{tx('Офлайн', 'Offline')}</span>}
      </button>

      <button
        onClick={() => toggleFriends()}
        title={tx('Друзья слушают', 'Friend Activity')}
        className={cx(
          'no-drag relative grid h-9 w-9 place-items-center rounded-full transition',
          friendsOpen ? 'accent-btn' : 'bg-transparent text-muted hover:text-fg'
        )}
      >
        <Users size={17} />
        {hasLiveFriend && !friendsOpen && (
          <span className="absolute right-1.5 top-1.5 h-2 w-2 rounded-full bg-emerald-400 ring-2 ring-canvas" />
        )}
      </button>

      <button
        onClick={() => togglePanel()}
        title={t('topbar.themes')}
        className={cx(
          'no-drag grid h-9 w-9 place-items-center rounded-full transition',
          panelOpen ? 'accent-btn' : 'bg-transparent text-muted hover:text-fg'
        )}
      >
        <Paintbrush size={17} />
      </button>

      {profile && (
        <button
          onClick={() => navigate({ name: 'social', tab: 'profile' })}
          title={tx('Профиль', 'Profile')}
          className="no-drag shrink-0 rounded-full transition hover:opacity-85"
        >
          <FramedAvatar src={profile.avatarData} name={profile.displayName} size={32} badges={profile.badges} ringColor={profile.profileAccent} />
        </button>
      )}
    </header>
  )
}
