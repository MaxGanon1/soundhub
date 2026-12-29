import { localeTag } from '@renderer/lib/i18n'
import { tx } from '@renderer/lib/i18n'
import { useEffect, useMemo, useState } from 'react'
import { createPortal } from 'react-dom'
import { ChevronLeft, ChevronRight, Play, X } from 'lucide-react'
import {
  buildRecap, currentRecapPeriod, dayName, form, isRunning, minutesText, periodName, recapPeriods, recapTitle, type Recap
} from '@shared/recap'
import { cx } from '@renderer/lib/format'
import { useT } from '@renderer/lib/i18n'
import { usePlayer } from '@renderer/store/player'
import { allMonths, syncRecap, useAllMonths } from '@renderer/store/recap'
import { Cover } from './ui'

const DISPLAY = "font-['Unbounded'] font-extrabold tracking-tighter"

type Slide = { bg: string; fg: string; body: JSX.Element }

function buildSlides(r: Recap, photo: string | undefined, ru: boolean): Slide[] {
  const year = r.period.length === 4
  const minutes = Math.max(1, Math.round(r.seconds / 60))
  const hours = Math.floor(minutes / 60)
  const top = r.artists[0]
  const title = recapTitle(r.period, ru)
  const playTop = (i = 0): void => {
    const queue = r.tracks.map((t) => ({ ...t.track, addedAt: Date.now() }))
    void usePlayer.getState().playQueue(queue, i, { name: title })
  }
  const slides: (Slide | false | undefined)[] = [
    {
      bg: '#ff5b2e',
      fg: '#160500',
      body: (
        <>
          <p className="text-2xl font-bold">{title}</p>
          <p className={cx(DISPLAY, 'mt-6 text-[clamp(72px,15vw,190px)] leading-none')}>{minutes.toLocaleString(localeTag())}</p>
          <p className="mt-5 text-2xl font-bold">{tx('{0} музыки', 'minutes of music', form(minutes, 'минута', 'минуты', 'минут'))}</p>
          <p className="mt-3 text-lg">
            {hours >= 2 && (tx('Это {0} {1} подряд. ', 'That is {0} hours in a row. ', hours, form(hours, 'час', 'часа', 'часов')))}
            {isRunning(r.period) &&
              (tx('{1} ещё идёт, так что это не конец.', '{0} is not over yet.', periodName(r.period, false), periodName(r.period, true)))}
          </p>
        </>
      )
    },
    top && {
      bg: '#d7ff3e',
      fg: '#111500',
      body: (
        <div className="flex flex-wrap items-center gap-12">
          <Cover src={photo ?? top.cover} seed={top.name} iconSize={70} className="h-[min(44vh,380px)] w-[min(44vh,380px)] shrink-0 rounded-full" />
          <div className="min-w-0 flex-1">
            <p className="text-2xl font-bold">{year ? tx('Исполнитель года', 'Artist of the year') : tx('Исполнитель месяца', 'Artist of the month')}</p>
            <p className={cx(DISPLAY, 'mt-4 break-words text-[clamp(40px,6vw,84px)] leading-[1.05]')}>{top.name}</p>
            {top.seconds >= 60 && <p className="mt-4 text-xl">{tx('{1} вместе', '{0} together', minutesText(top.seconds, false), minutesText(top.seconds, true))}</p>}
          </div>
        </div>
      )
    },
    r.tracks.length > 0 && {
      bg: '#5b3fd6',
      fg: '#ffffff',
      body: (
        <>
          <div className="flex items-center justify-between gap-6">
            <p className={cx(DISPLAY, 'text-[clamp(32px,4.4vw,56px)] leading-tight')}>{year ? tx('Треки года', 'Top songs') : tx('Треки месяца', 'Top songs')}</p>
            <button onClick={() => playTop()} className="flex h-12 shrink-0 items-center gap-2 rounded-full bg-white px-6 font-bold text-black transition hover:scale-105">
              <Play size={17} fill="currentColor" /> {tx('Включить', 'Play')}
            </button>
          </div>
          <div className="mt-6">
            {r.tracks.map((t, i) => (
              <button key={t.track.id} onClick={() => playTop(i)} className="-mx-3 flex w-[calc(100%+1.5rem)] items-center gap-5 rounded-xl px-3 py-2 text-left transition hover:bg-white/10">
                <span className={cx(DISPLAY, 'w-8 text-2xl')}>{i + 1}</span>
                <Cover src={t.track.cover} seed={t.track.title} className="h-14 w-14 shrink-0 rounded-md" />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-lg font-bold">{t.track.title}</span>
                  <span className="block truncate text-[15px] text-white/75">{t.track.artist}</span>
                </span>
                {t.seconds >= 60 && <span className="shrink-0 text-[15px] text-white/75">{minutesText(t.seconds, ru)}</span>}
              </button>
            ))}
          </div>
        </>
      )
    },
    r.artists.length > 1 && {
      bg: '#ffb3d1',
      fg: '#2a0714',
      body: (
        <>
          <p className={cx(DISPLAY, 'text-[clamp(32px,4.4vw,56px)] leading-tight')}>{tx('Кого слушали чаще всего', 'Top artists')}</p>
          <div className="mt-7 space-y-4">
            {r.artists.map((a, i) => (
              <div key={a.name} className="flex items-center gap-5">
                <span className="min-w-0 flex-1">
                  <span className="flex items-baseline justify-between gap-4">
                    <span className="truncate text-2xl font-bold">{i + 1}. {a.name}</span>
                    {a.seconds >= 60 && <span className="shrink-0 text-[15px]">{minutesText(a.seconds, ru)}</span>}
                  </span>
                  <span className="mt-2 block h-2.5 rounded-full bg-[#2a0714]" style={{ width: `${Math.max(3, (a.seconds / Math.max(1, r.artists[0].seconds)) * 100)}%` }} />
                </span>
              </div>
            ))}
          </div>
        </>
      )
    },
    r.bestDay && r.bestDay.seconds >= 60 && {
      bg: '#1fb7a6',
      fg: '#001a17',
      body: (
        <>
          <p className="text-2xl font-bold">{tx('Самый музыкальный день', 'Your most musical day')}</p>
          <p className={cx(DISPLAY, 'mt-6 text-[clamp(48px,9vw,120px)] leading-none')}>{dayName(r.bestDay.date, ru)}</p>
          <p className="mt-6 text-2xl font-bold">{minutesText(r.bestDay.seconds, ru)}</p>
          {r.activeDays > 1 && (
            <p className="mt-3 text-lg">
              {tx('А всего музыка играла {0} {1}.', 'Music was playing on {0} days.', r.activeDays, form(r.activeDays, 'день', 'дня', 'дней'))}
            </p>
          )}
        </>
      )
    },
    {
      bg: '#101012',
      fg: '#ffffff',
      body: (
        <div className="mx-auto w-full max-w-[640px]">
          <div className="flex items-end justify-between gap-6">
            <p className={cx(DISPLAY, 'text-4xl leading-tight')}>{title}</p>
            <p className="shrink-0 pb-1 text-lg font-bold text-[#d7ff3e]">{minutesText(r.seconds, ru)}</p>
          </div>
          {r.tracks.length > 0 && (
            <div className="mt-6 flex gap-2">
              {r.tracks.map((t) => <Cover key={t.track.id} src={t.track.cover} seed={t.track.title} className="aspect-square min-w-0 flex-1 rounded-md" />)}
            </div>
          )}
          <div className="mt-7 grid grid-cols-2 gap-8">
            {([[tx('Исполнители', 'Artists'), r.artists.map((a) => a.name)], [tx('Треки', 'Songs'), r.tracks.map((t) => t.track.title)]] as const).map(
              ([head, names]) => (
                <div key={head} className="min-w-0">
                  <p className="mb-2 text-[15px] text-white/60">{head}</p>
                  {names.map((n, i) => <p key={i} className="truncate py-1 text-lg font-bold">{i + 1}. {n}</p>)}
                </div>
              )
            )}
          </div>
          <p className="mt-8 text-[15px] text-white/60">SoundHub</p>
        </div>
      )
    }
  ]
  return slides.filter(Boolean) as Slide[]
}

