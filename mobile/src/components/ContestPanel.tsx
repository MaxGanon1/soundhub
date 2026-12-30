import * as Clipboard from 'expo-clipboard'
import { Gift, Share2, Ticket, Trophy, Users } from 'lucide-react-native'
import React, { useEffect, useState } from 'react'
import { ActivityIndicator, Share, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native'
import { localeTag, tx } from '../lib/i18n'
import { inviteLink, type ReferralState } from '../lib/referral'
import { mobileSocial } from '../lib/social'
import { useSocial } from '../store/social'
import { useColors } from '../store/theme'
import { FramedAvatar } from './UserBadges'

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
  const c = useColors()
  const me = useSocial((s) => s.status?.profile)
  const signedIn = useSocial((s) => Boolean(s.status?.signedIn))
  const [state, setState] = useState<ReferralState | null>(null)
  const [inviter, setInviter] = useState('')
  const [telegram, setTelegram] = useState('')
  const [busy, setBusy] = useState(false)
  const [note, setNote] = useState<{ text: string; bad: boolean } | null>(null)

  const load = (): Promise<void> =>
    mobileSocial
      .getReferralState()
      .then((s) => {
        setState(s)
        setTelegram(s.me?.telegram ? '@' + s.me.telegram : '')
      })
      .catch((e) => setNote({ text: (e as Error).message, bad: true }))

  useEffect(() => {
    void load()
  }, [signedIn])

  const run = async (job: () => Promise<void>, done: string): Promise<void> => {
    setBusy(true)
    try {
      await job()
      setNote({ text: done, bad: false })
      await load()
    } catch (e) {
      setNote({ text: referralError((e as Error).message), bad: true })
    } finally {
      setBusy(false)
    }
  }

  if (!state) {
    return note ? (
      <Text style={{ color: c.muted, textAlign: 'center', marginTop: 24, fontSize: 13 }}>{note.text}</Text>
    ) : (
      <ActivityIndicator color={c.accent} style={{ marginTop: 32 }} />
    )
  }

  const ct = state.contest
  const mine = state.me
  const link = me?.username ? inviteLink(me.username) : ''
  const now = Date.now()
  const phase = !ct ? 'none' : ct.drawn || now >= Date.parse(ct.endsAt) ? 'over' : now < Date.parse(ct.startsAt) ? 'soon' : 'live'
  const card = [styles.card, { backgroundColor: c.surface, borderColor: c.border }]
  const title = { color: c.fg, fontSize: 14, fontWeight: '900' as const }
  const small = { color: c.muted, fontSize: 12, lineHeight: 17 }
  const input = [styles.input, { backgroundColor: c.surface2, color: c.fg, borderColor: c.border }]
  const btn = [styles.btn, { backgroundColor: c.accent, opacity: busy ? 0.5 : 1 }]
  const btnText = { color: c.onAccent, fontSize: 13, fontWeight: '800' as const }

  return (
    <View style={{ gap: 10 }}>
      {ct && (
        <View style={card}>
          <View style={styles.row}>
            <Gift size={17} color={c.accent} />
            <Text style={[title, { fontSize: 16, flex: 1 }]}>{tx('Конкурс «Пригласи друга»', 'Contest: invite a friend')}</Text>
          </View>
          <Text style={[small, { color: c.fg, fontWeight: '700', marginTop: 4 }]}>
            {day(ct.startsAt)} — {day(new Date(Date.parse(ct.endsAt) - 1000).toISOString())}
          </Text>
          <Text style={[small, { marginTop: 6 }]}>
            {tx(
              'Розыгрыш среди всех, кто пригласил хотя бы одного друга. Один человек — один билет. Победителей случайно выбирает сервер.',
              'A draw among everyone who invited at least one friend. One person, one ticket. The server picks the winners at random.'
            )}
          </Text>
          <Text style={[styles.prize, { backgroundColor: 'rgba(251,191,36,0.12)', color: '#fcd34d' }]}>
            🥇 {tx('1 место — NFT-подарок в Telegram', '1st place: an NFT gift in Telegram')}
          </Text>
          <Text style={[styles.prize, { backgroundColor: c.surface2, color: c.fg }]}>
            🧸 {tx('2–6 места — мишка в Telegram', '2nd to 6th place: a teddy bear in Telegram')}
          </Text>
          <View style={[styles.row, { marginTop: 10 }]}>
            <Users size={13} color={c.muted} />
            <Text style={small}>
              {tx('Участников: {0}', 'Participants: {0}', ct.participants)}
              {phase === 'soon' ? '  ·  ' + tx('Начало {0}', 'Starts on {0}', day(ct.startsAt)) : ''}
              {phase === 'over' ? '  ·  ' + tx('Конкурс закончился', 'The contest is over') : ''}
            </Text>
          </View>
        </View>
      )}

      {ct && phase === 'over' && (
        <View style={card}>
          <View style={styles.row}>
            <Trophy size={15} color="#fcd34d" />
            <Text style={title}>{tx('Победители', 'Winners')}</Text>
          </View>
          {ct.winners.length === 0 ? (
            <Text style={[small, { marginTop: 6 }]}>
              {ct.drawn ? tx('Никто не участвовал', 'Nobody took part') : tx('Скоро появятся', 'Coming soon')}
            </Text>
          ) : (
            ct.winners.map((w) => (
              <TouchableOpacity
                key={w.userId}
                onPress={() => useSocial.getState().requestNavSocial(w.userId, 'profile')}
                style={[styles.row, { marginTop: 10 }]}
              >
                <Text style={{ width: 26, textAlign: 'center', fontSize: 16 }}>{w.place === 1 ? '🥇' : '🧸'}</Text>
                <FramedAvatar src={w.avatarData} name={w.displayName} size={34} />
                <View style={{ flex: 1 }}>
                  <Text numberOfLines={1} style={{ color: c.fg, fontSize: 13, fontWeight: '800' }}>{w.displayName}</Text>
                  <Text numberOfLines={1} style={small}>@{w.username}</Text>
                </View>
              </TouchableOpacity>
            ))
          )}
        </View>
      )}

      {!signedIn || !mine ? (
        <View style={card}>
          <Text style={small}>{tx('Войди в аккаунт, чтобы приглашать друзей', 'Sign in to invite friends')}</Text>
        </View>
      ) : (
        <>
          <View style={card}>
            <Text style={title}>{tx('Твоя ссылка для друзей', 'Your link for friends')}</Text>
            <Text selectable style={[styles.link, { backgroundColor: c.surface2, color: c.fg }]}>{link}</Text>
            <View style={[styles.row, { marginTop: 8 }]}>
              <TouchableOpacity style={[btn, { flex: 1 }]} onPress={() => void Share.share({ message: link })}>
                <Share2 size={14} color={c.onAccent} />
                <Text style={btnText}>{tx('Поделиться', 'Share')}</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.btn, { flex: 1, backgroundColor: c.surface2 }]}
                onPress={() => {
                  void Clipboard.setStringAsync(link)
                  setNote({ text: tx('Скопировано', 'Copied'), bad: false })
                }}
              >
                <Text style={{ color: c.fg, fontSize: 13, fontWeight: '800' }}>{tx('Скопировать', 'Copy')}</Text>
              </TouchableOpacity>
            </View>
            <Text style={[small, { marginTop: 10 }]}>
              {'1. ' + tx('Отправь ссылку другу.', 'Send the link to a friend.') + '\n2. ' +
                tx(
                  'Друг ставит SoundHub, регистрируется и вписывает твой ник: @{0}.',
                  'The friend installs SoundHub, signs up and enters your username: @{0}.',
                  me?.username ?? ''
                ) + '\n3. ' +
                tx(
                  'Когда друг послушает музыку 10 минут, вы оба получите по 600 поинтов, а ты — билет на розыгрыш.',
                  'Once the friend has listened to music for 10 minutes, you both get 600 points and you get a ticket for the draw.'
                )}
            </Text>
            <View style={[styles.row, { marginTop: 10 }]}>
              <Ticket size={14} color={mine.hasTicket ? '#6ee7b7' : c.muted} />
              <Text style={{ color: mine.hasTicket ? '#6ee7b7' : c.muted, fontSize: 12, fontWeight: '800' }}>
                {mine.hasTicket ? tx('У тебя есть билет', 'You have a ticket') : tx('Билета пока нет', 'No ticket yet')}
              </Text>
            </View>
            <Text style={[small, { color: c.fg, marginTop: 6 }]}>
              {tx('Засчитано друзей: {0}', 'Friends counted: {0}', mine.counted)}
              {mine.pending > 0 ? '\n' + tx('Ещё не дослушали 10 минут: {0}', 'Not at 10 minutes yet: {0}', mine.pending) : ''}
            </Text>
            <Text style={[small, { fontSize: 11, marginTop: 8 }]}>
              {tx(
                'Поинты за приглашение даются за первых 10 друзей. Билет даёт друг, засчитанный в дни конкурса.',
                'Invite points are given for the first 10 friends. A ticket comes from a friend counted during the contest dates.'
              )}
            </Text>
          </View>

          <View style={card}>
            <Text style={title}>{tx('Telegram для приза', 'Telegram for the prize')}</Text>
            <Text style={[small, { marginTop: 2 }]}>
              {tx('Если выиграешь, приз придёт на этот аккаунт.', 'If you win, the prize is sent to this account.')}
            </Text>
            <View style={[styles.row, { marginTop: 8 }]}>
              <TextInput
                value={telegram}
                onChangeText={setTelegram}
                autoCapitalize="none"
                autoCorrect={false}
                maxLength={33}
                placeholder="@username"
                placeholderTextColor={c.muted}
                style={input}
              />
              <TouchableOpacity
                disabled={busy || !telegram.trim()}
                style={btn}
                onPress={() => void run(() => mobileSocial.setContestTelegram(telegram), tx('Сохранено', 'Saved'))}
              >
                <Text style={btnText}>{tx('Сохранить', 'Save')}</Text>
              </TouchableOpacity>
            </View>
          </View>

          {(mine.invitedBy || mine.canSetInviter) && (
            <View style={card}>
              <Text style={title}>{tx('Кто тебя пригласил', 'Who invited you')}</Text>
              {mine.invitedBy ? (
                <Text style={[small, { marginTop: 4 }]}>{tx('Тебя пригласил @{0}', 'Invited by @{0}', mine.invitedBy)}</Text>
              ) : (
                <View style={[styles.row, { marginTop: 8 }]}>
                  <TextInput
                    value={inviter}
                    onChangeText={setInviter}
                    autoCapitalize="none"
                    autoCorrect={false}
                    maxLength={25}
                    placeholder={tx('Ник друга', "Friend's username")}
                    placeholderTextColor={c.muted}
                    style={input}
                  />
                  <TouchableOpacity
                    disabled={busy || !inviter.trim()}
                    style={btn}
                    onPress={() => void run(() => mobileSocial.setInviter(inviter), tx('Сохранено', 'Saved'))}
                  >
                    <Text style={btnText}>{tx('Сохранить', 'Save')}</Text>
                  </TouchableOpacity>
                </View>
              )}
            </View>
          )}
        </>
      )}
      {note && (
        <Text style={{ color: note.bad ? '#f87171' : '#6ee7b7', textAlign: 'center', fontSize: 12, fontWeight: '700' }}>
          {note.text}
        </Text>
      )}
    </View>
  )
}

const styles = StyleSheet.create({
  card: { borderRadius: 12, borderWidth: 1, padding: 14 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  prize: { borderRadius: 10, paddingHorizontal: 12, paddingVertical: 9, fontSize: 13, fontWeight: '800', marginTop: 8, overflow: 'hidden' },
  link: { borderRadius: 8, paddingHorizontal: 10, paddingVertical: 9, fontSize: 12, marginTop: 8, overflow: 'hidden' },
  input: { flex: 1, borderRadius: 8, borderWidth: 1, paddingHorizontal: 12, paddingVertical: 8, fontSize: 13 },
  btn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, borderRadius: 8, paddingHorizontal: 14, paddingVertical: 10 }
})
