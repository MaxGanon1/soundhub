import * as Clipboard from 'expo-clipboard'
import * as ImageManipulator from 'expo-image-manipulator'
import * as ImagePicker from 'expo-image-picker'
import { LinearGradient } from 'expo-linear-gradient'
import {
  ArrowLeft,
  Camera,
  Gift,
  ImagePlus,
  LogOut,
  MessageCircle,
  Music2,
  Palette,
  Play,
  Save,
  Send,
  Sparkles,
  Trash2,
  UserPlus,
  X
} from 'lucide-react-native'
import React, { useEffect, useState } from 'react'
import {
  ActivityIndicator,
  Alert,
  Image,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  TouchableOpacity,
  View
} from 'react-native'
import { resolveGiftImageSource } from '../lib/giftAssets'
import { mobileSocial } from '../lib/social'
import { useLibrary } from '../store/library'
import { usePlayer } from '../store/player'
import { useSocial } from '../store/social'
import { useColors, useTheme } from '../store/theme'
import type { FavoriteArtist, ProfileComment, ProfilePageData, Track } from '../types'
import { BadgeList, formatBanUntil, FramedAvatar, isBanActive } from './UserBadges'

const BANNER_PRESETS: { id: string; colors: [string, string, string] }[] = [
  { id: 'purple', colors: ['#4c1d95', '#9333ea', '#0f0a1e'] },
  { id: 'cyber', colors: ['#0c4a6e', '#06b6d4', '#091326'] },
  { id: 'sunset', colors: ['#7c2d12', '#f97316', '#ec4899'] },
  { id: 'emerald', colors: ['#064e3b', '#10b981', '#071311'] },
  { id: 'sakura', colors: ['#831843', '#f472b6', '#3b0764'] },
  { id: 'aurora', colors: ['#312e81', '#22d3ee', '#4ade80'] },
  { id: 'midnight', colors: ['#09090b', '#27272a', '#18181b'] },
  { id: 'gold', colors: ['#78350f', '#facc15', '#1c1917'] }
]

const ACCENTS = ['#a855f7', '#1ed760', '#22d3ee', '#ff7a1a', '#f472b6', '#facc15']

async function pickAndCompressImage(mode: 'avatar' | 'banner'): Promise<string | null> {
  const perm = await ImagePicker.requestMediaLibraryPermissionsAsync()
  if (!perm.granted) {
    Alert.alert('Доступ к фото', 'Разреши доступ к галерее, чтобы загрузить изображение.')
    return null
  }
  const picked = await ImagePicker.launchImageLibraryAsync({
    mediaTypes: ['images'],
    allowsEditing: true,
    aspect: mode === 'avatar' ? [1, 1] : [3, 1],
    quality: 1
  })
  if (picked.canceled || !picked.assets?.[0]) return null
  const srcUri = picked.assets[0].uri
  const width = mode === 'avatar' ? 256 : 780
  const maxLen = mode === 'avatar' ? 118_000 : 215_000

  for (const compress of [0.78, 0.56, 0.36]) {
    const out = await ImageManipulator.manipulateAsync(
      srcUri,
      [{ resize: { width } }],
      { compress, format: ImageManipulator.SaveFormat.JPEG, base64: true }
    )
    if (out.base64) {
      const dataUrl = `data:image/jpeg;base64,${out.base64}`
      if (dataUrl.length <= maxLen) return dataUrl
    }
  }
  throw new Error('Изображение слишком тяжёлое — выбери другое фото')
}

function fmtCommentTime(iso: string): string {
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return ''
  return `${String(d.getDate()).padStart(2, '0')}.${String(d.getMonth() + 1).padStart(2, '0')} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`
}

