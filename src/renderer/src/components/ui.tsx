import type { ButtonHTMLAttributes, ReactNode } from 'react'
import { useEffect, useRef, useState } from 'react'
import { ChevronLeft, ChevronRight, Music } from 'lucide-react'
import type { SourceId } from '@shared/types'
import { SOURCES } from '@renderer/lib/sources'
import { cx, hashString } from '@renderer/lib/format'

/* ---------------- Cover ---------------- */

export function Cover({
  src,
  seed = '',
  className,
  iconSize = 20
}: {
  src?: string
  seed?: string
  className?: string
  iconSize?: number
}): JSX.Element {
  const [failed, setFailed] = useState<string | null>(null)
  if (src && failed !== src) {
    return (
      <img
        src={src}
        alt=""
        draggable={false}
        loading="lazy"
        referrerPolicy="no-referrer"
        onError={() => setFailed(src)}
        className={cx('bg-surface2 object-cover', className)}
      />
    )
  }
  const h = hashString(seed) % 360
  return (
    <div
      className={cx('grid place-items-center text-white/80', className)}
      style={{ background: `linear-gradient(135deg, hsl(${h} 55% 42%), hsl(${(h + 50) % 360} 60% 20%))` }}
    >
      <Music size={iconSize} />
    </div>
  )
}

/* ---------------- Source badge ---------------- */

export function SourceBadge({ source, compact }: { source: SourceId; compact?: boolean }): JSX.Element {
  const s = SOURCES[source]
  return (
    <span
      className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2 py-0.5 text-[11px] font-semibold"
      style={{ color: s.color, backgroundColor: `${s.color}1f`, boxShadow: `inset 0 0 0 1px ${s.color}38` }}
    >
      <span className="h-1.5 w-1.5 rounded-full" style={{ backgroundColor: s.color }} />
      {compact ? s.short : s.label}
    </span>
  )
}

/* ---------------- Icon button ---------------- */

export function IconButton({
  children,
  active,
  className,
  ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & { active?: boolean }): JSX.Element {
  return (
    <button
      type="button"
      {...rest}
      className={cx(
        'grid place-items-center rounded-full transition disabled:pointer-events-none disabled:opacity-30',
        active ? 'text-accent' : 'text-muted hover:text-fg',
        className
      )}
    >
      {children}
    </button>
  )
}

/* ---------------- Slider ---------------- */

export function Slider({
  value,
  max = 1,
  onChange,
  onCommit,
  className,
  label
}: {
  value: number
  max?: number
  onChange?: (v: number) => void
  onCommit?: (v: number) => void
  className?: string
  label?: string
}): JSX.Element {
  const ref = useRef<HTMLDivElement>(null)
  const dragging = useRef(false)
  const [drag, setDrag] = useState<number | null>(null)
  const v = drag ?? value
  const pct = max > 0 ? Math.min(100, Math.max(0, (v / max) * 100)) : 0

  const calc = (clientX: number): number => {
    const r = ref.current?.getBoundingClientRect()
    if (!r || r.width === 0) return 0
    return Math.min(1, Math.max(0, (clientX - r.left) / r.width)) * max
  }

  return (
    <div
      ref={ref}
      role="slider"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={max}
      aria-valuenow={v}
      className={cx('group relative flex h-4 cursor-pointer touch-none items-center', className)}
      onPointerDown={(e) => {
        e.currentTarget.setPointerCapture(e.pointerId)
        dragging.current = true
        const nv = calc(e.clientX)
        setDrag(nv)
        onChange?.(nv)
      }}
      onPointerMove={(e) => {
        if (!dragging.current) return
        const nv = calc(e.clientX)
        setDrag(nv)
        onChange?.(nv)
      }}
      onPointerUp={(e) => {
        if (!dragging.current) return
        dragging.current = false
        const nv = calc(e.clientX)
        setDrag(null)
        onCommit?.(nv)
      }}
    >
      <div className="relative h-1 w-full rounded-full bg-fg/15">
        <div className="slider-fill absolute inset-y-0 left-0 rounded-full bg-accent" style={{ width: `${pct}%` }} />
        <div
          className={cx(
            'absolute top-1/2 h-3 w-3 -translate-x-1/2 -translate-y-1/2 rounded-full bg-white shadow-md transition-opacity',
            drag != null ? 'opacity-100' : 'opacity-0 group-hover:opacity-100'
          )}
          style={{ left: `${pct}%` }}
        />
      </div>
    </div>
  )
}

/* ---------------- Toggle ---------------- */

export function Toggle({
  checked,
  onChange,
  label,
  description
}: {
  checked: boolean
  onChange: (v: boolean) => void
  label: string
  description?: string
}): JSX.Element {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      onClick={() => onChange(!checked)}
      className="flex w-full items-center justify-between gap-4 rounded-xl px-3 py-2.5 text-left transition hover:bg-surface2/50"
    >
      <span className="min-w-0">
        <span className="block text-sm font-medium">{label}</span>
        {description && <span className="mt-0.5 block text-xs text-muted">{description}</span>}
      </span>
      <span
        className={cx(
          'relative h-6 w-11 shrink-0 rounded-full transition-colors',
          checked ? 'neon-glow bg-accent' : 'bg-fg/20'
        )}
      >
        <span
          className={cx(
            'absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-transform',
            checked ? 'translate-x-[22px]' : 'translate-x-0.5'
          )}
        />
      </span>
    </button>
  )
}

