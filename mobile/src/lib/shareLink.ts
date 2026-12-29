import { Share } from 'react-native'
import { useLibrary } from '../store/library'
import { usePlayer } from '../store/player'
import { showSnack } from '../store/snack'
import type { SharedTrackPayload, Track } from '../types'
import { tx } from './i18n'
import { parseShareId, SHARED_PREFIX, shareLink } from './sharedPlaylist'
import { mobileSocial } from './social'

export const isSharedId = (id: string): boolean => id.startsWith(SHARED_PREFIX)

/** A typed text counts as a playlist link only when it looks like one; a bare word stays a search */
export const shareIdFromLink = (input: string): string | null =>
  /soundhubapp\.com\/p\b|^\s*soundhub:\/\/playlist\//i.test(input) ? parseShareId(input) : null

const message = (e: unknown): string => String((e as Error)?.message || e)

/** Loads the playlist behind a link and shows it read-only. Takes a link, a soundhub:// address or the id. */
export async function openSharedPlaylist(input: string): Promise<void> {
  const id = parseShareId(input)
  if (!id) return showSnack(tx('Это не ссылка на плейлист SoundHub', 'This is not a SoundHub playlist link'))
  try {
    const pl = await mobileSocial.getSharedPlaylist(id)
    if (!pl) return showSnack(tx('Плейлист по этой ссылке не найден. Возможно, его удалили.', 'No playlist behind this link. It may have been removed.'))
    const tracks: Track[] = pl.tracks.map((t) => ({ ...t, addedAt: Date.now() }) as Track)
    usePlayer.getState().openDetail({
      kind: 'collection',
      collectionType: 'custom',
      id: SHARED_PREFIX + pl.id,
      title: pl.name,
      subtitle: pl.ownerName || (pl.ownerUsername ? '@' + pl.ownerUsername : undefined),
      cover: pl.cover ?? tracks.find((t) => t.cover)?.cover,
      tracks
    })
  } catch (e) {
    showSnack(message(e))
  }
}

/** "Save to my library": an ordinary playlist of the user's own */
export function saveSharedCopy(name: string, tracks: Track[], cover?: string): string {
  const lib = useLibrary.getState()
  lib.rememberTracks(tracks)
  return lib.createPlaylist(name, tracks.map((t) => t.id), cover)
}

/** Makes (or refreshes) the link of the user's playlist and opens the system share sheet with it */
export async function sharePlaylistLink(playlistId: string): Promise<void> {
  const lib = useLibrary.getState()
  const pl = lib.playlists.find((p) => p.id === playlistId)
  if (!pl) return
  const tracks: SharedTrackPayload[] = []
  for (const id of pl.trackIds) {
    const t = lib.tracksById[id]
    if (t && (t.source === 'youtube' || t.source === 'soundcloud' || t.source === 'spotify'))
      tracks.push({ id: t.id, source: t.source, title: t.title, artist: t.artist, cover: t.cover, sourceUrl: t.sourceUrl, duration: Math.round(t.duration || 0) })
  }
  if (!tracks.length) return showSnack(tx('В плейлисте пока нет песен', 'This playlist has no songs yet'))
  try {
    const shareId = await mobileSocial.sharePlaylist({ shareId: pl.shareId, name: pl.name, cover: pl.cover, tracks })
    // the link id is kept on this device only, so it does not touch updatedAt and does not sync
    useLibrary.setState((s) => ({ playlists: s.playlists.map((p) => (p.id === playlistId ? { ...p, shareId } : p)) }))
    await Share.share({ message: shareLink(shareId) })
  } catch (e) {
    showSnack(message(e))
  }
}
