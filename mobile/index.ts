import 'react-native-url-polyfill/auto'
import * as ExpoCrypto from 'expo-crypto'

if (typeof globalThis.crypto === 'undefined') {
  ;(globalThis as unknown as { crypto: Record<string, unknown> }).crypto = {}
}
if (typeof globalThis.crypto.getRandomValues !== 'function') {
  ;(
    globalThis.crypto as unknown as { getRandomValues: <T extends ArrayBufferView>(arr: T) => T }
  ).getRandomValues = <T extends ArrayBufferView>(arr: T): T => {
    if (typeof ExpoCrypto.getRandomValues === 'function') {
      return ExpoCrypto.getRandomValues(arr as unknown as Uint8Array) as unknown as T
    }
    const bytes = ExpoCrypto.getRandomBytes(arr.byteLength)
    new Uint8Array(arr.buffer, arr.byteOffset, arr.byteLength).set(bytes)
    return arr
  }
}

import { registerRootComponent } from 'expo'
import TrackPlayer from 'react-native-track-player'
import App from './App'
import { playbackService } from './src/lib/playbackService'

TrackPlayer.registerPlaybackService(() => playbackService)
registerRootComponent(App)
