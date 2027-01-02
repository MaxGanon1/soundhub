import Hls from 'hls.js'
import { safeSetItem } from './safeStorage'
import { EQ_BANDS, type AudioFxSnapshot } from '@renderer/store/audioFx'

/** Single shared audio element for the whole app. */
export const audio = new Audio()
audio.preload = 'auto'
audio.crossOrigin = 'anonymous'

let hls: Hls | null = null

// ─── Lazy Web Audio DSP Graph (10-band EQ + Bass Boost + Convolver Reverb + Fade + Limiter) ─
interface AudioGraph {
  level: GainNode
  loudMeter: AnalyserNode
  peakMeter: AnalyserNode
  ctx: AudioContext
  source: MediaElementAudioSourceNode
  eqNodes: BiquadFilterNode[]
  bassNode: BiquadFilterNode
  dryGain: GainNode
  wetGain: GainNode
  convolver: ConvolverNode
  fadeGain: GainNode
  limiter: DynamicsCompressorNode
}

let graph: AudioGraph | null = null
let baseVolumeGain = 1
let pendingFx: AudioFxSnapshot | null = null
let limiterOn = false

// ─── Same loudness for every song ─
const TARGET_LUFS = -14
const TYPICAL_LUFS = -9.5 // what most songs measure; used until the song itself is measured
const LOUD_KEY = 'soundhub-loudness'
const TICK_MS = 400
let leveling = false
let measured: Record<string, [number, number]> = {}
try {
  measured = JSON.parse(localStorage.getItem(LOUD_KEY) ?? '{}') as Record<string, [number, number]>
} catch {
  /* start over */
}
let levelKey = ''
let blocks: number[] = []
let peak = 0

function levelDb(lufs: number, pk: number): number {
  const db = Math.max(-14, Math.min(6, TARGET_LUFS - lufs))
  return db > 0 ? Math.max(0, Math.min(db, pk > 0 ? -20 * Math.log10(pk) - 0.5 : 0)) : db // louder only while it cannot clip
}

function setLevelDb(db: number, tau: number): void {
  if (!graph) return
  const g = graph.level.gain
  const now = graph.ctx.currentTime
  g.cancelScheduledValues(now)
  if (tau) g.setTargetAtTime(Math.pow(10, db / 20), now, tau)
  else g.setValueAtTime(Math.pow(10, db / 20), now)
}

/** Loudness of the whole song so far; silence and quiet breaks do not count (as in EBU R128). */
export function gatedLoudness(energies: number[]): number {
  const lufs = (e: number): number => -0.691 + 3 + 10 * Math.log10(e) // +3: the meter sees both channels as one
  const mean = (a: number[]): number => a.reduce((x, y) => x + y, 0) / a.length
  const heard = energies.filter((e) => e > 0 && lufs(e) > -60)
  if (!heard.length) return -Infinity
  const gate = lufs(mean(heard)) - 10
  return lufs(mean(heard.filter((e) => lufs(e) > gate)))
}

/** Call before a new song starts. */
export function setLevelTrack(key: string): void {
  levelKey = key
  blocks = []
  peak = 0
  const known = measured[key]
  setLevelDb(leveling ? (known ? levelDb(known[0], known[1]) : TARGET_LUFS - TYPICAL_LUFS) : 0, 0)
}

export function setLeveling(on: boolean): void {
  if (leveling === on) return
  leveling = on
  if (on) ensureAudioGraph()
  const known = measured[levelKey]
  setLevelDb(on ? (known ? levelDb(known[0], known[1]) : TARGET_LUFS - TYPICAL_LUFS) : 0, 0.3)
}

const meterBuf = new Float32Array(32768)
setInterval(() => {
  // the element's own volume is applied before the meters, so it is divided out; too quiet to measure below 5%
  if (!leveling || !graph || !levelKey || measured[levelKey] || audio.paused || audio.muted || audio.volume < 0.05) return
  if (graph.ctx.state !== 'running') return
  const vol = audio.volume
  graph.loudMeter.getFloatTimeDomainData(meterBuf)
  let sum = 0
  for (let i = 0; i < meterBuf.length; i++) sum += meterBuf[i] * meterBuf[i]
  blocks.push(sum / meterBuf.length / (vol * vol))
  graph.peakMeter.getFloatTimeDomainData(meterBuf)
  for (let i = 0; i < meterBuf.length; i++) peak = Math.max(peak, Math.abs(meterBuf[i]) / vol)
  if (blocks.length < 6) return
  const lufs = gatedLoudness(blocks)
  if (!Number.isFinite(lufs)) return
  const db = levelDb(lufs, peak)
  setLevelDb(blocks.length < 60 ? Math.min(db, 0) : db, 1.5) // a quiet intro is not turned up before the drop
  if (blocks.length >= 150) {
    measured[levelKey] = [Number(lufs.toFixed(1)), Number(peak.toFixed(2))]
    const keys = Object.keys(measured)
    if (keys.length > 2000) for (const k of keys.slice(0, 500)) delete measured[k]
    safeSetItem(LOUD_KEY, JSON.stringify(measured))
  }
}, TICK_MS)