/* ---------------- Equalizer ---------------- */

export function Eq({ paused }: { paused?: boolean }): JSX.Element {
  return (
    <span className={cx('eq', paused && 'paused')}>
      <span />
      <span />
      <span />
    </span>
  )
}

/* ---------------- Section ---------------- */

export function Section({
  title,
  action,
  children,
  className
}: {
  title: string
  action?: ReactNode
  children: ReactNode
  className?: string
}): JSX.Element {
  return (
    <section className={cx('mt-8', className)}>
      <div className="mb-3 flex items-end justify-between gap-4">
        <h2 className="text-2xl font-bold tracking-tight">{title}</h2>
        {action}
      </div>
      {children}
    </section>
  )
}

/* ---------------- Horizontal scroller ---------------- */

export function HScroll({ children }: { children: ReactNode }): JSX.Element {
  const ref = useRef<HTMLDivElement>(null)
  const [edges, setEdges] = useState({ l: false, r: false })
  const update = (): void => {
    const el = ref.current
    if (!el) return
    setEdges({ l: el.scrollLeft > 4, r: el.scrollLeft + el.clientWidth < el.scrollWidth - 4 })
  }
  useEffect(() => {
    update()
    const ro = new ResizeObserver(update)
    if (ref.current) ro.observe(ref.current)
    return () => ro.disconnect()
  }, [children])
  const by = (dir: number): void => {
    const el = ref.current
    if (el) el.scrollBy({ left: dir * el.clientWidth * 0.8, behavior: 'smooth' })
  }
  const arrow = 'absolute top-[38%] z-10 grid h-9 w-9 -translate-y-1/2 place-items-center rounded-full panel-strong shadow-lg opacity-0 transition group-hover/h:opacity-100 hover:scale-105'
  return (
    <div className="group/h relative -mx-3">
      <div ref={ref} onScroll={update} className="no-scrollbar flex gap-1 overflow-x-auto scroll-smooth">
        {children}
      </div>
      {edges.l && (
        <button className={cx(arrow, 'left-1')} onClick={() => by(-1)} aria-label="Scroll left">
          <ChevronLeft size={18} />
        </button>
      )}
      {edges.r && (
        <button className={cx(arrow, 'right-1')} onClick={() => by(1)} aria-label="Scroll right">
          <ChevronRight size={18} />
        </button>
      )}
    </div>
  )
}
