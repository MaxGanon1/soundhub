import { tx } from '@renderer/lib/i18n'
import { useRef, type PointerEvent, type ReactNode } from 'react'
import { cx } from '@renderer/lib/format'
import { useT } from '@renderer/lib/i18n'
import { PANEL_DEFAULT, useUI } from '@renderer/store/ui'

/** Drag strip on the edge of a side panel. The parent must be `relative`. */
export function ResizeHandle({
  edge,
  width,
  label,
  onResize,
  onReset
}: {
  /** Which edge of the panel the strip sits on. */
  edge: 'left' | 'right'
  width: number
  label: string
  /** Gets the raw wanted width; the store clamps it. */
  onResize: (width: number) => void
  onReset: () => void
}): JSX.Element {
  const start = useRef<{ x: number; width: number } | null>(null)
  const dir = edge === 'right' ? 1 : -1
  const stop = (e: PointerEvent<HTMLDivElement>): void => {
    start.current = null
    if (e.currentTarget.hasPointerCapture(e.pointerId)) e.currentTarget.releasePointerCapture(e.pointerId)
  }

  return (
    <div
      role="separator"
      aria-orientation="vertical"
      aria-label={label}
      aria-valuenow={Math.round(width)}
      tabIndex={0}
      onPointerDown={(e) => {
        if (e.button !== 0) return
        // The shown width can be smaller than the stored one in a narrow window.
        start.current = { x: e.clientX, width: e.currentTarget.parentElement?.offsetWidth ?? width }
        e.currentTarget.setPointerCapture(e.pointerId)
        e.preventDefault()
      }}
      onPointerMove={(e) => {
        if (start.current) onResize(start.current.width + (e.clientX - start.current.x) * dir)
      }}
      onPointerUp={stop}
      onPointerCancel={stop}
      onDoubleClick={onReset}
      onKeyDown={(e) => {
        const step = e.key === 'ArrowRight' ? 24 : e.key === 'ArrowLeft' ? -24 : 0
        if (!step) return
        e.preventDefault()
        e.stopPropagation()
        onResize(width + step * dir)
      }}
      className={cx(
        'group absolute inset-y-0 z-20 w-2 cursor-col-resize touch-none outline-none',
        edge === 'right' ? 'right-0' : 'left-0'
      )}
    >
      <span
        className={cx(
          'absolute inset-y-2 w-0.5 rounded-full bg-fg/40 opacity-0 transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100 group-active:bg-accent group-active:opacity-100',
          edge === 'right' ? 'right-0' : 'left-0'
        )}
      />
    </div>
  )
}

/** Shell of the right-hand panels: they share one width. */
export function SidePanel({ children }: { children: ReactNode }): JSX.Element {
  const { lang } = useT()
  const width = useUI((s) => s.panelWidth)
  const setWidth = useUI((s) => s.setPanelWidth)
  return (
    <aside
      style={{ width: `min(${width}px, 36vw)` }}
      className="panel relative flex shrink-0 animate-fade-in flex-col overflow-hidden"
    >
      <ResizeHandle
        edge="left"
        width={width}
        label={tx('Ширина панели', 'Panel width')}
        onResize={setWidth}
        onReset={() => setWidth(PANEL_DEFAULT)}
      />
      {children}
    </aside>
  )
}
