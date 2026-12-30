import { useEffect, useState } from 'react'
import { Check, Copy, Gift, Loader2, Send, Ticket, Trophy, Users } from 'lucide-react'
import { inviteLink, type ReferralState } from '@shared/referral'
import { FramedAvatar } from '@renderer/components/UserBadges'
import { localeTag, tx } from '@renderer/lib/i18n'
import { useSocial } from '@renderer/store/social'
import { toast, useUI } from '@renderer/store/ui'

// The server answers with short codes, the wording lives here
export function referralError(message: string): string {
  if (message.includes('ref_not_found')) return tx('Такого ника нет', 'No such username')
  if (message.includes('ref_self')) return tx('Себя пригласить нельзя', "You can't invite yourself")
  if (message.includes('ref_too_late'))
    return tx(
      'Указать, кто тебя пригласил, можно только в первые 7 дней после регистрации',
      'You can name who invited you only during the first 7 days after signing up'
    )
  if (message.includes('ref_already_set')) return tx('Пригласивший уже указан', 'The inviter is already set')
  if (message.includes('ref_bad_telegram')) return tx('Проверь ник в Telegram', 'Check the Telegram username')
  return message
}

const day = (iso: string): string =>
  new Date(iso).toLocaleDateString(localeTag(), { day: 'numeric', month: 'long' })

