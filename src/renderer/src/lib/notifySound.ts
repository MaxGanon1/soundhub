let sharedCtx: AudioContext | null = null

function getAudioCtx(): AudioContext | null {
  try {
    const Ctor = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext
    if (!Ctor) return null
    if (!sharedCtx || sharedCtx.state === 'closed') sharedCtx = new Ctor()
    if (sharedCtx.state === 'suspended') void sharedCtx.resume()
    return sharedCtx
  } catch {
    return null
  }
}

/**
 * Crisp, short, Discord-inspired two-tone notification chime (~0.24s).
 */
export function playDefaultDiscordPing(): void {
  const ctx = getAudioCtx()
  if (!ctx) return
  const now = ctx.currentTime

  // First crisp note (D5 ~ 587 Hz)
  const osc1 = ctx.createOscillator()
  const gain1 = ctx.createGain()
  osc1.type = 'triangle'
  osc1.frequency.setValueAtTime(587.33, now)
  osc1.frequency.exponentialRampToValueAtTime(620, now + 0.05)
  gain1.gain.setValueAtTime(0.0001, now)
  gain1.gain.linearRampToValueAtTime(0.18, now + 0.01)
  gain1.gain.exponentialRampToValueAtTime(0.0001, now + 0.11)
  osc1.connect(gain1)
  gain1.connect(ctx.destination)
  osc1.start(now)
  osc1.stop(now + 0.12)

  // Second bright harmonic pop (A5 ~ 880 Hz)
  const osc2 = ctx.createOscillator()
  const gain2 = ctx.createGain()
  osc2.type = 'sine'
  osc2.frequency.setValueAtTime(880, now + 0.07)
  gain2.gain.setValueAtTime(0.0001, now + 0.07)
  gain2.gain.linearRampToValueAtTime(0.22, now + 0.082)
  gain2.gain.exponentialRampToValueAtTime(0.0001, now + 0.25)
  osc2.connect(gain2)
  gain2.connect(ctx.destination)
  osc2.start(now + 0.07)
  osc2.stop(now + 0.26)
}

export function playNotificationSound(customDataUrl?: string | null): void {
  if (customDataUrl && customDataUrl.startsWith('data:audio/')) {
    try {
      const el = new Audio(customDataUrl)
      el.volume = 0.75
      const stopTimer = setTimeout(() => {
        el.pause()
        el.currentTime = 0
      }, 3100)
      el.onended = () => clearTimeout(stopTimer)
      void el.play().catch(() => {
        clearTimeout(stopTimer)
        playDefaultDiscordPing()
      })
      return
    } catch {
      /* fallback */
    }
  }
  playDefaultDiscordPing()
}

export async function validateAndEncodeCustomSound(
  file: File
): Promise<{ dataUrl: string; name: string; duration: number }> {
  if (!file.type.startsWith('audio/')) {
    throw new Error('Выбери аудиофайл (MP3, WAV, OGG, M4A)')
  }
  if (file.size > 1_000_000) {
    throw new Error('Файл слишком большой (максимум 1 МБ)')
  }

  const arrayBuf = await file.arrayBuffer()
  const ctx = getAudioCtx()
  if (!ctx) throw new Error('Аудиодвижок недоступен')

  let duration = 0
  try {
    const decoded = await ctx.decodeAudioData(arrayBuf.slice(0))
    duration = decoded.duration
  } catch {
    throw new Error('Не удалось прочитать аудиофайл. Попробуй MP3 или WAV.')
  }

  if (duration <= 0 || duration > 3.05) {
    throw new Error(`Звук должен быть не длиннее 3 секунд (сейчас ${duration.toFixed(1)} сек)`)
  }

  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => {
      if (typeof reader.result === 'string' && reader.result.startsWith('data:audio/')) {
        resolve(reader.result)
      } else {
        reject(new Error('Ошибка чтения файла'))
      }
    }
    reader.onerror = () => reject(new Error('Ошибка чтения файла'))
    reader.readAsDataURL(file)
  })

  return { dataUrl, name: file.name.slice(0, 80), duration }
}
