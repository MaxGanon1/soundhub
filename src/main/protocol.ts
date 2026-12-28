import { protocol } from 'electron'
import crypto from 'crypto'
import fs from 'fs'
import net from 'net'
import path from 'path'
import { Readable } from 'stream'

/** Custom scheme used to serve local audio files, proxied streams, HLS manifests/segments, and covers to the renderer. */
export const MEDIA_SCHEME = 'soundhub-media'

const DEFAULT_STREAM_TTL = 2 * 60 * 60 * 1000
const SKIP_REQ_HEADERS = new Set(['host', 'connection', 'content-length', 'accept-encoding'])
const PROXY_UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36'

const MIME: Record<string, string> = {
  '.mp3': 'audio/mpeg',
  '.flac': 'audio/flac',
  '.wav': 'audio/wav',
  '.ogg': 'audio/ogg',
  '.oga': 'audio/ogg',
  '.opus': 'audio/ogg',
  '.m4a': 'audio/mp4',
  '.aac': 'audio/aac',
  '.webm': 'audio/webm',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.bmp': 'image/bmp'
}

export interface StreamEntry {
  url: string
  headers?: Record<string, string>
  contentType?: string
  expiresAt: number
}

const streamRegistry = new Map<string, StreamEntry>()
const allowedHlsHosts = new Set<string>()

/** Must be called before app 'ready'. */
export function registerMediaScheme(): void {
  protocol.registerSchemesAsPrivileged([
    {
      scheme: MEDIA_SCHEME,
      privileges: {
        standard: true,
        secure: true,
        supportFetchAPI: true,
        stream: true,
        corsEnabled: true,
        bypassCSP: true
      }
    }
  ])
}

export function toMediaUrl(filePath: string): string {
  return `${MEDIA_SCHEME}://local/?p=${encodeURIComponent(filePath)}`
}

export function toImageProxyUrl(httpsUrl: string): string {
  return `${MEDIA_SCHEME}://image/?u=${encodeURIComponent(httpsUrl)}`
}

export function toHlsProxyUrl(targetUrl: string): string {
  try {
    const parsed = new URL(targetUrl)
    if (parsed.protocol === 'https:') {
      allowedHlsHosts.add(parsed.hostname.toLowerCase())
    }
  } catch {
    /* ignore */
  }
  return `${MEDIA_SCHEME}://hls/?u=${encodeURIComponent(targetUrl)}`
}

export function registerProxyStream(entry: Omit<StreamEntry, 'expiresAt'>, ttlMs = DEFAULT_STREAM_TTL): string {
  const now = Date.now()
  for (const [k, v] of streamRegistry) {
    if (v.expiresAt <= now) streamRegistry.delete(k)
  }
  const token = crypto.randomBytes(16).toString('hex')
  streamRegistry.set(token, { ...entry, expiresAt: now + ttlMs })
  return `${MEDIA_SCHEME}://stream/?t=${token}`
}

function toWeb(stream: fs.ReadStream): ReadableStream {
  return Readable.toWeb(stream) as unknown as ReadableStream
}

async function handleLocal(u: URL, request: Request, isAllowed: (filePath: string) => boolean): Promise<Response> {
  const raw = u.searchParams.get('p')
  if (!raw) return new Response('Bad request', { status: 400 })
  const filePath = path.normalize(raw)
  if (!isAllowed(filePath)) return new Response('Forbidden', { status: 403 })

  let stat: fs.Stats
  try {
    stat = await fs.promises.stat(filePath)
  } catch {
    return new Response('Not found', { status: 404 })
  }

  const size = stat.size
  const headers: Record<string, string> = {
    'Content-Type': MIME[path.extname(filePath).toLowerCase()] ?? 'application/octet-stream',
    'Accept-Ranges': 'bytes',
    'Access-Control-Allow-Origin': '*'
  }

  const range = request.headers.get('range')
  if (range && size > 0) {
    const m = /bytes=(\d*)-(\d*)/.exec(range)
    let start = 0
    let end = size - 1
    if (m) {
      if (m[1] === '' && m[2] !== '') {
        start = Math.max(0, size - parseInt(m[2], 10))
      } else {
        start = parseInt(m[1] || '0', 10)
        if (m[2]) end = Math.min(parseInt(m[2], 10), size - 1)
      }
    }
    if (start >= size || start > end) {
      return new Response(null, { status: 416, headers: { 'Content-Range': `bytes */${size}` } })
    }
    return new Response(toWeb(fs.createReadStream(filePath, { start, end })), {
      status: 206,
      headers: {
        ...headers,
        'Content-Range': `bytes ${start}-${end}/${size}`,
        'Content-Length': String(end - start + 1)
      }
    })
  }

  return new Response(toWeb(fs.createReadStream(filePath)), {
    status: 200,
    headers: { ...headers, 'Content-Length': String(size) }
  })
}

