import { useEffect, useRef, useState } from 'react'
import { Copy, Download, X } from 'lucide-react'
import type { Track } from '@shared/types'
import { MAX_LINES, clock, songName, storyLines, type StoryLine } from '@shared/storyLines'
import { contrastOn, extractPalette, rgbCss, type Rgb } from '@renderer/lib/colors'
import { cx } from '@renderer/lib/format'
import { useT } from '@renderer/lib/i18n'
import { toast, useUI } from '@renderer/store/ui'

const W = 1080
const H = 1920

function wrap(ctx: CanvasRenderingContext2D, text: string, width: number, max: number): string[] {
  const lines: string[] = []
  let line = ''
  for (const word of text.split(/\s+/)) {
    const next = line ? `${line} ${word}` : word
    if (line && ctx.measureText(next).width > width) {
      lines.push(line)
      line = word
    } else line = next
  }
  if (line) lines.push(line)
  const out = lines.slice(0, max)
  const fits = (s: string): boolean => ctx.measureText(s).width <= width
  return out.map((l, i) => {
    let s = l
    const cut = i === max - 1 && lines.length > max
    while (s.length > 1 && !fits(cut || s !== l ? `${s}…` : s)) s = s.slice(0, -1).trimEnd()
    return cut || s !== l ? `${s}…` : s
  })
}

function draw(ctx: CanvasRenderingContext2D, track: Track, img: HTMLImageElement | null, color: Rgb, quote: string[]): void {
  ctx.fillStyle = '#101014'
  ctx.fillRect(0, 0, W, H)
  if (img) {
    const s = Math.max(W / img.width, H / img.height) * 1.15
    ctx.filter = 'blur(70px) saturate(1.3)'
    ctx.drawImage(img, (W - img.width * s) / 2, (H - img.height * s) / 2, img.width * s, img.height * s)
    ctx.filter = 'none'
  }
  const shade = ctx.createLinearGradient(0, 0, 0, H)
  shade.addColorStop(0, 'rgba(0,0,0,0.35)')
  shade.addColorStop(1, 'rgba(0,0,0,0.72)')
  ctx.fillStyle = shade
  ctx.fillRect(0, 0, W, H)

  // logo
  ctx.save()
  ctx.translate(100, 150)
  ctx.scale(1.4, 1.4)
  ctx.fillStyle = rgbCss(color)
  ctx.beginPath()
  ctx.roundRect(0, 0, 64, 64, 17)
  ctx.fill()
  ctx.strokeStyle = rgbCss(contrastOn(color))
  ctx.lineWidth = 7
  ctx.lineCap = ctx.lineJoin = 'round'
  ctx.stroke(new Path2D('M14 27V37M26 14V37a6 6 0 0 0 12 0V27a6 6 0 0 1 12 0V50'))
  ctx.restore()
  ctx.fillStyle = '#fff'
  ctx.textBaseline = 'middle'
  ctx.font = '700 48px Onest'
  ctx.fillText('SoundHub', 214, 196)
  ctx.textBaseline = 'alphabetic'

  const many = quote.length > 1
  const size = many ? 600 : quote.length ? 760 : 880
  const x = quote.length ? 100 : (W - size) / 2
  const y = 320
  ctx.save()
  ctx.shadowColor = 'rgba(0,0,0,0.5)'
  ctx.shadowBlur = 80
  ctx.shadowOffsetY = 30
  ctx.fillStyle = '#26262c'
  ctx.beginPath()
  ctx.roundRect(x, y, size, size, 36)
  ctx.fill()
  ctx.restore()
  if (img) {
    ctx.save()
    ctx.beginPath()
    ctx.roundRect(x, y, size, size, 36)
    ctx.clip()
    const m = Math.min(img.width, img.height)
    ctx.drawImage(img, (img.width - m) / 2, (img.height - m) / 2, m, m, x, y, size, size)
    ctx.restore()
  }

  const song = songName(track)
  let at = y + size + 110
  ctx.fillStyle = '#fff'
  ctx.font = '700 72px Onest'
  for (const l of wrap(ctx, song.title, 880, 2)) {
    ctx.fillText(l, 100, at)
    at += 84
  }
  ctx.fillStyle = 'rgba(255,255,255,0.75)'
  ctx.font = '500 46px Onest'
  ctx.fillText(wrap(ctx, song.artist, 880, 1)[0] ?? '', 100, at)
  at += many ? 110 : 130
  ctx.fillStyle = '#fff'
  ctx.font = `600 ${many ? 48 : 54}px Onest`
  for (const line of quote) {
    for (const l of wrap(ctx, line, 880, many ? 2 : 4)) {
      ctx.fillText(l, 100, at)
      at += many ? 62 : 72
    }
    at += 14
  }
  ctx.fillStyle = 'rgba(255,255,255,0.6)'
  ctx.font = '500 36px Onest'
  ctx.fillText('soundhubapp.com', 100, H - 120)
}

/** Picture of a song for stories: cover, title and, if wanted, up to three lines of the lyrics. */
export function StoryCard(): JSX.Element | null {
  const track = useUI((s) => s.storyTrack)
  return track ? <Card key={track.id} track={track} /> : null
}

