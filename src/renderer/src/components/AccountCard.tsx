import { useState } from 'react'
import { tx } from '@renderer/lib/i18n'
import { useSocial } from '@renderer/store/social'
import { toast } from '@renderer/store/ui'

type Mode = 'password' | 'email' | 'code'
const FIELD = 'field h-9 w-full max-w-sm rounded-xl px-3 text-sm outline-none focus:ring-2 focus:ring-accent/50'

/** Settings → Accounts: change the password or e-mail of the SoundHub account, or make a new recovery code. */
export function AccountCard(): JSX.Element | null {
  const email = useSocial((s) => s.status?.email)
  const signedIn = useSocial((s) => Boolean(s.status?.signedIn))
  const [mode, setMode] = useState<Mode | null>(null)
  const [password, setPassword] = useState('')
  const [value, setValue] = useState('')
  const [busy, setBusy] = useState(false)
  const [code, setCode] = useState('')
  /** The new address waiting for its code from the mail */
  const [pendingEmail, setPendingEmail] = useState('')
  if (!signedIn) return null

  const open = (m: Mode): void => {
    setMode(mode === m ? null : m)
    setPassword('')
    setValue('')
    setCode('')
    setPendingEmail('')
  }
  const submit = async (): Promise<void> => {
    if (!mode || busy) return
    setBusy(true)
    try {
      const api = window.soundhub.social
      if (mode === 'password') {
        await api.changePassword(password, value)
        toast(tx('Пароль изменён', 'Password changed'), 'success')
        setMode(null)
      } else if (mode === 'email' && !pendingEmail) {
        setPendingEmail(await api.requestEmailChange(password, value))
      } else if (mode === 'email') {
        const saved = await api.confirmEmailChange(pendingEmail, value)
        toast(tx('Теперь вход по почте {0}', 'You now sign in with {0}', saved), 'success')
        setPendingEmail('')
        setMode(null)
      } else {
        setCode(await api.newRecoveryCode(password))
      }
      setPassword('')
      setValue('')
    } catch (e) {
      // Electron prefixes errors from the main process; show only the message itself
      toast(String((e as Error).message || e).replace(/^Error invoking remote method '[^']+': (Error: )?/, ''), 'error')
    } finally {
      setBusy(false)
    }
  }
  const tab = (m: Mode, label: string): JSX.Element => (
    <button
      onClick={() => open(m)}
      className={mode === m ? 'accent-btn h-9 rounded-full px-4 text-xs font-bold' : 'h-9 rounded-full bg-fg/10 px-4 text-xs font-bold text-fg hover:bg-fg/15'}
    >
      {label}
    </button>
  )

  return (
    <section className="rounded-2xl border border-fg/10 bg-surface2/25 p-5">
      <h2 className="text-lg font-bold text-fg">{tx('Аккаунт SoundHub', 'SoundHub account')}</h2>
      <p className="mt-0.5 text-sm text-muted">{email}</p>
      <div className="mt-4 flex flex-wrap gap-2">
        {tab('password', tx('Сменить пароль', 'Change password'))}
        {tab('email', tx('Сменить почту', 'Change e-mail'))}
        {tab('code', tx('Новый код восстановления', 'New recovery code'))}
      </div>
      {mode && !code && (
        <form
          className="mt-4 flex flex-col gap-2"
          onSubmit={(e) => {
            e.preventDefault()
            void submit()
          }}
        >
          {mode === 'code' && (
            <p className="max-w-lg text-sm text-muted">
              {tx(
                'Старый код нигде не хранится, поэтому показать его нельзя. Можно сделать новый: старый после этого перестанет работать.',
                'The old code is not stored anywhere, so it cannot be shown. You can make a new one: the old one stops working.'
              )}
            </p>
          )}
          {pendingEmail ? (
            <p className="max-w-lg text-sm text-muted">{tx('Код отправлен на {0}. Введи его, и почта сменится.', 'A code was sent to {0}. Enter it and the e-mail will change.', pendingEmail)}</p>
          ) : (
            <input
              type="password"
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder={tx('Текущий пароль', 'Current password')}
              className={FIELD}
            />
          )}
          {mode !== 'code' && (
            <input
              type={mode === 'password' ? 'password' : pendingEmail ? 'text' : 'email'}
              inputMode={pendingEmail ? 'numeric' : undefined}
              autoComplete={mode === 'password' ? 'new-password' : pendingEmail ? 'one-time-code' : 'email'}
              value={value}
              onChange={(e) => setValue(e.target.value)}
              placeholder={mode === 'password' ? tx('Новый пароль (от 8 символов)', 'New password (8+ characters)') : pendingEmail ? tx('Код из письма', 'Code from the e-mail') : tx('Новая почта', 'New e-mail')}
              className={FIELD}
            />
          )}
          <button
            type="submit"
            disabled={busy || (!pendingEmail && !password) || (mode !== 'code' && !value)}
            className="accent-btn mt-1 h-9 w-fit rounded-full px-5 text-xs font-bold disabled:opacity-50"
          >
            {busy ? '…' : mode === 'code' ? tx('Сделать новый код', 'Make a new code') : mode === 'email' && !pendingEmail ? tx('Прислать код', 'Send the code') : tx('Сохранить', 'Save')}
          </button>
        </form>
      )}
      {code && (
        <div className="mt-4">
          <p className="max-w-lg text-sm text-muted">
            {tx(
              'Запиши код и спрячь. Он нужен, чтобы открыть переписку на новом устройстве, если забудешь пароль. Второй раз его не покажут.',
              'Write the code down and keep it safe. It opens your chats on a new device if you forget the password. It will not be shown again.'
            )}
          </p>
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <code className="select-all rounded-xl bg-fg/10 px-3 py-2 font-mono text-sm text-fg">{code}</code>
            <button
              onClick={() => {
                void navigator.clipboard.writeText(code)
                toast(tx('Скопировано', 'Copied'), 'success')
              }}
              className="h-9 rounded-full bg-fg/10 px-4 text-xs font-bold text-fg hover:bg-fg/15"
            >
              {tx('Скопировать', 'Copy')}
            </button>
          </div>
        </div>
      )}
    </section>
  )
}
