import AsyncStorage from '@react-native-async-storage/async-storage'
import * as SecureStore from 'expo-secure-store'
import { create } from 'zustand'

export type WebService = 'soundcloud' | 'youtube'

const SC_KEY = 'soundhub_soundcloud_token'
const YT_KEY = 'soundhub_youtube_signed_in'
const REQUEST_TIMEOUT_MS = 30_000
const IDLE_MS = 60_000

interface AccountsState {
  /** SoundCloud's own session token, read from its page after sign-in. */
  scToken: string | null
  ytSignedIn: boolean
  /** Sign-in screen that is open now. */
  login: WebService | null
  /** Sign-out page that is loading now. */
  signingOut: WebService | null
  /** The hidden YouTube Music page is needed. */
  ytPage: boolean
}

export const useAccounts = create<AccountsState>()(() => ({ scToken: null, ytSignedIn: false, login: null, signingOut: null, ytPage: false }))

void SecureStore.getItemAsync(SC_KEY).then((v) => v && useAccounts.setState({ scToken: v }), () => undefined)
void AsyncStorage.getItem(YT_KEY).then((v) => v === '1' && useAccounts.setState({ ytSignedIn: true }), () => undefined)

/** Token the server has refused; the sign-in page may still hold it in its cookie for a moment. */
let refusedToken: string | null = null

export function saveSoundCloudToken(token: string): void {
  if (!token || token === refusedToken) return
  useAccounts.setState({ scToken: token, login: null })
  void SecureStore.setItemAsync(SC_KEY, token).catch(() => undefined)
}

export function dropSoundCloudToken(): void {
  refusedToken = useAccounts.getState().scToken
  useAccounts.setState({ scToken: null })
  void SecureStore.deleteItemAsync(SC_KEY).catch(() => undefined)
}

export function setYouTubeSignedIn(on: boolean): void {
  useAccounts.setState({ ytSignedIn: on, login: null })
  void AsyncStorage.setItem(YT_KEY, on ? '1' : '0').catch(() => undefined)
}

export function signOut(service: WebService): void {
  if (service === 'soundcloud') dropSoundCloudToken()
  else setYouTubeSignedIn(false)
  useAccounts.setState({ signingOut: service, ytPage: false })
}

/* YouTube Music: requests run inside its own page, where the sign-in lives. */

type Pending = { js: string; resolve: (v: unknown) => void; reject: (e: Error) => void }
const pending = new Map<number, Pending>()
let nextId = 1
let inject: ((js: string) => void) | null = null
let idle: ReturnType<typeof setTimeout> | null = null

export function ytPageReady(run: ((js: string) => void) | null): void {
  inject = run
  if (run) for (const p of pending.values()) run(p.js)
}

export function ytPageMessage(raw: string): void {
  try {
    const msg = JSON.parse(raw) as { id: number; data?: unknown; error?: string }
    const p = pending.get(msg.id)
    if (!p) return
    if (msg.error) p.reject(new Error(msg.error))
    else p.resolve(msg.data)
  } catch {
    /* not ours */
  }
}

export const ytRequestScript = (id: number, body: Record<string, unknown>): string => `(async function () {
  var send = function (o) { o.id = ${id}; window.ReactNativeWebView.postMessage(JSON.stringify(o)) };
  try {
    var m = /(?:^|; )(?:SAPISID|__Secure-3PAPISID)=([^;]+)/.exec(document.cookie);
    if (!m) return send({ error: 'signed-out' });
    var ts = Math.floor(Date.now() / 1000), origin = 'https://music.youtube.com';
    var sum = await crypto.subtle.digest('SHA-1', new TextEncoder().encode(ts + ' ' + m[1] + ' ' + origin));
    var hash = Array.from(new Uint8Array(sum)).map(function (b) { return b.toString(16).padStart(2, '0') }).join('');
    var r = await fetch(origin + '/youtubei/v1/browse?prettyPrint=false', {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json', Authorization: 'SAPISIDHASH ' + ts + '_' + hash, 'X-Origin': origin },
      body: ${JSON.stringify(JSON.stringify({ context: { client: { clientName: 'WEB_REMIX', clientVersion: '1.20241118.01.00', hl: 'en', gl: 'US' } }, ...body }))}
    });
    if (!r.ok) return send({ error: r.status === 401 || r.status === 403 ? 'signed-out' : 'HTTP ' + r.status });
    var text = await r.text();
    // an expired sign-in is answered like a guest, without an error
    if (/"key":\\s*"logged_in",\\s*"value":\\s*"0"/.test(text)) return send({ error: 'signed-out' });
    send({ data: JSON.parse(text) });
  } catch (e) { send({ error: String(e && e.message || e) }) }
})(); true;`

export function ytBrowse(body: Record<string, unknown>): Promise<any> {
  if (idle) clearTimeout(idle)
  const id = nextId++
  return new Promise<unknown>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('timeout')), REQUEST_TIMEOUT_MS)
    const end = <T,>(fn: (v: T) => void) => (v: T): void => {
      clearTimeout(timer)
      fn(v)
    }
    const js = ytRequestScript(id, body)
    pending.set(id, { js, resolve: end(resolve), reject: end(reject) })
    useAccounts.setState({ ytPage: true })
    inject?.(js)
  })
    .catch((e: Error) => {
      if (e.message === 'signed-out') setYouTubeSignedIn(false)
      throw e
    })
    .finally(() => {
      pending.delete(id)
      if (idle) clearTimeout(idle)
      idle = setTimeout(() => useAccounts.setState({ ytPage: false }), IDLE_MS)
    })
}