function Card({ track }: { track: Track }): JSX.Element {
  const { lang } = useT()
  const ru = lang === 'ru'
  const ref = useRef<HTMLCanvasElement>(null)
  const [lines, setLines] = useState<StoryLine[] | null>(null)
  const [picked, setPicked] = useState<string[]>([])
  const chosen = (lines ?? []).filter((l) => picked.includes(l.text)) // in the order of the song
  const full = picked.length >= MAX_LINES
  const pick = (l: string): void => setPicked((p) => (p.includes(l) ? p.filter((x) => x !== l) : p.length < MAX_LINES ? [...p, l] : p))
  const start = clock(chosen[0]?.time)
  const close = (): void => useUI.setState({ storyTrack: null })
  const song = songName(track)

  useEffect(() => {
    void window.soundhub.lyrics
      .get({ artist: song.artist, title: song.title, album: track.album, duration: track.duration })
      .then((r) => setLines(storyLines(r)))
      .catch(() => setLines([]))
    const onKey = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') close()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [track])

  useEffect(() => {
    let alive = true
    const paint = (img: HTMLImageElement | null, color: Rgb): void => {
      const ctx = ref.current?.getContext('2d')
      if (alive && ctx) draw(ctx, track, img, color, chosen.map((l) => l.text))
    }
    void (async () => {
      const color = track.cover ? (await extractPalette(track.cover).catch(() => null))?.[0] : null
      const img = track.cover
        ? await new Promise<HTMLImageElement | null>((resolve) => {
            const i = new Image()
            i.crossOrigin = 'anonymous' // otherwise the picture cannot be saved
            i.onload = () => resolve(i)
            i.onerror = () => resolve(null)
            i.src = track.cover as string
          })
        : null
      await Promise.all(['500', '600', '700'].map((w) => document.fonts.load(`${w} 40px Onest`, 'Aя')))
      paint(img, color ?? [139, 92, 246])
    })()
    return () => {
      alive = false
    }
  }, [track, picked])

  const picture = (): Promise<Blob> => new Promise((resolve, reject) => ref.current?.toBlob((b) => (b ? resolve(b) : reject(new Error('empty'))), 'image/png'))
  const failed = (): void => toast(ru ? 'Не получилось сделать картинку' : 'Could not make the picture', 'error')
  const save = async (): Promise<void> => {
    const url = URL.createObjectURL(await picture())
    const a = document.createElement('a')
    a.href = url
    a.download = `SoundHub - ${song.artist} - ${song.title}.png`.replace(/[\\/:*?"<>|]+/g, ' ')
    a.click()
    setTimeout(() => URL.revokeObjectURL(url), 60_000)
  }
  const copy = async (): Promise<void> => {
    await navigator.clipboard.write([new ClipboardItem({ 'image/png': await picture() })])
    toast(ru ? 'Картинка скопирована' : 'Picture copied', 'success')
  }

  return (
    <div className="fixed inset-0 z-[70] grid place-items-center bg-black/65 p-4 backdrop-blur-sm" onClick={close}>
      <div className="panel-strong flex h-[min(720px,90vh)] w-full max-w-3xl gap-6 rounded-3xl p-5 shadow-2xl" onClick={(e) => e.stopPropagation()}>
        <canvas ref={ref} width={W} height={H} className="h-full w-auto shrink-0 rounded-2xl" />
        <div className="flex min-w-0 flex-1 flex-col">
          <div className="flex items-start justify-between gap-3">
            <h2 className="text-xl font-bold">{ru ? 'Карточка для сторис' : 'Story card'}</h2>
            <button onClick={close} aria-label={ru ? 'Закрыть' : 'Close'} className="grid h-8 w-8 place-items-center rounded-full text-muted hover:text-fg">
              <X size={18} />
            </button>
          </div>
          <p className="mt-2 text-sm text-muted">
            {lines === null ? (ru ? 'Ищем текст песни…' : 'Looking for the lyrics…') : lines.length ? (ru ? `Можно добавить до ${MAX_LINES} строчек: ${picked.length} из ${MAX_LINES}` : `Add up to ${MAX_LINES} lines: ${picked.length} of ${MAX_LINES}`) : ru ? 'Текста этой песни не нашлось' : 'No lyrics for this song'}
          </p>
          <div className="mt-3 min-h-0 flex-1 overflow-y-auto">
            {lines?.map(({ text: l }) => {
              const on = picked.includes(l)
              return (
                <button key={l} aria-pressed={on} disabled={full && !on} onClick={() => pick(l)} className={cx('block w-full rounded-lg px-3 py-2 text-left text-[15px] transition', on ? 'bg-accent/20 font-semibold text-fg' : 'text-fg/75 enabled:hover:bg-surface2/70 disabled:opacity-40')}>
                  {l}
                </button>
              )
            })}
          </div>
          {start && <p className="mt-3 text-sm text-muted">{ru ? `В сторис добавь эту песню с ${start}, там начинается первая строчка` : `Add the song to the story from ${start}, where the first line starts`}</p>}
          <div className="mt-4 flex gap-2">
            <button onClick={() => void save().catch(failed)} className="accent-btn flex h-11 flex-1 items-center justify-center gap-2 rounded-full text-sm font-bold">
              <Download size={16} /> {ru ? 'Сохранить' : 'Save'}
            </button>
            <button onClick={() => void copy().catch(failed)} className="flex h-11 flex-1 items-center justify-center gap-2 rounded-full bg-surface2 text-sm font-bold transition hover:brightness-125">
              <Copy size={16} /> {ru ? 'Скопировать' : 'Copy'}
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}
