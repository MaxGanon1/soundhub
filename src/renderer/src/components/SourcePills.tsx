import { FILTERS } from '@renderer/lib/sources'
import { cx } from '@renderer/lib/format'
import { useT } from '@renderer/lib/i18n'
import { useUI } from '@renderer/store/ui'
import { SourceIcon } from './SourceIcon'

const FILTER_KEY = {
  all: 'filter.all',
  spotify: 'filter.spotify',
  youtube: 'filter.youtube',
  soundcloud: 'filter.soundcloud',
  local: 'filter.local'
} as const

export function SourcePills({ className, plain }: { className?: string; plain?: boolean }): JSX.Element {
  const { t } = useT()
  const filter = useUI((s) => s.filter)
  const setFilter = useUI((s) => s.setFilter)
  return (
    <div className={cx('flex flex-wrap items-center', plain ? 'gap-x-5' : 'gap-2', className)}>
      {FILTERS.map((f) => {
        const active = filter === f.id
        return (
          <button
            key={f.id}
            onClick={() => setFilter(f.id)}
            className={cx(
              'flex h-8 items-center gap-2 text-[13px] font-semibold transition',
              !plain && 'rounded-full px-3.5',
              plain ? (active ? 'text-fg' : 'text-muted hover:text-fg') : active ? 'bg-accent text-accent-fg' : 'bg-surface2/60 text-fg/85 hover:bg-surface2'
            )}
          >
            {f.id !== 'all' && <SourceIcon source={f.id} size={15} />}
            {t(FILTER_KEY[f.id])}
          </button>
        )
      })}
    </div>
  )
}
