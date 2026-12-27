import { useEffect, useRef, useState } from 'react'
import { Moon, RotateCcw, SlidersHorizontal, Sparkles, X } from 'lucide-react'
import { Toggle } from './ui'
import { cx } from '@renderer/lib/format'
import { useT } from '@renderer/lib/i18n'
import { AUDIO_FX_PRESETS, EQ_BANDS, useAudioFx } from '@renderer/store/audioFx'

function fmtFreq(hz: number): string {
  return hz >= 1000 ? `${hz / 1000}k` : String(hz)
}

function fmtLeft(ms: number): string {
  const sec = Math.max(0, Math.ceil(ms / 1000))
  const m = Math.floor(sec / 60)
  const s = sec % 60
  return `${m}:${String(s).padStart(2, '0')}`
}

export function SoundFxPanel(): JSX.Element | null {
  const { lang } = useT()
  const ru = lang === 'ru'
  const panelOpen = useAudioFx((s) => s.panelOpen)
  const enabled = useAudioFx((s) => s.enabled)
  const preset = useAudioFx((s) => s.preset)
  const bands = useAudioFx((s) => s.bands)
  const bassBoost = useAudioFx((s) => s.bassBoost)
  const reverb = useAudioFx((s) => s.reverb)
  const speed = useAudioFx((s) => s.speed)
  const preservesPitch = useAudioFx((s) => s.preservesPitch)
  const crossfadeSec = useAudioFx((s) => s.crossfadeSec)
  const leveling = useAudioFx((s) => s.leveling)
  const sleepTimerEndAt = useAudioFx((s) => s.sleepTimerEndAt)
  const sleepAfterTrack = useAudioFx((s) => s.sleepAfterTrack)
  const {
    togglePanel,
    setEnabled,
    applyPreset,
    setBand,
    setBassBoost,
    setReverb,
    setSpeed,
    setPreservesPitch,
    setCrossfadeSec,
    setLeveling,
    resetAll,
    setSleepMinutes,
    setSleepAfterTrack,
    clearSleepTimer
  } = useAudioFx.getState()

  const ref = useRef<HTMLDivElement>(null)
  const [now, setNow] = useState(Date.now())

  useEffect(() => {
    if (!panelOpen || !sleepTimerEndAt) return
    const id = window.setInterval(() => setNow(Date.now()), 1000)
    return () => window.clearInterval(id)
  }, [panelOpen, sleepTimerEndAt])

  useEffect(() => {
    if (!panelOpen) return
    const onKey = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') togglePanel(false)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [panelOpen, togglePanel])

  if (!panelOpen) return null

  const sleepOptions = [15, 30, 45, 60]

  return (
    <div
      ref={ref}
      className="panel-strong fixed bottom-[98px] right-4 z-[65] w-[420px] max-w-[calc(100vw-24px)] animate-fade-in overflow-hidden rounded-2xl border border-fg/15 shadow-2xl shadow-black/70"
    >
      {/* Header */}
      <div className="flex items-center justify-between border-b border-fg/10 px-4 py-3">
        <div className="flex items-center gap-2">
          <SlidersHorizontal size={17} className="text-accent" />
          <h3 className="text-sm font-black">{ru ? 'Звук, EQ и Эффекты' : 'Sound, EQ & Effects'}</h3>
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={resetAll}
            title={ru ? 'Сбросить всё' : 'Reset'}
            className="flex h-7 items-center gap-1 rounded-full bg-surface2/70 px-2.5 text-[11px] font-semibold text-muted hover:bg-surface2 hover:text-fg"
          >
            <RotateCcw size={12} /> {ru ? 'Сброс' : 'Reset'}
          </button>
          <button
            onClick={() => togglePanel(false)}
            className="grid h-7 w-7 place-items-center rounded-full text-muted hover:bg-surface2 hover:text-fg"
          >
            <X size={16} />
          </button>
        </div>
      </div>

      <div className="max-h-[70vh] space-y-4 overflow-y-auto p-4">
        {/* Master Toggle */}
        <div className="flex items-center justify-between rounded-xl bg-surface2/45 px-3 py-2">
          <div>
            <div className="text-xs font-bold text-fg">{ru ? 'Включить эквалайзер и эффекты' : 'Enable EQ & Effects'}</div>
            <div className="text-[11px] text-muted">
              {enabled ? (ru ? `Активно (${preset})` : `Active (${preset})`) : ru ? 'Чистый звук без обработки' : 'Bypassed'}
            </div>
          </div>
          <Toggle checked={enabled} onChange={setEnabled} label="" />
        </div>

        <div className="flex items-center justify-between rounded-xl bg-surface2/45 px-3 py-2">
          <div>
            <div className="text-xs font-bold text-fg">{ru ? 'Одинаковая громкость' : 'Same loudness'}</div>
            <div className="text-[11px] text-muted">
              {ru ? 'Громкие песни тише, тихие погромче' : 'Loud songs quieter, quiet ones louder'}
            </div>
          </div>
          <Toggle checked={leveling} onChange={setLeveling} label="" />
        </div>

        {/* Vibe Presets */}
        <div>
          <div className="mb-2 flex items-center gap-1.5 text-[11px] font-bold text-muted">
            <Sparkles size={12} className="text-accent" />
            {ru ? 'Пресеты' : 'Presets'}
          </div>
          <div className="flex flex-wrap gap-1.5">
            {AUDIO_FX_PRESETS.map((p) => {
              const active = preset === p.id && (p.id === 'flat' ? !enabled : enabled)
              return (
                <button
                  key={p.id}
                  onClick={() => applyPreset(p.id)}
                  className={cx(
                    'rounded-full px-3 py-1.5 text-[11px] font-bold transition',
                    active ? 'accent-btn shadow' : 'bg-surface2/70 text-fg/85 hover:bg-surface2'
                  )}
                >
                  {ru ? p.labelRu : p.labelEn}
                </button>
              )
            })}
          </div>
        </div>

        {/* Speed / Reverb / Bass Boost */}
        <div className="space-y-2.5 rounded-xl border border-fg/10 bg-black/20 p-3">
          <div>
            <div className="mb-1 flex items-center justify-between text-xs">
              <span className="font-semibold text-fg/90">{ru ? 'Скорость (Slowed / Sped Up)' : 'Speed'}</span>
              <span className="font-mono text-[11px] text-accent">{speed.toFixed(2)}×</span>
            </div>
            <input
              type="range"
              min={0.65}
              max={1.4}
              step={0.01}
              value={speed}
              onChange={(e) => setSpeed(Number(e.target.value))}
              className="h-1.5 w-full cursor-pointer accent-[rgb(var(--accent))]"
            />
            <div className="mt-1.5 flex items-center justify-between">
              <span className="text-[11px] text-muted">{ru ? 'Сохранять высоту тона' : 'Preserve pitch'}</span>
              <button
                onClick={() => setPreservesPitch(!preservesPitch)}
                className={cx(
                  'rounded-full px-2.5 py-0.5 text-[10px] font-bold transition',
                  preservesPitch ? 'bg-accent/20 text-accent' : 'bg-surface2 text-muted'
                )}
              >
                {preservesPitch ? (ru ? 'Вкл' : 'On') : ru ? 'Выкл (винил-эффект)' : 'Off (pitch shift)'}
              </button>
            </div>
          </div>

          <div>
            <div className="mb-1 flex items-center justify-between text-xs">
              <span className="font-semibold text-fg/90">{ru ? 'Реверберация (Reverb)' : 'Reverb'}</span>
              <span className="font-mono text-[11px] text-accent">{Math.round(reverb * 100)}%</span>
            </div>
            <input
              type="range"
              min={0}
              max={1}
              step={0.02}
              value={reverb}
              onChange={(e) => setReverb(Number(e.target.value))}
              className="h-1.5 w-full cursor-pointer accent-[rgb(var(--accent))]"
            />
          </div>

          <div>
            <div className="mb-1 flex items-center justify-between text-xs">
              <span className="font-semibold text-fg/90">Bass Boost</span>
              <span className="font-mono text-[11px] text-accent">+{bassBoost.toFixed(1)} dB</span>
            </div>
            <input
              type="range"
              min={0}
              max={12}
              step={0.5}
              value={bassBoost}
              onChange={(e) => setBassBoost(Number(e.target.value))}
              className="h-1.5 w-full cursor-pointer accent-[rgb(var(--accent))]"
            />
          </div>
        </div>

        {/* 10-band EQ */}
        <div className="rounded-xl border border-fg/10 bg-black/20 p-3">
          <div className="mb-2 text-[11px] font-bold text-muted">
            {ru ? '10-полосный эквалайзер' : '10-band Equalizer'}
          </div>
          <div className="grid grid-cols-10 gap-1">
            {EQ_BANDS.map((freq, idx) => {
              const val = bands[idx] ?? 0
              return (
                <div key={freq} className="flex flex-col items-center gap-1">
                  <span className="text-[9px] tabular-nums text-muted">
                    {val > 0 ? `+${Math.round(val)}` : Math.round(val)}
                  </span>
                  <div className="flex h-24 items-center justify-center">
                    <input
                      type="range"
                      min={-12}
                      max={12}
                      step={0.5}
                      value={val}
                      onChange={(e) => setBand(idx, Number(e.target.value))}
                      className="h-1.5 w-20 -rotate-90 cursor-pointer accent-[rgb(var(--accent))]"
                    />
                  </div>
                  <span className="text-[9px] font-semibold text-fg/70">{fmtFreq(freq)}</span>
                </div>
              )
            })}
          </div>
        </div>

        {/* Crossfade */}
        <div className="rounded-xl border border-fg/10 bg-black/20 p-3">
          <div className="mb-1 flex items-center justify-between text-xs">
            <span className="font-semibold text-fg/90">{ru ? 'Кроссфейд между треками' : 'Crossfade'}</span>
            <span className="font-mono text-[11px] text-accent">
              {crossfadeSec > 0 ? `${crossfadeSec} ${ru ? 'сек' : 's'}` : ru ? 'Выкл' : 'Off'}
            </span>
          </div>
          <input
            type="range"
            min={0}
            max={12}
            step={1}
            value={crossfadeSec}
            onChange={(e) => setCrossfadeSec(Number(e.target.value))}
            className="h-1.5 w-full cursor-pointer accent-[rgb(var(--accent))]"
          />
        </div>

        {/* Sleep Timer */}
        <div className="rounded-xl border border-fg/10 bg-black/20 p-3">
          <div className="mb-2 flex items-center justify-between">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-fg/90">
              <Moon size={13} className="text-accent" />
              {ru ? 'Таймер сна' : 'Sleep Timer'}
            </div>
            {(sleepTimerEndAt || sleepAfterTrack) && (
              <span className="rounded-full bg-accent/20 px-2 py-0.5 text-[10px] font-bold text-accent">
                {sleepAfterTrack
                  ? ru
                    ? 'После трека'
                    : 'End of track'
                  : sleepTimerEndAt
                    ? fmtLeft(sleepTimerEndAt - now)
                    : ''}
              </span>
            )}
          </div>
          <div className="flex flex-wrap gap-1.5">
            <button
              onClick={clearSleepTimer}
              className={cx(
                'rounded-full px-2.5 py-1 text-[11px] font-bold transition',
                !sleepTimerEndAt && !sleepAfterTrack ? 'accent-btn' : 'bg-surface2/70 text-fg/80 hover:bg-surface2'
              )}
            >
              {ru ? 'Выкл' : 'Off'}
            </button>
            <button
              onClick={() => setSleepAfterTrack(!sleepAfterTrack)}
              className={cx(
                'rounded-full px-2.5 py-1 text-[11px] font-bold transition',
                sleepAfterTrack ? 'accent-btn' : 'bg-surface2/70 text-fg/80 hover:bg-surface2'
              )}
            >
              {ru ? 'После трека' : 'End track'}
            </button>
            {sleepOptions.map((min) => (
              <button
                key={min}
                onClick={() => setSleepMinutes(min)}
                className="rounded-full bg-surface2/70 px-2.5 py-1 text-[11px] font-bold text-fg/85 transition hover:bg-surface2"
              >
                {min} {ru ? 'м' : 'm'}
              </button>
            ))}
          </div>
        </div>
      </div>
    </div>
  )
}