let bassMeter: AnalyserNode | null = null
const bassBuf = new Uint8Array(4)
/** How loud the bass is right now, 0..1; null when the sound does not pass through the effects. */
export function bassLevel(): number | null {
  if (!graph || graph.ctx.state !== 'running') return null
  if (!bassMeter) {
    bassMeter = graph.ctx.createAnalyser()
    bassMeter.fftSize = 1024
    bassMeter.smoothingTimeConstant = 0.3
    bassMeter.minDecibels = -75
    bassMeter.maxDecibels = -10
    graph.source.connect(bassMeter)
  }
  bassMeter.getByteFrequencyData(bassBuf)
  return (bassBuf[1] + bassBuf[2] + bassBuf[3]) / 765
}

function createReverbImpulse(ctx: AudioContext, durationSec = 2.2, decay = 2.8): AudioBuffer {
  const rate = ctx.sampleRate
  const length = Math.floor(rate * durationSec)
  const impulse = ctx.createBuffer(2, length, rate)
  for (let ch = 0; ch < 2; ch++) {
    const data = impulse.getChannelData(ch)
    for (let i = 0; i < length; i++) {
      const n = Math.random() * 2 - 1
      data[i] = n * Math.pow(1 - i / length, decay)
    }
  }
  return impulse
}

function isFxNonDefault(fx: AudioFxSnapshot): boolean {
  if (!fx.enabled) return false
  if (fx.bassBoost > 0 || fx.reverb > 0) return true
  return fx.bands.some((db) => Math.abs(db) > 0.05)
}

function ensureAudioGraph(): AudioGraph | null {
  if (graph) return graph
  try {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext
    if (!AudioCtx) return null
    const ctx = new AudioCtx()
    const source = ctx.createMediaElementSource(audio)

    const eqNodes = EQ_BANDS.map((freq) => {
      const f = ctx.createBiquadFilter()
      f.type = 'peaking'
      f.frequency.value = freq
      f.Q.value = 1.4
      f.gain.value = 0
      return f
    })

    const bassNode = ctx.createBiquadFilter()
    bassNode.type = 'lowshelf'
    bassNode.frequency.value = 85
    bassNode.gain.value = 0

    const dryGain = ctx.createGain()
    dryGain.gain.value = 1

    const wetGain = ctx.createGain()
    wetGain.gain.value = 0

    const convolver = ctx.createConvolver()
    convolver.buffer = createReverbImpulse(ctx, 2.2, 2.8)

    const fadeGain = ctx.createGain()
    fadeGain.gain.value = 1

    const limiter = ctx.createDynamicsCompressor()
    limiter.threshold.value = -6
    limiter.knee.value = 18
    limiter.ratio.value = 4
    limiter.attack.value = 0.005
    limiter.release.value = 0.12

    // Chain: source -> EQ[0..9] -> bass -> (dry + convolver->wet) -> fadeGain -> limiter -> out
    // Evens out loudness between songs. The meters listen before the gain, through the ear's curve (K-weighting).
    const level = ctx.createGain()
    const shelf = ctx.createBiquadFilter()
    shelf.type = 'highshelf'
    shelf.frequency.value = 1500
    shelf.gain.value = 4
    const lowCut = ctx.createBiquadFilter()
    lowCut.type = 'highpass'
    lowCut.frequency.value = 38
    lowCut.Q.value = -6 // in dB here: higher values would boost the bass instead
    const loudMeter = ctx.createAnalyser()
    const peakMeter = ctx.createAnalyser()
    loudMeter.fftSize = peakMeter.fftSize = 32768
    source.connect(peakMeter)
    source.connect(shelf)
    shelf.connect(lowCut)
    lowCut.connect(loudMeter)
    source.connect(level)

    let prev: AudioNode = level
    for (const node of eqNodes) {
      prev.connect(node)
      prev = node
    }
    prev.connect(bassNode)
    bassNode.connect(dryGain) // applyAudioFx feeds the convolver only while reverb is turned up: it is costly
    convolver.connect(wetGain)
    dryGain.connect(fadeGain)
    wetGain.connect(fadeGain)
    fadeGain.connect(ctx.destination) // applyAudioFx puts the limiter in between while effects are on
    limiter.connect(ctx.destination)

    graph = { level, loudMeter, peakMeter, ctx, source, eqNodes, bassNode, dryGain, wetGain, convolver, fadeGain, limiter }
    return graph
  } catch (err) {
    console.warn('[audio-fx] Web Audio init failed:', err)
    return null
  }
}

export function resumeAudioContext(): void {
  if (graph && graph.ctx.state === 'suspended') {
    graph.ctx.resume().catch(() => undefined)
  }
}

export function setBaseAudioVolume(linearGain: number): void {
  baseVolumeGain = Math.max(0, Math.min(1, linearGain))
  audio.volume = baseVolumeGain
}

let reverbOn = false