export function ContestPanel(): JSX.Element {
  const me = useSocial((s) => s.status?.profile)
  const signedIn = useSocial((s) => Boolean(s.status?.signedIn))
  const navigate = useUI((s) => s.navigate)
  const [state, setState] = useState<ReferralState | null>(null)
  const [inviter, setInviter] = useState('')
  const [telegram, setTelegram] = useState('')
  const [busy, setBusy] = useState(false)
  const [copied, setCopied] = useState(false)

  const load = (): Promise<void> =>
    window.soundhub.social
      .getReferralState()
      .then((s) => {
        setState(s)
        setTelegram(s.me?.telegram ? '@' + s.me.telegram : '')
      })
      .catch((e) => toast((e as Error).message, 'error'))

  useEffect(() => {
    void load()
  }, [signedIn])

  const run = async (job: () => Promise<void>, done: string): Promise<void> => {
    setBusy(true)
    try {
      await job()
      toast(done, 'success')
      await load()
    } catch (e) {
      toast(referralError((e as Error).message), 'error')
    } finally {
      setBusy(false)
    }
  }

  if (!state)
    return (
      <div className="grid place-items-center py-20 text-muted">
        <Loader2 size={18} className="animate-spin text-accent" />
      </div>
    )

  const c = state.contest
  const mine = state.me
  const link = me?.username ? inviteLink(me.username) : ''
  const now = Date.now()
  const phase = !c ? 'none' : c.drawn || now >= Date.parse(c.endsAt) ? 'over' : now < Date.parse(c.startsAt) ? 'soon' : 'live'
  const card = 'rounded-2xl border border-fg/10 bg-surface2/25 p-5'
  const field = 'field h-10 min-w-0 flex-1 rounded-xl px-3 text-sm outline-none focus:ring-2 focus:ring-accent/50'

  return (
    <section className="space-y-4">
      {c && (
        <div className={card}>
          <div className="flex flex-wrap items-center gap-2">
            <Gift size={18} className="text-accent" />
            <h2 className="text-lg font-black text-fg">{tx('Конкурс «Пригласи друга»', 'Contest: invite a friend')}</h2>
            <span className="rounded-full bg-fg/10 px-2.5 py-1 text-[11px] font-bold text-fg/80">
              {day(c.startsAt)} — {day(new Date(Date.parse(c.endsAt) - 1000).toISOString())}
            </span>
          </div>
          <p className="mt-2 text-sm text-muted">
            {tx(
              'Розыгрыш среди всех, кто пригласил хотя бы одного друга. Один человек — один билет. Победителей случайно выбирает сервер.',
              'A draw among everyone who invited at least one friend. One person, one ticket. The server picks the winners at random.'
            )}
          </p>
          <div className="mt-3 grid gap-2 sm:grid-cols-2">
            <div className="rounded-xl bg-amber-400/10 px-4 py-3 text-sm font-bold text-amber-200">
              🥇 {tx('1 место — NFT-подарок в Telegram', '1st place: an NFT gift in Telegram')}
            </div>
            <div className="rounded-xl bg-fg/[0.06] px-4 py-3 text-sm font-bold text-fg/90">
              🧸 {tx('2–6 места — мишка в Telegram', '2nd to 6th place: a teddy bear in Telegram')}
            </div>
          </div>
          <div className="mt-3 flex flex-wrap items-center gap-3 text-xs text-muted">
            <span className="flex items-center gap-1.5">
              <Users size={13} /> {tx('Участников: {0}', 'Participants: {0}', c.participants)}
            </span>
            {phase === 'soon' && <span>{tx('Начало {0}', 'Starts on {0}', day(c.startsAt))}</span>}
            {phase === 'over' && <span>{tx('Конкурс закончился', 'The contest is over')}</span>}
          </div>
        </div>
      )}

      {c && phase === 'over' && (
        <div className={card}>
          <h3 className="flex items-center gap-2 text-sm font-black text-fg">
            <Trophy size={15} className="text-amber-300" /> {tx('Победители', 'Winners')}
          </h3>
          {c.winners.length === 0 ? (
            <p className="mt-2 text-sm text-muted">
              {c.drawn ? tx('Никто не участвовал', 'Nobody took part') : tx('Скоро появятся', 'Coming soon')}
            </p>
          ) : (
            <div className="mt-3 space-y-1">
              {c.winners.map((w) => (
                <button
                  key={w.userId}
                  onClick={() => navigate({ name: 'social', tab: 'profile', peerId: w.userId })}
                  className="flex w-full items-center gap-3 rounded-xl px-2 py-2 text-left transition hover:bg-surface2/55"
                >
                  <span className="w-7 text-center text-sm font-black text-muted">{w.place === 1 ? '🥇' : '🧸'}</span>
                  <FramedAvatar src={w.avatarData} name={w.displayName} size={36} />
                  <div className="min-w-0">
                    <div className="truncate text-sm font-bold text-fg">{w.displayName}</div>
                    <div className="truncate text-xs text-muted">@{w.username}</div>
                  </div>
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {!signedIn || !mine ? (
        <div className={card}>
          <p className="text-sm text-muted">{tx('Войди в аккаунт, чтобы приглашать друзей', 'Sign in to invite friends')}</p>
          <button
            onClick={() => navigate({ name: 'social', tab: 'friends' })}
            className="accent-btn mt-3 h-10 rounded-full px-5 text-sm font-bold"
          >
            {tx('Войти', 'Sign in')}
          </button>
        </div>
      ) : (
        <>
          <div className={card}>
            <h3 className="text-sm font-black text-fg">{tx('Твоя ссылка для друзей', 'Your link for friends')}</h3>
            <div className="mt-3 flex gap-2">
              <input readOnly value={link} onFocus={(e) => e.target.select()} className={field + ' font-mono'} />
              <button
                onClick={() => {
                  void navigator.clipboard.writeText(link)
                  setCopied(true)
                  window.setTimeout(() => setCopied(false), 1500)
                }}
                className="accent-btn flex h-10 items-center gap-2 rounded-xl px-4 text-sm font-bold"
              >
                {copied ? <Check size={15} /> : <Copy size={15} />}
                {copied ? tx('Скопировано', 'Copied') : tx('Скопировать', 'Copy')}
              </button>
            </div>
            <ol className="mt-3 list-decimal space-y-1 pl-5 text-sm text-muted">
              <li>{tx('Отправь ссылку другу.', 'Send the link to a friend.')}</li>
              <li>
                {tx(
                  'Друг ставит SoundHub, регистрируется и вписывает твой ник: @{0}.',
                  'The friend installs SoundHub, signs up and enters your username: @{0}.',
                  me?.username ?? ''
                )}
              </li>
              <li>
                {tx(
                  'Когда друг послушает музыку 10 минут, вы оба получите по 600 поинтов, а ты — билет на розыгрыш.',
                  'Once the friend has listened to music for 10 minutes, you both get 600 points and you get a ticket for the draw.'
                )}
              </li>
            </ol>
            <div className="mt-4 flex flex-wrap gap-2 text-xs font-bold">
              <span
                className={
                  'flex items-center gap-1.5 rounded-full px-3 py-1.5 ' +
                  (mine.hasTicket ? 'bg-emerald-400/15 text-emerald-300' : 'bg-fg/[0.06] text-muted')
                }
              >
                <Ticket size={13} />
                {mine.hasTicket ? tx('У тебя есть билет', 'You have a ticket') : tx('Билета пока нет', 'No ticket yet')}
              </span>
              <span className="rounded-full bg-fg/[0.06] px-3 py-1.5 text-fg/85">
                {tx('Засчитано друзей: {0}', 'Friends counted: {0}', mine.counted)}
              </span>
              {mine.pending > 0 && (
                <span className="rounded-full bg-fg/[0.06] px-3 py-1.5 text-fg/85">
                  {tx('Ещё не дослушали 10 минут: {0}', 'Not at 10 minutes yet: {0}', mine.pending)}
                </span>
              )}
            </div>
            <p className="mt-3 text-[11px] text-muted">
              {tx(
                'Поинты за приглашение даются за первых 10 друзей. Билет даёт друг, засчитанный в дни конкурса.',
                'Invite points are given for the first 10 friends. A ticket comes from a friend counted during the contest dates.'
              )}
            </p>
          </div>

          <div className={card}>
            <h3 className="text-sm font-black text-fg">{tx('Telegram для приза', 'Telegram for the prize')}</h3>
            <p className="mt-1 text-xs text-muted">
              {tx('Если выиграешь, приз придёт на этот аккаунт.', 'If you win, the prize is sent to this account.')}
            </p>
            <div className="mt-3 flex gap-2">
              <input
                value={telegram}
                onChange={(e) => setTelegram(e.target.value)}
                placeholder="@username"
                maxLength={33}
                spellCheck={false}
                className={field}
              />
              <button
                disabled={busy || !telegram.trim()}
                onClick={() => void run(() => window.soundhub.social.setContestTelegram(telegram), tx('Сохранено', 'Saved'))}
                className="accent-btn flex h-10 items-center gap-2 rounded-xl px-4 text-sm font-bold disabled:opacity-50"
              >
                <Send size={15} /> {tx('Сохранить', 'Save')}
              </button>
            </div>
          </div>

          {(mine.invitedBy || mine.canSetInviter) && (
            <div className={card}>
              <h3 className="text-sm font-black text-fg">{tx('Кто тебя пригласил', 'Who invited you')}</h3>
              {mine.invitedBy ? (
                <p className="mt-2 text-sm text-muted">{tx('Тебя пригласил @{0}', 'Invited by @{0}', mine.invitedBy)}</p>
              ) : (
                <div className="mt-3 flex gap-2">
                  <input
                    value={inviter}
                    onChange={(e) => setInviter(e.target.value)}
                    placeholder={tx('Ник друга', "Friend's username")}
                    maxLength={25}
                    spellCheck={false}
                    className={field}
                  />
                  <button
                    disabled={busy || !inviter.trim()}
                    onClick={() => void run(() => window.soundhub.social.setInviter(inviter), tx('Сохранено', 'Saved'))}
                    className="accent-btn h-10 rounded-xl px-4 text-sm font-bold disabled:opacity-50"
                  >
                    {tx('Сохранить', 'Save')}
                  </button>
                </div>
              )}
            </div>
          )}
        </>
      )}
    </section>
  )
}
