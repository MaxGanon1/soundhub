/** Lines of the lyrics for the story card. */
export interface StoryLine {
  text: string
  /** Second of the song, when known */
  time?: number
}

export const MAX_LINES = 3

/** Every line once, where it is sung first. */
export function storyLines(r: { lines: { time: number; text: string }[]; plain?: string | null }): StoryLine[] {
  const all: StoryLine[] = r.lines.length ? r.lines : (r.plain ?? '').split('\n').map((text) => ({ text }))
  const seen = new Set<string>()
  return all
    .map((l) => ({ ...l, text: l.text.trim() }))
    .filter((l) => l.text.length > 3 && !seen.has(l.text) && Boolean(seen.add(l.text)))
}

/** 67.4 -> 1:07 */
export const clock = (sec?: number): string | null => (sec === undefined ? null : `${Math.floor(sec / 60)}:${String(Math.floor(sec % 60)).padStart(2, '0')}`)

/** SoundCloud uploads often keep the artists inside the title, next to the name of whoever uploaded them. */
export function songName(t: { source: string; title: string; artist: string }): { title: string; artist: string } {
  const m = t.source === 'soundcloud' ? /^(.{2,60}?)(?:\s+[-–—]+\s*|\s*[-–—]+\s+)(\S.*)$/.exec(t.title.trim()) : null
  return m ? { title: m[2], artist: m[1].replace(/\s*,\s*/g, ', ').trim() } : { title: t.title, artist: t.artist }
}