export function applyAudioFx(fx: AudioFxSnapshot): void {
  pendingFx = fx
  const rate = fx.enabled ? Math.min(1.4, Math.max(0.65, fx.speed || 1)) : 1
  const keepPitch = fx.enabled ? fx.preservesPitch : true
  try {
    audio.playbackRate = rate
    const el = audio as HTMLAudioElement & {
      preservesPitch?: boolean
      mozPreservesPitch?: boolean
      webkitPreservesPitch?: boolean
    }
    if ('preservesPitch' in el) el.preservesPitch = keepPitch
    if ('webkitPreservesPitch' in el) el.webkitPreservesPitch = keepPitch
    if ('mozPreservesPitch' in el) el.mozPreservesPitch = keepPitch
  } catch {
    /* ignore */
  }

  // Only attach Web Audio graph if already created OR user enabled non-flat DSP
  const g = graph ?? (isFxNonDefault(fx) || leveling ? ensureAudioGraph() : null)
  if (!g) return
  const limited = isFxNonDefault(fx)
  if (limited !== limiterOn) {
    limiterOn = limited
    g.fadeGain.disconnect()
    g.fadeGain.connect(limited ? g.limiter : g.ctx.destination)
  }
  if (g.ctx.state === 'suspended' && !audio.paused) {
    g.ctx.resume().catch(() => undefined)
  }
  const now = g.ctx.currentTime
  const active = fx.enabled
  g.eqNodes.forEach((node, i) => {
    const target = active ? fx.bands[i] ?? 0 : 0
    node.gain.setTargetAtTime(target, now, 0.04)
  })
  g.bassNode.gain.setTargetAtTime(active ? fx.bassBoost : 0, now, 0.04)
  const wet = active ? Math.min(1, Math.max(0, fx.reverb)) : 0
  if (wet > 0 !== reverbOn) {
    reverbOn = wet > 0
    if (reverbOn) g.bassNode.connect(g.convolver)
    else g.bassNode.disconnect(g.convolver)
  }
  g.wetGain.gain.setTargetAtTime(wet * 0.72, now, 0.05)
  g.dryGain.gain.setTargetAtTime(1 - wet * 0.25, now, 0.05)
}

export function rampFadeGain(target: number, durationSec: number): void {
  const safeTarget = Math.max(0, Math.min(1, target))
  if (graph) {
    const now = graph.ctx.currentTime
    graph.fadeGain.gain.cancelScheduledValues(now)
    graph.fadeGain.gain.setValueAtTime(graph.fadeGain.gain.value, now)
    graph.fadeGain.gain.linearRampToValueAtTime(safeTarget, now + Math.max(0.05, durationSec))
    return
  }
  audio.volume = baseVolumeGain * safeTarget
}

export function setFadeGainImmediate(value: number): void {
  const safe = Math.max(0, Math.min(1, value))
  if (graph) {
    const now = graph.ctx.currentTime
    graph.fadeGain.gain.cancelScheduledValues(now)
    graph.fadeGain.gain.setValueAtTime(safe, now)
    return
  }
  audio.volume = baseVolumeGain * safe
}

export function resetFadeGain(): void {
  setFadeGainImmediate(1)
  audio.volume = baseVolumeGain
}

export function clearAudioSource(): void {
  if (hls) {
    hls.destroy()
    hls = null
  }
  audio.pause()
  audio.removeAttribute('src')
  audio.load()
}

export function hasAudioSource(): boolean {
  return Boolean(hls || audio.src)
}

export function setAudioSource(url: string, isHls = false, autoplay = false): void {
  if (hls) {
    hls.destroy()
    hls = null
  }

  const shouldUseHls = (isHls || url.startsWith('soundhub-media://hls/') || url.includes('.m3u8')) && Hls.isSupported()
  if (shouldUseHls) {
    const instance = new Hls({
      enableWorker: false,
      lowLatencyMode: false,
      maxBufferLength: 30,
      maxMaxBufferLength: 60
    })
    hls = instance
    instance.on(Hls.Events.MANIFEST_PARSED, () => {
      if (pendingFx) applyAudioFx(pendingFx)
      if (hls === instance && autoplay) {
        resumeAudioContext()
        audio.play().catch((err: Error) => {
          if (err.name !== 'AbortError') console.warn('hls play() failed', err)
        })
      }
    })
    instance.on(Hls.Events.ERROR, (_event, data) => {
      if (!data.fatal || hls !== instance) return
      console.error('[hls]', data.type, data.details)
      if (data.type === Hls.ErrorTypes.MEDIA_ERROR) {
        instance.recoverMediaError()
      } else {
        audio.dispatchEvent(new Event('error'))
      }
    })
    instance.loadSource(url)
    instance.attachMedia(audio)
    return
  }

  audio.src = url
  if (pendingFx) applyAudioFx(pendingFx)
  if (autoplay) {
    resumeAudioContext()
    audio.play().catch((err: Error) => {
      if (err.name !== 'AbortError') console.warn('play() failed', err)
    })
  }
}
