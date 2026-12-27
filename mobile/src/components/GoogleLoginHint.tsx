import React from 'react'
import { Linking, Platform, StyleSheet, Text, TouchableOpacity, View } from 'react-native'
import { useColors, useTheme } from '../store/theme'

export const PASSWORD_URL = {
  spotify: 'https://accounts.spotify.com/password-reset',
  soundcloud: 'https://soundcloud.com/signin/forgot'
}

/** Google refuses sign-in inside Android apps, and a sign-in made in Chrome stays in Chrome. Says what works instead. */
export function GoogleLoginHint({ service }: { service: 'spotify' | 'soundcloud' | 'youtube' }): JSX.Element | null {
  const c = useColors()
  const ru = useTheme((s) => s.lang) === 'ru'
  if (Platform.OS !== 'android') return null
  return (
    <View style={[styles.box, { backgroundColor: c.surface }]}>
      <Text style={{ color: c.fg, fontSize: 14, lineHeight: 20 }}>
        {service === 'youtube'
          ? ru
            ? 'Если Google не пустит, есть два других способа: вставь ссылку на открытый плейлист или перенеси музыку в SoundHub на ПК, она появится и здесь.'
            : 'If Google refuses, paste a link to a public playlist, or import on your PC: the music shows up here too.'
          : ru
            ? 'Надёжнее всего войти по почте и паролю: кнопку Google внутри приложений часто блокируют. Если аккаунт создан через Google, сначала задай пароль на ту же почту.'
            : 'Email and password work best: the Google button is often blocked inside apps. If you signed up with Google, set a password for the same email first.'}
      </Text>
      {service !== 'youtube' && (
        <TouchableOpacity accessibilityRole="link" onPress={() => void Linking.openURL(PASSWORD_URL[service])} style={[styles.btn, { backgroundColor: c.surface2 }]}>
          <Text style={{ color: c.fg, fontSize: 14, fontWeight: '600' }}>{ru ? 'Задать пароль в браузере' : 'Set a password in the browser'}</Text>
        </TouchableOpacity>
      )}
    </View>
  )
}

const styles = StyleSheet.create({
  box: { marginHorizontal: 12, marginBottom: 10, padding: 14, borderRadius: 12, gap: 10 },
  btn: { alignSelf: 'flex-start', height: 38, paddingHorizontal: 15, borderRadius: 19, justifyContent: 'center' }
})
