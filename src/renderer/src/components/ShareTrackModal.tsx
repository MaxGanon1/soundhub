import { tx } from '@renderer/lib/i18n'
import { useState } from 'react'
import { Lock, Send, X } from 'lucide-react'
import { Cover } from './ui'
import { useT } from '@renderer/lib/i18n'
import { useSocial } from '@renderer/store/social'
import { toast } from '@renderer/store/ui'

export function ShareTrackModal(): JSX.Element | null {
  const { lang } = useT()
  const ru = lang === 'ru'
  const track = useSocial((s) => s.shareTrackDraft)
  const friends = useSocial((s) => s.friends)
  const close = useSocial((s) => s.closeShareTrack)
  const sendMessage = useSocial((s) => s.sendMessage)
  const [note, setNote] = useState('')
  const [sendingTo, setSendingTo] = useState<string | null>(null)

  if (!track) return null

  const send = async (peerId: string, name: string): Promise<void> => {
    setSendingTo(peerId)
    try {
      await sendMessage(peerId, { text: note.trim() || undefined, track })
      toast(tx('Трек отправлен → {0}', 'Sent track to {0}', name), 'success')
      setNote('')
      close()
    } catch (e) {
      toast((e as Error).message, 'error')
    } finally {
      setSendingTo(null)
    }
  }

  return (
    <div
      className="fixed inset-0 z-[70] grid place-items-center bg-black/65 p-4 backdrop-blur-sm"
      onClick={close}
    >
      <div
        className="panel-strong w-full max-w-md rounded-3xl p-5 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between">
          <div>
            <h3 className="text-base font-bold text-fg">
              {tx('Отправить трек другу', 'Send track to friend')}
            </h3>
            <p className="mt-0.5 flex items-center gap-1 text-[11px] text-emerald-400">
              <Lock size={11} />
              {tx('Личное сообщение другу', 'Private message to friend')}
            </p>
          </div>
          <button
            onClick={close}
            className="grid h-8 w-8 place-items-center rounded-full text-muted transition hover:bg-surface2 hover:text-fg"
          >
            <X size={16} />
          </button>
        </div>

        <div className="mt-4 flex items-center gap-3 rounded-2xl border border-fg/10 bg-surface2/40 p-2.5">
          <Cover src={track.cover} seed={track.title} iconSize={18} className="h-12 w-12 shrink-0 rounded-xl" />
          <div className="min-w-0 flex-1">
            <div className="truncate text-sm font-bold text-fg">{track.title}</div>
            <div className="truncate text-xs text-muted">{track.artist}</div>
          </div>
        </div>

        <input
          value={note}
          onChange={(e) => setNote(e.target.value)}
          placeholder={tx('Добавить сообщение (необязательно)...', 'Add a message (optional)...')}
          maxLength={2000}
          className="field mt-3 h-10 w-full rounded-xl px-3 text-sm outline-none placeholder:text-muted focus:ring-2 focus:ring-accent/50"
        />

        <div className="mt-4 max-h-60 space-y-1.5 overflow-y-auto">
          {friends.length === 0 ? (
            <p className="py-6 text-center text-xs text-muted">
              {tx('Добавь друзей во вкладке «Друзья и чат».', 'Add friends in the Friends & Chat tab first.')}
            </p>
          ) : (
            friends.map((f) => (
              <div
                key={f.friendshipId}
                className="flex items-center gap-3 rounded-xl px-2.5 py-2 transition hover:bg-surface2/50"
              >
                {f.profile.avatarData ? (
                  <img
                    src={f.profile.avatarData}
                    alt=""
                    className="h-9 w-9 rounded-full object-cover ring-1 ring-fg/15"
                  />
                ) : (
                  <div className="grid h-9 w-9 place-items-center rounded-full bg-accent/25 text-xs font-bold text-accent">
                    {f.profile.displayName[0]?.toUpperCase() || '?'}
                  </div>
                )}
                <div className="min-w-0 flex-1">
                  <div className="truncate text-sm font-semibold text-fg">{f.profile.displayName}</div>
                  <div className="truncate text-xs text-muted">@{f.profile.username}</div>
                </div>
                <button
                  disabled={sendingTo !== null}
                  onClick={() => void send(f.profile.id, f.profile.displayName)}
                  className="accent-btn flex h-8 items-center gap-1.5 rounded-full px-3.5 text-xs font-bold disabled:opacity-40"
                >
                  <Send size={12} />
                  {sendingTo === f.profile.id ? '...' : tx('Отправить', 'Send')}
                </button>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  )
}
