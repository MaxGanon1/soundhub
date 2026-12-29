import crypto from 'crypto'
import net from 'net'
import path from 'path'
import type { DiscordActivityPayload, DiscordRpcStatus } from '../shared/types'

const OP_HANDSHAKE = 0
const OP_FRAME = 1
const OP_CLOSE = 2
const OP_PING = 3
const OP_PONG = 4

function encodePacket(op: number, data: unknown): Buffer {
  const payload = Buffer.from(JSON.stringify(data), 'utf8')
  const header = Buffer.alloc(8)
  header.writeUInt32LE(op, 0)
  header.writeUInt32LE(payload.length, 4)
  return Buffer.concat([header, payload])
}

function getIpcPath(index: number): string {
  if (process.platform === 'win32') return `\\\\?\\pipe\\discord-ipc-${index}`
  const dir = process.env.XDG_RUNTIME_DIR || process.env.TMPDIR || process.env.TMP || process.env.TEMP || '/tmp'
  return path.join(dir, `discord-ipc-${index}`)
}

function unwrapHttpsCover(raw?: string): string | undefined {
  if (!raw) return undefined
  if (raw.startsWith('https://')) return raw
  if (raw.startsWith('soundhub-media://image/')) {
    try {
      const u = new URL(raw).searchParams.get('u')
      if (u && u.startsWith('https://')) return u
    } catch {
      return undefined
    }
  }
  return undefined
}

export class DiscordRpcService {
  private enabled = false
  private clientId = ''
  private socket: net.Socket | null = null
  private ready = false
  private connecting = false
  private recvBuf = Buffer.alloc(0)
  private pendingActivity: DiscordActivityPayload | null = null
  private reconnectTimer: ReturnType<typeof setInterval> | null = null
  private disposed = false

  configure(enabled: boolean, clientId: string): void {
    const cleanId = (clientId || '').trim()
    const changed = this.enabled !== enabled || this.clientId !== cleanId
    this.enabled = enabled
    this.clientId = cleanId

    if (!enabled || !/^\d{17,20}$/.test(cleanId)) {
      this.disconnect()
      this.stopReconnectLoop()
      return
    }

    if (changed) {
      this.disconnect()
    }
    this.startReconnectLoop()
    void this.ensureConnected()
  }

  getStatus(): DiscordRpcStatus {
    return {
      connected: this.ready && Boolean(this.socket && !this.socket.destroyed),
      enabled: this.enabled,
      clientId: this.clientId
    }
  }

  setActivity(payload: DiscordActivityPayload | null): void {
    this.pendingActivity = payload
    if (!this.enabled || !/^\d{17,20}$/.test(this.clientId)) return
    if (!this.ready || !this.socket || this.socket.destroyed) {
      void this.ensureConnected()
      return
    }
    this.sendActivityNow(payload)
  }

  dispose(): void {
    this.disposed = true
    this.stopReconnectLoop()
    this.disconnect()
  }

  private startReconnectLoop(): void {
    if (this.reconnectTimer || this.disposed) return
    this.reconnectTimer = setInterval(() => {
      if (this.disposed || !this.enabled || !/^\d{17,20}$/.test(this.clientId)) return
      if (!this.ready && !this.connecting) void this.ensureConnected()
    }, 15_000)
  }

  private stopReconnectLoop(): void {
    if (this.reconnectTimer) {
      clearInterval(this.reconnectTimer)
      this.reconnectTimer = null
    }
  }

  private disconnect(): void {
    this.ready = false
    this.connecting = false
    this.recvBuf = Buffer.alloc(0)
    if (this.socket) {
      try {
        this.socket.removeAllListeners()
        this.socket.destroy()
      } catch {
        /* ignore */
      }
      this.socket = null
    }
  }