function RecapStory({ period, onClose }: { period: string; onClose: () => void }): JSX.Element | null {
  const { lang } = useT()
  const ru = lang === 'ru'
  const all = useAllMonths()
  // the numbers must not jump while the story is open
  const [recap, setRecap] = useState(() => buildRecap(all, period))
  const [photo, setPhoto] = useState<string>()
  const [i, setI] = useState(0)
  const slides = useMemo(() => buildSlides(recap, photo, ru), [recap, photo, ru])
  const last = slides.length - 1
  const step = (d: number): void => setI((n) => Math.min(last, Math.max(0, n + d)))

  useEffect(() => {
    void syncRecap().then(() => setRecap(buildRecap(allMonths(), period)))
  }, [period])

  const topName = recap.artists[0]?.name
  useEffect(() => {
    if (!topName) return
    window.soundhub.catalog.getArtist({ name: topName }).then((a) => setPhoto(a.cover || undefined)).catch(() => undefined)
  }, [topName])

  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') onClose()
      else if (e.key === 'ArrowRight') step(1)
      else if (e.key === 'ArrowLeft') step(-1)
      else return
      e.preventDefault()
      e.stopPropagation()
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  })

  const s = slides[Math.min(i, last)]
  const arrow = 'grid h-12 w-12 shrink-0 place-items-center rounded-full transition hover:bg-black/15 disabled:opacity-20'
  return createPortal(
    <div role="dialog" aria-modal="true" aria-label={recapTitle(period, ru)} className="fixed inset-0 z-[80] flex flex-col transition-colors duration-300" style={{ background: s.bg, color: s.fg }}>
      <div className="flex items-center gap-1.5 px-6 pt-12">
        {slides.map((_, n) => (
          <button key={n} aria-label={`${n + 1}`} onClick={() => setI(n)} className="flex-1 py-3">
            <span className="block h-1 rounded-full bg-current" style={{ opacity: n <= i ? 1 : 0.25 }} />
          </button>
        ))}
        <button aria-label={tx('Закрыть', 'Close')} onClick={onClose} className="ml-3 grid h-10 w-10 place-items-center rounded-full transition hover:bg-black/15">
          <X size={24} />
        </button>
      </div>
      <div className="flex min-h-0 flex-1 items-center gap-4 px-6 pb-10">
        <button aria-label={tx('Назад', 'Back')} disabled={i === 0} onClick={() => step(-1)} className={arrow}><ChevronLeft size={30} /></button>
        <div key={i} className="mx-auto max-h-full w-full max-w-[1000px] animate-fade-in overflow-y-auto overflow-x-hidden px-4">{s.body}</div>
        <button aria-label={tx('Дальше', 'Next')} disabled={i === last} onClick={() => step(1)} className={arrow}><ChevronRight size={30} /></button>
      </div>
    </div>,
    document.body
  )
}

