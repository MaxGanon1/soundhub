import { useLibrary } from './library'
import { resetPlayer } from './player'
import { useRecap } from './recap'
import { useStats } from './stats'
import { forgetWave } from './taste'
import { useUI } from './ui'

/**
 * Leaves nothing of the account on this computer: its likes, playlists, listening history, queue and searches.
 * Files from this computer and playlists made of them stay. Nothing is deleted on the server.
 */
export function clearAccountData(): void {
  resetPlayer()
  useLibrary.getState().clearAccountData()
  // not clearStats(): that one also asks the server to forget the account's listening
  useStats.setState({
    totalSeconds: 0,
    totalPlays: 0,
    artistPlays: {},
    trackPlays: {},
    sourcePlays: { youtube: 0, soundcloud: 0, local: 0, spotify: 0 },
    dailySeconds: {},
    history: []
  })
  useRecap.setState({ months: {}, others: [], sent: {}, owner: null, baselineDone: true, resetPending: false })
  forgetWave()
  useUI.getState().clearRecentSearches()
  useUI.setState({ onlineCache: null })
}
