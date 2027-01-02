import { useEffect, useRef } from 'react'
import { bassLevel } from '@renderer/lib/audio'
import { useTheme } from '@renderer/store/theme'
import { useUI } from '@renderer/store/ui'
import { WAVE_FRAGMENT, WAVE_VERTEX } from '@shared/waveShader'

/** Orb that breathes while resting and follows the bass while playing. Draws nothing while out of sight. */
export function WaveOrb({ playing, onFail }: { playing: boolean; onFail: () => void }): JSX.Element {
  const ref = useRef<HTMLCanvasElement>(null)
  const accent = useTheme((s) => s.accent)
  const live = useRef({ playing, accent })
  live.current = { playing, accent }

  useEffect(() => {
    const cv = ref.current
    const gl = cv?.getContext('webgl', { powerPreference: 'low-power', antialias: false })
    if (!cv || !gl) return onFail()
    const prog = gl.createProgram() as WebGLProgram
    for (const [type, src] of [[gl.VERTEX_SHADER, WAVE_VERTEX], [gl.FRAGMENT_SHADER, WAVE_FRAGMENT]] as const) {
      const sh = gl.createShader(type) as WebGLShader
      gl.shaderSource(sh, src)
      gl.compileShader(sh)
      gl.attachShader(prog, sh)
    }
    gl.linkProgram(prog)
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) return onFail()
    gl.useProgram(prog)
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer())
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW)
    gl.enableVertexAttribArray(0)
    gl.bindAttribLocation(prog, 0, 'p')
    gl.vertexAttribPointer(gl.getAttribLocation(prog, 'p'), 2, gl.FLOAT, false, 0, 0)
    const u = Object.fromEntries(['r', 't', 'e', 'b', 'c'].map((n) => [n, gl.getUniformLocation(prog, n)]))

    let raf = 0
    let timer = 0
    let last = 0
    let t = Math.random() * 50
    let e = 0
    let b = 0
    let avg = 0
    const draw = (now: number): void => {
      const { playing: on, accent: hex } = live.current
      // about 30 frames a second, as on the phone: at 60 the orb alone was half of Home's load.
      // The wait sets the pace without waking the page on every frame of a fast monitor.
      timer = window.setTimeout(() => (raf = requestAnimationFrame(draw)), 30)
      const dt = Math.min((now - last) / 1000, 0.1)
      last = now
      e += ((on ? 1 : 0) - e) * Math.min(1, dt * 2.5)
      const bass = on ? bassLevel() : 0
      // no meter (sound effects are off): a calm pulse of its own
      const hit = bass === null ? Math.pow(Math.max(0, Math.sin(now / 290)), 6) * 0.5 : Math.min(1, Math.max(0, bass - avg) * 5)
      if (bass !== null) avg += (bass - avg) * Math.min(1, dt * 1.6)
      b += ((on ? hit : 0) - b) * Math.min(1, dt * (hit > b ? 22 : 5))
      t += dt * (0.45 + 0.9 * e + 1.2 * b)
      const k = Math.min(window.devicePixelRatio, 1.5)
      const w = Math.round(cv.clientWidth * k)
      const h = Math.round(cv.clientHeight * k)
      if (cv.width !== w || cv.height !== h) {
        cv.width = w
        cv.height = h
        gl.viewport(0, 0, w, h)
      }
      const c = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
      gl.uniform2f(u.r, w, h)
      gl.uniform1f(u.t, t)
      gl.uniform1f(u.e, e)
      gl.uniform1f(u.b, b)
      gl.uniform3f(u.c, c[0], c[1], c[2])
      gl.drawArrays(gl.TRIANGLES, 0, 3)
    }
    let onScreen = false
    const run = (): void => {
      clearTimeout(timer)
      cancelAnimationFrame(raf)
      if (onScreen && !useUI.getState().fullscreenOpen) raf = requestAnimationFrame(draw)
    }
    const seen = new IntersectionObserver(([x]) => {
      onScreen = x.isIntersecting
      run()
    })
    seen.observe(cv)
    // the full-screen player covers it
    const uncover = useUI.subscribe((s, p) => s.fullscreenOpen !== p.fullscreenOpen && run())
    return () => {
      uncover()
      seen.disconnect()
      clearTimeout(timer)
      cancelAnimationFrame(raf)
      // frees the video memory now; the canvas itself survives only in development double-mounts
      if (!cv.isConnected) gl.getExtension('WEBGL_lose_context')?.loseContext()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  return <canvas ref={ref} aria-hidden className="pointer-events-none absolute inset-0 h-full w-full" />
}
