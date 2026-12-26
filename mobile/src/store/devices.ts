import { create } from 'zustand'
import { AppState } from 'react-native'
import { setAudioPlaying } from '../lib/audio'
import { mobileSocial } from '../lib/social'
import type { PlaybackDevice, Track } from '../types'
import { usePlayer } from './player'

const HEARTBEAT_MS = 60_000
/** A device that stopped reporting (closed, no network) is not shown as playing. */
const STALE_MS = 150_000
const PAUSED_VISIBLE_MS = 10 * 60_000

interface DevicesState {
  devices: PlaybackDevice[]
  dismissed: string | null
}

export const useDevices = create<DevicesState>()(() => ({ devices: [], dismissed: null }))

export function pickActiveDevice(devices: PlaybackDevice[], dismissed: string | null, now = Date.now()): PlaybackDevice | null {
  return (
    devices
      .filter((d) => {
        const age = now - new Date(d.updatedAt).getTime()
        return (
          d.tracks.length > 0 &&
          `${d.deviceId}:${d.tracks[0].id}` !== dismissed &&
          age < (d.isPlaying ? STALE_MS : PAUSED_VISIBLE_MS)
        )
      })
      .sort((a, b) => Number(b.isPlaying) - Number(a.isPlaying) || b.updatedAt.localeCompare(a.updatedAt))[0] ?? null
  )
}

export function devicePosition(d: PlaybackDevice, now = Date.now()): number {
  const passed = d.isPlaying ? Math.max(0, (now - new Date(d.updatedAt).getTime()) / 1000) : 0
  const max = d.tracks[0]?.duration || Infinity
  return Math.min(d.positionSec + passed, Math.max(0, max - 2))
}

async function refresh(): Promise<void> {
  try {
    useDevices.setState({ devices: await mobileSocial.listDevices() })
  } catch {
    /* offline */
  }
}

function publish(): void {
  const s = usePlayer.getState()
  if (!s.queue[s.index]) return
  void mobileSocial
    .publishPlayback({
      isPlaying: s.playing || s.buffering,
      positionSec: s.position,
      tracks: s.queue.slice(s.index, s.index + 20).map((t) => ({
        id: t.id,
        source: t.source,
        title: t.title,
        artist: t.artist,
        cover: t.cover,
        sourceUrl: t.sourceUrl,
        duration: t.duration || 0
      }))
    })
    .catch(() => undefined)
}

export async function continueHere(d: PlaybackDevice): Promise<void> {
  const position = devicePosition(d)
  void mobileSocial.pauseDevice(d.deviceId).catch(() => undefined)
  const tracks: Track[] = d.tracks.map((t) => ({ ...t, addedAt: Date.now() }))
  await usePlayer.getState().playQueue(tracks, 0)
  if (position > 3) await usePlayer.getState().seek(position)
}

let started = false
export function initDevices(): void {
  if (started) return
  started = true
  mobileSocial.onEvent((ev) => {
    if (ev.type === 'status-changed') {
      if (ev.status.signedIn) void refresh()
      else useDevices.setState({ devices: [] })
    } else if (ev.type === 'device') {
      if (!ev.self) {
        useDevices.setState((s) => ({
          devices: [ev.device, ...s.devices.filter((d) => d.deviceId !== ev.device.deviceId)]
        }))
      } else if (ev.device.pausedBy && !ev.device.isPlaying && usePlayer.getState().playing) {
        void setAudioPlaying(false)
        usePlayer.setState({ playing: false })
      }
    }
  })
  let timer: ReturnType<typeof setTimeout> | null = null
  usePlayer.subscribe((s, p) => {
    const active = s.playing || s.buffering
    if (s.queue[s.index]?.id === p.queue[p.index]?.id && active === (p.playing || p.buffering)) return
    if (timer) clearTimeout(timer)
    timer = setTimeout(publish, 1200)
  })
  setInterval(() => {
    if (usePlayer.getState().playing) publish()
  }, HEARTBEAT_MS)
  AppState.addEventListener('change', (st) => {
    if (st === 'active') void refresh()
  })
}
