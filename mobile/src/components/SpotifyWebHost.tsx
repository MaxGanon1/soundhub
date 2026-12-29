import { tx } from '../lib/i18n'
import { X } from 'lucide-react-native'
import React, { useEffect, useState } from 'react'
import { Modal, Platform, StyleSheet, Text, TouchableOpacity, View } from 'react-native'
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context'
import { WebView } from 'react-native-webview'
import { SPOTIFY_MAX, spotifyPageScript, spotifyPageUrl, type PageMessage } from '../lib/spotifyPage'
import { setSpotifySignedIn, useSpotifyWeb, type SpotifyJob } from '../store/spotifyWeb'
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

/**
 * The hidden page with one list. The script must be in place before the page's own code runs. iOS guarantees that;
 * Android injects it at a random moment, so there the page is downloaded first and opened with the script in its head.
 */
function ListPage({ job }: { job: SpotifyJob }): JSX.Element | null {
  const android = Platform.OS === 'android'
  const url = spotifyPageUrl(job.req)
  const script = BRIDGE + spotifyPageScript(job.req, android ? 5000 : SPOTIFY_MAX)
  const [html, setHtml] = useState<string | null>(null)
  useEffect(() => {
    if (!android) return
    fetch(url, { headers: { 'User-Agent': DESKTOP_UA } })
      .then((r) => r.text())
      .then((page) => {
        if (!/<head[^>]*>/i.test(page)) throw new Error('unexpected page')
        setHtml(page.replace(/<head[^>]*>/i, (head) => `${head}<script>${script}</script>`))
      })
      .catch((e: Error) => job.reject(e))
  }, [])
  if (android && !html) return null
  return (
    <WebView
      source={html ? { html, baseUrl: url } : { uri: url }}
      originWhitelist={['*']}
      userAgent={DESKTOP_UA}
      sharedCookiesEnabled
      mediaPlaybackRequiresUserAction
      injectedJavaScriptBeforeContentLoaded={android ? undefined : script}
      onMessage={(e) => {
        try {
          const msg = JSON.parse(e.nativeEvent.data) as PageMessage
          if (msg.type === 'done') job.resolve(msg)
          else if (msg.type === 'progress') job.progress(msg.loaded, msg.total)
          else if (msg.type === 'error') job.reject(new Error(msg.message))
        } catch {
          /* not ours */
        }
      }}
      onError={() => job.reject(new Error('network'))}
    />
  )
}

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
              <ListPage key={job.id} job={job} />
            )
          )}
        </View>
      )}
      <Modal visible={loginOpen} animationType="slide" onRequestClose={() => useSpotifyWeb.setState({ loginOpen: false })}>
        <SafeAreaProvider>
          <SafeAreaView style={{ flex: 1, backgroundColor: c.bg }}>
            <View style={styles.head}>
              <Text style={{ flex: 1, color: c.fg, fontSize: 17, fontWeight: '700' }}>{tx('Вход в Spotify', 'Sign in to Spotify')}</Text>
              <TouchableOpacity accessibilityLabel={tx('Закрыть', 'Close')} hitSlop={12} onPress={() => useSpotifyWeb.setState({ loginOpen: false })}>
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
