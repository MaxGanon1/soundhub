import { useEffect, useRef } from 'react'
import { useTheme } from '@renderer/store/theme'

interface Flake {
  x: number
  y: number
  r: number
  speed: number
  drift: number
  phase: number
  alpha: number
}

export function SnowOverlay(): JSX.Element | null {
  const snowEffect = useTheme((s) => s.snowEffect)
  const preset = useTheme((s) => s.preset)
  const canvasRef = useRef<HTMLCanvasElement | null>(null)

  useEffect(() => {
    if (!snowEffect) return
    const canvas = canvasRef.current
    if (!canvas) return
    const ctx = canvas.getContext('2d')
    if (!ctx) return

    let width = (canvas.width = window.innerWidth)
    let height = (canvas.height = window.innerHeight)

    const onResize = (): void => {
      width = canvas.width = window.innerWidth
      height = canvas.height = window.innerHeight
    }
    window.addEventListener('resize', onResize)

    const flakes: Flake[] = Array.from({ length: 58 }, () => ({
      x: Math.random() * width,
      y: Math.random() * height,
      r: 1.2 + Math.random() * 2.8,
      speed: 0.4 + Math.random() * 1.15,
      drift: 0.3 + Math.random() * 0.7,
      phase: Math.random() * Math.PI * 2,
      alpha: 0.25 + Math.random() * 0.55
    }))

    const color = preset === 'light' ? '148, 163, 184' : '255, 255, 255'
    let raf = 0
    const tick = (): void => {
      ctx.clearRect(0, 0, width, height)
      for (const f of flakes) {
        f.y += f.speed
        f.phase += 0.014 * f.drift
        f.x += Math.sin(f.phase) * 0.45
        if (f.y > height + 8) {
          f.y = -8
          f.x = Math.random() * width
        }
        if (f.x < -8) f.x = width + 8
        if (f.x > width + 8) f.x = -8
        ctx.beginPath()
        ctx.fillStyle = `rgba(${color}, ${f.alpha})`
        ctx.arc(f.x, f.y, f.r, 0, Math.PI * 2)
        ctx.fill()
      }
      raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)

    return () => {
      cancelAnimationFrame(raf)
      window.removeEventListener('resize', onResize)
    }
  }, [snowEffect, preset])

  if (!snowEffect) return null
  return <canvas ref={canvasRef} className="pointer-events-none fixed inset-0 z-30 h-full w-full" aria-hidden="true" />
}