async function handleStream(u: URL, request: Request): Promise<Response> {
  const token = u.searchParams.get('t')
  if (!token) return new Response('Bad request', { status: 400 })
  const entry = streamRegistry.get(token)
  if (!entry || entry.expiresAt <= Date.now()) {
    if (entry) streamRegistry.delete(token)
    return new Response('Stream expired', { status: 404 })
  }

  const outHeaders = new Headers()
  if (entry.headers) {
    for (const [k, v] of Object.entries(entry.headers)) {
      if (!SKIP_REQ_HEADERS.has(k.toLowerCase()) && typeof v === 'string') {
        outHeaders.set(k, v)
      }
    }
  }
  const range = request.headers.get('range')
  if (range) outHeaders.set('range', range)

  try {
    const upstream = await fetch(entry.url, {
      headers: outHeaders,
      redirect: 'follow',
      signal: request.signal
    })
    const resHeaders = new Headers()
    resHeaders.set('Content-Type', upstream.headers.get('content-type') || entry.contentType || 'audio/mpeg')
    resHeaders.set('Accept-Ranges', upstream.headers.get('accept-ranges') || 'bytes')
    resHeaders.set('Access-Control-Allow-Origin', '*')
    const cl = upstream.headers.get('content-length')
    if (cl) resHeaders.set('Content-Length', cl)
    const cr = upstream.headers.get('content-range')
    if (cr) resHeaders.set('Content-Range', cr)

    return new Response(upstream.body, {
      status: upstream.status,
      headers: resHeaders
    })
  } catch (err) {
    if ((err as Error).name === 'AbortError') return new Response(null, { status: 499 })
    return new Response(`Upstream error: ${(err as Error).message}`, { status: 502 })
  }
}

async function handleHls(u: URL, request: Request): Promise<Response> {
  const target = u.searchParams.get('u')
  if (!target) return new Response('Bad request', { status: 400 })
  let parsed: URL
  try {
    parsed = new URL(target)
  } catch {
    return new Response('Bad URL', { status: 400 })
  }
  if (parsed.protocol !== 'https:') return new Response('Only HTTPS HLS allowed', { status: 400 })
  if (!allowedHlsHosts.has(parsed.hostname.toLowerCase())) {
    return new Response('HLS host not allowed', { status: 403 })
  }

  const outHeaders = new Headers({ 'User-Agent': PROXY_UA })
  const range = request.headers.get('range')
  if (range) outHeaders.set('range', range)

  try {
    const upstream = await fetch(parsed.href, {
      headers: outHeaders,
      redirect: 'follow',
      signal: request.signal
    })
    if (!upstream.ok) {
      return new Response(`HLS upstream HTTP ${upstream.status}`, { status: upstream.status })
    }

    const ct = (upstream.headers.get('content-type') || '').toLowerCase()
    const isPlaylist =
      ct.includes('mpegurl') ||
      parsed.pathname.toLowerCase().endsWith('.m3u8') ||
      parsed.pathname.toLowerCase().includes('/playlist.m3u8')

    if (isPlaylist) {
      const text = await upstream.text()
      const base = upstream.url || parsed.href
      const resolveAbs = (raw: string): string => {
        try {
          return new URL(raw, base).href
        } catch {
          return raw
        }
      }
      const rewritten = text
        .split(/\r?\n/)
        .map((line) => {
          const trimmed = line.trim()
          if (!trimmed) return line
          if (trimmed.startsWith('#')) {
            return line.replace(/URI="([^"]+)"/g, (_m, uri: string) => `URI="${toHlsProxyUrl(resolveAbs(uri))}"`)
          }
          return toHlsProxyUrl(resolveAbs(trimmed))
        })
        .join('\n')

      return new Response(rewritten, {
        status: 200,
        headers: {
          'Content-Type': 'application/vnd.apple.mpegurl',
          'Cache-Control': 'no-store',
          'Access-Control-Allow-Origin': '*'
        }
      })
    }

    const resHeaders = new Headers()
    resHeaders.set('Content-Type', upstream.headers.get('content-type') || 'audio/mp4')
    resHeaders.set('Access-Control-Allow-Origin', '*')
    resHeaders.set('Accept-Ranges', upstream.headers.get('accept-ranges') || 'bytes')
    const cl = upstream.headers.get('content-length')
    if (cl) resHeaders.set('Content-Length', cl)
    const cr = upstream.headers.get('content-range')
    if (cr) resHeaders.set('Content-Range', cr)

    return new Response(upstream.body, {
      status: upstream.status,
      headers: resHeaders
    })
  } catch (err) {
    if ((err as Error).name === 'AbortError') return new Response(null, { status: 499 })
    return new Response(`HLS error: ${(err as Error).message}`, { status: 502 })
  }
}

