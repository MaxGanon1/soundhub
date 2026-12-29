import { createContext, useContext, useEffect, useState, type ReactNode } from 'react'
import { ArrowDownCircle, Clock, Download, Heart, Home, Library, Link2, Plus, RefreshCw, Search, Settings, Shield, ShoppingBag, TrendingUp, Users, Volume2 } from 'lucide-react'
import type { AutoUpdateState } from '@shared/types'
import { ResizeHandle } from './ResizeHandle'
import { Cover } from './ui'
import { SourceIcon } from './SourceIcon'
import { useCollections } from '@renderer/hooks/useCollections'
import { cx, isMac, plural } from '@renderer/lib/format'
import { useT } from '@renderer/lib/i18n'
import { useLibrary } from '@renderer/store/library'
import { useOffline } from '@renderer/store/offline'
import { usePlayer } from '@renderer/store/player'
import { useSocial } from '@renderer/store/social'
import { useSpotify } from '@renderer/store/spotify'
import { SIDEBAR_COLLAPSED, SIDEBAR_DEFAULT, useUI, useView, type View } from '@renderer/store/ui'

/** True when the sidebar is dragged down to icons only. */
const Compact = createContext(false)

function NavItem({
  icon,
  label,
  active,
  badge,
  dot,
  onClick
}: {
  icon: ReactNode
  label: string
  active: boolean
  badge?: number
  /** Keep the badge as a dot when compact (unread messages, not balances). */
  dot?: boolean
  onClick: () => void
}): JSX.Element {
  const compact = useContext(Compact)
  return (
    <button
      onClick={onClick}
      title={compact ? label : undefined}
      aria-label={label}
      className={cx(
        'relative flex h-[42px] w-full items-center gap-3.5 rounded-lg text-[15px] transition',
        compact ? 'justify-center' : 'px-3',
        active ? 'bg-surface2/50 font-semibold text-fg' : 'font-medium text-fg/75 hover:bg-surface2/30 hover:text-fg'
      )}
    >
      <span className={active ? 'text-accent' : ''}>{icon}</span>
      {!compact && <span className="flex-1 truncate text-left">{label}</span>}
      {badge && badge > 0 ? (
        compact ? (
          dot && <span className="absolute right-2.5 top-2 h-2 w-2 rounded-full bg-accent" />
        ) : (
          <span className="text-[13px] font-medium tabular-nums text-muted">{badge}</span>
        )
      ) : null}
    </button>
  )
}

