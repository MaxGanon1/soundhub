import { tx } from '../lib/i18n'
import { Check, Music2, Send, X } from 'lucide-react-native'
import React, { useEffect, useState } from 'react'
import { ActivityIndicator, BackHandler, Image, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { useSocial } from '../store/social'
import { useColors, useTheme } from '../store/theme'
import type { SharedTrackPayload } from '../types'
import { FramedAvatar } from './UserBadges'

/** Whom to send a song to. Opens over any screen. */
export function ShareTrackSheet(): JSX.Element | null {
  const track = useSocial((s) => s.shareTrackDraft)
  return track ? <Sheet key={track.id} track={track} /> : null
}

function Sheet({ track }: { track: SharedTrackPayload }): JSX.Element {
  const c = useColors()
  const ru = useTheme((s) => s.lang) === 'ru'
  const insets = useSafeAreaInsets()
  const friends = useSocial((s) => s.friends)
  const [state, setState] = useState<Record<string, 'sending' | 'sent' | 'failed'>>({})
  const close = (): void => useSocial.getState().closeShareTrack()

  useEffect(() => {
    void useSocial.getState().refreshFriends().catch(() => undefined)
    const back = BackHandler.addEventListener('hardwareBackPress', () => {
      close()
      return true
    })
    return () => back.remove()
  }, [])

  const send = async (id: string): Promise<void> => {
    if (state[id] === 'sending' || state[id] === 'sent') return
    setState((s) => ({ ...s, [id]: 'sending' }))
    const ok = await useSocial.getState().sendMessage(id, { track }).then(() => true, () => false)
    setState((s) => ({ ...s, [id]: ok ? 'sent' : 'failed' }))
  }

  return (
    <View style={styles.root}>
      <TouchableOpacity activeOpacity={1} accessible={false} style={StyleSheet.absoluteFill} onPress={close} />
      <View style={[styles.sheet, { backgroundColor: c.surface, paddingBottom: insets.bottom + 16 }]}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 14 }}>
          {track.cover ? (
            <Image source={{ uri: track.cover }} style={styles.cover} />
          ) : (
            <View style={[styles.cover, { backgroundColor: c.surface2, alignItems: 'center', justifyContent: 'center' }]}>
              <Music2 size={20} color={c.muted} />
            </View>
          )}
          <View style={{ flex: 1 }}>
            <Text style={{ color: c.fg, fontSize: 18, fontWeight: '800' }}>{tx('Кому отправить?', 'Send to')}</Text>
            <Text numberOfLines={1} style={{ color: c.muted, fontSize: 13, marginTop: 2 }}>{track.title} · {track.artist}</Text>
          </View>
          <TouchableOpacity accessibilityLabel={tx('Закрыть', 'Close')} hitSlop={12} onPress={close}>
            <X size={22} color={c.muted} />
          </TouchableOpacity>
        </View>
        {!friends.length && (
          <Text style={{ color: c.muted, fontSize: 15, lineHeight: 21, paddingVertical: 18 }}>
            {tx('Пока некому. Добавь друзей в разделе «Друзья и чат».', 'Nobody yet. Add friends in Friends & Chat.')}
          </Text>
        )}
        <ScrollView style={{ maxHeight: 380 }}>
          {friends.map((f) => {
            const st = state[f.profile.id]
            return (
              <TouchableOpacity
                key={f.friendshipId}
                accessibilityRole="button"
                accessibilityLabel={`${tx('Отправить', 'Send to')}: ${f.profile.displayName}`}
                onPress={() => void send(f.profile.id)}
                style={styles.row}
              >
                <FramedAvatar src={f.profile.avatarData} name={f.profile.displayName} size={44} badges={f.profile.badges} ringColor={f.profile.profileAccent} />
                <View style={{ flex: 1 }}>
                  <Text numberOfLines={1} style={{ color: c.fg, fontSize: 16, fontWeight: '600' }}>{f.profile.displayName}</Text>
                  {st === 'failed' && <Text style={{ color: '#ff7a7a', fontSize: 13 }}>{tx('Не отправилось, нажми ещё раз', 'Not sent, tap to retry')}</Text>}
                </View>
                <View style={[styles.send, { backgroundColor: st === 'sent' ? c.surface2 : c.accent }]}>
                  {st === 'sending' ? <ActivityIndicator size="small" color={c.onAccent} /> : st === 'sent' ? <Check size={18} color={c.accent} /> : <Send size={17} color={c.onAccent} />}
                </View>
              </TouchableOpacity>
            )
          })}
        </ScrollView>
      </View>
    </View>
  )
}

const styles = StyleSheet.create({
  root: { ...StyleSheet.absoluteFillObject, zIndex: 200, elevation: 70, shadowColor: 'transparent', backgroundColor: 'rgba(0,0,0,0.62)', justifyContent: 'flex-end' },
  sheet: { borderTopLeftRadius: 22, borderTopRightRadius: 22, paddingHorizontal: 18, paddingTop: 18 },
  cover: { width: 48, height: 48, borderRadius: 8 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 10 },
  send: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center' }
})
