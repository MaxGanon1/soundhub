import { Heart, ListPlus, ListStart, Music2, Repeat, Send, X } from 'lucide-react-native'
import React, { useState } from 'react'
import { Image, Modal, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native'
import { findSoundCloudMatches } from '../lib/soundcloud'
import { findYouTubeMatches } from '../lib/ytmusic'
import { useLibrary } from '../store/library'
import { usePlayer } from '../store/player'
import { useSocial } from '../store/social'
import { useColors, useTheme } from '../store/theme'
import type { MatchCandidate } from '../types'

export function TrackActionSheet(): JSX.Element | null {
  const c = useColors()
  const ru = useTheme((s) => s.lang) === 'ru'
  const track = usePlayer((s) => s.actionTrack)
  const close = () => usePlayer.getState().setActionTrack(null)
  const liked = useLibrary((s) => (track ? s.likedIds.includes(track.id) : false))
  const playlists = useLibrary((s) => s.playlists)
  const signedIn = useSocial((s) => Boolean(s.status?.signedIn))
  const [matches, setMatches] = useState<MatchCandidate[] | null>(null)
  const [loadingMatch, setLoadingMatch] = useState(false)

  if (!track) return null

  const loadMatches = async (): Promise<void> => {
    setLoadingMatch(true)
    try {
      const [sc, yt] = await Promise.all([
        findSoundCloudMatches(track.title, track.artist, track.duration, 4).catch(() => []),
        findYouTubeMatches(track.title, track.artist, track.duration, 4).catch(() => [])
      ])
      setMatches([...yt, ...sc])
    } finally {
      setLoadingMatch(false)
    }
  }

  return (
    <Modal visible transparent animationType="slide" onRequestClose={close}>
      <TouchableOpacity style={styles.backdrop} activeOpacity={1} onPress={close}>
        <TouchableOpacity
          activeOpacity={1}
          style={[styles.sheet, { backgroundColor: c.surface, borderColor: c.border }]}
        >
          <View style={styles.header}>
            {track.cover ? (
              <Image source={{ uri: track.cover }} style={styles.cover} />
            ) : (
              <View style={[styles.cover, { backgroundColor: c.surface2, alignItems: 'center', justifyContent: 'center' }]}>
                <Music2 size={20} color={c.muted} />
              </View>
            )}
            <View style={{ flex: 1 }}>
              <Text numberOfLines={1} style={[styles.title, { color: c.fg }]}>{track.title}</Text>
              <Text numberOfLines={1} style={{ color: c.muted, fontSize: 12 }}>{track.artist}</Text>
            </View>
            <TouchableOpacity onPress={close}>
              <X size={20} color={c.muted} />
            </TouchableOpacity>
          </View>

          <ScrollView style={{ maxHeight: 380 }}>
            {matches ? (
              <View style={{ gap: 6, marginTop: 8 }}>
                <Text style={{ color: c.muted, fontSize: 12, fontWeight: '700', marginBottom: 4 }}>
                  {ru ? 'Выбрать версию аудио (YT / SC)' : 'Pick audio version (YT / SC)'}
                </Text>
                {matches.map((m) => (
                  <TouchableOpacity
                    key={`${m.source}:${m.sourceUrl}`}
                    style={[styles.item, { backgroundColor: c.surface2, borderRadius: 12 }]}
                    onPress={() => {
                      void usePlayer.getState().switchTrackMatch(track, m)
                      setMatches(null)
                      close()
                    }}
                  >
                    <Text style={{ color: m.source === 'youtube' ? '#ff3b5c' : '#ff7a1a', fontWeight: '800', fontSize: 11 }}>
                      {m.source === 'youtube' ? 'YT' : 'SC'}
                    </Text>
                    <View style={{ flex: 1 }}>
                      <Text numberOfLines={1} style={{ color: c.fg, fontSize: 13, fontWeight: '600' }}>{m.title}</Text>
                      <Text numberOfLines={1} style={{ color: c.muted, fontSize: 11 }}>{m.artist}</Text>
                    </View>
                  </TouchableOpacity>
                ))}
                <TouchableOpacity onPress={() => setMatches(null)} style={styles.item}>
                  <Text style={{ color: c.muted, fontSize: 13 }}>{ru ? 'Назад' : 'Back'}</Text>
                </TouchableOpacity>
              </View>
            ) : (
              <>
                <TouchableOpacity
                  style={styles.item}
                  onPress={() => {
                    useLibrary.getState().toggleLike(track)
                    close()
                  }}
                >
                  <Heart size={19} color={liked ? c.accent : c.fg} fill={liked ? c.accent : 'none'} />
                  <Text style={[styles.itemText, { color: c.fg }]}>
                    {liked ? (ru ? 'Убрать из любимых' : 'Remove from Liked') : ru ? 'Добавить в любимые' : 'Like track'}
                  </Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={styles.item}
                  onPress={() => {
                    usePlayer.getState().playNext(track)
                    close()
                  }}
                >
                  <ListStart size={19} color={c.fg} />
                  <Text style={[styles.itemText, { color: c.fg }]}>
                    {ru ? 'Включить следующим' : 'Play next'}
                  </Text>
                </TouchableOpacity>
                <TouchableOpacity style={styles.item} onPress={() => void loadMatches()}>
                  <Repeat size={19} color={c.fg} />
                  <Text style={[styles.itemText, { color: c.fg }]}>
                    {loadingMatch
                      ? ru ? 'Ищем версии…' : 'Searching versions…'
                      : ru ? 'Переключить версию (YT Music ↔ SoundCloud)' : 'Switch version (YT Music ↔ SoundCloud)'}
                  </Text>
                </TouchableOpacity>
                {signedIn && (
                  <TouchableOpacity
                    style={styles.item}
                    onPress={() => {
                      useSocial.getState().openShareTrack(track)
                      close()
                    }}
                  >
                    <Send size={19} color={c.accent} />
                    <Text style={[styles.itemText, { color: c.fg }]}>
                      {ru ? 'Отправить другу в чат (E2EE)' : 'Send to friend (E2EE)'}
                    </Text>
                  </TouchableOpacity>
                )}
                {playlists.map((pl) => (
                  <TouchableOpacity
                    key={pl.id}
                    style={styles.item}
                    onPress={() => {
                      useLibrary.getState().addToPlaylist(pl.id, track)
                      close()
                    }}
                  >
                    <ListPlus size={19} color={c.muted} />
                    <Text style={[styles.itemText, { color: c.fg }]}>
                      {ru ? `В плейлист «${pl.name}»` : `Add to "${pl.name}"`}
                    </Text>
                  </TouchableOpacity>
                ))}
              </>
            )}
          </ScrollView>
        </TouchableOpacity>
      </TouchableOpacity>
    </Modal>
  )
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.62)',
    justifyContent: 'flex-end'
  },
  sheet: {
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    borderWidth: 1,
    padding: 18,
    paddingBottom: 28
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingBottom: 14,
    marginBottom: 6
  },
  cover: {
    width: 48,
    height: 48,
    borderRadius: 10
  },
  title: {
    fontSize: 16,
    fontWeight: '700'
  },
  item: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    paddingVertical: 13,
    paddingHorizontal: 8
  },
  itemText: {
    fontSize: 15,
    fontWeight: '500'
  }
})
