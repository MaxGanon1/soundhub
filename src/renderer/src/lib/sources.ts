import type { SourceFilter, SourceId } from '@shared/types'
import { isMac } from './format'

const LOCAL = isMac ? 'This Mac' : 'Local PC'

export interface SourceInfo {
  id: SourceId
  label: string
  short: string
  color: string
}

export const SOURCES: Record<SourceId, SourceInfo> = {
  spotify: { id: 'spotify', label: 'Spotify', short: 'Spotify', color: '#1DB954' },
  youtube: { id: 'youtube', label: 'YouTube Music', short: 'YT Music', color: '#FF0033' },
  soundcloud: { id: 'soundcloud', label: 'SoundCloud', short: 'SC', color: '#FF5500' },
  local: { id: 'local', label: LOCAL, short: 'Local', color: '#3B82F6' }
}

export const FILTERS: { id: SourceFilter; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'youtube', label: 'YouTube Music' },
  { id: 'soundcloud', label: 'SoundCloud' },
  { id: 'local', label: LOCAL }
]

export const AVAILABLE_SOURCES: SourceId[] = ['local', 'soundcloud', 'youtube', 'spotify']

export const isAvailable = (s: SourceFilter): boolean => s === 'all' || AVAILABLE_SOURCES.includes(s)

export const STAGE_NOTE: Record<Exclude<SourceId, 'local'>, string> = {
  youtube: 'Songs, remixes, covers & radio',
  soundcloud: 'Fast HLS streaming, remixes & edits',
  spotify: 'Playlists import only'
}