  private async ensureConnected(): Promise<void> {
    if (this.disposed || this.connecting || this.ready || !this.enabled || !/^\d{17,20}$/.test(this.clientId)) return
    this.connecting = true
    try {
      for (let i = 0; i < 10; i++) {
        if (this.disposed || !this.enabled) break
        const sock = await this.tryPipe(getIpcPath(i))
        if (sock) {
          this.attachSocket(sock)
          this.connecting = false
          return
        }
      }
    } catch {
      /* silent */
    }
    this.connecting = false
  }

  private tryPipe(pipePath: string): Promise<net.Socket | null> {
    return new Promise((resolve) => {
      let settled = false
      const done = (s: net.Socket | null): void => {
        if (settled) return
        settled = true
        resolve(s)
      }
      const sock = net.createConnection(pipePath)
      const timer = setTimeout(() => {
        sock.destroy()
        done(null)
      }, 900)
      sock.once('connect', () => {
        clearTimeout(timer)
        done(sock)
      })
      sock.once('error', () => {
        clearTimeout(timer)
        sock.destroy()
        done(null)
      })
    })
  }

  private attachSocket(sock: net.Socket): void {
    this.socket = sock
    this.recvBuf = Buffer.alloc(0)

    sock.on('data', (chunk: Buffer) => this.handleData(chunk))
    sock.on('error', () => this.disconnect())
    sock.on('close', () => this.disconnect())

    try {
      sock.write(encodePacket(OP_HANDSHAKE, { v: 1, client_id: this.clientId }))
    } catch {
      this.disconnect()
    }
  }

  private handleData(chunk: Buffer): void {
    this.recvBuf = Buffer.concat([this.recvBuf, chunk])
    while (this.recvBuf.length >= 8) {
      const op = this.recvBuf.readUInt32LE(0)
      const len = this.recvBuf.readUInt32LE(4)
      if (this.recvBuf.length < 8 + len) break
      const body = this.recvBuf.subarray(8, 8 + len).toString('utf8')
      this.recvBuf = this.recvBuf.subarray(8 + len)

      if (op === OP_PING) {
        try {
          this.socket?.write(encodePacket(OP_PONG, JSON.parse(body || '{}')))
        } catch {
          /* ignore */
        }
        continue
      }
      if (op === OP_CLOSE) {
        this.disconnect()
        return
      }
      if (op === OP_FRAME) {
        try {
          const msg = JSON.parse(body) as { cmd?: string; evt?: string }
          if (msg.cmd === 'DISPATCH' && msg.evt === 'READY') {
            this.ready = true
            if (this.pendingActivity) this.sendActivityNow(this.pendingActivity)
          }
        } catch {
          /* ignore malformed frame */
        }
      }
    }
  }

  private sendActivityNow(payload: DiscordActivityPayload | null): void {
    if (!this.socket || this.socket.destroyed || !this.ready) return
    let activity: Record<string, unknown> | null = null
    if (payload && payload.title) {
      const cover = unwrapHttpsCover(payload.coverUrl)
      const act: Record<string, unknown> = {
        type: 2, // Listening
        status_display_type: 1, // show the artist under the name instead of "SoundHub"
        details: payload.title.slice(0, 128),
        state: (payload.artist || 'SoundHub').slice(0, 128),
        assets: {
          ...(cover ? { large_image: cover } : {}),
          large_text: (payload.album || 'SoundHub').slice(0, 128)
        }
      }
      if (payload.playing && payload.durationSec && payload.durationSec > 0) {
        const now = Date.now()
        const elapsedMs = Math.max(0, Math.round((payload.elapsedSec ?? 0) * 1000))
        const start = now - elapsedMs
        const end = start + Math.round(payload.durationSec * 1000)
        act.timestamps = { start, end }
      }
      activity = act
    }

    try {
      this.socket.write(
        encodePacket(OP_FRAME, {
          cmd: 'SET_ACTIVITY',
          args: { pid: process.pid, activity },
          nonce: crypto.randomUUID()
        })
      )
    } catch {
      this.disconnect()
    }
  }
}
