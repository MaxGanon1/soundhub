import { FolderPlus, Loader2, Sparkles } from 'lucide-react'
import type { SourceId } from '@shared/types'
import { SourceIcon } from '@renderer/components/SourceIcon'
import { useT } from '@renderer/lib/i18n'
import { useLibrary } from '@renderer/store/library'

export function ScanStatus(): JSX.Element | null {
  const { t } = useT()
  const scan = useLibrary((s) => s.scan)
  if (!scan) return null
  const pct = scan.total ? Math.round((scan.scanned / scan.total) * 100) : 0
  return (
    <div className="mt-4 w-full max-w-md">
      <div className="mb-1.5 flex items-center justify-between text-xs text-muted">
        <span className="flex items-center gap-2">
          <Loader2 size={13} className="animate-spin text-accent" />
          {scan.phase === 'listing' ? t('scan.listing') : t('scan.reading', { a: scan.scanned, b: scan.total })}
        </span>
        {scan.phase === 'reading' && <span className="tabular-nums">{pct}%</span>}
      </div>
      <div className="h-1.5 overflow-hidden rounded-full bg-fg/10">
        <div
          className="slider-fill h-full rounded-full bg-accent transition-all"
          style={{ width: `${scan.phase === 'listing' ? 8 : pct}%` }}
        />
      </div>
      {scan.current && <div className="mt-1 truncate text-[11px] text-muted">{scan.current}</div>}
    </div>
  )
}

export function Welcome(): JSX.Element {
  const { t } = useT()
  const addFolder = useLibrary((s) => s.addFolder)
  const scanning = useLibrary((s) => s.scan !== null)
  return (
    <div className="relative mt-6 overflow-hidden rounded-3xl border border-fg/10 p-10">
      <div
        className="absolute inset-0 opacity-60"
        style={{
          background:
            'radial-gradient(circle at 15% 20%, rgb(var(--accent) / 0.35), transparent 55%), radial-gradient(circle at 85% 90%, rgb(99 102 241 / 0.3), transparent 50%)'
        }}
      />
      <div className="relative flex flex-col items-start">
        <span className="mb-4 flex items-center gap-2 rounded-full bg-black/25 px-3 py-1 text-xs font-semibold text-fg/80">
          <Sparkles size={13} className="text-accent" /> {t('welcome.badge')}
        </span>
        <h2 className="max-w-xl text-4xl font-black leading-tight tracking-tight">{t('welcome.title')}</h2>
        <p className="mt-3 max-w-lg text-[15px] leading-relaxed text-fg/75">{t('welcome.desc')}</p>
        <div className="mt-6 flex items-center gap-3">
          <button
            onClick={addFolder}
            disabled={scanning}
            className="accent-btn flex h-11 items-center gap-2 rounded-full px-6 text-sm font-bold disabled:opacity-60"
          >
            {scanning ? <Loader2 size={17} className="animate-spin" /> : <FolderPlus size={17} />}
            {t('welcome.addFolder')}
          </button>
          <div className="flex items-center gap-1.5 pl-2">
            {(['local', 'spotify', 'soundcloud'] as SourceId[]).map((s) => (
              <SourceIcon key={s} source={s} size={22} />
            ))}
          </div>
        </div>
        <ScanStatus />
      </div>
    </div>
  )
}
