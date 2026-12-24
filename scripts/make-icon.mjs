import fs from 'fs'
import path from 'path'
import zlib from 'zlib'

const OUT_DIR = path.resolve('build')
fs.mkdirSync(OUT_DIR, { recursive: true })

function crc32(buf) {
  let c = 0xffffffff
  for (let i = 0; i < buf.length; i++) {
    c ^= buf[i]
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
  }
  return (c ^ 0xffffffff) >>> 0
}

function pngChunk(type, data) {
  const len = Buffer.alloc(4)
  len.writeUInt32BE(data.length, 0)
  const tag = Buffer.from(type, 'ascii')
  const body = Buffer.concat([tag, data])
  const crc = Buffer.alloc(4)
  crc.writeUInt32BE(crc32(body), 0)
  return Buffer.concat([len, body, crc])
}

function signedDistRoundedRect(px, py, cx, cy, hw, hh, r) {
  const dx = Math.abs(px - cx) - (hw - r)
  const dy = Math.abs(py - cy) - (hh - r)
  const outside = Math.hypot(Math.max(dx, 0), Math.max(dy, 0))
  const inside = Math.min(Math.max(dx, dy), 0)
  return outside + inside - r
}

function clamp01(v) {
  return v < 0 ? 0 : v > 1 ? 1 : v
}

function lerp(a, b, t) {
  return a + (b - a) * t
}

function renderPng(size) {
  const raw = Buffer.alloc((size * 4 + 1) * size)
  const pad = size * 0.04
  const hw = size / 2 - pad
  const hh = size / 2 - pad
  const cornerR = size * 0.24
  const center = size / 2

  // 4 equalizer bars normalized to [0..1]
  const bars = [
    { x: 0.29, y0: 0.39, y1: 0.61 },
    { x: 0.43, y0: 0.24, y1: 0.76 },
    { x: 0.57, y0: 0.31, y1: 0.69 },
    { x: 0.71, y0: 0.41, y1: 0.59 }
  ]
  const barHW = size * 0.043
  const barR = barHW

  for (let y = 0; y < size; y++) {
    const rowStart = y * (size * 4 + 1)
    raw[rowStart] = 0
    for (let x = 0; x < size; x++) {
      const px = x + 0.5
      const py = y + 0.5
      const dOuter = signedDistRoundedRect(px, py, center, center, hw, hh, cornerR)
      const alphaOuter = clamp01(0.5 - dOuter)
      if (alphaOuter <= 0) continue

      const gradT = clamp01((x / size) * 0.55 + (y / size) * 0.45)
      // Vibrant emerald-to-Spotify-green gradient on a subtle dark sheen
      let r = lerp(46, 17, gradT)
      let g = lerp(234, 168, gradT)
      let b = lerp(116, 74, gradT)

      // Subtle inner top highlight glow
      const glow = Math.pow(clamp01(1 - Math.hypot(x / size - 0.3, y / size - 0.22) * 1.15), 2)
      r = lerp(r, 110, glow * 0.28)
      g = lerp(g, 255, glow * 0.25)
      b = lerp(b, 165, glow * 0.22)

      // Subtle dark rim around inner edge
      const innerRim = clamp01((dOuter + size * 0.025) / (size * 0.025))
      r = lerp(r, 8, innerRim * 0.25)
      g = lerp(g, 20, innerRim * 0.25)
      b = lerp(b, 12, innerRim * 0.25)

      // Equalizer bars
      let barAlpha = 0
      for (const bar of bars) {
        const bx = bar.x * size
        const by0 = bar.y0 * size
        const by1 = bar.y1 * size
        const dBar = signedDistRoundedRect(px, py, bx, (by0 + by1) / 2, barHW, (by1 - by0) / 2, barR)
        const a = clamp01(0.5 - dBar)
        if (a > barAlpha) barAlpha = a
      }

      if (barAlpha > 0) {
        r = lerp(r, 11, barAlpha)
        g = lerp(g, 16, barAlpha)
        b = lerp(b, 13, barAlpha)
      }

      const o = rowStart + 1 + x * 4
      raw[o] = Math.round(clamp01(r / 255) * 255)
      raw[o + 1] = Math.round(clamp01(g / 255) * 255)
      raw[o + 2] = Math.round(clamp01(b / 255) * 255)
      raw[o + 3] = Math.round(alphaOuter * 255)
    }
  }

  const ihdr = Buffer.alloc(13)
  ihdr.writeUInt32BE(size, 0)
  ihdr.writeUInt32BE(size, 4)
  ihdr[8] = 8
  ihdr[9] = 6

  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', zlib.deflateSync(raw, { level: 9 })),
    pngChunk('IEND', Buffer.alloc(0))
  ])
}

function buildIco(entries) {
  const header = Buffer.alloc(6)
  header.writeUInt16LE(0, 0) // reserved
  header.writeUInt16LE(1, 2) // ICO type
  header.writeUInt16LE(entries.length, 4)

  const dir = Buffer.alloc(entries.length * 16)
  let offset = 6 + dir.length
  const chunks = [header, dir]

  entries.forEach((e, i) => {
    const pos = i * 16
    dir[pos] = e.size >= 256 ? 0 : e.size
    dir[pos + 1] = e.size >= 256 ? 0 : e.size
    dir[pos + 2] = 0
    dir[pos + 3] = 0
    dir.writeUInt16LE(1, pos + 4) // color planes
    dir.writeUInt16LE(32, pos + 6) // bpp
    dir.writeUInt32LE(e.png.length, pos + 8)
    dir.writeUInt32LE(offset, pos + 12)
    offset += e.png.length
    chunks.push(e.png)
  })

  return Buffer.concat(chunks)
}

const sizes = [16, 32, 48, 64, 128, 256]
const entries = sizes.map((size) => ({ size, png: renderPng(size) }))
const png256 = entries[entries.length - 1].png
const ico = buildIco(entries)

fs.writeFileSync(path.join(OUT_DIR, 'icon.png'), png256)
fs.writeFileSync(path.join(OUT_DIR, 'icon.ico'), ico)
console.log(`Generated build/icon.png (${png256.length} B) and build/icon.ico (${ico.length} B)`)
