import * as Clipboard from 'expo-clipboard'
import { useState } from 'react'
import { Alert, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native'
import { tx } from '../lib/i18n'
import { mobileSocial } from '../lib/social'
import { useSocial } from '../store/social'
import { useColors } from '../store/theme'

type Mode = 'password' | 'email' | 'code'

/** Settings: change the password or e-mail of the SoundHub account, or make a new recovery code. */
export function AccountCard(): JSX.Element | null {
  const c = useColors()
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
      if (mode === 'password') {
        await mobileSocial.changePassword(password, value)
        Alert.alert(tx('Пароль изменён', 'Password changed'))
        setMode(null)
      } else if (mode === 'email' && !pendingEmail) {
        setPendingEmail(await mobileSocial.requestEmailChange(password, value))
      } else if (mode === 'email') {
        const saved = await mobileSocial.confirmEmailChange(pendingEmail, value)
        Alert.alert(tx('Теперь вход по почте {0}', 'You now sign in with {0}', saved))
        setPendingEmail('')
        setMode(null)
      } else {
        setCode(await mobileSocial.newRecoveryCode(password))
      }
      setPassword('')
      setValue('')
    } catch (e) {
      Alert.alert(tx('Не получилось', 'That did not work'), String((e as Error).message || e))
    } finally {
      setBusy(false)
    }
  }
  const input = [styles.input, { backgroundColor: c.surface2, color: c.fg, borderColor: c.border }]
  const tab = (m: Mode, label: string): JSX.Element => (
    <TouchableOpacity onPress={() => open(m)} style={[styles.btn, { backgroundColor: mode === m ? c.accent : c.surface2 }]}>
      <Text style={{ color: mode === m ? c.onAccent : c.fg, fontWeight: '700', fontSize: 13 }}>{label}</Text>
    </TouchableOpacity>
  )
  const ready = (Boolean(password) || Boolean(pendingEmail)) && (mode === 'code' || Boolean(value))

  return (
    <>
      <Text style={[styles.label, { color: c.fg }]}>{tx('Аккаунт SoundHub', 'SoundHub account')}</Text>
      <View style={[styles.card, { backgroundColor: c.surface, borderColor: c.border }]}>
        <Text style={{ color: c.muted, fontSize: 13 }}>{email}</Text>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          {tab('password', tx('Сменить пароль', 'Change password'))}
          {tab('email', tx('Сменить почту', 'Change e-mail'))}
          {tab('code', tx('Новый код восстановления', 'New recovery code'))}
        </View>
        {mode && !code && (
          <>
            {mode === 'code' && (
              <Text style={{ color: c.muted, fontSize: 13, lineHeight: 18 }}>
                {tx(
                  'Старый код нигде не хранится, поэтому показать его нельзя. Можно сделать новый: старый после этого перестанет работать.',
                  'The old code is not stored anywhere, so it cannot be shown. You can make a new one: the old one stops working.'
                )}
              </Text>
            )}
            {pendingEmail ? (
              <Text style={{ color: c.muted, fontSize: 13, lineHeight: 18 }}>{tx('Код отправлен на {0}. Введи его, и почта сменится.', 'A code was sent to {0}. Enter it and the e-mail will change.', pendingEmail)}</Text>
            ) : (
              <TextInput
                value={password}
                onChangeText={setPassword}
                secureTextEntry
                autoCapitalize="none"
                placeholder={tx('Текущий пароль', 'Current password')}
                placeholderTextColor={c.muted}
                style={input}
              />
            )}
            {mode !== 'code' && (
              <TextInput
                value={value}
                onChangeText={setValue}
                secureTextEntry={mode === 'password'}
                autoCapitalize="none"
                keyboardType={pendingEmail ? 'number-pad' : mode === 'email' ? 'email-address' : 'default'}
                placeholder={mode === 'password' ? tx('Новый пароль (от 8 символов)', 'New password (8+ characters)') : pendingEmail ? tx('Код из письма', 'Code from the e-mail') : tx('Новая почта', 'New e-mail')}
                placeholderTextColor={c.muted}
                style={input}
              />
            )}
            <TouchableOpacity
              disabled={busy || !ready}
              onPress={() => void submit()}
              style={[styles.btn, { backgroundColor: c.accent, opacity: busy || !ready ? 0.5 : 1, alignSelf: 'flex-start' }]}
            >
              <Text style={{ color: c.onAccent, fontWeight: '800', fontSize: 13 }}>
                {busy ? '…' : mode === 'code' ? tx('Сделать новый код', 'Make a new code') : mode === 'email' && !pendingEmail ? tx('Прислать код', 'Send the code') : tx('Сохранить', 'Save')}
              </Text>
            </TouchableOpacity>
          </>
        )}
        {Boolean(code) && (
          <>
            <Text style={{ color: c.muted, fontSize: 13, lineHeight: 18 }}>
              {tx(
                'Запиши код и спрячь. Он нужен, чтобы открыть переписку на новом устройстве, если забудешь пароль. Второй раз его не покажут.',
                'Write the code down and keep it safe. It opens your chats on a new device if you forget the password. It will not be shown again.'
              )}
            </Text>
            <Text selectable style={[styles.code, { backgroundColor: c.surface2, color: c.fg }]}>{code}</Text>
            <TouchableOpacity
              onPress={() => void Clipboard.setStringAsync(code)}
              style={[styles.btn, { backgroundColor: c.surface2, alignSelf: 'flex-start' }]}
            >
              <Text style={{ color: c.fg, fontWeight: '700', fontSize: 13 }}>{tx('Скопировать', 'Copy')}</Text>
            </TouchableOpacity>
          </>
        )}
      </View>
    </>
  )
}

const styles = StyleSheet.create({
  label: { fontSize: 16, fontWeight: '600', marginBottom: 10, marginTop: 16 },
  card: { borderRadius: 12, borderWidth: 1, padding: 14, gap: 10 },
  btn: { height: 36, borderRadius: 99, paddingHorizontal: 14, alignItems: 'center', justifyContent: 'center' },
  input: { height: 44, borderRadius: 10, borderWidth: 1, paddingHorizontal: 12, fontSize: 15 },
  code: { borderRadius: 10, padding: 12, fontSize: 15, fontFamily: 'monospace', overflow: 'hidden' }
})
