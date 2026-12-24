export type Rgb = [number, number, number]

export function hexToRgb(hex: string): Rgb {
  let h = hex.replace('#', '')
  if (h.length === 3) h = h.split('').map((c) => c + c).join('')
  const n = parseInt(h.slice(0, 6), 16)
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255]
}

export const triplet = (c: Rgb): string => `${c[0]} ${c[1]} ${c[2]}`
export const rgbCss = (c: Rgb, a = 1): string => `rgb(${c[0]} ${c[1]} ${c[2]} / ${a})`

function luminance([r, g, b]: Rgb): number {
  const f = (v: number): number => {
    const c = v / 255
    return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4)
  }
  return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b)
}

/** Black or white text, whichever reads better on the given background. */
export function contrastOn(c: Rgb): Rgb {
  return luminance(c) > 0.3 ? [0, 0, 0] : [255, 255, 255]
}

function rgbToHsl([r, g, b]: Rgb): [number, number, number] {
  r /= 255
  g /= 255
  b /= 255
  const max = Math.max(r, g, b)
  const min = Math.min(r, g, b)
  const l = (max + min) / 2
  if (max === min) return [0, 0, l]
  const d = max - min
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min)
  let h = 0
  if (max === r) h = (g - b) / d + (g < b ? 6 : 0)
  else if (max === g) h = (b - r) / d + 2
  else h = (r - g) / d + 4
  return [h / 6, s, l]
}

function hslToRgb(h: number, s: number, l: number): Rgb {
  if (s === 0) return [l * 255, l * 255, l * 255].map(Math.round) as Rgb
  const hue2rgb = (p: number, q: number, t: number): number => {
    if (t < 0) t += 1
    if (t > 1) t -= 1
    if (t < 1 / 6) return p + (q - p) * 6 * t
    if (t < 1 / 2) return q
    if (t < 2 / 3) return p + (q - p) * (2 / 3 - t) * 6
    return p
  }
  const q = l < 0.5 ? l * (1 + s) : l + s - l * s
  const p = 2 * l - q
  return [hue2rgb(p, q, h + 1 / 3), hue2rgb(p, q, h), hue2rgb(p, q, h - 1 / 3)].map((v) => Math.round(v * 255)) as Rgb
}

/** Makes a color suitable for a soft background glow (saturated, mid lightness). */
export function toGlow(c: Rgb): Rgb {
  const [h, s, l] = rgbToHsl(c)
  return hslToRgb(h, Math.min(1, s * 1.15 + 0.08), Math.min(0.62, Math.max(0.38, l)))
}

export function shiftHue(c: Rgb, deg: number): Rgb {
  const [h, s, l] = rgbToHsl(c)
  return hslToRgb((h + deg / 360 + 1) % 1, s, l)
}

const cache = new Map<string, Promise<Rgb[]>>()

/** Extracts up to 3 dominant, visually distinct colors from an image URL. */
export function extractPalette(url: string): Promise<Rgb[]> {
  const hit = cache.get(url)
  if (hit) return hit
  const p = new Promise<Rgb[]>((resolve, reject) => {
    const img = new Image()
    img.crossOrigin = 'anonymous'
    img.onload = () => {
      try {
        const S = 48
        const canvas = document.createElement('canvas')
        canvas.width = S
        canvas.height = S
        const ctx = canvas.getContext('2d', { willReadFrequently: true })
        if (!ctx) throw new Error('no 2d context')
        ctx.drawImage(img, 0, 0, S, S)
        const data = ctx.getImageData(0, 0, S, S).data
        const buckets = new Map<number, { r: number; g: number; b: number; n: number }>()
        for (let i = 0; i < data.length; i += 4) {
          if (data[i + 3] < 128) continue
          const r = data[i]
          const g = data[i + 1]
          const b = data[i + 2]
          const key = ((r >> 4) << 8) | ((g >> 4) << 4) | (b >> 4)
          const bk = buckets.get(key)
          if (bk) {
            bk.r += r
            bk.g += g
            bk.b += b
            bk.n++
          } else buckets.set(key, { r, g, b, n: 1 })
        }
        const scored = [...buckets.values()]
          .map((bk) => {
            const c: Rgb = [bk.r / bk.n, bk.g / bk.n, bk.b / bk.n].map(Math.round) as Rgb
            const [, s, l] = rgbToHsl(c)
            const lightOk = l > 0.12 && l < 0.88 ? 1 : 0.15
            return { c, score: bk.n * (0.2 + s) * lightOk }
          })
          .sort((a, b) => b.score - a.score)
        const picked: Rgb[] = []
        const dist = (a: Rgb, b: Rgb): number => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2])
        for (const { c } of scored) {
          if (picked.every((p2) => dist(p2, c) > 60)) picked.push(c)
          if (picked.length === 3) break
        }
        if (picked.length === 0) picked.push([90, 90, 110])
        while (picked.length < 3) picked.push(shiftHue(picked[0], picked.length * 40))
        resolve(picked.map(toGlow))
      } catch (e) {
        reject(e)
      }
    }
    img.onerror = () => reject(new Error('image load failed'))
    img.src = url
  })
  cache.set(url, p)
  p.catch(() => cache.delete(url))
  return p
}