export function MobileProfileView({
  userId,
  onOpenProfile,
  onOpenChat,
  onBack
}: {
  userId: string
  onOpenProfile: (uid: string) => void
  onOpenChat: (uid: string) => void
  onBack?: () => void
}): JSX.Element {
  const c = useColors()
  const ru = useTheme((s) => s.lang) === 'ru'
  const status = useSocial((s) => s.status)
  const friends = useSocial((s) => s.friends)
  const me = status?.profile
  const isSelf = Boolean(me && me.id === userId)

  const [data, setData] = useState<ProfilePageData | null>(null)
  const [loading, setLoading] = useState(true)
  const [editing, setEditing] = useState(false)
  const [saving, setSaving] = useState(false)

  const [draftName, setDraftName] = useState('')
  const [draftStatus, setDraftStatus] = useState('')
  const [draftBio, setDraftBio] = useState('')
  const [draftPreset, setDraftPreset] = useState('purple')
  const [draftAccent, setDraftAccent] = useState('#a855f7')
  const [draftShare, setDraftShare] = useState(true)
  const [myAliasDraft, setMyAliasDraft] = useState('')
  const [savingAliases, setSavingAliases] = useState(false)
  const [draftFavs, setDraftFavs] = useState<FavoriteArtist[]>([])
  const [commentText, setCommentText] = useState('')
  const [posting, setPosting] = useState(false)

  const loadProfile = async (): Promise<void> => {
    setLoading(true)
    try {
      const res = await mobileSocial.getUserProfile(userId)
      setData(res)
      if (me && res.profile.id === me.id) {
        setDraftName(res.profile.displayName)
        setDraftStatus(res.profile.statusText ?? '')
        setDraftBio(res.profile.bio ?? '')
        setDraftPreset(res.profile.bannerPreset ?? 'purple')
        setDraftAccent(res.profile.profileAccent ?? '#a855f7')
        setDraftShare(res.profile.shareActivity)
        setDraftFavs(res.profile.favoriteArtists ?? [])
      }
    } catch (e) {
      Alert.alert('Ошибка', (e as Error).message)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    setEditing(false)
    void loadProfile()
  }, [userId])

  const handlePickImage = async (mode: 'avatar' | 'banner'): Promise<void> => {
    setSaving(true)
    try {
      const encoded = await pickAndCompressImage(mode)
      if (!encoded) return
      const prof = await mobileSocial.updateProfile(
        mode === 'avatar' ? { avatarData: encoded } : { bannerData: encoded }
      )
      setData((prev) => (prev ? { ...prev, profile: prof } : prev))
    } catch (e) {
      Alert.alert('Ошибка', (e as Error).message)
    } finally {
      setSaving(false)
    }
  }

  const handleSave = async (): Promise<void> => {
    setSaving(true)
    try {
      const prof = await mobileSocial.updateProfile({
        displayName: draftName,
        statusText: draftStatus,
        bio: draftBio,
        bannerPreset: draftPreset,
        profileAccent: draftAccent,
        shareActivity: draftShare,
        favoriteArtists: draftFavs
      })
      setData((prev) => (prev ? { ...prev, profile: prof } : prev))
      setEditing(false)
    } catch (e) {
      Alert.alert('Ошибка', (e as Error).message)
    } finally {
      setSaving(false)
    }
  }

  const pullFromLikes = (): void => {
    const lib = useLibrary.getState()
    const map = new Map<string, { count: number; cover?: string; id?: string }>()
    for (const id of lib.likedIds.slice(0, 80)) {
      const tr = lib.tracksById[id]
      if (!tr?.artist) continue
      const name = tr.artist.split(/[,&]| feat\.? /i)[0]?.trim()
      if (!name || name.length < 2) continue
      const prev = map.get(name)
      map.set(name, { count: (prev?.count ?? 0) + 1, cover: prev?.cover ?? tr.cover, id: prev?.id ?? tr.artistId })
    }
    const top = [...map.entries()]
      .sort((a, b) => b[1].count - a[1].count)
      .slice(0, 8)
      .map(([name, info]) => ({ name, cover: info.cover, id: info.id }))
    setDraftFavs(top)
  }

  const handlePostComment = async (): Promise<void> => {
    if (!commentText.trim()) return
    setPosting(true)
    try {
      const created = await mobileSocial.addProfileComment(userId, commentText)
      setData((prev) => (prev ? { ...prev, comments: [created, ...prev.comments] } : prev))
      setCommentText('')
    } catch (e) {
      Alert.alert('Ошибка', (e as Error).message)
    } finally {
      setPosting(false)
    }
  }

  const handleDeleteComment = async (cm: ProfileComment): Promise<void> => {
    try {
      await mobileSocial.deleteProfileComment(cm.id)
      setData((prev) => (prev ? { ...prev, comments: prev.comments.filter((x) => x.id !== cm.id) } : prev))
    } catch (e) {
      Alert.alert('Ошибка', (e as Error).message)
    }
  }

  if (loading || !data) {
    return (
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', paddingVertical: 60 }}>
        <ActivityIndicator color={c.accent} size="large" />
      </View>
    )
  }

  const profile = data.profile
  const accent = (editing ? draftAccent : profile.profileAccent) || c.accent
  const presetObj = BANNER_PRESETS.find((p) => p.id === (editing ? draftPreset : profile.bannerPreset)) ?? BANNER_PRESETS[0]
  const profileBannedSelf = isSelf && isBanActive(profile.profileBanUntil)
  const isFriend = friends.some((f) => f.profile.id === profile.id)
  const live =
    data.activity?.isPlaying && data.activity.trackId && data.activity.trackTitle && data.activity.trackSource
      ? ({
          id: data.activity.trackId,
          source: data.activity.trackSource,
          title: data.activity.trackTitle,
          artist: data.activity.trackArtist || 'Artist',
          cover: data.activity.trackCover,
          sourceUrl: data.activity.trackSourceUrl,
          duration: data.activity.trackDuration || 0,
          addedAt: Date.now()
        } as Track)
      : null

  return (
    <ScrollView contentContainerStyle={{ paddingBottom: 32, gap: 14 }}>
      {/* Hero Card */}
      <View style={[styles.hero, { backgroundColor: c.surface, borderColor: c.border }]}>
        <View style={styles.bannerWrap}>
          {profile.bannerData ? (
            <Image source={{ uri: profile.bannerData }} style={StyleSheet.absoluteFill} resizeMode="cover" />
          ) : (
            <LinearGradient colors={presetObj.colors} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={StyleSheet.absoluteFill} />
          )}
          {onBack && (
            <TouchableOpacity onPress={onBack} style={styles.backBtn}>
              <ArrowLeft size={16} color="#fff" />
            </TouchableOpacity>
          )}
          {isSelf && !profileBannedSelf && (
            <View style={{ position: 'absolute', top: 10, right: 10, flexDirection: 'row', gap: 6 }}>
              <TouchableOpacity onPress={() => void handlePickImage('banner')} style={styles.bannerBtn}>
                <ImagePlus size={14} color="#fff" />
                <Text style={{ color: '#fff', fontSize: 11, fontWeight: '700' }}>
                  {ru ? 'Баннер' : 'Banner'}
                </Text>
              </TouchableOpacity>
              {profile.bannerData && (
                <TouchableOpacity
                  onPress={async () => {
                    const p = await mobileSocial.updateProfile({ bannerData: null })
                    setData((prev) => (prev ? { ...prev, profile: p } : prev))
                  }}
                  style={[styles.bannerBtn, { paddingHorizontal: 8 }]}
                >
                  <X size={14} color="#fff" />
                </TouchableOpacity>
              )}
            </View>
          )}
        </View>

        <View style={{ paddingHorizontal: 14, paddingBottom: 16 }}>
          <View style={styles.avatarRow}>
            <View>
              <FramedAvatar
                src={profile.avatarData}
                name={profile.displayName}
                size={84}
                badges={profile.badges}
                ringColor={accent}
              />
              {isSelf && !profileBannedSelf && (
                <TouchableOpacity
                  onPress={() => void handlePickImage('avatar')}
                  style={[styles.camBtn, { backgroundColor: accent }]}
                >
                  <Camera size={14} color="#0b0b0b" />
                </TouchableOpacity>
              )}
            </View>

            <View style={{ flexDirection: 'row', gap: 8 }}>
              {isSelf ? (
                <>
                  <TouchableOpacity
                    onPress={() => setEditing((v) => !v)}
                    style={[styles.actionBtn, { backgroundColor: editing ? accent : c.surface2 }]}
                  >
                    <Palette size={14} color={editing ? '#0b0b0b' : c.fg} />
                    <Text style={{ color: editing ? '#0b0b0b' : c.fg, fontWeight: '700', fontSize: 12 }}>
                      {editing ? (ru ? 'Закрыть' : 'Close') : ru ? 'Украсить' : 'Edit'}
                    </Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    onPress={() => void mobileSocial.signOut()}
                    style={[styles.actionBtn, { backgroundColor: '#ef444422' }]}
                  >
                    <LogOut size={14} color="#ef4444" />
                  </TouchableOpacity>
                </>
              ) : (
                <>
                  <TouchableOpacity
                    onPress={() => onOpenChat(profile.id)}
                    style={[styles.actionBtn, { backgroundColor: accent }]}
                  >
                    <MessageCircle size={14} color="#0b0b0b" />
                    <Text style={{ color: '#0b0b0b', fontWeight: '700', fontSize: 12 }}>
                      {ru ? 'Чат' : 'Chat'}
                    </Text>
                  </TouchableOpacity>
                  {!isFriend && (
                    <TouchableOpacity
                      onPress={async () => {
                        await mobileSocial.sendFriendRequest(profile.id).catch(() => undefined)
                        void useSocial.getState().refreshFriends()
                        Alert.alert('Готово', 'Заявка отправлена!')
                      }}
                      style={[styles.actionBtn, { backgroundColor: c.surface2 }]}
                    >
                      <UserPlus size={14} color={c.fg} />
                    </TouchableOpacity>
                  )}
                </>
              )}
            </View>
          </View>

          <View style={{ flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 6, marginTop: 10 }}>
            <Text style={{ color: c.fg, fontSize: 22, fontWeight: '900' }}>{profile.displayName}</Text>
            <BadgeList badges={profile.badges} size="md" ru={ru} />
          </View>

          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 4 }}>
            <TouchableOpacity
              onPress={async () => {
                await Clipboard.setStringAsync(`@${profile.username}`)
                Alert.alert('Скопировано', `@${profile.username}`)
              }}
            >
              <Text style={{ color: c.muted, fontSize: 13 }}>@{profile.username}</Text>
            </TouchableOpacity>
            {(profile.extraUsernames ?? []).map((alias) => (
              <TouchableOpacity
                key={alias}
                onPress={async () => {
                  await Clipboard.setStringAsync(`@${alias}`)
                  Alert.alert('Скопировано', `@${alias}`)
                }}
                style={{ paddingHorizontal: 8, paddingVertical: 1, borderRadius: 99, backgroundColor: c.surface2 }}
              >
                <Text style={{ color: c.fg, fontSize: 11, fontWeight: '600' }}>@{alias}</Text>
              </TouchableOpacity>
            ))}
          </View>

          {Boolean(profile.statusText) && (
            <View style={{ alignSelf: 'flex-start', marginTop: 8, paddingHorizontal: 10, paddingVertical: 3, borderRadius: 99, backgroundColor: `${accent}25` }}>
              <Text style={{ color: accent, fontSize: 12, fontWeight: '700' }}>✦ {profile.statusText}</Text>
            </View>
          )}

          {Boolean(profile.bio) && (
            <Text style={{ color: c.fg, opacity: 0.88, fontSize: 13, marginTop: 8, lineHeight: 19 }}>
              {profile.bio}
            </Text>
          )}

          {profileBannedSelf && (
            <View style={{ marginTop: 10, padding: 10, borderRadius: 12, backgroundColor: '#ef444420', borderWidth: 1, borderColor: '#ef444455' }}>
              <Text style={{ color: '#fca5a5', fontSize: 12, fontWeight: '700' }}>
                {ru ? 'Профиль и комментарии ограничены до' : 'Profile restricted until'} {formatBanUntil(profile.profileBanUntil, ru)}
              </Text>
              <Text style={{ color: '#fecaca', fontSize: 11, marginTop: 2 }}>
                {ru ? 'Музыкальный плеер работает без ограничений.' : 'Music playback is unaffected.'}
              </Text>
            </View>
          )}

          {live && (
            <TouchableOpacity
              onPress={() => void usePlayer.getState().playQueue([live], 0)}
              style={[styles.liveCard, { backgroundColor: 'rgba(0,0,0,0.28)' }]}
            >
              {live.cover && <Image source={{ uri: live.cover }} style={{ width: 40, height: 40, borderRadius: 8 }} />}
              <View style={{ flex: 1 }}>
                <Text style={{ color: '#10b981', fontSize: 10, fontWeight: '800' }}>
                  {ru ? 'СЕЙЧАС СЛУШАЕТ' : 'LISTENING NOW'}
                </Text>
                <Text numberOfLines={1} style={{ color: c.fg, fontSize: 12, fontWeight: '700' }}>
                  {live.artist} — {live.title}
                </Text>
              </View>
              <Play size={16} color={accent} fill={accent} />
            </TouchableOpacity>
          )}
        </View>
      </View>

      {/* Inline Editor */}
      {isSelf && editing && (
        <View style={[styles.card, { backgroundColor: c.surface, borderColor: `${accent}66`, gap: 10 }]}>
          <Text style={{ color: c.fg, fontWeight: '800', fontSize: 15 }}>
            {ru ? 'Оформление профиля' : 'Customize Profile'}
          </Text>
          <TextInput
            value={draftName}
            onChangeText={setDraftName}
            placeholder={ru ? 'Имя' : 'Display name'}
            placeholderTextColor={c.muted}
            style={[styles.input, { backgroundColor: c.surface2, color: c.fg, borderColor: c.border }]}
          />
          <TextInput
            value={draftStatus}
            onChangeText={setDraftStatus}
            placeholder={ru ? 'Статус / настроение' : 'Status / mood'}
            placeholderTextColor={c.muted}
            style={[styles.input, { backgroundColor: c.surface2, color: c.fg, borderColor: c.border }]}
          />
          <TextInput
            value={draftBio}
            onChangeText={setDraftBio}
            multiline
            placeholder={ru ? 'Био (о себе)' : 'Bio'}
            placeholderTextColor={c.muted}
            style={[styles.input, { height: 70, paddingTop: 10, backgroundColor: c.surface2, color: c.fg, borderColor: c.border }]}
          />

          <Text style={{ color: c.muted, fontSize: 11, fontWeight: '700' }}>
            {ru ? 'ГРАДИЕНТ ШАПКИ' : 'BANNER GRADIENT'}
          </Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
            {BANNER_PRESETS.map((p) => (
              <TouchableOpacity
                key={p.id}
                onPress={() => setDraftPreset(p.id)}
                style={{
                  borderRadius: 10,
                  overflow: 'hidden',
                  borderWidth: draftPreset === p.id ? 2 : 0,
                  borderColor: '#fff'
                }}
              >
                <LinearGradient colors={p.colors} style={{ width: 54, height: 34 }} />
              </TouchableOpacity>
            ))}
          </ScrollView>

          <Text style={{ color: c.muted, fontSize: 11, fontWeight: '700' }}>
            {ru ? 'ЦВЕТ АКЦЕНТА' : 'ACCENT COLOR'}
          </Text>
          <View style={{ flexDirection: 'row', gap: 10 }}>
            {ACCENTS.map((col) => (
              <TouchableOpacity
                key={col}
                onPress={() => setDraftAccent(col)}
                style={{
                  width: 30,
                  height: 30,
                  borderRadius: 15,
                  backgroundColor: col,
                  borderWidth: draftAccent === col ? 2.5 : 0,
                  borderColor: '#fff'
                }}
              />
            ))}
          </View>

          <TouchableOpacity onPress={pullFromLikes} style={[styles.actionBtn, { backgroundColor: c.surface2, alignSelf: 'flex-start' }]}>
            <Sparkles size={13} color={c.accent} />
            <Text style={{ color: c.fg, fontSize: 12, fontWeight: '700' }}>
              {ru ? `Подтянуть артистов из лайков (${draftFavs.length}/8)` : `Pull artists from likes (${draftFavs.length}/8)`}
            </Text>
          </TouchableOpacity>

          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
            <Text style={{ color: c.fg, fontSize: 13 }}>{ru ? 'Показывать текущий трек друзьям' : 'Share live track'}</Text>
            <Switch value={draftShare} trackColor={{ true: accent }} onValueChange={setDraftShare} />
          </View>

          <TouchableOpacity
            disabled={saving}
            onPress={() => void handleSave()}
            style={[styles.saveBtn, { backgroundColor: accent }]}
          >
            {saving ? <ActivityIndicator color="#0b0b0b" /> : <Save size={15} color="#0b0b0b" />}
            <Text style={{ color: '#0b0b0b', fontWeight: '800' }}>{ru ? 'Сохранить' : 'Save'}</Text>
          </TouchableOpacity>

          {((profile.extraUsernameSlots ?? 0) > 0 || status?.isAdmin) && (
            <View style={{ paddingTop: 10, borderTopWidth: 1, borderTopColor: c.border, gap: 8 }}>
              <Text style={{ color: '#22d3ee', fontSize: 11, fontWeight: '800' }}>
                {ru
                  ? `МОИ ДОП. ЮЗЕРНЕЙМЫ (${(profile.extraUsernames ?? []).length}/${status?.isAdmin ? 4 : profile.extraUsernameSlots ?? 0})`
                  : `EXTRA USERNAMES (${(profile.extraUsernames ?? []).length}/${status?.isAdmin ? 4 : profile.extraUsernameSlots ?? 0})`}
              </Text>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
                {(profile.extraUsernames ?? []).map((alias) => (
                  <View
                    key={alias}
                    style={{
                      flexDirection: 'row',
                      alignItems: 'center',
                      gap: 5,
                      backgroundColor: 'rgba(6,182,212,0.18)',
                      paddingHorizontal: 10,
                      paddingVertical: 5,
                      borderRadius: 99
                    }}
                  >
                    <Text style={{ color: '#67e8f9', fontSize: 12, fontWeight: '700' }}>@{alias}</Text>
                    <TouchableOpacity
                      disabled={savingAliases}
                      onPress={async () => {
                        setSavingAliases(true)
                        try {
                          const next = await mobileSocial.setMyExtraUsernames(
                            (profile.extraUsernames ?? []).filter((x) => x !== alias)
                          )
                          setData((prev) => (prev ? { ...prev, profile: { ...prev.profile, extraUsernames: next } } : prev))
                        } catch (e) {
                          Alert.alert('Ошибка', (e as Error).message)
                        } finally {
                          setSavingAliases(false)
                        }
                      }}
                    >
                      <X size={12} color="#f87171" />
                    </TouchableOpacity>
                  </View>
                ))}
              </View>
              {(profile.extraUsernames ?? []).length < (status?.isAdmin ? 4 : profile.extraUsernameSlots ?? 0) && (
                <View style={{ flexDirection: 'row', gap: 8 }}>
                  <TextInput
                    value={myAliasDraft}
                    onChangeText={setMyAliasDraft}
                    autoCapitalize="none"
                    placeholder="@username"
                    placeholderTextColor={c.muted}
                    style={[styles.input, { flex: 1, backgroundColor: c.surface2, color: c.fg, borderColor: c.border }]}
                  />
                  <TouchableOpacity
                    disabled={savingAliases || !myAliasDraft.trim()}
                    onPress={async () => {
                      setSavingAliases(true)
                      try {
                        const clean = myAliasDraft.trim().toLowerCase().replace(/^@+/, '')
                        const next = await mobileSocial.setMyExtraUsernames([...(profile.extraUsernames ?? []), clean])
                        setData((prev) => (prev ? { ...prev, profile: { ...prev.profile, extraUsernames: next } } : prev))
                        setMyAliasDraft('')
                      } catch (e) {
                        Alert.alert('Ошибка', (e as Error).message)
                      } finally {
                        setSavingAliases(false)
                      }
                    }}
                    style={[styles.saveBtn, { backgroundColor: accent, paddingHorizontal: 16 }]}
                  >
                    <Text style={{ color: '#0b0b0b', fontWeight: '800', fontSize: 12 }}>+</Text>
                  </TouchableOpacity>
                </View>
              )}
            </View>
          )}
        </View>
      )}

      {/* Gifts Showcase */}
      {(data.gifts?.length ?? 0) > 0 && (
        <View style={[styles.card, { backgroundColor: c.surface, borderColor: 'rgba(251,191,36,0.28)', gap: 10 }]}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
            <Gift size={15} color="#fbbf24" />
            <Text style={{ color: c.muted, fontSize: 12, fontWeight: '800' }}>
              {ru ? `ПОДАРКИ (${data.gifts!.length})` : `GIFTS (${data.gifts!.length})`}
            </Text>
          </View>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            {data.gifts!.map((g) => {
              const imgSrc = resolveGiftImageSource(g.imageKey, g.imageData)
              const bColor =
                g.rarity === 'legendary'
                  ? 'rgba(251,191,36,0.55)'
                  : g.rarity === 'epic'
                    ? 'rgba(168,85,247,0.45)'
                    : g.rarity === 'rare'
                      ? 'rgba(56,189,248,0.4)'
                      : c.border
              return (
                <View
                  key={g.id}
                  style={{
                    width: '48%',
                    alignItems: 'center',
                    borderRadius: 14,
                    borderWidth: 1,
                    borderColor: bColor,
                    backgroundColor: 'rgba(0,0,0,0.25)',
                    padding: 10
                  }}
                >
                  {imgSrc ? (
                    <Image source={imgSrc} style={{ width: 58, height: 58 }} resizeMode="contain" />
                  ) : (
                    <Gift size={32} color="#fbbf24" style={{ marginVertical: 12 }} />
                  )}
                  <Text numberOfLines={1} style={{ color: c.fg, fontSize: 12, fontWeight: '900', marginTop: 4 }}>
                    {g.itemTitle}
                  </Text>
                  {g.senderUsername && g.senderId !== g.ownerId ? (
                    <Text numberOfLines={1} style={{ color: c.muted, fontSize: 10 }}>
                      от @{g.senderUsername}
                    </Text>
                  ) : null}
                  {g.note ? (
                    <Text numberOfLines={2} style={{ color: c.fg, fontSize: 10, opacity: 0.78, fontStyle: 'italic', textAlign: 'center', marginTop: 2 }}>
                      «{g.note}»
                    </Text>
                  ) : null}
                </View>
              )
            })}
          </View>
        </View>
      )}

      {/* Favorite Artists */}
      {(profile.favoriteArtists?.length ?? 0) > 0 && (
        <View style={[styles.card, { backgroundColor: c.surface, borderColor: c.border, gap: 8 }]}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
            <Music2 size={15} color={accent} />
            <Text style={{ color: c.muted, fontSize: 12, fontWeight: '800' }}>
              {ru ? 'ЛЮБИМЫЕ ИСПОЛНИТЕЛИ' : 'FAVORITE ARTISTS'}
            </Text>
          </View>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            {profile.favoriteArtists!.map((ar) => (
              <View key={ar.name} style={{ flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: c.surface2, paddingHorizontal: 10, paddingVertical: 6, borderRadius: 99 }}>
                {ar.cover && <Image source={{ uri: ar.cover }} style={{ width: 20, height: 20, borderRadius: 10 }} />}
                <Text style={{ color: c.fg, fontSize: 12, fontWeight: '700' }}>{ar.name}</Text>
              </View>
            ))}
          </View>
        </View>
      )}

      {/* Wall Comments */}
      <View style={[styles.card, { backgroundColor: c.surface, borderColor: c.border, gap: 10 }]}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
          <MessageCircle size={15} color={accent} />
          <Text style={{ color: c.muted, fontSize: 12, fontWeight: '800' }}>
            {ru ? `СТЕНА И КОММЕНТАРИИ (${data.comments.length})` : `WALL (${data.comments.length})`}
          </Text>
        </View>

        <View style={{ flexDirection: 'row', gap: 8 }}>
          <TextInput
            value={commentText}
            onChangeText={setCommentText}
            placeholder={ru ? 'Оставить комментарий…' : 'Leave a comment…'}
            placeholderTextColor={c.muted}
            style={[styles.input, { flex: 1, marginBottom: 0, backgroundColor: c.surface2, color: c.fg, borderColor: c.border }]}
          />
          <TouchableOpacity
            disabled={posting || !commentText.trim()}
            onPress={() => void handlePostComment()}
            style={[styles.sendBtn, { backgroundColor: accent }]}
          >
            {posting ? <ActivityIndicator size="small" color="#0b0b0b" /> : <Send size={16} color="#0b0b0b" />}
          </TouchableOpacity>
        </View>

        {data.comments.map((cm) => {
          const canDel = Boolean(me && (cm.authorId === me.id || isSelf || status?.isAdmin))
          return (
            <View key={cm.id} style={styles.commentRow}>
              <TouchableOpacity onPress={() => onOpenProfile(cm.authorId)}>
                <FramedAvatar
                  src={cm.author?.avatarData}
                  name={cm.author?.displayName || 'U'}
                  size={34}
                  badges={cm.author?.badges}
                  ringColor={cm.author?.profileAccent}
                />
              </TouchableOpacity>
              <View style={{ flex: 1 }}>
                <View style={{ flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 5 }}>
                  <TouchableOpacity onPress={() => onOpenProfile(cm.authorId)}>
                    <Text style={{ color: c.fg, fontWeight: '800', fontSize: 12 }}>
                      {cm.author?.displayName || 'User'}
                    </Text>
                  </TouchableOpacity>
                  <BadgeList badges={cm.author?.badges} size="xs" ru={ru} />
                  <Text style={{ color: c.muted, fontSize: 10 }}>{fmtCommentTime(cm.createdAt)}</Text>
                </View>
                <Text style={{ color: c.fg, opacity: 0.9, fontSize: 13, marginTop: 2 }}>{cm.body}</Text>
              </View>
              {canDel && (
                <TouchableOpacity onPress={() => void handleDeleteComment(cm)}>
                  <Trash2 size={14} color={c.muted} />
                </TouchableOpacity>
              )}
            </View>
          )
        })}
      </View>
    </ScrollView>
  )
}