/** This computer and the home network are not places to fetch a cover from. */
function isPrivateHost(hostname: string): boolean {
  const h = hostname.toLowerCase().replace(/^\[|\]$/g, '').replace(/\.$/, '')
  if (!h || h === 'localhost' || h.endsWith('.localhost') || h.endsWith('.local') || h.endsWith('.internal')) return true
  if (net.isIPv4(h)) {
    const [a, b] = h.split('.').map(Number)
    return a === 0 || a === 10 || a === 127 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 100 && b >= 64 && b <= 127)
  }
  if (net.isIPv6(h)) return h === '::' || h === '::1' || /^(f[cd]|fe[89ab]|::ffff:)/.test(h)
  return false
}

async function handleImage(u: URL, request: Request): Promise<Response> {
  const target = u.searchParams.get('u')
  if (!target) return new Response('Bad request', { status: 400 })
  let parsed: URL
  try {
    parsed = new URL(target)
  } catch {
    return new Response('Bad URL', { status: 400 })
  }

  try {
    let upstream: Response | undefined
    for (let hop = 0; hop < 5; hop++) {
      if (parsed.protocol !== 'https:' || isPrivateHost(parsed.hostname)) {
        return new Response('Only public HTTPS images allowed', { status: 400 })
      }
      upstream = await fetch(parsed.href, {
        headers: { 'User-Agent': PROXY_UA },
        redirect: 'manual',
        signal: request.signal
      })
      const next = upstream.status >= 300 && upstream.status < 400 ? upstream.headers.get('location') : null
      if (!next) break
      void upstream.body?.cancel().catch(() => undefined)
      parsed = new URL(next, parsed)
      upstream = undefined
    }
    if (!upstream) return new Response('Image unavailable', { status: 502 })
    const ct = upstream.headers.get('content-type') || ''
    if (!upstream.ok || !ct.toLowerCase().startsWith('image/')) {
      return new Response('Image unavailable', { status: upstream.ok ? 415 : upstream.status })
    }
    return new Response(upstream.body, {
      status: 200,
      headers: {
        'Content-Type': ct,
        'Cache-Control': 'public, max-age=86400',
        'Access-Control-Allow-Origin': '*'
      }
    })
  } catch (err) {
    if ((err as Error).name === 'AbortError') return new Response(null, { status: 499 })
    return new Response('Image fetch failed', { status: 502 })
  }
}

/** Serves local files, proxied remote audio streams, HLS manifests/segments, and CORS-safe remote covers. */
export function handleMediaProtocol(isAllowed: (filePath: string) => boolean): void {
  protocol.handle(MEDIA_SCHEME, async (request) => {
    let u: URL
    try {
      u = new URL(request.url)
    } catch {
      return new Response('Bad request', { status: 400 })
    }
    if (u.hostname === 'local') return handleLocal(u, request, isAllowed)
    if (u.hostname === 'stream') return handleStream(u, request)
    if (u.hostname === 'hls') return handleHls(u, request)
    if (u.hostname === 'image') return handleImage(u, request)
    return new Response('Not found', { status: 404 })
  })
}
