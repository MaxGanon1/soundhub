import { useMemo } from 'react'
import { ChevronRight, Play } from 'lucide-react'
import { RecapList } from '@renderer/components/RecapStory'
import { Cover } from '@renderer/components/ui'
import { isMac, cx, isPlaceholderArtist, plural } from '@renderer/lib/format'
import { useT } from '@renderer/lib/i18n'
import { useLibrary } from '@renderer/store/library'
import { usePlayer } from '@renderer/store/player'
import { useSocial } from '@renderer/store/social'
import { useStats } from '@renderer/store/stats'
import { toast, useUI } from '@renderer/store/ui'

function fmtDuration(sec: number, ru: boolean): string {
  const totalMin = Math.floor(sec / 60)
  if (totalMin < 60) return ru ? `${totalMin} мин` : `${totalMin} min`
  const h = Math.floor(totalMin / 60)
  const m = totalMin % 60
  return ru ? `${h} ч ${m} мин` : `${h}h ${m}m`
}

function dayKey(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

export function StatsView(): JSX.Element {
  const { lang } = useT()
  const ru = lang === 'ru'
  const navigate = useUI((s) => s.navigate)
  const openMenu = useUI((s) => s.openMenu)
  const totalSeconds = useStats((s) => s.totalSeconds)
  const totalPlays = useStats((s) => s.totalPlays)
  const artistPlays = useStats((s) => s.artistPlays)
  const trackPlays = useStats((s) => s.trackPlays)
  const dailySeconds = useStats((s) => s.dailySeconds)
  const pointsEarnedTotal = useSocial((s) => s.status?.profile?.pointsEarnedTotal ?? 0)
  const likedIds = useLibrary((s) => s.likedIds)
  const recentIds = useLibrary((s) => s.recentTracks)
  const byId = useLibrary((s) => s.byId)

  const weekBars = useMemo(() => {
    const namesRu = ['Вс', 'Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб']
    const namesEn = ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa']
    const out: { key: string; label: string; seconds: number }[] = []
    for (let i = 6; i >= 0; i--) {
      const d = new Date()
      d.setDate(d.getDate() - i)
      const k = dayKey(d)
      out.push({ key: k, label: (ru ? namesRu : namesEn)[d.getDay()], seconds: dailySeconds[k] ?? 0 })
    }
    return out
  }, [dailySeconds, ru])

  const maxBar = Math.max(60, ...weekBars.map((b) => b.seconds))

  const topArtists = useMemo(() => {
    const fromStats = Object.values(artistPlays)
      .filter((a) => (a.plays > 0 || a.seconds > 0) && !isPlaceholderArtist(a.name))
      .sort((a, b) => b.seconds - a.seconds || b.plays - a.plays)
      .slice(0, 8)
    if (fromStats.length > 0) return fromStats
    const counts = new Map<string, { name: string; plays: number; seconds: number; cover?: string }>()
    for (const id of [...recentIds, ...likedIds].slice(0, 80)) {
      const tr = byId[id]
      const name = tr?.artist?.split(/[,&]| feat\.? /i)[0]?.trim()
      if (!name || /^(youtube|soundcloud|unknown)/i.test(name)) continue
      const k = name.toLowerCase()
      const prev = counts.get(k)
      counts.set(k, {
        name: prev?.name || name,
        plays: (prev?.plays ?? 0) + 1,
        seconds: 0,
        cover: prev?.cover ?? tr?.cover
      })
    }
    return [...counts.values()].sort((a, b) => b.plays - a.plays).slice(0, 8)
  }, [artistPlays, recentIds, likedIds, byId])

  const topTracks = useMemo(() => {
    return Object.values(trackPlays)
      .sort((a, b) => b.plays - a.plays || b.seconds - a.seconds)
      .slice(0, 8)
  }, [trackPlays])

  const topSeconds = topArtists[0]?.seconds ?? 0
  const topPlays = Math.max(1, ...topArtists.map((a) => a.plays))
  const totalMin = Math.floor(totalSeconds / 60)
  const big: [number, string][] =
    totalMin >= 60
      ? [[Math.floor(totalMin / 60), ru ? 'ч' : 'h'], [totalMin % 60, ru ? 'мин' : 'min']]
      : [[totalMin, ru ? 'мин' : 'min']]

  return (
    <div className="px-6 py-5 pb-12">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-3xl font-bold tracking-tight text-fg">{ru ? 'Статистика' : 'Listening Stats'}</h1>
        {(totalPlays > 0 || totalSeconds > 0) && (
          <button
            onClick={() => {
              if (!window.confirm(ru ? 'Сбросить статистику этого ПК? Итоги месяца и года тоже обнулятся.' : 'Reset stats on this PC? Monthly and yearly recaps are cleared too.')) return
              useStats.getState().clearStats()
              toast(ru ? 'Статистика сброшена' : 'Stats reset', 'info')
            }}
            className="flex h-9 items-center gap-1.5 rounded-full px-3 text-[13px] font-semibold text-muted transition hover:bg-surface2/50 hover:text-fg"
          >
            {ru ? 'Сбросить' : 'Reset'}
          </button>
        )}
      </div>

      <RecapList />

      <div className="mt-8 grid items-end gap-x-14 gap-y-8 lg:grid-cols-[minmax(300px,auto)_1fr]">
        <div>
          <div className="flex items-baseline gap-2 whitespace-nowrap font-['Unbounded'] font-extrabold tracking-tighter text-fg">
            {big.map(([n, unit]) => (
              <span key={unit}>
                <span className={totalMin >= 60 ? 'text-6xl' : 'text-7xl'}>{n}</span>
                <span className="ml-1.5 text-2xl tracking-tight">{unit}</span>
              </span>
            ))}
          </div>
          <p className="mt-3 text-[15px] text-fg">
            {ru ? `наслушано на этом ${isMac ? 'Mac' : 'ПК'}, включено ` : `listened on this ${isMac ? 'Mac' : 'PC'}, `}
            <b className="whitespace-nowrap font-bold">{plural(totalPlays, 'track')}</b>
          </p>
          <button
            onClick={() => navigate({ name: 'market', tab: 'shop' })}
            className="mt-2 flex items-center gap-1 text-sm font-medium text-amber-300/90 transition hover:text-amber-200"
          >
            {ru
              ? `Заработано поинтов: ${pointsEarnedTotal.toLocaleString('ru-RU')}`
              : `Points earned: ${pointsEarnedTotal.toLocaleString('en-US')}`}
            <ChevronRight size={16} />
          </button>
        </div>

        <div className="flex items-end gap-3" aria-label={ru ? 'Активность за 7 дней' : 'Last 7 days'}>
          {weekBars.map((b, i) => {
            const isToday = i === weekBars.length - 1
            return (
              <div key={b.key} className="flex min-w-0 flex-1 flex-col items-center">
                <span className="mb-1.5 h-4 whitespace-nowrap text-[13px] font-semibold leading-4 text-fg">
                  {b.seconds >= 60 ? fmtDuration(b.seconds, ru) : ''}
                </span>
                <div className="flex h-24 w-full max-w-[44px] items-end">
                  <div
                    className={cx(
                      'w-full rounded',
                      b.seconds === 0 ? 'bg-surface2' : isToday ? 'bg-accent' : 'bg-accent/50'
                    )}
                    style={{ height: b.seconds === 0 ? 3 : Math.max(5, Math.round((b.seconds / maxBar) * 96)) }}
                  />
                </div>
                <span className={cx('mt-2 text-[13px]', isToday ? 'font-semibold text-fg' : 'text-muted')}>{b.label}</span>
              </div>
            )
          })}
        </div>
      </div>

      <div className="mt-11 grid gap-x-14 gap-y-9 lg:grid-cols-2">
        {topArtists.length > 0 && (
          <section className="min-w-0">
            <h2 className="mb-2 text-lg font-bold text-fg">{ru ? 'Топ исполнителей' : 'Top Artists'}</h2>
            {topArtists.map((a, idx) => (
              <button
                key={`${a.name}-${idx}`}
                onClick={() => navigate({ name: 'artist', artistName: a.name })}
                className="-mx-2 flex h-[58px] w-[calc(100%+1rem)] items-center gap-3.5 rounded-lg px-2 text-left transition hover:bg-surface2/40"
              >
                <span className="w-4 text-sm tabular-nums text-muted">{idx + 1}</span>
                <Cover src={a.cover} seed={a.name} className="h-[42px] w-[42px] shrink-0 rounded-full" />
                <span className="min-w-0 flex-1">
                  <span className="flex items-baseline gap-3">
                    <span className="flex-1 truncate font-semibold text-fg">{a.name}</span>
                    <span className="shrink-0 text-[13px] text-muted">
                      {a.seconds >= 60
                        ? fmtDuration(a.seconds, ru)
                        : topSeconds > 0
                          ? ru ? '< 1 мин' : '< 1 min'
                          : plural(a.plays, 'play')}
                    </span>
                  </span>
                  <span className="mt-1.5 block h-[3px] rounded-full bg-surface2">
                    <span
                      className="block h-full rounded-full bg-fg"
                      style={{
                        width: `${Math.max(2, topSeconds > 0 ? (a.seconds / topSeconds) * 100 : (a.plays / topPlays) * 100)}%`
                      }}
                    />
                  </span>
                </span>
              </button>
            ))}
          </section>
        )}

        {topTracks.length > 0 && (
          <section className="min-w-0">
            <h2 className="mb-2 text-lg font-bold text-fg">{ru ? 'Топ треков' : 'Top Tracks'}</h2>
            {topTracks.map(({ track, plays }, idx) => (
              <button
                key={track.id}
                onClick={() =>
                  usePlayer.getState().playQueue(topTracks.map((x) => x.track), idx, { name: ru ? 'Топ треков' : 'Top Tracks' })
                }
                onContextMenu={(e) => {
                  e.preventDefault()
                  openMenu({ x: e.clientX, y: e.clientY, track, index: idx })
                }}
                className="group -mx-2 flex h-[58px] w-[calc(100%+1rem)] items-center gap-3.5 rounded-lg px-2 text-left transition hover:bg-surface2/40"
              >
                <span className="grid w-4 text-sm tabular-nums text-muted">
                  <span className="group-hover:hidden">{idx + 1}</span>
                  <Play size={14} fill="currentColor" className="hidden text-fg group-hover:block" />
                </span>
                <Cover src={track.cover} seed={track.title} iconSize={16} className="h-[42px] w-[42px] shrink-0 rounded" />
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-semibold text-fg">{track.title}</span>
                  <span className="block truncate text-[13px] text-muted">
                    {isPlaceholderArtist(track.artist) ? (ru ? 'Исполнитель неизвестен' : 'Unknown artist') : track.artist}
                  </span>
                </span>
                <span className="shrink-0 text-[13px] text-muted">{plural(plays, 'play')}</span>
              </button>
            ))}
          </section>
        )}
      </div>
    </div>
  )
}
