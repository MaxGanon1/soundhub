import { tx } from '@renderer/lib/i18n'
import { useEffect, useState, type ReactNode } from 'react'
import { Download, Heart, Home, Library, Plus, RefreshCw, Search, Settings, Shield, ShoppingBag, TrendingUp, Users } from 'lucide-react'
import type { AutoUpdateState } from '@shared/types'
import { Cover } from './ui'
import { useCollections } from '@renderer/hooks/useCollections'
import { cx, isMac } from '@renderer/lib/format'
import { useT } from '@renderer/lib/i18n'
import { useLibrary } from '@renderer/store/library'
import { usePlayer } from '@renderer/store/player'
import { useSocial } from '@renderer/store/social'
import { useUI, useView, type View } from '@renderer/store/ui'

function NavItem({
  icon,
  label,
  active,
  badge,
  onClick
}: {
  icon: ReactNode
  label: string
  active: boolean
  badge?: number
  onClick: () => void
}): JSX.Element {
  return (
    <button
      onClick={onClick}
      title={label}
      aria-label={label}
      className={cx(
        'relative flex h-[52px] w-[68px] shrink-0 flex-col items-center justify-center gap-1 rounded-2xl text-[10px] font-semibold leading-none transition',
        active ? 'is-active bg-accent/20 text-fg' : 'text-muted hover:bg-surface2/40 hover:text-fg'
      )}
    >
      <span className={active ? 'text-accent' : ''}>{icon}</span>
      <span className="max-w-full truncate px-1">{label}</span>
      {badge && badge > 0 ? (
        <span className="absolute right-2 top-1 grid h-4 min-w-[16px] place-items-center rounded-full bg-accent px-1 text-[10px] font-bold text-accent-fg">
          {badge > 99 ? '99+' : badge}
        </span>
      ) : null}
    </button>
  )
}

/** Narrow icon rail: sections on top, pinned covers in the middle, settings at the bottom. */
export function Sidebar(): JSX.Element {
  const { t } = useT()
  const view = useView()
  const navigate = useUI((s) => s.navigate)
  const pinned = useLibrary((s) => s.pinned)
  const createPlaylist = useLibrary((s) => s.createPlaylist)
  const contextId = usePlayer((s) => s.context?.id)
  const unreadTotal = useSocial((s) =>
    Object.values(s.unreadByPeer).reduce((a, b) => a + b, 0) + s.incoming.length + s.unreadSupport
  )
  const isAdmin = useSocial((s) => Boolean(s.status?.isAdmin))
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
  const pin = (active: boolean, playing: boolean): string =>
    cx(
      'relative grid h-11 w-11 shrink-0 place-items-center transition hover:scale-105',
      (active || playing) && 'ring-2 ring-accent ring-offset-2 ring-offset-canvas'
    )

  return (
    <aside className="relative flex w-[84px] shrink-0 flex-col items-center pb-1">
      <nav className="flex flex-col items-center gap-1">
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
          active={view.name === 'library' || view.name === 'downloads' || view.name === 'recent'}
          onClick={go({ name: 'library' })}
        />
        <NavItem
          icon={<TrendingUp size={20} />}
          label={tx('Статистика', 'Stats')}
          active={view.name === 'stats'}
          onClick={go({ name: 'stats' })}
        />
        <NavItem
          icon={<Users size={20} />}
          label={tx('Друзья', 'Friends')}
          active={view.name === 'social'}
          badge={unreadTotal}
          onClick={go({ name: 'social', tab: 'friends' })}
        />
        <NavItem
          icon={<ShoppingBag size={20} />}
          label={tx('Маркет', 'Market')}
          active={view.name === 'market'}
          onClick={go({ name: 'market', tab: 'shop' })}
        />
        {isAdmin && (
          <NavItem
            icon={<Shield size={20} />}
            label={tx('Админка', 'Admin')}
            active={view.name === 'admin'}
            onClick={go({ name: 'admin', tab: 'users' })}
          />
        )}
      </nav>

      <div className="my-2.5 h-px w-8 shrink-0 bg-fg/10" />

      <div className="no-scrollbar flex w-full flex-1 flex-col items-center gap-2.5 overflow-y-auto py-1">
        <button
          onClick={go({ name: 'collection', id: 'liked' })}
          title={t('nav.liked')}
          className={cx(
            pin(view.name === 'collection' && view.id === 'liked', contextId === 'liked'),
            'rounded-[14px] bg-gradient-to-br from-[#5b3fd6] to-[#c04be0] text-white'
          )}
        >
          <Heart size={18} fill="currentColor" />
        </button>
        {items.map((c) => (
          <button
            key={c.id}
            onClick={go({ name: 'collection', id: c.id })}
            title={c.name}
            className={cx(
              pin(view.name === 'collection' && view.id === c.id, contextId === c.id),
              c.kind === 'artist' ? 'rounded-full' : 'rounded-[14px]'
            )}
          >
            <Cover
              src={c.cover}
              seed={c.name}
              iconSize={16}
              className={cx('h-11 w-11', c.kind === 'artist' ? 'rounded-full' : 'rounded-[14px]')}
            />
          </button>
        ))}
        <button
          title={t('nav.newPlaylist')}
          onClick={() => navigate({ name: 'collection', id: createPlaylist() })}
          className="grid h-11 w-11 shrink-0 place-items-center rounded-[14px] border border-dashed border-fg/20 text-muted transition hover:border-fg/40 hover:text-fg"
        >
          <Plus size={18} />
        </button>
      </div>

      {(updateState.phase === 'downloading' || updateState.phase === 'verifying') && (
        <div
          title={tx('Обновление v{0}', 'Updating v{0}', updateState.version)}
          className="mb-1 flex h-8 w-[68px] shrink-0 items-center justify-center gap-1 rounded-full bg-accent/15 text-[11px] font-bold tabular-nums text-accent"
        >
          <Download size={12} />
          {updateState.percent ?? 0}%
        </div>
      )}
      {updateState.phase === 'ready' && (
        <button
          onClick={() => void window.soundhub.updater.installNow()}
          title={`${tx('v{0} готова', 'v{0} ready', updateState.version)} — ${
            isMac && !updateState.filePath ? tx('Нажми, чтобы скачать', 'Click to download') : tx('Нажми для перезапуска', 'Click to restart')
          }`}
          className="mb-1 grid h-9 w-[68px] shrink-0 place-items-center rounded-full border border-emerald-400/30 bg-emerald-500/15 text-emerald-400 transition hover:bg-emerald-500/25"
        >
          <RefreshCw size={16} />
        </button>
      )}
      <NavItem
        icon={<Settings size={20} />}
        label={t('nav.settings')}
        active={view.name === 'settings'}
        onClick={go({ name: 'settings' })}
      />
    </aside>
  )
}
