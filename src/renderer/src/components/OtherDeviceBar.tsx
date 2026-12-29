import { tx } from '@renderer/lib/i18n'
import { Laptop, Pause, Play, SkipBack, SkipForward, Smartphone, X } from 'lucide-react'
import { fmtTime } from '@renderer/lib/format'
import { useLocale } from '@renderer/lib/i18n'
import { continueHere, devicePosition, sendCommand, useDevices, useRemoteDevice } from '@renderer/store/devices'
import { Cover } from './ui'

const ICON_BTN = 'grid h-8 w-8 shrink-0 place-items-center rounded-full text-fg/85 transition hover:text-fg'

/** What plays on the user's other device, with remote control. The sound stays there until "Play here". */
export function OtherDeviceBar(): JSX.Element | null {
  const ru = useLocale((s) => s.lang) === 'ru'
  const noReply = useDevices((s) => s.noReply)
  const d = useRemoteDevice()
  if (!d) return null
  const t = d.tracks[0]
  const Icon = d.platform === 'desktop' ? Laptop : Smartphone
  const name = d.platform === 'desktop' ? (tx('другой ПК', 'another PC')) : d.platform === 'ios' ? 'iPhone' : 'Android'
  const status =
    noReply === d.deviceId
      ? tx('Не отвечает: {0}', '{0} is not responding', name)
      : d.isPlaying
        ? tx('Играет: {0}', 'Playing on {0}', name)
        : tx('На паузе: {0}', 'Paused on {0}', name)
  const pos = devicePosition(d)
  const pct = t.duration ? Math.min(100, (pos / t.duration) * 100) : 0
  return (
    <div className="relative z-20 mx-4 flex h-14 shrink-0 items-center gap-3 overflow-hidden rounded-lg bg-surface2/80 pl-2 pr-1.5 text-sm">
      <Cover src={t.cover} seed={t.title} iconSize={16} className="h-10 w-10 shrink-0 rounded" />
      <span className="min-w-0 flex-1">
        <span className="block truncate font-semibold">
          {t.title}
          <span className="font-normal text-muted"> · {t.artist}</span>
        </span>
        <span className="flex items-center gap-1.5 text-[13px] text-accent">
          <Icon size={14} className="shrink-0" />
          <span className="truncate">{status}</span>
        </span>
      </span>
      <span className="shrink-0 text-xs tabular-nums text-muted">
        {fmtTime(pos)}
        {t.duration ? ` / ${fmtTime(t.duration)}` : ''}
      </span>
      <button className={ICON_BTN} aria-label={tx('Предыдущий', 'Previous')} onClick={() => sendCommand(d, 'prev')}>
        <SkipBack size={17} fill="currentColor" />
      </button>
      <button
        className="accent-btn grid h-9 w-9 shrink-0 place-items-center rounded-full"
        aria-label={d.isPlaying ? (tx('Пауза на другом устройстве', 'Pause other device')) : tx('Играть на другом устройстве', 'Resume other device')}
        onClick={() => sendCommand(d, d.isPlaying ? 'pause' : 'play')}
      >
        {d.isPlaying ? <Pause size={16} fill="currentColor" /> : <Play size={16} fill="currentColor" className="ml-0.5" />}
      </button>
      <button className={ICON_BTN} aria-label={tx('Следующий', 'Next')} onClick={() => sendCommand(d, 'next')}>
        <SkipForward size={17} fill="currentColor" />
      </button>
      <button onClick={() => continueHere(d)} className="ml-2 h-8 shrink-0 rounded-full bg-fg/10 px-4 text-[13px] font-bold transition hover:bg-fg/20">
        {tx('Слушать здесь', 'Play here')}
      </button>
      <button
        onClick={() => useDevices.setState({ dismissed: `${d.deviceId}:${t.id}` })}
        aria-label={tx('Скрыть', 'Hide')}
        className="grid h-8 w-8 shrink-0 place-items-center rounded-full text-muted transition hover:text-fg"
      >
        <X size={16} />
      </button>
      <span className="absolute bottom-0 left-0 h-[2px] bg-accent" style={{ width: `${pct}%` }} />
    </div>
  )
}
