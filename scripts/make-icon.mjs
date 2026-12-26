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

// The mark in a 64x64 box: one short bar and one sound-wave line (same path as components/Logo.tsx).
const STROKE = 7
const arc = (cx, cy, r, from, to) =>
  Array.from({ length: 33 }, (_, i) => {
    const a = from + ((to - from) * i) / 32
    return [cx + r * Math.cos(a), cy + r * Math.sin(a)]
  })
const LINES = [
  [[14, 27], [14, 37]],
  [[26, 14], ...arc(32, 37, 6, Math.PI, 0), ...arc(44, 27, 6, Math.PI, 2 * Math.PI), [50, 50]]
]

function distToLine(px, py, pts) {
  let best = Infinity
  for (let i = 1; i < pts.length; i++) {
    const [ax, ay] = pts[i - 1]
    const dx = pts[i][0] - ax
    const dy = pts[i][1] - ay
    const t = clamp01(((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy || 1))
    best = Math.min(best, Math.hypot(px - ax - t * dx, py - ay - t * dy))
  }
  return best
}

function distToRoundedSquare(px, py, r) {
  const dx = Math.abs(px - 32) - (32 - r)
  const dy = Math.abs(py - 32) - (32 - r)
  return Math.hypot(Math.max(dx, 0), Math.max(dy, 0)) + Math.min(Math.max(dx, dy), 0) - r
}

function clamp01(v) {
  return Math.min(1, Math.max(0, v))
}

function renderPng(size) {
  const raw = Buffer.alloc((size * 4 + 1) * size)
  const k = size / 64
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const px = (x + 0.5) / k
      const py = (y + 0.5) / k
      const alpha = clamp01(0.5 - distToRoundedSquare(px, py, 17) * k)
      const mark = clamp01(0.5 - (Math.min(...LINES.map((l) => distToLine(px, py, l))) - STROKE / 2) * k)
      const o = y * (size * 4 + 1) + 1 + x * 4
      ;[168, 85, 247].forEach((c, i) => (raw[o + i] = Math.round(c + (255 - c) * mark)))
      raw[o + 3] = Math.round(alpha * 255)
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
