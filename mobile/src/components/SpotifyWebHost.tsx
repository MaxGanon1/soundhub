import { X } from 'lucide-react-native'
import React from 'react'
import { Modal, Platform, StyleSheet, Text, TouchableOpacity, View } from 'react-native'
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context'
import { WebView } from 'react-native-webview'
import { spotifyPageScript, spotifyPageUrl, type PageMessage } from '../lib/spotifyPage'
import { setSpotifySignedIn, useSpotifyWeb } from '../store/spotifyWeb'
import { GoogleLoginHint } from './GoogleLoginHint'
import { useColors, useTheme } from '../store/theme'

const LOGIN_URL = 'https://accounts.spotify.com/login?continue=https%3A%2F%2Fopen.spotify.com%2F'
const LOGOUT_URL = 'https://accounts.spotify.com/logout'
// Phones get a page that only offers the Spotify app; the desktop page has the lists
const DESKTOP_UA =
  Platform.OS === 'ios'
    ? 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Safari/605.1.15'
    : 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/138.0.0.0 Safari/537.36'
const BRIDGE = 'window.shPost = function (s) { window.ReactNativeWebView.postMessage(s) };'

/** Spotify's own pages: the sign-in screen, and a hidden page that reads lists for the import. */
export function SpotifyWebHost(): JSX.Element {
  const c = useColors()
  const ru = useTheme((s) => s.lang) === 'ru'
  const { loginOpen, signingOut, job } = useSpotifyWeb()
  return (
    <>
      {(job || signingOut) && (
        <View pointerEvents="none" style={styles.hidden}>
          {signingOut ? (
            <WebView source={{ uri: LOGOUT_URL }} userAgent={DESKTOP_UA} sharedCookiesEnabled onLoadEnd={() => useSpotifyWeb.setState({ signingOut: false })} />
          ) : (
            job && (
              <WebView
                key={job.id}
                source={{ uri: spotifyPageUrl(job.req) }}
                userAgent={DESKTOP_UA}
                sharedCookiesEnabled
                mediaPlaybackRequiresUserAction
                injectedJavaScriptBeforeContentLoaded={BRIDGE + spotifyPageScript(job.req)}
                onMessage={(e) => {
                  try {
                    const msg = JSON.parse(e.nativeEvent.data) as PageMessage
                    if (msg.type === 'done') job.resolve(msg)
                    else if (msg.type === 'error') job.reject(new Error(msg.message))
                  } catch {
                    /* not ours */
                  }
                }}
                onError={() => job.reject(new Error('network'))}
              />
            )
          )}
        </View>
      )}
      <Modal visible={loginOpen} animationType="slide" onRequestClose={() => useSpotifyWeb.setState({ loginOpen: false })}>
        <SafeAreaProvider>
          <SafeAreaView style={{ flex: 1, backgroundColor: c.bg }}>
            <View style={styles.head}>
              <Text style={{ flex: 1, color: c.fg, fontSize: 17, fontWeight: '700' }}>{ru ? 'Вход в Spotify' : 'Sign in to Spotify'}</Text>
              <TouchableOpacity accessibilityLabel={ru ? 'Закрыть' : 'Close'} hitSlop={12} onPress={() => useSpotifyWeb.setState({ loginOpen: false })}>
                <X size={24} color={c.fg} />
              </TouchableOpacity>
            </View>
            <GoogleLoginHint service="spotify" />
            <WebView
              source={{ uri: LOGIN_URL }}
              userAgent={DESKTOP_UA}
              sharedCookiesEnabled
              onNavigationStateChange={(n) => {
                // Spotify returns to its player only after a successful sign-in
                if (n.url.startsWith('https://open.spotify.com') && !n.loading) setSpotifySignedIn(true)
              }}
            />
          </SafeAreaView>
        </SafeAreaProvider>
      </Modal>
    </>
  )
}

const styles = StyleSheet.create({
  // full size and in place, but invisible: a zero-size page may not load its lists
  hidden: { position: 'absolute', left: 0, top: 0, right: 0, bottom: 0, opacity: 0, zIndex: -1 },
  head: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, paddingVertical: 12 }
})
