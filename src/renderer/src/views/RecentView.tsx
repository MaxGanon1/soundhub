import { useMemo } from 'react'
import { Clock, Play, Trash2 } from 'lucide-react'
import type { Track } from '@shared/types'
import { TrackList } from '@renderer/components/TrackList'
import { useT } from '@renderer/lib/i18n'
import { useLibrary } from '@renderer/store/library'
import { usePlayer } from '@renderer/store/player'
import { useStats } from '@renderer/store/stats'
import { toast } from '@renderer/store/ui'

function formatDayLabel(ts: number, ru: boolean): string {
  const d = new Date(ts)
  const now = new Date()
  const startToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime()
  const startD = new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime()
  const diffDays = Math.round((startToday - startD) / 86400000)
  if (diffDays === 0) return ru ? 'Сегодня' : 'Today'
  if (diffDays === 1) return ru ? 'Вчера' : 'Yesterday'
  return d.toLocaleDateString(ru ? 'ru-RU' : 'en-US', { day: 'numeric', month: 'long', year: d.getFullYear() !== now.getFullYear() ? 'numeric' : undefined })
}

export function RecentView(): JSX.Element {
  const { lang } = useT()
  const ru = lang === 'ru'
  const history = useStats((s) => s.history)
  const recentIds = useLibrary((s) => s.recentTracks)
  const byId = useLibrary((s) => s.byId)

  const groups = useMemo(() => {
    const map = new Map<string, Track[]>()
    if (history.length > 0) {
      for (const h of history) {
        const tr = byId[h.trackId]
        if (!tr) continue
        const label = formatDayLabel(h.playedAt, ru)
        const arr = map.get(label) ?? []
        if (!arr.some((x) => x.id === tr.id)) arr.push(tr)
        map.set(label, arr)
      }
    } else {
      const list = recentIds.map((id) => byId[id]).filter((t): t is Track => Boolean(t))
      if (list.length) map.set(ru ? 'Недавно' : 'Recent', list)
    }
    return [...map.entries()]
  }, [history, recentIds, byId, ru])

  const allTracks = useMemo(() => groups.flatMap(([, list]) => list), [groups])

  return (
    <div className="space-y-6 px-6 py-5 pb-12">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="flex items-center gap-2.5 text-3xl font-black tracking-tight text-fg">
            <Clock size={28} className="text-accent" />
            {ru ? 'Недавние' : 'Recently Played'}
          </h1>
          <p className="mt-1 text-sm text-muted">
            {ru ? 'История прослушиваний по дням.' : 'Your listening history grouped by day.'}
          </p>
        </div>
        {allTracks.length > 0 && (
          <div className="flex items-center gap-2">
            <button
              onClick={() => usePlayer.getState().playQueue(allTracks, 0, { name: ru ? 'Недавние' : 'Recents' })}
              className="accent-btn flex h-10 items-center gap-2 rounded-full px-5 text-xs font-black"
            >
              <Play size={14} fill="currentColor" /> {ru ? 'Слушать всё' : 'Play all'} ({allTracks.length})
            </button>
            <button
              onClick={() => {
                useStats.getState().clearHistory()
                useLibrary.getState().clearRecentTracks()
                toast(ru ? 'История очищена' : 'History cleared', 'info')
              }}
              className="flex h-10 items-center gap-1.5 rounded-full border border-fg/15 bg-surface2/50 px-4 text-xs font-bold text-muted hover:text-fg"
            >
              <Trash2 size={14} /> {ru ? 'Очистить' : 'Clear'}
            </button>
          </div>
        )}
      </div>

      {groups.length === 0 ? (
        <div className="grid place-items-center py-20 text-center text-sm text-muted">
          <Clock size={40} className="mb-3 opacity-40" />
          {ru ? 'История прослушиваний пока пуста.' : 'No recently played tracks yet.'}
        </div>
      ) : (
        <div className="space-y-6">
          {groups.map(([label, list]) => (
            <section key={label}>
              <h2 className="mb-2 text-lg font-black text-fg">{label}</h2>
              <TrackList tracks={list} context={{ name: label }} showAlbum={false} />
            </section>
          ))}
        </div>
      )}
    </div>
  )
}
