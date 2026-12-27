import AsyncStorage from '@react-native-async-storage/async-storage'
import { create } from 'zustand'
import type { PageMessage, SpotifyRequest } from '../lib/spotifyPage'

export type SpotifyResult = Extract<PageMessage, { type: 'done' }>
export type SpotifyJob = { id: number; req: SpotifyRequest; progress: (loaded: number, total: number) => void; resolve: (r: SpotifyResult) => void; reject: (e: Error) => void }

const SIGNED_KEY = 'soundhub_spotify_signed_in'
const LOAD_TIMEOUT_MS = 45_000

interface SpotifyWebState {
  signedIn: boolean
  loginOpen: boolean
  signingOut: boolean
  /** The hidden page works on one list at a time. */
  job: SpotifyJob | null
  /** How much of the current list has arrived. */
  progress: { loaded: number; total: number } | null
}

export const useSpotifyWeb = create<SpotifyWebState>()(() => ({ signedIn: false, loginOpen: false, signingOut: false, job: null, progress: null }))

void AsyncStorage.getItem(SIGNED_KEY).then((v) => useSpotifyWeb.setState({ signedIn: v === '1' }), () => undefined)

export function setSpotifySignedIn(signedIn: boolean): void {
  useSpotifyWeb.setState({ signedIn, loginOpen: false, signingOut: !signedIn })
  void AsyncStorage.setItem(SIGNED_KEY, signedIn ? '1' : '0').catch(() => undefined)
}

let nextId = 1
let chain: Promise<unknown> = Promise.resolve()

/** Opens Spotify's page in a hidden web view (SpotifyWebHost) and collects the whole list. */
export function loadSpotifyList(req: SpotifyRequest): Promise<SpotifyResult> {
  const run = (): Promise<SpotifyResult> =>
    new Promise<SpotifyResult>((resolve, reject) => {
      const wait = (): ReturnType<typeof setTimeout> => setTimeout(() => reject(new Error('timeout')), LOAD_TIMEOUT_MS)
      let timer = wait()
      // a long list may take minutes: only silence counts as a failure
      const progress = (loaded: number, total: number): void => {
        clearTimeout(timer)
        timer = wait()
        useSpotifyWeb.setState({ progress: { loaded, total } })
      }
      const end = <T,>(fn: (v: T) => void) => (v: T): void => {
        clearTimeout(timer)
        fn(v)
      }
      useSpotifyWeb.setState({ job: { id: nextId++, req, progress, resolve: end(resolve), reject: end(reject) } })
    }).finally(() => useSpotifyWeb.setState({ job: null, progress: null }))
  const result = chain.then(run, run)
  chain = result.catch(() => undefined)
  return result
}
