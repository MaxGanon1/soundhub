import { parseShareId, SHARED_PREFIX, shareLink, type SharedPlaylist } from '@shared/sharedPlaylist'
import type { SharedTrackPayload, Track } from '@shared/types'
import { useLibrary } from '@renderer/store/library'
import { sharedPayloadToTrack, toSharedTrack } from '@renderer/store/social'
import { toast, useUI } from '@renderer/store/ui'
import type { Collection } from './collections'
import { plural } from './format'
import { tx } from './i18n'

// Playlists opened by a link live only here until the user saves a copy
const opened = new Map<string, Collection>()

export const isSharedId = (id: string): boolean => id.startsWith(SHARED_PREFIX)
export const sharedCollection = (id: string): Collection | undefined => opened.get(id)

/** A pasted text counts as a playlist link only when it looks like one; a bare word stays a search */
export const shareIdFromLink = (input: string): string | null =>
  /soundhubapp\.com\/p\b|^\s*soundhub:\/\/playlist\//i.test(input) ? parseShareId(input) : null

const message = (e: unknown): string => String((e as Error)?.message || e).replace(/^Error invoking remote method '[^']+': (Error: )?/, '')

function toCollection(pl: SharedPlaylist): Collection {
  const tracks = pl.tracks.map(sharedPayloadToTrack)
  const sources = new Set(tracks.map((t) => t.source))
  const by = pl.ownerName || (pl.ownerUsername ? '@' + pl.ownerUsername : '')
  return {
    id: SHARED_PREFIX + pl.id,
    kind: 'playlist',
    auto: true,
    name: pl.name,
    subtitle: [by, plural(tracks.length, 'track')].filter(Boolean).join(' · '),
    cover: pl.cover ?? tracks.find((t) => t.cover)?.cover,
    source: sources.size === 1 ? [...sources][0] : 'mixed',
    tracks,
    updatedAt: 0
  }
}

/** Loads the playlist behind a link and shows it. Takes a link, a soundhub:// address or the id. */
export async function openSharedPlaylist(input: string): Promise<void> {
  const id = parseShareId(input)
  if (!id) {
    toast(tx('Это не ссылка на плейлист SoundHub', 'This is not a SoundHub playlist link'), 'error')
    return
  }
  try {
    const pl = await window.soundhub.social.getSharedPlaylist(id)
    if (!pl) {
      toast(tx('Плейлист по этой ссылке не найден. Возможно, его удалили.', 'No playlist behind this link. It may have been removed.'), 'error')
      return
    }
    const c = toCollection(pl)
    opened.set(c.id, c)
    useUI.getState().navigate({ name: 'collection', id: c.id })
  } catch (e) {
    toast(message(e), 'error')
  }
}

/** "Save to my library": an ordinary playlist of the user's own. Saving the same link again refreshes that copy. */
export function saveSharedCopy(c: Collection): string {
  const lib = useLibrary.getState()
  lib.rememberTracks(c.tracks)
  return lib.createPlaylist(c.name, c.tracks.map((t) => t.id), { cover: c.cover, sourceUrl: shareLink(c.id.slice(SHARED_PREFIX.length)) })
}

/** Makes (or refreshes) the link of the user's playlist and copies it. Files from this computer cannot be shared. */
export async function sharePlaylistLink(playlistId: string): Promise<void> {
  const lib = useLibrary.getState()
  const pl = lib.playlists.find((p) => p.id === playlistId)
  if (!pl) return
  const all = pl.trackIds.map((id) => lib.byId[id] ?? lib.remoteTracks[id]).filter((t): t is Track => Boolean(t))
  const tracks = all.map(toSharedTrack).filter((t): t is SharedTrackPayload => Boolean(t))
  const skipped = pl.trackIds.length - tracks.length
  if (!tracks.length) {
    toast(tx('В плейлисте нет песен, которыми можно поделиться: файлы с компьютера в ссылку не попадают', 'Nothing to share here: files from this computer cannot go into a link'), 'error')
    return
  }
  try {
    const shareId = await window.soundhub.social.sharePlaylist({ shareId: pl.shareId, name: pl.name, cover: pl.cover, tracks })
    // the link id is kept on this device only, so it does not touch updatedAt and does not sync
    useLibrary.setState((s) => ({ playlists: s.playlists.map((p) => (p.id === playlistId ? { ...p, shareId } : p)) }))
    await navigator.clipboard.writeText(shareLink(shareId))
    toast(
      skipped > 0
        ? tx('Ссылка скопирована. Файлы с компьютера в неё не попали: {0}', 'Link copied. Files from this computer were left out: {0}', skipped)
        : tx('Ссылка на плейлист скопирована', 'Playlist link copied'),
      'success'
    )
  } catch (e) {
    toast(message(e), 'error')
  }
}
