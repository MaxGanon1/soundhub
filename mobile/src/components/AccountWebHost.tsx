import { tx } from '../lib/i18n'
import { X } from 'lucide-react-native'
import React, { useEffect, useRef } from 'react'
import { Linking, Modal, Platform, StyleSheet, Text, TouchableOpacity, View } from 'react-native'
import { DialogHost } from './DialogHost'
import { appAlert } from '../store/dialog'
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context'
import { WebView } from 'react-native-webview'
import { saveSoundCloudToken, setYouTubeSignedIn, useAccounts, ytPageMessage, ytPageReady, type WebService } from '../store/accounts'
import { GoogleLoginHint, PASSWORD_URL } from './GoogleLoginHint'
import { useColors, useTheme } from '../store/theme'

const LOGIN_URL: Record<WebService, string> = {
  soundcloud: 'https://soundcloud.com/signin',
  youtube:
    'https://accounts.google.com/ServiceLogin?ltmpl=music&service=youtube&passive=true&continue=https%3A%2F%2Fwww.youtube.com%2Fsignin%3Faction_handle_signin%3Dtrue%26app%3Ddesktop%26next%3Dhttps%253A%252F%252Fmusic.youtube.com%252F'
}
const LOGOUT_URL: Record<WebService, string> = {
  soundcloud: 'https://soundcloud.com/logout',
  youtube: 'https://accounts.google.com/Logout?continue=https%3A%2F%2Fwww.youtube.com%2Flogout'
}
// A bare page of the same site: requests from it carry the sign-in, and there is no player to load
const YT_PAGE = 'https://music.youtube.com/robots.txt'
// iOS web views do not name a browser, and sign-in pages turn those away
const UA =
  Platform.OS === 'ios'
    ? 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Mobile/15E148 Safari/604.1'
    : 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/138.0.0.0 Mobile Safari/537.36'
// Android: Google turns away a web view that calls itself Chrome, so its pages get the real name
const uaFor = (service: WebService): string | undefined => (service === 'youtube' && Platform.OS === 'android' ? undefined : UA)

const SC_WATCH = `(function () {
  if (window.shWatch) return; window.shWatch = 1;
  // Google, Facebook and Apple open in a popup that has to talk back to this page; a web view shows it blank instead
  window.open = function () { window.ReactNativeWebView.postMessage('popup'); return null };
  setInterval(function () {
    var m = /(?:^|; )oauth_token=([^;]+)/.exec(document.cookie);
    if (m) window.ReactNativeWebView.postMessage(decodeURIComponent(m[1]));
  }, 700);
})(); true;`
const YT_WATCH = `(function () {
  if (window.shWatch) return; window.shWatch = 1;
  setInterval(function () {
    if (/(?:^|; )(?:SAPISID|__Secure-3PAPISID)=/.test(document.cookie)) window.ReactNativeWebView.postMessage('signed-in');
  }, 700);
})(); true;`

const explainPopup = (ru: boolean): void =>
  appAlert(
    tx('Эта кнопка здесь не работает', 'This button does not work here'),
    tx('SoundCloud открывает такой вход в отдельном окне браузера. Войди по почте и паролю. Лайки можно перенести и без входа: закрой это окно и введи свой ник SoundCloud.', 'SoundCloud opens it in a separate browser window. Use your email and password. Likes import without signing in too: close this and enter your SoundCloud username.'),
    [
      { text: tx('Задать пароль', 'Set a password'), onPress: () => void Linking.openURL(PASSWORD_URL.soundcloud) },
      { text: tx('Понятно', 'OK'), style: 'cancel' }
    ]
  )

const isFrom = (url: string, re: RegExp): boolean => re.test(url)

/** SoundCloud and YouTube Music: sign-in screens, sign-out, and the hidden page that YouTube requests run in. */
export function AccountWebHost(): JSX.Element {
  const c = useColors()
  const ru = useTheme((s) => s.lang) === 'ru'
  const { login, signingOut, ytPage } = useAccounts()
  const page = useRef<WebView>(null)
  const close = (): void => useAccounts.setState({ login: null })
  useEffect(() => {
    if (!ytPage) ytPageReady(null)
  }, [ytPage])
  const name = login === 'soundcloud' ? 'SoundCloud' : 'YouTube Music'
  return (
    <>
      {(signingOut || ytPage) && (
        <View pointerEvents="none" style={styles.hidden}>
          {signingOut && (
            <WebView key={signingOut} source={{ uri: LOGOUT_URL[signingOut] }} userAgent={uaFor(signingOut)} onLoadEnd={() => setTimeout(() => useAccounts.setState({ signingOut: null }), 2500)} />
          )}
          {ytPage && !signingOut && (
            <WebView
              ref={page}
              source={{ uri: YT_PAGE }}
              userAgent={uaFor('youtube')}
              onLoadEnd={() => ytPageReady((js) => page.current?.injectJavaScript(js))}
              onMessage={(e) => isFrom(e.nativeEvent.url, /^https:\/\/music\.youtube\.com\//) && ytPageMessage(e.nativeEvent.data)}
            />
          )}
        </View>
      )}
      <Modal visible={login !== null} animationType="slide" onRequestClose={close}>
        <SafeAreaProvider>
          <SafeAreaView style={{ flex: 1, backgroundColor: c.bg }}>
            <View style={styles.head}>
              <Text style={{ flex: 1, color: c.fg, fontSize: 17, fontWeight: '700' }}>{tx('Вход в {0}', 'Sign in to {0}', name)}</Text>
              <TouchableOpacity accessibilityLabel={tx('Закрыть', 'Close')} hitSlop={12} onPress={close}>
                <X size={24} color={c.fg} />
              </TouchableOpacity>
            </View>
            {login && <GoogleLoginHint service={login} />}
            {login && (
              <WebView
                source={{ uri: LOGIN_URL[login] }}
                userAgent={uaFor(login)}
                setSupportMultipleWindows={false}
                injectedJavaScript={login === 'soundcloud' ? SC_WATCH : YT_WATCH}
                onMessage={(e) => {
                  const { url, data } = e.nativeEvent
                  if (login === 'soundcloud') {
                    if (!isFrom(url, /^https:\/\/(?:[\w-]+\.)?soundcloud\.com\//)) return
                    if (data === 'popup') explainPopup(ru)
                    else saveSoundCloudToken(data)
                  } else if (data === 'signed-in' && isFrom(url, /^https:\/\/(?:music|www|m)\.youtube\.com\//)) setYouTubeSignedIn(true)
                }}
              />
            )}
          </SafeAreaView>
          <DialogHost />
        </SafeAreaProvider>
      </Modal>
    </>
  )
}

const styles = StyleSheet.create({
  hidden: { position: 'absolute', left: 0, top: 0, right: 0, bottom: 0, opacity: 0, zIndex: -1 },
  head: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, paddingVertical: 12 }
})
