import { useMemo } from 'react'
import { Coins, Disc3, Flame, Headphones, Music2, Trash2, TrendingUp } from 'lucide-react'
import { TrackList } from '@renderer/components/TrackList'
import { Cover } from '@renderer/components/ui'
import { useT } from '@renderer/lib/i18n'
import { useLibrary } from '@renderer/store/library'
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
  const totalSeconds = useStats((s) => s.totalSeconds)
  const totalPlays = useStats((s) => s.totalPlays)
  const artistPlays = useStats((s) => s.artistPlays)
  const trackPlays = useStats((s) => s.trackPlays)
  const sourcePlays = useStats((s) => s.sourcePlays)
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
      .filter((a) => a.plays > 0 || a.seconds > 0)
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
      .slice(0, 12)
      .map((x) => x.track)
  }, [trackPlays])

  const yt = sourcePlays.youtube ?? 0
  const sc = sourcePlays.soundcloud ?? 0
  const srcTotal = yt + sc
  const ytPct = srcTotal > 0 ? Math.round((yt / srcTotal) * 100) : 50
  const scPct = srcTotal > 0 ? 100 - ytPct : 50

  return (
    <div className="space-y-6 px-6 py-5 pb-12">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="flex items-center gap-2.5 text-3xl font-black tracking-tight text-fg">
            <TrendingUp size={28} className="text-accent" />
            {ru ? 'Статистика прослушивания' : 'Listening Stats'}
          </h1>
          <p className="mt-1 text-sm text-muted">
            {ru ? 'Твоя активность, любимые исполнители и треки на этом ПК.' : 'Your listening activity, top artists and tracks.'}
          </p>
        </div>
        {(totalPlays > 0 || totalSeconds > 0) && (
          <button
            onClick={() => {
              useStats.getState().clearStats()
              toast(ru ? 'Статистика сброшена' : 'Stats reset', 'info')
            }}
            className="flex h-9 items-center gap-1.5 rounded-full border border-fg/15 bg-surface2/50 px-4 text-xs font-bold text-muted hover:text-fg"
          >
            <Trash2 size={13} /> {ru ? 'Сбросить' : 'Reset'}
          </button>
        )}
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <div className="rounded-2xl border border-fg/10 bg-surface2/30 p-5">
          <Headphones size={20} className="text-accent" />
          <div className="mt-3 text-3xl font-black text-fg">{fmtDuration(totalSeconds, ru)}</div>
          <div className="mt-1 text-xs font-semibold text-muted">{ru ? 'Время прослушивания' : 'Listening time'}</div>
        </div>
        <div className="rounded-2xl border border-fg/10 bg-surface2/30 p-5">
          <Music2 size={20} className="text-cyan-400" />
          <div className="mt-3 text-3xl font-black text-fg">{totalPlays}</div>
          <div className="mt-1 text-xs font-semibold text-muted">{ru ? 'Треков включено' : 'Tracks played'}</div>
        </div>
        <button
          onClick={() => navigate({ name: 'market', tab: 'shop' })}
          className="rounded-2xl border border-amber-400/35 bg-amber-500/[0.08] p-5 text-left transition hover:bg-amber-500/15"
        >
          <Coins size={20} className="text-amber-300" />
          <div className="mt-3 text-3xl font-black text-amber-300">{pointsEarnedTotal.toLocaleString('ru-RU')}</div>
          <div className="mt-1 text-xs font-semibold text-amber-200/80">{ru ? 'Поинтов заработано → Маркет' : 'Points earned → Market'}</div>
        </button>
        <div className="rounded-2xl border border-fg/10 bg-surface2/30 p-5">
          <Disc3 size={20} className="text-orange-400" />
          <div className="mt-3 text-2xl font-black text-fg">
            {ytPct}% / {scPct}%
          </div>
          <div className="mt-1 text-xs font-semibold text-muted">YT Music / SoundCloud</div>
        </div>
      </div>

      {/* 7-day chart */}
      <div className="rounded-3xl border border-fg/10 bg-surface2/25 p-6">
        <div className="mb-4 flex items-center gap-2 text-base font-black text-fg">
          <Flame size={18} className="text-accent" />
          {ru ? 'Активность за 7 дней' : 'Last 7 days'}
        </div>
        <div className="flex h-40 items-end justify-between gap-4">
          {weekBars.map((b, i) => {
            const pct = Math.max(8, Math.round((b.seconds / maxBar) * 100))
            const isToday = i === weekBars.length - 1
            return (
              <div key={b.key} className="flex h-full flex-1 flex-col items-center justify-end gap-2">
                <span className="h-4 text-[11px] font-bold text-muted">
                  {b.seconds >= 60 ? `${Math.round(b.seconds / 60)}м` : ''}
                </span>
                <div className="flex w-full max-w-[44px] flex-1 items-end overflow-hidden rounded-xl bg-white/[0.06]">
                  <div
                    className="w-full rounded-xl transition-all"
                    style={{
                      height: `${pct}%`,
                      background: isToday
                        ? 'rgb(var(--accent))'
                        : b.seconds > 0
                          ? 'rgb(var(--accent) / 0.55)'
                          : 'transparent'
                    }}
                  />
                </div>
                <span className={`text-xs font-bold ${isToday ? 'text-fg' : 'text-muted'}`}>{b.label}</span>
              </div>
            )
          })}
        </div>
      </div>

      {/* Top Artists */}
      {topArtists.length > 0 && (
        <section>
          <h2 className="mb-3 text-xl font-black text-fg">{ru ? 'Топ исполнителей' : 'Top Artists'}</h2>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            {topArtists.map((a, idx) => (
              <button
                key={`${a.name}-${idx}`}
                onClick={() => navigate({ name: 'artist', artistName: a.name })}
                className="group flex items-center gap-3 rounded-2xl border border-fg/10 bg-surface2/25 p-3 text-left transition hover:border-accent/40 hover:bg-surface2/50"
              >
                <Cover src={a.cover} seed={a.name} className="h-12 w-12 shrink-0 rounded-full" />
                <div className="min-w-0 flex-1">
                  <div className="truncate text-sm font-bold text-fg group-hover:text-accent">
                    #{idx + 1} {a.name}
                  </div>
                  <div className="text-xs text-muted">
                    {a.seconds >= 60 ? fmtDuration(a.seconds, ru) : `${a.plays} ${ru ? 'вкл.' : 'plays'}`}
                  </div>
                </div>
              </button>
            ))}
          </div>
        </section>
      )}

      {/* Top Tracks */}
      {topTracks.length > 0 && (
        <section>
          <h2 className="mb-3 text-xl font-black text-fg">{ru ? 'Топ треков' : 'Top Tracks'}</h2>
          <TrackList tracks={topTracks} context={{ name: ru ? 'Топ треков' : 'Top Tracks' }} showAlbum={false} />
        </section>
      )}
    </div>
  )
}
