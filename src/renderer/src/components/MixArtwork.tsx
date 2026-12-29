import { tx } from '@renderer/lib/i18n'
import type { MixCardData } from '@shared/types'
import { cx } from '@renderer/lib/format'
import { useT } from '@renderer/lib/i18n'
import { Cover } from './ui'

/** One cover series for every mix: colour band, artist photo printed in that colour, big number or name. */
export function MixArtwork({ mix, size = 'lg' }: { mix: MixCardData; size?: 'sm' | 'lg' }): JSX.Element {
  const { lang } = useT()
  const ru = lang === 'ru'
  const num = /^daily-(\d+)$/.exec(mix.id)?.[1]
  const station = mix.id.startsWith('station-')
  const artist = mix.seedArtists[0] ?? mix.title
  const label =
    mix.kind === 'friend'
      ? tx('Общий микс', 'Mix for two')
      : mix.kind === 'mood'
      ? tx('Твой микс', 'Your mix')
      : mix.kind === 'friday' || mix.kind === 'discover'
      ? tx('Новое', 'New')
      : mix.kind === 'this-is'
        ? tx('Лучшее', 'Best of')
        : station
          ? tx('Радио', 'Radio')
          : tx('Микс дня', 'Daily mix')
  const word =
    mix.kind === 'mood' || mix.kind === 'friend'
      ? mix.title
      : mix.kind === 'friday'
      ? tx('Пт', 'Fr')
      : num ?? (mix.kind === 'discover' ? (tx('Открытия недели', 'Discover weekly')) : artist)
  const big = word.length <= 2
  // long names shrink so they never run out of the cover
  const longest = Math.max(...word.split(/\s+/).map((w) => w.length))
  const fontSize = big ? '50cqw' : `${Math.min(13, 96 / Math.max(longest, 1)).toFixed(1)}cqw`

  return (
    <div
      className={cx('mix-art', size === 'lg' ? 'h-52 w-52 shrink-0' : 'aspect-square w-full')}
      style={{ backgroundColor: mix.color }}
    >
      <Cover src={mix.cover} seed={mix.title} iconSize={1} className="mix-art-photo" />
      <span className="mix-art-shade" />
      <span className="mix-art-label">{label}</span>
      <span className="mix-art-word" style={{ fontSize, lineHeight: big ? 0.8 : 1.02 }}>
        {word}
      </span>
    </div>
  )
}
