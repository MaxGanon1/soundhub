import { useEffect, useMemo, useState } from 'react'
import { ArrowDownWideNarrow, CopyMinus, ListChecks, ListPlus, Plus, Search, Trash2, X } from 'lucide-react'
import type { Track } from '@shared/types'
import { findRepeats, searchTracks, sortTracks, type SortMode } from '@shared/trackTools'
import { useT } from '@renderer/lib/i18n'
import { useLibrary } from '@renderer/store/library'
import { toast } from '@renderer/store/ui'

export interface ListState {
  /** Songs as shown, and for each one its row in the full list */
  shown: Track[]
  rows: number[]
  selection: Selection | null
  /** The list is shown exactly as it is stored */
  plain: boolean
  tools: JSX.Element
}

export interface Selection {
  has: (row: number) => boolean
  toggle: (row: number, range?: boolean) => void
}

const BTN = 'flex h-9 shrink-0 items-center gap-2 rounded-full bg-surface2/60 px-4 text-sm font-semibold text-fg transition hover:bg-surface2 disabled:opacity-40'

/** Search, sorting, repeats and picking several songs for likes and playlists. */
export function useListTools(id: string, tracks: Track[], kind: 'liked' | 'playlist' | 'other'): ListState {
  const { lang } = useT()
  const ru = lang === 'ru'
  const playlists = useLibrary((s) => s.playlists)
  const [query, setQuery] = useState('')
  const [sort, setSort] = useState<SortMode>('default')
  const [picked, setPicked] = useState<Set<number> | null>(null)
  const [last, setLast] = useState(-1)
  const [repeatsOnly, setRepeatsOnly] = useState(false)
  const [adding, setAdding] = useState(false)

  const reset = (): void => {
    setPicked(null)
    setRepeatsOnly(false)
    setAdding(false)
    setLast(-1)
  }
  useEffect(() => {
    setQuery('')
    setSort('default')
    reset()
  }, [id])
  // rows are numbers in the list: once it changes they mean other songs
  useEffect(reset, [tracks.length])

  const repeats = useMemo(() => (kind === 'other' ? [] : findRepeats(tracks.map((t, row) => ({ ...t, row })))), [tracks, kind])
  const extra = repeats.reduce((n, g) => n + g.length - 1, 0)
  const list = useMemo(
    () => (repeatsOnly ? repeats.flat() : sortTracks(searchTracks(tracks.map((t, row) => ({ ...t, row })), query), sort)),
    [tracks, query, sort, repeatsOnly, repeats]
  )
  const { shown, rows } = useMemo(() => ({ shown: list.map((t) => tracks[t.row]), rows: list.map((t) => t.row) }), [list, tracks])

  useEffect(() => {
    if (!picked) return
    const onKey = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') reset()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [picked])

  const toggle = (row: number, range = false): void => {
    const next = new Set(picked)
    const a = rows.indexOf(last)
    const b = rows.indexOf(row)
    if (range && a >= 0) for (let i = Math.min(a, b); i <= Math.max(a, b); i++) next.add(rows[i])
    else if (next.has(row)) next.delete(row)
    else next.add(row)
    setLast(row)
    setPicked(next)
  }

  const chosen = picked ? rows.filter((r) => picked.has(r)) : []
  const remove = (): void => {
    if (kind === 'liked') useLibrary.getState().unlike(chosen.map((r) => tracks[r].id))
    else useLibrary.getState().removeFromPlaylist(id, chosen)
    reset()
  }
  const addTo = (plId?: string): void => {
    const lib = useLibrary.getState()
    const list = chosen.map((r) => tracks[r])
    lib.rememberTracks(list)
    const has = new Set(lib.playlists.find((p) => p.id === plId)?.trackIds)
    const ids = [...new Set(list.map((t) => t.id))].filter((x) => !has.has(x))
    const target = plId ?? lib.createPlaylist(undefined, ids)
    if (plId) lib.addToPlaylist(plId, ids)
    const name = useLibrary.getState().playlists.find((p) => p.id === target)?.name ?? ''
    toast(ru ? `Добавлено в «${name}»: ${ids.length}` : `Added to ${name}: ${ids.length}`, 'success')
    reset()
  }

  const tools = picked ? (
    <div className="sticky top-0 z-20 mx-4 mb-3 flex items-center gap-2 rounded-2xl bg-surface2 px-4 py-2.5 shadow-xl shadow-black/30">
      <button onClick={reset} aria-label={ru ? 'Отмена' : 'Cancel'} className="grid h-8 w-8 place-items-center rounded-full text-muted transition hover:text-fg">
        <X size={18} />
      </button>
      <span className="mr-auto text-sm font-semibold">
        {repeatsOnly
          ? ru ? `Повторы. Лишние копии отмечены: ${chosen.length}` : `Repeats. Extra copies selected: ${chosen.length}`
          : ru ? `Выбрано: ${chosen.length}` : `Selected: ${chosen.length}`}
      </span>
      {!repeatsOnly && (
        <button onClick={() => setPicked(chosen.length === rows.length ? new Set() : new Set(rows))} className={BTN}>
          {chosen.length === rows.length ? (ru ? 'Снять все' : 'Clear') : ru ? 'Выбрать все' : 'Select all'}
        </button>
      )}
      <div className="relative">
        <button disabled={!chosen.length} onClick={() => setAdding((v) => !v)} className={BTN}>
          <ListPlus size={16} /> {ru ? 'В плейлист' : 'Add to playlist'}
        </button>
        {adding && (
          <div className="panel-strong absolute right-0 top-11 z-30 max-h-80 w-64 overflow-y-auto p-1.5 shadow-2xl shadow-black/60" style={{ borderRadius: 14 }}>
            <button onClick={() => addTo()} className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-sm font-semibold transition hover:bg-surface2">
              <Plus size={16} /> {ru ? 'Новый плейлист' : 'New playlist'}
            </button>
            {playlists.filter((p) => p.id !== id).map((p) => (
              <button key={p.id} onClick={() => addTo(p.id)} className="block w-full truncate rounded-lg px-3 py-2 text-left text-sm transition hover:bg-surface2">
                {p.name}
              </button>
            ))}
          </div>
        )}
      </div>
      {kind !== 'other' && (
        <button disabled={!chosen.length} onClick={remove} className={`${BTN} hover:!text-red-400`}>
          <Trash2 size={16} /> {ru ? 'Удалить' : 'Remove'}
        </button>
      )}
    </div>
  ) : (
    <div className="flex flex-wrap items-center gap-2 px-7 pb-4">
      <label className="flex h-9 w-64 items-center gap-2 rounded-full bg-surface2/60 px-3.5 text-muted transition focus-within:bg-surface2">
        <Search size={15} className="shrink-0" />
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={ru ? 'Поиск в этом списке' : 'Search this list'}
          className="min-w-0 flex-1 bg-transparent text-sm text-fg outline-none placeholder:text-muted"
        />
        {query && (
          <button onClick={() => setQuery('')} aria-label={ru ? 'Очистить' : 'Clear'}>
            <X size={14} />
          </button>
        )}
      </label>
      <label className={BTN}>
        <ArrowDownWideNarrow size={16} className="text-muted" />
        <select value={sort} onChange={(e) => setSort(e.target.value as SortMode)} aria-label={ru ? 'Сортировка' : 'Sort'} className="cursor-pointer bg-transparent font-semibold outline-none [&>option]:bg-surface [&>option]:text-fg">
          <option value="default">{kind === 'liked' ? (ru ? 'Сначала новые' : 'Newest first') : ru ? 'По порядку' : 'Own order'}</option>
          <option value="reverse">{kind === 'liked' ? (ru ? 'Сначала старые' : 'Oldest first') : ru ? 'С конца' : 'From the end'}</option>
          <option value="title">{ru ? 'По названию' : 'By title'}</option>
          <option value="artist">{ru ? 'По артисту' : 'By artist'}</option>
        </select>
      </label>
      <button onClick={() => setPicked(new Set())} disabled={!tracks.length} className={BTN}>
        <ListChecks size={16} className="text-muted" /> {ru ? 'Выбрать' : 'Select'}
      </button>
      {extra > 0 && (
        <button
          onClick={() => {
            setRepeatsOnly(true)
            setPicked(new Set(repeats.flatMap((g) => g.slice(1).map((t) => t.row))))
          }}
          className={BTN}
        >
          <CopyMinus size={16} className="text-muted" /> {ru ? `Повторы: ${extra}` : `Repeats: ${extra}`}
        </button>
      )}
    </div>
  )

  return {
    shown,
    rows,
    selection: picked ? { has: (r) => picked.has(r), toggle } : null,
    plain: !picked && sort === 'default' && shown.length === tracks.length,
    tools
  }
}
