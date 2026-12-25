import { useEffect, useRef, useState } from 'react'
import { Check, Disc3, Heart, Plus, X } from 'lucide-react'
import { Cover } from './ui'
import { cx } from '@renderer/lib/format'
import { useT } from '@renderer/lib/i18n'
import { useLibrary } from '@renderer/store/library'
import { toast, useUI } from '@renderer/store/ui'

const POP_W = 286
const POP_MAX_H = 380

export function SaveTrackPopover(): JSX.Element | null {
  const { lang } = useT()
  const ru = lang === 'ru'
  const pop = useUI((s) => s.savePopover)
  const close = useUI((s) => s.closeSavePopover)
  const navigate = useUI((s) => s.navigate)
  const playlists = useLibrary((s) => s.playlists)
  const likedIds = useLibrary((s) => s.likedIds)
  const { toggleLike, toggleTrackInPlaylist, createPlaylist, rememberTrack } = useLibrary.getState()

  const ref = useRef<HTMLDivElement>(null)
  const [newName, setNewName] = useState('')
  const [creating, setCreating] = useState(false)

  useEffect(() => {
    setNewName('')
    setCreating(false)
    if (!pop) return
    const onDown = (e: MouseEvent): void => {
      if (!ref.current?.contains(e.target as Node)) close()
    }
    const onKey = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') close()
    }
    window.addEventListener('mousedown', onDown)
    window.addEventListener('keydown', onKey)
    window.addEventListener('resize', close)
    return () => {
      window.removeEventListener('mousedown', onDown)
      window.removeEventListener('keydown', onKey)
      window.removeEventListener('resize', close)
    }
  }, [pop, close])

  if (!pop) return null
  const tr = pop.track
  const isLiked = likedIds.includes(tr.id)

  const left = Math.max(10, Math.min(pop.x - 16, window.innerWidth - POP_W - 10))
  const openAbove = pop.y + POP_MAX_H > window.innerHeight - 16
  const top = openAbove
    ? Math.max(10, pop.y - Math.min(POP_MAX_H, 190 + Math.min(playlists.length, 5) * 44))
    : Math.min(window.innerHeight - 200, pop.y + 34)

  const handleCreate = (): void => {
    const clean = newName.trim()
    rememberTrack(tr)
    const id = createPlaylist(clean || undefined, [tr.id])
    toast(
      ru
        ? `Создан плейлист и добавлен «${tr.title}»`
        : `Playlist created with "${tr.title}"`,
      'success'
    )
    setNewName('')
    setCreating(false)
    close()
    navigate({ name: 'collection', id })
  }

  return (
    <div
      ref={ref}
      className="panel-strong fixed z-[80] flex animate-fade-in flex-col overflow-hidden border border-fg/15 shadow-2xl shadow-black/70"
      style={{ left, top, width: POP_W, maxHeight: POP_MAX_H, borderRadius: 16 }}
      onClick={(e) => e.stopPropagation()}
      onContextMenu={(e) => e.preventDefault()}
    >
      {/* Header */}
      <div className="flex items-center gap-2 border-b border-fg/10 px-3.5 py-2.5">
        <div className="min-w-0 flex-1">
          <div className="text-[11px] font-bold uppercase tracking-wider text-muted">
            {ru ? 'Сохранить трек' : 'Save track'}
          </div>
          <div className="truncate text-xs font-semibold text-fg">{tr.title}</div>
        </div>
        <button
          onClick={close}
          className="grid h-7 w-7 shrink-0 place-items-center rounded-full text-muted hover:bg-surface2 hover:text-fg"
          aria-label="Close"
        >
          <X size={15} />
        </button>
      </div>

      {/* Liked + Playlists list */}
      <div className="flex-1 overflow-y-auto p-1.5">
        <button
          onClick={() => {
            const now = toggleLike(tr)
            toast(now ? (ru ? 'Добавлено в Любимые треки' : 'Added to Liked Songs') : ru ? 'Удалено из Любимых' : 'Removed from Liked')
          }}
          className={cx(
            'flex w-full items-center gap-3 rounded-xl px-2.5 py-2 text-left transition',
            isLiked ? 'bg-accent/15 text-fg' : 'hover:bg-surface2/75 text-fg/90'
          )}
        >
          <div className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-gradient-to-br from-indigo-500 via-purple-500 to-accent text-white shadow">
            <Heart size={16} fill="currentColor" />
          </div>
          <div className="min-w-0 flex-1">
            <div className="truncate text-sm font-semibold">{ru ? 'Любимые треки' : 'Liked Songs'}</div>
            <div className="text-[11px] text-muted">{likedIds.length}</div>
          </div>
          <span
            className={cx(
              'grid h-5 w-5 shrink-0 place-items-center rounded-full border transition',
              isLiked ? 'border-accent bg-accent text-black' : 'border-fg/25 text-transparent'
            )}
          >
            <Check size={12} strokeWidth={3} />
          </span>
        </button>

        {playlists.length > 0 && (
          <>
            <div className="mx-2 my-1.5 flex items-center justify-between text-[10px] font-bold uppercase tracking-wider text-muted">
              <span>{ru ? 'Твои плейлисты' : 'Your playlists'}</span>
            </div>
            <div className="space-y-0.5">
              {playlists.map((p) => {
                const inPl = p.trackIds.includes(tr.id)
                return (
                  <button
                    key={p.id}
                    onClick={() => {
                      const added = toggleTrackInPlaylist(p.id, tr)
                      toast(
                        added
                          ? ru
                            ? `Добавлено в «${p.name}»`
                            : `Added to "${p.name}"`
                          : ru
                            ? `Удалено из «${p.name}»`
                            : `Removed from "${p.name}"`,
                        added ? 'success' : 'info'
                      )
                    }}
                    className={cx(
                      'flex w-full items-center gap-3 rounded-xl px-2.5 py-2 text-left transition',
                      inPl ? 'bg-accent/12 text-fg' : 'hover:bg-surface2/75 text-fg/90'
                    )}
                  >
                    {p.cover ? (
                      <Cover src={p.cover} seed={p.name} iconSize={14} className="h-9 w-9 shrink-0 rounded-lg" />
                    ) : (
                      <div className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-surface2 text-muted">
                        <Disc3 size={16} />
                      </div>
                    )}
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-sm font-medium">{p.name}</div>
                      <div className="text-[11px] text-muted">
                        {p.trackIds.length} {ru ? 'тр.' : 'tracks'}
                      </div>
                    </div>
                    <span
                      className={cx(
                        'grid h-5 w-5 shrink-0 place-items-center rounded-full border transition',
                        inPl ? 'border-accent bg-accent text-black' : 'border-fg/25 text-transparent'
                      )}
                    >
                      <Check size={12} strokeWidth={3} />
                    </span>
                  </button>
                )
              })}
            </div>
          </>
        )}
      </div>

      {/* Quick create playlist footer */}
      <div className="border-t border-fg/10 p-2">
        {creating ? (
          <form
            onSubmit={(e) => {
              e.preventDefault()
              handleCreate()
            }}
            className="flex items-center gap-1.5"
          >
            <input
              autoFocus
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              placeholder={ru ? 'Название плейлиста…' : 'Playlist name…'}
              maxLength={60}
              className="field h-8 min-w-0 flex-1 rounded-lg px-2.5 text-xs outline-none focus:ring-2 focus:ring-accent/50"
            />
            <button
              type="submit"
              className="accent-btn h-8 shrink-0 rounded-lg px-3 text-xs font-bold"
            >
              {ru ? 'Создать' : 'Create'}
            </button>
          </form>
        ) : (
          <button
            onClick={() => setCreating(true)}
            className="flex w-full items-center justify-center gap-1.5 rounded-xl bg-surface2/70 py-2 text-xs font-bold text-fg transition hover:bg-surface2"
          >
            <Plus size={14} /> {ru ? 'Новый плейлист' : 'New playlist'}
          </button>
        )}
      </div>
    </div>
  )
}