/** Buttons with every available recap (stats page). */
export function RecapList(): JSX.Element {
  const { lang } = useT()
  const ru = lang === 'ru'
  const periods = recapPeriods(useAllMonths())
  const [open, setOpen] = useState<string | null>(null)
  useEffect(() => void syncRecap(), [])
  return (
    <section className="mt-6">
      <h2 className="mb-3 text-lg font-bold text-fg">{tx('Итоги', 'Recaps')}</h2>
      {periods.length === 0 ? (
        <p className="text-[15px] text-muted">{tx('Появятся, когда наберётся хотя бы 10 минут музыки.', 'They show up after 10 minutes of music.')}</p>
      ) : (
        <div className="flex flex-wrap gap-2">
          {periods.map((p, i) => (
            <button
              key={p}
              onClick={() => setOpen(p)}
              className={cx('h-11 rounded-full px-5 text-[15px] font-bold transition', i === 0 ? 'bg-[#ff5b2e] text-[#160500] hover:brightness-110' : 'bg-surface2/70 text-fg hover:bg-surface2')}
            >
              {periodName(p, ru)}
            </button>
          ))}
        </div>
      )}
      {open && <RecapStory period={open} onClose={() => setOpen(null)} />}
    </section>
  )
}

/** Shown on the home page around New Year and in the first week of a month. */
export function RecapBanner(): JSX.Element | null {
  const { lang } = useT()
  const ru = lang === 'ru'
  const period = currentRecapPeriod(recapPeriods(useAllMonths()))
  const [open, setOpen] = useState(false)
  if (!period) return null
  return (
    <>
      <button onClick={() => setOpen(true)} className="mt-4 flex w-full items-center justify-between gap-4 rounded-xl bg-[#ff5b2e] px-6 py-4 text-left text-[#160500] transition hover:brightness-110">
        <span className={cx(DISPLAY, 'text-2xl')}>{recapTitle(period, ru)}</span>
        <span className="flex shrink-0 items-center gap-1 text-[15px] font-bold">{tx('Смотреть', 'Open')} <ChevronRight size={18} /></span>
      </button>
      {open && <RecapStory period={period} onClose={() => setOpen(false)} />}
    </>
  )
}
