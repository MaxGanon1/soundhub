import { AudioLines, ChevronLeft, ChevronRight, Paintbrush, Search, Users, X } from 'lucide-react'
import { IconButton } from './ui'
import { cx } from '@renderer/lib/format'
import { useT } from '@renderer/lib/i18n'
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
    <header className="drag relative z-30 flex h-12 shrink-0 items-center gap-3 pl-4 pr-[150px]">
      <div className="flex w-[216px] shrink-0 items-center gap-2">
        <div className="accent-btn neon-glow grid h-7 w-7 place-items-center rounded-lg">
          <AudioLines size={16} strokeWidth={2.5} />
        </div>
        <span className="text-[15px] font-bold tracking-tight">SoundHub</span>
      </div>

      <div className="no-drag flex items-center gap-1">
        <IconButton onClick={back} disabled={cursor === 0} className="h-8 w-8 bg-black/20" aria-label={t('topbar.back')}>
          <ChevronLeft size={18} />
        </IconButton>
        <IconButton
          onClick={forward}
          disabled={cursor >= historyLen - 1}
          className="h-8 w-8 bg-black/20"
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
            className="panel h-10 w-full rounded-full pl-11 pr-10 text-sm outline-none transition placeholder:text-muted focus:ring-2 focus:ring-accent/60"
            style={{ borderRadius: 9999 }}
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

      <button
        onClick={() => toggleFriends()}
        title={ru ? 'Друзья слушают' : 'Friend Activity'}
        className={cx(
          'no-drag relative grid h-9 w-9 place-items-center rounded-full transition',
          friendsOpen ? 'accent-btn' : 'bg-black/20 text-muted hover:text-fg'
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
          panelOpen ? 'accent-btn' : 'bg-black/20 text-muted hover:text-fg'
        )}
      >
        <Paintbrush size={17} />
      </button>
    </header>
  )
}
