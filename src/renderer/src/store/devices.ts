import { create } from 'zustand'
import { audio } from '@renderer/lib/audio'
import type { PlaybackDevice, SharedTrackPayload } from '@shared/types'
import { resumeQueueAt, usePlayer } from './player'
import { sharedPayloadToTrack, toSharedTrack, useSocial } from './social'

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
  if (!useSocial.getState().status?.signedIn) return
  try {
    useDevices.setState({ devices: await window.soundhub.social.listDevices() })
  } catch {
    /* offline */
  }
}

function publish(): void {
  const s = usePlayer.getState()
  if (!useSocial.getState().status?.signedIn || !s.queue[s.index]) return
  // Files from this PC cannot be played elsewhere, so they are published as "nothing playing".
  const current = toSharedTrack(s.queue[s.index])
  const tracks = current
    ? s.queue
        .slice(s.index, s.index + 20)
        .map(toSharedTrack)
        .filter((t): t is SharedTrackPayload => Boolean(t))
    : []
  void window.soundhub.social
    .publishPlayback({
      isPlaying: Boolean(current) && (s.playing || s.buffering),
      positionSec: audio.currentTime || 0,
      tracks
    })
    .catch(() => undefined)
}

export function continueHere(d: PlaybackDevice): void {
  void window.soundhub.social.pauseDevice(d.deviceId).catch(() => undefined)
  resumeQueueAt(d.tracks.map(sharedPayloadToTrack), devicePosition(d))
}

let started = false
export function initDevices(): void {
  if (started) return
  started = true
  window.soundhub.social.onEvent((ev) => {
    if (ev.type === 'status-changed') {
      if (ev.status.signedIn) setTimeout(() => void refresh(), 0)
      else useDevices.setState({ devices: [] })
    } else if (ev.type === 'device') {
      if (!ev.self) {
        useDevices.setState((s) => ({
          devices: [ev.device, ...s.devices.filter((d) => d.deviceId !== ev.device.deviceId)]
        }))
      } else if (ev.device.pausedBy && !ev.device.isPlaying && usePlayer.getState().playing) {
        usePlayer.getState().pause()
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
  window.addEventListener('focus', () => void refresh())
}
