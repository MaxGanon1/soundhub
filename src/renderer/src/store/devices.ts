import { useEffect, useState } from 'react'
import { create } from 'zustand'
import { audio } from '@renderer/lib/audio'
import type { DeviceCommand, PlaybackDevice, SharedTrackPayload } from '@shared/types'
import { resumeQueueAt, usePlayer } from './player'
import { sharedPayloadToTrack, toSharedTrack, useSocial } from './social'

const HEARTBEAT_MS = 60_000
/** A device that stopped reporting (closed, no network) is not shown as playing. */
const STALE_MS = 150_000
const PAUSED_VISIBLE_MS = 10 * 60_000

interface DevicesState {
  devices: PlaybackDevice[]
  dismissed: string | null
  /** Device that did not react to the last remote command. */
  noReply: string | null
}

export const useDevices = create<DevicesState>()(() => ({ devices: [], dismissed: null, noReply: null }))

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

/** The device to show and control while nothing plays here. Re-renders every second for the progress line. */
export function useRemoteDevice(): PlaybackDevice | null {
  const devices = useDevices((s) => s.devices)
  const dismissed = useDevices((s) => s.dismissed)
  const busyHere = usePlayer((s) => s.playing || s.buffering)
  const d = busyHere ? null : pickActiveDevice(devices, dismissed)
  const [, tick] = useState(0)
  const active = Boolean(d)
  useEffect(() => {
    if (!active) return
    const t = setInterval(() => tick((n) => n + 1), 1000)
    return () => clearInterval(t)
  }, [active])
  return d
}

let replyTimer: ReturnType<typeof setTimeout> | null = null
/** Remote control: shows the expected result at once, then waits for the device's own report. */
export function sendCommand(d: PlaybackDevice, command: DeviceCommand): void {
  const positionSec = devicePosition(d)
  const expected: PlaybackDevice = { ...d, positionSec, updatedAt: new Date().toISOString(), command }
  if (command === 'play' || command === 'pause') expected.isPlaying = command === 'play'
  else if (command === 'next' && d.tracks.length > 1) Object.assign(expected, { tracks: d.tracks.slice(1), positionSec: 0, isPlaying: true })
  useDevices.setState((s) => ({ noReply: null, devices: s.devices.map((x) => (x.deviceId === d.deviceId ? expected : x)) }))
  if (replyTimer) clearTimeout(replyTimer)
  replyTimer = setTimeout(() => {
    // the device's report has no command; still seeing ours means nobody answered
    if (!useDevices.getState().devices.find((x) => x.deviceId === d.deviceId)?.command) return
    useDevices.setState({ noReply: d.deviceId })
    void refresh()
  }, 7000)
  void window.soundhub.social.commandDevice(d.deviceId, command, positionSec).catch(() => undefined)
}

function runCommand(command: DeviceCommand): void {
  const p = usePlayer.getState()
  if (command === 'next') p.next()
  else if (command === 'prev') {
    p.prev()
    setTimeout(publish, 500) // restarting the same track changes nothing else that would report it
  } else if (p.playing === (command === 'play')) publish() // already in that state: just answer
  else if (command === 'play') p.play()
  else p.pause()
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
      if (ev.self && ev.device.command) {
        runCommand(ev.device.command)
      } else if (!ev.self) {
        if (ev.device.command) return // echo of a request, the device itself has not reported yet
        useDevices.setState((s) => ({
          noReply: s.noReply === ev.device.deviceId ? null : s.noReply,
          // stamped with this device's clock: it can differ from the server's by seconds
          devices: [{ ...ev.device, updatedAt: new Date().toISOString() }, ...s.devices.filter((d) => d.deviceId !== ev.device.deviceId)]
        }))
      } else if (ev.device.pausedBy && !ev.device.isPlaying && usePlayer.getState().playing) {
        usePlayer.getState().pause()
      }
    }
  })
  let timer: ReturnType<typeof setTimeout> | null = null
  usePlayer.subscribe((s, p) => {
    const active = s.playing || s.buffering
    // buffering counts too: other devices get the real start position
    if (s.queue[s.index]?.id === p.queue[p.index]?.id && active === (p.playing || p.buffering) && s.buffering === p.buffering) return
    if (timer) clearTimeout(timer)
    timer = setTimeout(publish, 500)
  })
  setInterval(() => {
    if (usePlayer.getState().playing) publish()
  }, HEARTBEAT_MS)
  window.addEventListener('focus', () => void refresh())
}
