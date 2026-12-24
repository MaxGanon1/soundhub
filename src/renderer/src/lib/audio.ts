import Hls from 'hls.js'

/** Single shared audio element for the whole app. */
export const audio = new Audio()
audio.preload = 'auto'

let hls: Hls | null = null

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
      if (hls === instance && autoplay) {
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
  if (autoplay) {
    audio.play().catch((err: Error) => {
      if (err.name !== 'AbortError') console.warn('play() failed', err)
    })
  }
}
