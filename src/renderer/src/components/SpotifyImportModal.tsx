import { useEffect, useState } from 'react'
import { Link2, Loader2, X } from 'lucide-react'
import { SourceIcon } from './SourceIcon'
import { useT } from '@renderer/lib/i18n'
import { useSpotify } from '@renderer/store/spotify'

export function SpotifyImportModal(): JSX.Element | null {
  const { t } = useT()
  const open = useSpotify((s) => s.importModalOpen)
  const importing = useSpotify((s) => s.importing)
  const setOpen = useSpotify((s) => s.setImportModalOpen)
  const importUrl = useSpotify((s) => s.importUrl)
  const [url, setUrl] = useState('')

  useEffect(() => {
    if (!open) {
      setUrl('')
      return
    }
    const onKey = (e: KeyboardEvent): void => {
      if (e.key === 'Escape' && !importing) setOpen(false)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open, importing, setOpen])

  if (!open) return null

  const submit = async (e: React.FormEvent): Promise<void> => {
    e.preventDefault()
    if (!url.trim() || importing) return
    await importUrl(url)
  }

  return (
    <div
      className="fixed inset-0 z-50 flex animate-fade-in items-center justify-center bg-black/60 p-4 backdrop-blur-sm"
      onClick={() => !importing && setOpen(false)}
    >
      <div
        className="panel-strong w-full max-w-lg rounded-3xl p-6 shadow-2xl shadow-black/70"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-4">
          <div className="flex items-center gap-3">
            <SourceIcon source="spotify" size={34} />
            <div>
              <h2 className="text-xl font-bold">{t('modal.spTitle')}</h2>
              <p className="text-xs text-muted">{t('modal.spSub')}</p>
            </div>
          </div>
          <button
            onClick={() => setOpen(false)}
            disabled={importing}
            className="grid h-8 w-8 place-items-center rounded-full text-muted transition hover:bg-surface2/60 hover:text-fg disabled:opacity-40"
            aria-label="Close"
          >
            <X size={18} />
          </button>
        </div>

        <form onSubmit={(e) => void submit(e)} className="mt-5 space-y-4">
          <div>
            <label className="mb-1.5 block text-xs font-semibold text-muted">{t('modal.spLabel')}</label>
            <div className="relative">
              <Link2 size={16} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-muted" />
              <input
                autoFocus
                value={url}
                onChange={(e) => setUrl(e.target.value)}
                placeholder="https://open.spotify.com/playlist/..."
                disabled={importing}
                spellCheck={false}
                className="field h-11 w-full rounded-xl pl-10 pr-4 text-sm outline-none placeholder:text-muted focus:ring-2 focus:ring-accent/60"
              />
            </div>
            <p className="mt-2 text-xs leading-relaxed text-muted">{t('modal.spHint')}</p>
          </div>

          <div className="flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={() => setOpen(false)}
              disabled={importing}
              className="h-10 rounded-full bg-surface2/60 px-5 text-sm font-semibold text-fg/85 transition hover:bg-surface2 disabled:opacity-40"
            >
              {t('modal.cancel')}
            </button>
            <button
              type="submit"
              disabled={!url.trim() || importing}
              className="accent-btn flex h-10 items-center gap-2 rounded-full px-6 text-sm font-bold disabled:opacity-50"
            >
              {importing && <Loader2 size={16} className="animate-spin" />}
              {importing ? t('search.importing') : t('search.importBtn')}
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}
