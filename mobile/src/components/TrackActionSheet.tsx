import { ArrowDownCircle, Image as ImageIcon, Ban, Check, Disc3, Heart, ListPlus, ListStart, Music2, Plus, Repeat, Send, Trash2, User, X } from 'lucide-react-native'
import React, { useEffect, useMemo, useRef, useState } from 'react'
import { Animated, Image, Modal, PanResponder, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { searchAlbums } from '../lib/catalog'
import { findSoundCloudMatches } from '../lib/soundcloud'
import { findYouTubeMatches } from '../lib/ytmusic'
import { useLibrary } from '../store/library'
import { useOffline } from '../store/offline'
import { usePlayer } from '../store/player'
import { useSocial } from '../store/social'
import { mainArtist } from '../store/taste'
import { useColors, useTheme } from '../store/theme'
import type { MatchCandidate } from '../types'

export function TrackActionSheet(): JSX.Element | null {
  const c = useColors()
  const insets = useSafeAreaInsets()
  const ru = useTheme((s) => s.lang) === 'ru'
  const only = useTheme((s) => s.preferredSource)
  const track = usePlayer((s) => s.actionTrack)
  const close = () => usePlayer.getState().setActionTrack(null)
  const liked = useLibrary((s) => (track ? s.likedIds.includes(track.id) : false))
  const downloaded = useOffline((s) => (track ? Boolean(s.entries[track.id]) : false))
  const offlineJobStatus = useOffline((s) => (track ? s.queue.find((j) => j.id === track.id)?.status : undefined))
  const playlists = useLibrary((s) => s.playlists)
  const signedIn = useSocial((s) => Boolean(s.status?.signedIn))
  const [matches, setMatches] = useState<MatchCandidate[] | null>(null)
  const [loadingMatch, setLoadingMatch] = useState(false)
  const [newPlName, setNewPlName] = useState('')
  const [creatingPl, setCreatingPl] = useState(false)

  const sheetY = useRef(new Animated.Value(0)).current

  useEffect(() => {
    if (track) sheetY.setValue(0)
  }, [track, sheetY])

  const dragClose = useMemo(
    () =>
      PanResponder.create({
        onMoveShouldSetPanResponderCapture: (_, g) => g.dy > 8 && Math.abs(g.dy) > Math.abs(g.dx) * 1.15,
        onPanResponderTerminationRequest: () => false,
        onPanResponderMove: (_, g) => {
          if (g.dy > 0) sheetY.setValue(g.dy)
        },
        onPanResponderRelease: (_, g) => {
          if (g.dy > 75 || g.vy > 0.6) {
            Animated.timing(sheetY, {
              toValue: 420,
              duration: 180,
              useNativeDriver: true
            }).start(() => {
              sheetY.setValue(0)
              usePlayer.getState().setActionTrack(null)
            })
          } else {
            Animated.spring(sheetY, {
              toValue: 0,
              damping: 22,
              stiffness: 260,
              useNativeDriver: true
            }).start()
          }
        },
        onPanResponderTerminate: () => {
          Animated.spring(sheetY, { toValue: 0, useNativeDriver: true }).start()
        }
      }),
    [sheetY]
  )

  if (!track) return null

  const loadMatches = async (): Promise<void> => {
    setLoadingMatch(true)
    try {
      const [sc, yt] = await Promise.all([
        only === 'youtube' ? [] : findSoundCloudMatches(track.title, track.artist, track.duration, 4).catch(() => []),
        only === 'soundcloud' ? [] : findYouTubeMatches(track.title, track.artist, track.duration, 4).catch(() => [])
      ])
      setMatches([...yt, ...sc])
    } finally {
      setLoadingMatch(false)
    }
  }

  const sheetBg = c.isLight ? '#ffffff' : c.surface

  return (
    <Modal visible transparent animationType="slide" onRequestClose={close}>
      <TouchableOpacity accessible={false} style={styles.backdrop} activeOpacity={1} onPress={close}>
        <Animated.View style={{ transform: [{ translateY: sheetY }] }}>
          <TouchableOpacity
            accessible={false} // or a screen reader takes the whole menu for one button
            activeOpacity={1}
            style={[
              styles.sheet,
              {
                backgroundColor: sheetBg,
                borderColor: c.border,
                paddingBottom: Math.max(insets.bottom + 14, 28)
              }
            ]}
          >
            <View {...dragClose.panHandlers}>
              <View style={styles.grabberWrap}>
                <View style={[styles.grabber, { backgroundColor: `${c.fg}38` }]} />
              </View>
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
            </View>

            <ScrollView style={{ maxHeight: 380 }}>
              {matches ? (
                <View style={{ gap: 6, marginTop: 8 }}>
                  <Text style={{ color: c.muted, fontSize: 12, fontWeight: '700', marginBottom: 4 }}>
                    {ru ? 'Выбери версию песни' : 'Pick a version'}
                  </Text>
                  {matches.map((m) => (
                    <TouchableOpacity
                      key={`${m.source}:${m.sourceUrl}`}
                      style={[styles.item, { backgroundColor: c.surface2, borderRadius: 8 }]}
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
                      if (downloaded || offlineJobStatus === 'queued' || offlineJobStatus === 'downloading') {
                        void useOffline.getState().removeTrack(track.id)
                      } else {
                        void useOffline.getState().downloadTracks([track])
                      }
                      close()
                    }}
                  >
                    {downloaded ? (
                      <Trash2 size={19} color="#f87171" />
                    ) : (
                      <ArrowDownCircle size={19} color={c.accent} />
                    )}
                    <Text style={[styles.itemText, { color: downloaded ? '#f87171' : c.fg }]}>
                      {downloaded
                        ? ru ? 'Удалить из скачанного' : 'Remove from downloads'
                        : offlineJobStatus === 'queued' || offlineJobStatus === 'downloading'
                          ? ru ? 'Отменить скачивание' : 'Cancel download'
                          : ru ? 'Скачать офлайн' : 'Download offline'}
                    </Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={styles.item}
                    onPress={() => {
                      const primary = (track.artist || '').split(/\s*(?:,|&|×|\bfeat\.?|\bft\.?)\s*/i)[0]?.trim() || track.artist
                      close()
                      usePlayer.getState().setFullPlayerOpen(false)
                      usePlayer.getState().openDetail({ kind: 'artist', name: primary })
                    }}
                  >
                    <User size={19} color={c.fg} />
                    <Text style={[styles.itemText, { color: c.fg }]}>
                      {ru ? 'Перейти к исполнителю' : 'Go to artist'}
                    </Text>
                  </TouchableOpacity>
                  {track.album ? (
                    <TouchableOpacity
                      style={styles.item}
                      onPress={async () => {
                        const primary = (track.artist || '').split(/\s*(?:,|&|×|\bfeat\.?|\bft\.?)\s*/i)[0]?.trim() || ''
                        close()
                        usePlayer.getState().setFullPlayerOpen(false)
                        if (track.albumId) {
                          usePlayer.getState().openDetail({ kind: 'album', id: track.albumId, title: track.album!, artist: primary, cover: track.cover })
                        } else {
                          const hit = await searchAlbums(`${track.album} ${primary}`, 1).catch(() => [])
                          if (hit[0]) {
                            usePlayer.getState().openDetail({ kind: 'album', id: hit[0].id, title: hit[0].name, artist: hit[0].artist, cover: hit[0].cover || track.cover })
                          }
                        }
                      }}
                    >
                      <Disc3 size={19} color={c.fg} />
                      <Text style={[styles.itemText, { color: c.fg }]}>
                        {ru ? 'Перейти к альбому' : 'Go to album'}
                      </Text>
                    </TouchableOpacity>
                  ) : null}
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
                        : only !== 'auto'
                          ? ru ? 'Выбрать другую версию' : 'Pick another version'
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
                        {ru ? 'Отправить другу в чат' : 'Send to friend'}
                      </Text>
                    </TouchableOpacity>
                  )}
                  <TouchableOpacity
                    style={styles.item}
                    onPress={() => {
                      usePlayer.setState({ storyTrack: track })
                      close()
                    }}
                  >
                    <ImageIcon size={19} color={c.fg} />
                    <Text style={[styles.itemText, { color: c.fg }]}>{ru ? 'Карточка для сторис' : 'Story card'}</Text>
                  </TouchableOpacity>
                  {mainArtist(track) ? (
                    <TouchableOpacity
                      style={styles.item}
                      onPress={() => {
                        const name = mainArtist(track)
                        const text = ru ? `${name} больше не попадёт в рекомендации` : `${name} will not be recommended`
                        usePlayer.getState().blockArtist(name)
                        usePlayer.getState().setNotice(text)
                        setTimeout(() => usePlayer.getState().error === text && usePlayer.getState().setNotice(null), 3000)
                        close()
                      }}
                    >
                      <Ban size={19} color={c.fg} />
                      <Text style={[styles.itemText, { color: c.fg }]}>{ru ? 'Не советовать артиста' : "Don't recommend artist"}</Text>
                    </TouchableOpacity>
                  ) : null}
                  {playlists.map((pl) => {
                    const inPl = pl.trackIds.includes(track.id)
                    return (
                      <TouchableOpacity
                        key={pl.id}
                        style={styles.item}
                        onPress={() => {
                          useLibrary.getState().toggleTrackInPlaylist(pl.id, track)
                        }}
                      >
                        <ListPlus size={19} color={inPl ? c.accent : c.muted} />
                        <Text style={[styles.itemText, { color: c.fg, flex: 1 }]}>
                          {pl.name}
                        </Text>
                        {inPl && <Check size={18} color={c.accent} />}
                      </TouchableOpacity>
                    )
                  })}
                  {creatingPl ? (
                    <View style={[styles.item, { gap: 8 }]}>
                      <TextInput
                        value={newPlName}
                        onChangeText={setNewPlName}
                        autoFocus
                        placeholder={ru ? 'Название плейлиста…' : 'Playlist name…'}
                        placeholderTextColor={c.muted}
                        style={{
                          flex: 1,
                          height: 38,
                          borderRadius: 6,
                          borderWidth: 1,
                          borderColor: c.border,
                          backgroundColor: c.surface2,
                          color: c.fg,
                          paddingHorizontal: 10
                        }}
                      />
                      <TouchableOpacity
                        onPress={() => {
                          useLibrary.getState().createPlaylist(newPlName.trim() || 'Новый плейлист', [track.id])
                          setNewPlName('')
                          setCreatingPl(false)
                        }}
                        style={{ backgroundColor: c.accent, borderRadius: 6, paddingHorizontal: 12, paddingVertical: 8 }}
                      >
                        <Text style={{ color: c.onAccent, fontWeight: '800', fontSize: 12 }}>OK</Text>
                      </TouchableOpacity>
                    </View>
                  ) : (
                    <TouchableOpacity style={styles.item} onPress={() => setCreatingPl(true)}>
                      <Plus size={19} color={c.accent} />
                      <Text style={[styles.itemText, { color: c.accent, fontWeight: '700' }]}>
                        {ru ? 'Создать новый плейлист' : 'New playlist'}
                      </Text>
                    </TouchableOpacity>
                  )}
                </>
              )}
            </ScrollView>
          </TouchableOpacity>
        </Animated.View>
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
    borderTopLeftRadius: 16,
    borderTopRightRadius: 16,
    paddingHorizontal: 18,
    paddingTop: 10
  },
  grabberWrap: {
    alignItems: 'center',
    paddingBottom: 10
  },
  grabber: {
    width: 40,
    height: 4,
    borderRadius: 2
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
    borderRadius: 6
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