export function Sidebar(): JSX.Element {
  const { t, lang } = useT()
  const ru = lang === 'ru'
  const view = useView()
  const navigate = useUI((s) => s.navigate)
  const pinned = useLibrary((s) => s.pinned)
  const likedCount = useLibrary((s) => s.likedIds.length)
  const downloadedCount = useOffline((s) => s.entryList.length)
  const createPlaylist = useLibrary((s) => s.createPlaylist)
  const contextId = usePlayer((s) => s.context?.id)
  const playing = usePlayer((s) => s.playing)
  const unreadTotal = useSocial((s) =>
    Object.values(s.unreadByPeer).reduce((a, b) => a + b, 0) + s.incoming.length + s.unreadSupport
  )
  const isAdmin = useSocial((s) => Boolean(s.status?.isAdmin))
  const pointsBalance = useSocial((s) => s.status?.profile?.pointsBalance ?? 0)
  const socialSignedIn = useSocial((s) => Boolean(s.status?.signedIn))
  const [updateState, setUpdateState] = useState<AutoUpdateState>({ phase: 'idle' })

  useEffect(() => {
    window.soundhub.updater
      .getState()
      .then((s) => setUpdateState(s))
      .catch(() => undefined)
    return window.soundhub.updater.onState((s) => setUpdateState(s))
  }, [])
  const { get } = useCollections()
  const go = (v: View) => () => navigate(v)
  const items = pinned
    .filter((id) => id !== 'liked')
    .map((id) => get(id))
    .filter((c): c is NonNullable<typeof c> => Boolean(c))
  const width = useUI((s) => s.sidebarWidth)
  const setWidth = useUI((s) => s.setSidebarWidth)
  const compact = width === SIDEBAR_COLLAPSED
  const likedActive = view.name === 'collection' && view.id === 'liked'

  return (
    <Compact.Provider value={compact}>
    <aside
      style={{ width: compact ? width : `min(${width}px, 34vw)` }}
      className="panel relative flex shrink-0 flex-col overflow-hidden p-2.5"
    >
      <ResizeHandle
        edge="right"
        width={width}
        label={ru ? 'Ширина меню' : 'Menu width'}
        onResize={setWidth}
        onReset={() => setWidth(compact ? SIDEBAR_DEFAULT : SIDEBAR_COLLAPSED)}
      />
      <nav className="space-y-0.5">
        <NavItem icon={<Home size={20} />} label={t('nav.home')} active={view.name === 'home'} onClick={go({ name: 'home' })} />
        <NavItem
          icon={<Search size={20} />}
          label={t('nav.search')}
          active={view.name === 'search'}
          onClick={() => {
            navigate({ name: 'search' })
            setTimeout(() => document.getElementById('global-search')?.focus(), 0)
          }}
        />
        <NavItem
          icon={<Library size={20} />}
          label={t('nav.library')}
          active={view.name === 'library'}
          onClick={go({ name: 'library' })}
        />
        <NavItem
          icon={<ArrowDownCircle size={20} />}
          label={ru ? 'Скачанное' : 'Downloads'}
          active={view.name === 'downloads'}
          badge={downloadedCount > 0 ? downloadedCount : undefined}
          onClick={go({ name: 'downloads' })}
        />
        <NavItem
          icon={<Clock size={20} />}
          label={ru ? 'Недавние' : 'Recents'}
          active={view.name === 'recent'}
          onClick={go({ name: 'recent' })}
        />
        <NavItem
          icon={<TrendingUp size={20} />}
          label={ru ? 'Статистика' : 'Stats'}
          active={view.name === 'stats'}
          onClick={go({ name: 'stats' })}
        />
        <NavItem
          icon={<Users size={20} />}
          label={ru ? 'Друзья и чат' : 'Friends & Chat'}
          active={view.name === 'social'}
          badge={unreadTotal}
          dot
          onClick={go({ name: 'social', tab: 'friends' })}
        />
        <NavItem
          icon={<ShoppingBag size={20} />}
          label={ru ? 'Маркет' : 'Market'}
          active={view.name === 'market'}
          badge={socialSignedIn && pointsBalance > 0 ? pointsBalance : undefined}
          onClick={go({ name: 'market', tab: 'shop' })}
        />
        {isAdmin && (
          <NavItem
            icon={<Shield size={20} />}
            label={ru ? 'Админка' : 'Admin'}
            active={view.name === 'admin'}
            onClick={go({ name: 'admin', tab: 'users' })}
          />
        )}
      </nav>

      <div className="h-6 shrink-0" />

      <div className={compact ? 'hidden' : 'flex items-center justify-between px-3 pb-2'}>
        <span className="text-sm font-bold text-fg">{t('nav.pinned')}</span>
        <div className="flex items-center gap-0.5">
          <button
            title={t('nav.importSpotify')}
            onClick={() => useSpotify.getState().setImportModalOpen(true)}
            className="grid h-7 w-7 place-items-center rounded-full text-muted transition hover:bg-surface2/60 hover:text-[#1DB954]"
          >
            <Link2 size={15} />
          </button>
          <button
            title={t('nav.newPlaylist')}
            onClick={() => navigate({ name: 'collection', id: createPlaylist() })}
            className="grid h-7 w-7 place-items-center rounded-full text-muted transition hover:bg-surface2/60 hover:text-fg"
          >
            <Plus size={16} />
          </button>
        </div>
      </div>

      <div className="-mx-1 flex-1 space-y-0.5 overflow-y-auto px-1">
        {/* Built-in Liked Songs */}
        <button
          onClick={go({ name: 'collection', id: 'liked' })}
          title={compact ? t('nav.liked') : undefined}
          className={cx(
            compact && 'justify-center',
            'flex w-full items-center gap-3 rounded-xl p-1.5 text-left transition',
            likedActive ? 'bg-surface2/50' : 'hover:bg-surface2/30'
          )}
        >
          <div className="grid h-10 w-10 shrink-0 place-items-center rounded-lg bg-[#5b3fd6] text-white">
            <Heart size={18} fill="currentColor" />
          </div>
          <div className={compact ? 'hidden' : 'min-w-0 flex-1'}>
            <div className={cx('truncate text-sm font-semibold', contextId === 'liked' && 'text-accent')}>
              {t('nav.liked')}
            </div>
            <div className="truncate text-[13px] text-muted">{plural(likedCount, 'track')}</div>
          </div>
          {!compact && contextId === 'liked' && playing && <Volume2 size={15} className="mr-1 shrink-0 text-accent" />}
        </button>

        {!compact && items.length === 0 && (
          <p className="px-3 py-2 text-xs leading-relaxed text-muted">{t('nav.pinnedEmpty')}</p>
        )}
        {items.map((c) => {
          const active = view.name === 'collection' && view.id === c.id
          return (
            <button
              key={c.id}
              onClick={go({ name: 'collection', id: c.id })}
              title={compact ? c.name : undefined}
              className={cx(
                compact && 'justify-center',
                'flex w-full items-center gap-3 rounded-xl p-1.5 text-left transition',
                active ? 'bg-surface2/50' : 'hover:bg-surface2/30'
              )}
            >
              <div className="relative shrink-0">
                <Cover
                  src={c.cover}
                  seed={c.name}
                  iconSize={16}
                  className={cx('h-10 w-10', c.kind === 'artist' ? 'rounded-full' : 'rounded-lg')}
                />
              </div>
              <div className={compact ? 'hidden' : 'min-w-0 flex-1'}>
                <div className={cx('truncate text-sm font-semibold', contextId === c.id && 'text-accent')}>{c.name}</div>
                <div className="flex items-center gap-1.5 text-[13px] text-muted">
                  {c.source !== 'mixed' && <SourceIcon source={c.source} size={12} />}
                  <span className="truncate">{c.kind === 'playlist' ? plural(c.tracks.length, 'track') : c.subtitle}</span>
                </div>
              </div>
              {!compact && contextId === c.id && playing && <Volume2 size={15} className="mr-1 shrink-0 text-accent" />}
            </button>
          )
        })}
      </div>

      <div className="h-2 shrink-0" />
      {(updateState.phase === 'downloading' || updateState.phase === 'verifying') && !compact && (
        <div className="mb-1.5 rounded-xl border border-accent/25 bg-accent/[0.08] px-3 py-2 text-xs">
          <div className="flex items-center justify-between gap-2 font-semibold text-fg">
            <span className="flex items-center gap-1.5 truncate">
              <Download size={13} className="shrink-0 text-accent" />
              {ru ? `Обновление v${updateState.version}` : `Updating v${updateState.version}`}
            </span>
            <span className="tabular-nums text-[11px] text-muted">{updateState.percent ?? 0}%</span>
          </div>
          <div className="mt-1.5 h-1 overflow-hidden rounded-full bg-fg/10">
            <div
              className="slider-fill h-full rounded-full bg-accent transition-all"
              style={{ width: `${Math.max(5, updateState.percent ?? 0)}%` }}
            />
          </div>
        </div>
      )}
      {updateState.phase === 'ready' && (
        <button
          onClick={() => void window.soundhub.updater.installNow()}
          className="mb-1.5 flex w-full items-center gap-2.5 rounded-xl border border-emerald-400/30 bg-emerald-500/15 px-3 py-2 text-left transition hover:bg-emerald-500/25"
        >
          <RefreshCw size={15} className="shrink-0 text-emerald-400" />
          <div className={compact ? 'hidden' : 'min-w-0 flex-1'}>
            <div className="truncate text-xs font-bold text-emerald-300">
              {ru ? `v${updateState.version} готова` : `v${updateState.version} ready`}
            </div>
            <div className="truncate text-[10px] text-fg/75">
              {isMac && !updateState.filePath ? (ru ? 'Нажми, чтобы скачать' : 'Click to download') : ru ? 'Нажми для перезапуска' : 'Click to restart'}
            </div>
          </div>
        </button>
      )}
      <NavItem
        icon={<Settings size={20} />}
        label={t('nav.settings')}
        active={view.name === 'settings'}
        onClick={go({ name: 'settings' })}
      />
    </aside>
    </Compact.Provider>
  )
}
