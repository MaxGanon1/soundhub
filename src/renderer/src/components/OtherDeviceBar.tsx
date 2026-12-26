import { Laptop, Smartphone, X } from 'lucide-react'
import { useEffect, useState } from 'react'
import { useLocale } from '@renderer/lib/i18n'
import { continueHere, pickActiveDevice, useDevices } from '@renderer/store/devices'
import { usePlayer } from '@renderer/store/player'

export function OtherDeviceBar(): JSX.Element | null {
  const ru = useLocale((s) => s.lang) === 'ru'
  const devices = useDevices((s) => s.devices)
  const dismissed = useDevices((s) => s.dismissed)
  const busyHere = usePlayer((s) => s.playing || s.buffering)
  const [, tick] = useState(0)
  // Re-check once in a while so a device that went silent disappears.
  useEffect(() => {
    const t = setInterval(() => tick((n) => n + 1), 30_000)
    return () => clearInterval(t)
  }, [])

  const d = busyHere ? null : pickActiveDevice(devices, dismissed)
  if (!d) return null
  const t = d.tracks[0]
  const Icon = d.platform === 'desktop' ? Laptop : Smartphone
  const name = d.platform === 'desktop' ? (ru ? 'другой ПК' : 'another PC') : d.platform === 'ios' ? 'iPhone' : 'Android'
  return (
    <div className="relative z-20 mx-4 flex h-11 shrink-0 items-center gap-3 rounded-lg bg-surface2/80 pl-3.5 pr-1.5 text-sm">
      <Icon size={17} className="shrink-0 text-accent" />
      <span className="min-w-0 flex-1 truncate">
        <span className="text-muted">
          {d.isPlaying ? (ru ? 'Играет: ' : 'Playing on ') : ru ? 'На паузе: ' : 'Paused on '}
          {name}
        </span>
        <span className="ml-3 font-semibold">{t.title}</span>
        <span className="text-muted"> · {t.artist}</span>
      </span>
      <button onClick={() => continueHere(d)} className="accent-btn h-8 shrink-0 rounded-full px-4 text-[13px] font-bold">
        {ru ? 'Слушать здесь' : 'Play here'}
      </button>
      <button
        onClick={() => useDevices.setState({ dismissed: `${d.deviceId}:${t.id}` })}
        aria-label={ru ? 'Скрыть' : 'Hide'}
        className="grid h-8 w-8 shrink-0 place-items-center rounded-full text-muted transition hover:text-fg"
      >
        <X size={16} />
      </button>
    </div>
  )
}
