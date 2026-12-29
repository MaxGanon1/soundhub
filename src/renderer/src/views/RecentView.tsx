import { localeTag } from '@renderer/lib/i18n'
import { tx } from '@renderer/lib/i18n'
import { useMemo } from 'react'
import { Clock, Play } from 'lucide-react'
import type { Track } from '@shared/types'
import { TrackList } from '@renderer/components/TrackList'
import { plural } from '@renderer/lib/format'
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
  if (diffDays === 0) return tx('Сегодня', 'Today')
  if (diffDays === 1) return tx('Вчера', 'Yesterday')
  return d.toLocaleDateString(localeTag(), { day: 'numeric', month: 'long', year: d.getFullYear() !== now.getFullYear() ? 'numeric' : undefined })
}

interface Day {
  label: string
  tracks: Track[]
  times?: string[]
}

const hhmm = (ts: number): string =>
  new Date(ts).toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' })

export function RecentView(): JSX.Element {
  const { lang } = useT()
  const ru = lang === 'ru'
  const history = useStats((s) => s.history)
  const recentIds = useLibrary((s) => s.recentTracks)
  const byId = useLibrary((s) => s.byId)

  const groups = useMemo<Day[]>(() => {
    if (history.length === 0) {
      const tracks = recentIds.map((id) => byId[id]).filter((t): t is Track => Boolean(t))
      return tracks.length ? [{ label: tx('Недавно', 'Recent'), tracks }] : []
    }
    const days = new Map<string, Required<Day>>()
    // History is newest first, so the first hit of a track is its latest play that day.
    for (const h of history) {
      const tr = byId[h.trackId]
      if (!tr) continue
      const label = formatDayLabel(h.playedAt, ru)
      const day = days.get(label) ?? { label, tracks: [], times: [] }
      if (!day.tracks.some((x) => x.id === tr.id)) {
        day.tracks.push(tr)
        day.times.push(hhmm(h.playedAt))
      }
      days.set(label, day)
    }
    return [...days.values()]
  }, [history, recentIds, byId, ru])

  const allTracks = useMemo(() => groups.flatMap((g) => g.tracks), [groups])

  return (
    <div className="space-y-6 px-6 py-5 pb-12">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-3xl font-bold tracking-tight text-fg">{tx('Недавние', 'Recently Played')}</h1>
        {allTracks.length > 0 && (
          <div className="flex items-center gap-2">
            <button
              onClick={() => {
                useStats.getState().clearHistory()
                useLibrary.getState().clearRecentTracks()
                toast(tx('История очищена', 'History cleared'), 'info')
              }}
              className="flex h-9 items-center gap-1.5 rounded-full px-3 text-[13px] font-semibold text-muted transition hover:bg-surface2/50 hover:text-fg"
            >
              {tx('Очистить', 'Clear')}
            </button>
            <button
              onClick={() => usePlayer.getState().playQueue(allTracks, 0, { name: tx('Недавние', 'Recents') })}
              className="accent-btn flex h-9 items-center gap-2 rounded-full px-5 text-[13px] font-semibold"
            >
              <Play size={14} fill="currentColor" /> {tx('Слушать всё', 'Play all')}
            </button>
          </div>
        )}
      </div>

      {groups.length === 0 ? (
        <div className="grid place-items-center py-20 text-center text-sm text-muted">
          <Clock size={40} className="mb-3 opacity-40" />
          {tx('История прослушиваний пока пуста.', 'No recently played tracks yet.')}
        </div>
      ) : (
        <div className="space-y-6">
          {groups.map((g) => (
            <section key={g.label}>
              <h2 className="mb-2 flex items-baseline gap-2.5 text-lg font-bold text-fg">
                {g.label}
                <span className="text-sm font-medium text-muted">{plural(g.tracks.length, 'track')}</span>
              </h2>
              <div className="-mx-3">
                <TrackList tracks={g.tracks} times={g.times} context={{ name: g.label }} showAlbum={false} />
              </div>
            </section>
          ))}
        </div>
      )}
    </div>
  )
}