const styles = StyleSheet.create({
  hero: { borderRadius: 22, overflow: 'hidden', borderWidth: 1 },
  bannerWrap: { height: 130, width: '100%' },
  backBtn: { position: 'absolute', top: 10, left: 10, width: 34, height: 34, borderRadius: 17, backgroundColor: 'rgba(0,0,0,0.45)', alignItems: 'center', justifyContent: 'center' },
  bannerBtn: { flexDirection: 'row', alignItems: 'center', gap: 5, backgroundColor: 'rgba(0,0,0,0.5)', paddingHorizontal: 10, paddingVertical: 6, borderRadius: 99 },
  avatarRow: { flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between', marginTop: -38 },
  camBtn: { position: 'absolute', right: -2, bottom: -2, width: 28, height: 28, borderRadius: 14, alignItems: 'center', justifyContent: 'center', borderWidth: 2, borderColor: '#0c0c12' },
  actionBtn: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 12, paddingVertical: 8, borderRadius: 99 },
  liveCard: { flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 12, padding: 8, borderRadius: 14 },
  card: { padding: 14, borderRadius: 18, borderWidth: 1 },
  input: { height: 42, borderRadius: 12, borderWidth: 1, paddingHorizontal: 12, fontSize: 14 },
  saveBtn: { height: 44, borderRadius: 99, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 },
  sendBtn: { width: 42, height: 42, borderRadius: 21, alignItems: 'center', justifyContent: 'center' },
  commentRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 10, backgroundColor: 'rgba(0,0,0,0.2)', padding: 10, borderRadius: 14 }
})
