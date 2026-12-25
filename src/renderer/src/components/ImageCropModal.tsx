import { useEffect, useRef, useState } from 'react'
import { Check, Loader2, Move, RotateCcw, X, ZoomIn, ZoomOut } from 'lucide-react'
import { BossCrownSvg } from './UserBadges'

interface ImageCropModalProps {
  file: File
  mode: 'avatar' | 'banner'
  hasBossCrown?: boolean
  ru?: boolean
  onCancel: () => void
  onConfirm: (webpDataUrl: string) => Promise<void> | void
}

export function ImageCropModal({
  file,
  mode,
  hasBossCrown = false,
  ru = true,
  onCancel,
  onConfirm
}: ImageCropModalProps): JSX.Element {
  const viewW = mode === 'avatar' ? 260 : 540
  const viewH = mode === 'avatar' ? 260 : 180
  const outW = mode === 'avatar' ? 256 : 960
  const outH = mode === 'avatar' ? 256 : 320
  const maxBytes = mode === 'avatar' ? 118_000 : 218_000

  const [imgUrl, setImgUrl] = useState<string>('')
  const [nat, setNat] = useState<{ w: number; h: number }>({ w: 0, h: 0 })
  const [zoom, setZoom] = useState(1)
  const [offset, setOffset] = useState<{ x: number; y: number }>({ x: 0, y: 0 })
  const [saving, setSaving] = useState(false)
  const dragRef = useRef<{ startX: number; startY: number; origX: number; origY: number } | null>(null)
  const imgRef = useRef<HTMLImageElement | null>(null)

  useEffect(() => {
    const url = URL.createObjectURL(file)
    setImgUrl(url)
    setZoom(1)
    setOffset({ x: 0, y: 0 })
    return () => URL.revokeObjectURL(url)
  }, [file])

  const getBaseScale = (): number => {
    if (!nat.w || !nat.h) return 1
    return Math.max(viewW / nat.w, viewH / nat.h)
  }

  const clampOffset = (ox: number, oy: number, z: number): { x: number; y: number } => {
    if (!nat.w || !nat.h) return { x: 0, y: 0 }
    const scale = getBaseScale() * z
    const dispW = nat.w * scale
    const dispH = nat.h * scale
    const maxX = Math.max(0, (dispW - viewW) / 2)
    const maxY = Math.max(0, (dispH - viewH) / 2)
    return {
      x: Math.max(-maxX, Math.min(maxX, ox)),
      y: Math.max(-maxY, Math.min(maxY, oy))
    }
  }

  const handleZoomChange = (nextZ: number): void => {
    const clampedZ = Math.max(1, Math.min(3.5, nextZ))
    setZoom(clampedZ)
    setOffset((prev) => clampOffset(prev.x, prev.y, clampedZ))
  }

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>): void => {
    e.currentTarget.setPointerCapture(e.pointerId)
    dragRef.current = { startX: e.clientX, startY: e.clientY, origX: offset.x, origY: offset.y }
  }

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>): void => {
    if (!dragRef.current) return
    const dx = e.clientX - dragRef.current.startX
    const dy = e.clientY - dragRef.current.startY
    setOffset(clampOffset(dragRef.current.origX + dx, dragRef.current.origY + dy, zoom))
  }

  const handlePointerUp = (): void => {
    dragRef.current = null
  }

  const handleWheel = (e: React.WheelEvent<HTMLDivElement>): void => {
    e.preventDefault()
    const delta = e.deltaY < 0 ? 0.12 : -0.12
    handleZoomChange(zoom + delta)
  }

  const handleSave = async (): Promise<void> => {
    if (!nat.w || !nat.h || !imgRef.current) return
    setSaving(true)
    try {
      const scale = getBaseScale() * zoom
      const dispW = nat.w * scale
      const dispH = nat.h * scale
      const left = (viewW - dispW) / 2 + offset.x
      const top = (viewH - dispH) / 2 + offset.y

      const sx = Math.max(0, -left / scale)
      const sy = Math.max(0, -top / scale)
      const sw = Math.min(nat.w - sx, viewW / scale)
      const sh = Math.min(nat.h - sy, viewH / scale)

      const canvas = document.createElement('canvas')
      canvas.width = outW
      canvas.height = outH
      const ctx = canvas.getContext('2d')
      if (!ctx) throw new Error('Canvas not available')
      ctx.drawImage(imgRef.current, sx, sy, sw, sh, 0, 0, outW, outH)

      let out = canvas.toDataURL('image/webp', 0.86)
      if (!out.startsWith('data:image/webp;base64,') || out.length > maxBytes) {
        out = canvas.toDataURL('image/webp', 0.62)
      }
      if (!out.startsWith('data:image/webp;base64,') || out.length > maxBytes) {
        out = canvas.toDataURL('image/webp', 0.4)
      }
      await onConfirm(out)
    } finally {
      setSaving(false)
    }
  }

  const scale = getBaseScale() * zoom
  const dispW = nat.w * scale
  const dispH = nat.h * scale

  return (
    <div className="fixed inset-0 z-[90] grid place-items-center bg-black/80 p-4 backdrop-blur-sm">
      <div className="panel-strong w-full max-w-[600px] rounded-3xl p-5 shadow-2xl">
        <div className="flex items-center justify-between gap-2">
          <div>
            <h2 className="text-lg font-black text-fg">
              {mode === 'avatar'
                ? ru
                  ? 'Редактор аватарки'
                  : 'Crop Avatar'
                : ru
                  ? 'Редактор баннера'
                  : 'Crop Banner'}
            </h2>
            <p className="mt-0.5 flex items-center gap-1.5 text-xs text-muted">
              <Move size={12} />
              {ru
                ? 'Перетаскивай фото мышкой и масштабируй колёсиком или ползунком'
                : 'Drag to position and zoom with wheel or slider'}
            </p>
          </div>
          <button
            onClick={onCancel}
            className="grid h-8 w-8 place-items-center rounded-full bg-surface2/70 text-muted hover:text-fg"
          >
            <X size={16} />
          </button>
        </div>

        <div className="mt-5 flex justify-center">
          <div className="relative flex items-center justify-center py-6">
            {mode === 'avatar' && hasBossCrown && (
              <span className="pointer-events-none absolute left-1/2 top-0 z-20 -translate-x-1/2">
                <BossCrownSvg width={120} />
              </span>
            )}
            <div
              onPointerDown={handlePointerDown}
              onPointerMove={handlePointerMove}
              onPointerUp={handlePointerUp}
              onPointerCancel={handlePointerUp}
              onWheel={handleWheel}
              className="relative cursor-grab select-none overflow-hidden bg-black/60 shadow-inner active:cursor-grabbing"
              style={{
                width: viewW,
                height: viewH,
                borderRadius: mode === 'avatar' ? '9999px' : '18px',
                boxShadow:
                  mode === 'avatar' && hasBossCrown
                    ? '0 0 0 3px #ef4444, 0 0 0 6px rgba(250,204,21,0.75)'
                    : '0 0 0 2px rgba(255,255,255,0.22)'
              }}
            >
              {imgUrl && (
                <img
                  ref={imgRef}
                  src={imgUrl}
                  alt="Crop preview"
                  draggable={false}
                  onLoad={(e) => {
                    const el = e.currentTarget
                    setNat({ w: el.naturalWidth, h: el.naturalHeight })
                    setZoom(1)
                    setOffset({ x: 0, y: 0 })
                  }}
                  className="pointer-events-none absolute max-w-none select-none"
                  style={{
                    width: dispW || undefined,
                    height: dispH || undefined,
                    left: nat.w ? (viewW - dispW) / 2 + offset.x : 0,
                    top: nat.h ? (viewH - dispH) / 2 + offset.y : 0
                  }}
                />
              )}
              {mode === 'banner' && (
                <div className="pointer-events-none absolute inset-0 rounded-[18px] ring-1 ring-inset ring-white/25" />
              )}
            </div>
          </div>
        </div>

        {/* Zoom controls */}
        <div className="mt-2 flex items-center gap-3 px-2">
          <ZoomOut size={15} className="shrink-0 text-muted" />
          <input
            type="range"
            min={1}
            max={3.5}
            step={0.02}
            value={zoom}
            onChange={(e) => handleZoomChange(Number(e.target.value))}
            className="h-1.5 flex-1 cursor-pointer accent-accent"
          />
          <ZoomIn size={15} className="shrink-0 text-muted" />
          <span className="w-11 text-right font-mono text-xs tabular-nums text-muted">
            {zoom.toFixed(1)}×
          </span>
          <button
            type="button"
            onClick={() => {
              setZoom(1)
              setOffset({ x: 0, y: 0 })
            }}
            title={ru ? 'Сбросить позицию' : 'Reset'}
            className="grid h-7 w-7 place-items-center rounded-full bg-surface2/70 text-muted hover:text-fg"
          >
            <RotateCcw size={13} />
          </button>
        </div>

        <div className="mt-5 flex justify-end gap-2">
          <button
            type="button"
            onClick={onCancel}
            className="h-9 rounded-full bg-surface2/60 px-5 text-xs font-semibold text-fg hover:bg-surface2"
          >
            {ru ? 'Отмена' : 'Cancel'}
          </button>
          <button
            type="button"
            disabled={saving || !nat.w}
            onClick={() => void handleSave()}
            className="accent-btn flex h-9 items-center gap-2 rounded-full px-6 text-xs font-black disabled:opacity-40"
          >
            {saving ? <Loader2 size={14} className="animate-spin" /> : <Check size={14} />}
            {ru ? 'Сохранить' : 'Apply'}
          </button>
        </div>
      </div>
    </div>
  )
}
