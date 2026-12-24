import { useMemo } from 'react'
import { buildCollections, type CollectionIndex } from '@renderer/lib/collections'
import { useLibrary } from '@renderer/store/library'

export function useCollections(): CollectionIndex {
  const tracks = useLibrary((s) => s.tracks)
  const playlists = useLibrary((s) => s.playlists)
  const byId = useLibrary((s) => s.byId)
  const likedIds = useLibrary((s) => s.likedIds)
  return useMemo(() => buildCollections(tracks, playlists, byId, likedIds), [tracks, playlists, byId, likedIds])
}
