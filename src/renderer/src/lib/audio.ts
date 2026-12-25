import Hls from 'hls.js'
import { EQ_BANDS, type AudioFxSnapshot } from '@renderer/store/audioFx'

/** Single shared audio element for the whole app. */
export const audio = new Audio()
audio.preload = 'auto'
audio.crossOrigin = 'anonymous'

let hls: Hls | null = null

// ─── Lazy Web Audio DSP Graph (10-band EQ + Bass Boost + Convolver Reverb + Fade + Limiter) ─
interface AudioGraph {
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
    let prev: AudioNode = source
    for (const node of eqNodes) {
      prev.connect(node)
      prev = node
    }
    prev.connect(bassNode)
    bassNode.connect(dryGain)
    bassNode.connect(convolver)
    convolver.connect(wetGain)
    dryGain.connect(fadeGain)
    wetGain.connect(fadeGain)
    fadeGain.connect(limiter)
    limiter.connect(ctx.destination)

    graph = { ctx, source, eqNodes, bassNode, dryGain, wetGain, convolver, fadeGain, limiter }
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
  const g = graph ?? (isFxNonDefault(fx) ? ensureAudioGraph() : null)
  if (!g) return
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
