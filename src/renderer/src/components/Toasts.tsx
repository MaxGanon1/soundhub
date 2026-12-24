import { AlertCircle, CheckCircle2, Info } from 'lucide-react'
import { useUI } from '@renderer/store/ui'

export function Toasts(): JSX.Element {
  const toasts = useUI((s) => s.toasts)
  const dismiss = useUI((s) => s.dismissToast)
  return (
    <div className="pointer-events-none fixed bottom-[112px] left-1/2 z-[70] flex -translate-x-1/2 flex-col items-center gap-2">
      {toasts.map((t) => (
        <button
          key={t.id}
          onClick={() => dismiss(t.id)}
          className="panel-strong pointer-events-auto flex animate-fade-in items-center gap-2.5 px-4 py-2.5 text-sm font-medium shadow-2xl shadow-black/50"
          style={{ borderRadius: 9999 }}
        >
          {t.kind === 'error' ? (
            <AlertCircle size={16} className="text-red-400" />
          ) : t.kind === 'success' ? (
            <CheckCircle2 size={16} className="text-accent" />
          ) : (
            <Info size={16} className="text-muted" />
          )}
          {t.message}
        </button>
      ))}
    </div>
  )
}
