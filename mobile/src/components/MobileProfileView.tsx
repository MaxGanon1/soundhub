import { streakVisible } from '../lib/streak'
import { DISPLAY } from '../lib/fonts'
import { tx } from '../lib/i18n'
import { localeTag } from '../lib/i18n'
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
  Image,
  Modal,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  TouchableOpacity,
  View
} from 'react-native'
import { DialogHost } from './DialogHost'
import { appAlert } from '../store/dialog'
import { showSnack } from '../store/snack'
import { resolveGiftImageSource } from '../lib/giftAssets'
import { mobileSocial } from '../lib/social'
import { useLibrary } from '../store/library'
import { usePlayer } from '../store/player'
import { useSocial } from '../store/social'
import { useColors, useTheme } from '../store/theme'
import type { FavoriteArtist, ProfileComment, ProfileGift, ProfilePageData, Track } from '../types'
import { BadgeList, EquippedGiftBadge, formatBanUntil, FramedAvatar, isBanActive } from './UserBadges'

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
    appAlert('Доступ к фото', 'Разреши доступ к галерее, чтобы загрузить изображение.')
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
  const streaks = useSocial((s) => s.streaks)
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
  const [myAliasDraft, setMyAliasDraft] = useState('')
  const [savingAliases, setSavingAliases] = useState(false)
  const [draftFavs, setDraftFavs] = useState<FavoriteArtist[]>([])
  const [commentText, setCommentText] = useState('')
  const [posting, setPosting] = useState(false)
  const [selectedGift, setSelectedGift] = useState<ProfileGift | null>(null)
  const [equippingId, setEquippingId] = useState<string | null>(null)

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
        setDraftFavs(res.profile.favoriteArtists ?? [])
      }
    } catch (e) {
      appAlert('Ошибка', (e as Error).message)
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
      appAlert('Ошибка', (e as Error).message)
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
        favoriteArtists: draftFavs
      })
      setData((prev) => (prev ? { ...prev, profile: prof } : prev))
      setEditing(false)
    } catch (e) {
      appAlert('Ошибка', (e as Error).message)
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
      appAlert('Ошибка', (e as Error).message)
    } finally {
      setPosting(false)
    }
  }

  const handleDeleteComment = async (cm: ProfileComment): Promise<void> => {
    try {
      await mobileSocial.deleteProfileComment(cm.id)
      setData((prev) => (prev ? { ...prev, comments: prev.comments.filter((x) => x.id !== cm.id) } : prev))
    } catch (e) {
      appAlert('Ошибка', (e as Error).message)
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
  const streak = streaks[userId]
  const bestStreak = Math.max(0, ...Object.values(streaks).map((x) => x.best))
  const stats = [
    profile.pointsBalance != null && [profile.pointsBalance.toLocaleString('ru-RU'), tx('Поинты', 'Points')],
    [String((data.gifts ?? []).length), tx('Подарки', 'Gifts')],
    !isSelf && streakVisible(streak) && [`${streak.todayDone ? '🔥' : '⏳'} ${streak.days}`, tx('Серия с тобой', 'Streak with you')],
    isSelf && bestStreak >= 2 && [`🔥 ${bestStreak}`, tx('Рекорд серии', 'Best streak')]
  ].filter(Boolean) as [string, string][]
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
                  {tx('Баннер', 'Banner')}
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
                  <Camera size={14} color={c.onAccent} />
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
                    <Palette size={14} color={editing ? c.onAccent : c.fg} />
                    <Text style={{ color: editing ? c.onAccent : c.fg, fontWeight: '700', fontSize: 12 }}>
                      {editing ? (tx('Закрыть', 'Close')) : tx('Украсить', 'Edit')}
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
                    <MessageCircle size={14} color={c.onAccent} />
                    <Text style={{ color: c.onAccent, fontWeight: '700', fontSize: 12 }}>
                      {tx('Чат', 'Chat')}
                    </Text>
                  </TouchableOpacity>
                  {!isFriend && (
                    <TouchableOpacity
                      onPress={async () => {
                        await mobileSocial.sendFriendRequest(profile.id).catch(() => undefined)
                        void useSocial.getState().refreshFriends()
                        showSnack(tx('Заявка отправлена', 'Request sent'))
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
            <Text style={{ color: c.fg, fontSize: 20, fontFamily: DISPLAY }}>{profile.displayName}</Text>
            <BadgeList badges={profile.badges} size="md" ru={ru} />
            <EquippedGiftBadge
              imageKey={profile.equippedGiftKey}
              imageData={profile.equippedGiftData}
              title={profile.equippedGiftTitle}
              serial={profile.equippedGiftSerial}
              size="md"
            />
          </View>

          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 4 }}>
            <TouchableOpacity
              onPress={async () => {
                await Clipboard.setStringAsync(`@${profile.username}`)
                showSnack(tx('Скопировано: @{0}', 'Copied: @{0}', profile.username))
              }}
            >
              <Text style={{ color: c.muted, fontSize: 13 }}>@{profile.username}</Text>
            </TouchableOpacity>
            {(profile.extraUsernames ?? []).map((alias) => (
              <TouchableOpacity
                key={alias}
                onPress={async () => {
                  await Clipboard.setStringAsync(`@${alias}`)
                  showSnack(tx('Скопировано: @{0}', 'Copied: @{0}', alias))
                }}
                style={{ paddingHorizontal: 8, paddingVertical: 1, borderRadius: 99, backgroundColor: c.surface2 }}
              >
                <Text style={{ color: c.fg, fontSize: 11, fontWeight: '600' }}>@{alias}</Text>
              </TouchableOpacity>
            ))}
          </View>

          {Boolean(profile.statusText) && (
            <View style={{ alignSelf: 'flex-start', marginTop: 8, paddingHorizontal: 10, paddingVertical: 3, borderRadius: 99, backgroundColor: `${accent}25` }}>
              <Text style={{ color: accent, fontSize: 12, fontWeight: '700' }}>{profile.statusText}</Text>
            </View>
          )}

          {Boolean(profile.bio) && (
            <Text style={{ color: c.fg, opacity: 0.88, fontSize: 13, marginTop: 8, lineHeight: 19 }}>
              {profile.bio}
            </Text>
          )}

          <View style={{ flexDirection: 'row', gap: 8, marginTop: 12 }}>
            {stats.map(([value, label]) => (
              <View key={label} style={[styles.stat, { backgroundColor: c.surface2 }]}>
                <Text numberOfLines={1} style={{ color: c.fg, fontSize: 16, fontWeight: '800' }}>{value}</Text>
                <Text numberOfLines={1} style={{ color: c.muted, fontSize: 11, marginTop: 2 }}>{label}</Text>
              </View>
            ))}
          </View>

          {profileBannedSelf && (
            <View style={{ marginTop: 10, padding: 10, borderRadius: 8, backgroundColor: '#ef444420', borderWidth: 1, borderColor: '#ef444455' }}>
              <Text style={{ color: '#fca5a5', fontSize: 12, fontWeight: '700' }}>
                {tx('Профиль и комментарии ограничены до', 'Profile restricted until')} {formatBanUntil(profile.profileBanUntil, ru)}
              </Text>
              <Text style={{ color: '#fecaca', fontSize: 11, marginTop: 2 }}>
                {tx('Музыкальный плеер работает без ограничений.', 'Music playback is unaffected.')}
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
                <Text style={{ color: c.muted, fontSize: 12 }}>
                  {tx('Сейчас слушает', 'Listening now')}
                </Text>
                <Text numberOfLines={1} style={{ color: c.fg, fontSize: 14, fontWeight: '600' }}>
                  {live.title} • {live.artist}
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
            {tx('Оформление профиля', 'Customize Profile')}
          </Text>
          <TextInput
            value={draftName}
            onChangeText={setDraftName}
            placeholder={tx('Имя', 'Display name')}
            placeholderTextColor={c.muted}
            style={[styles.input, { backgroundColor: c.surface2, color: c.fg, borderColor: c.border }]}
          />
          <TextInput
            value={draftStatus}
            onChangeText={setDraftStatus}
            placeholder={tx('Статус / настроение', 'Status / mood')}
            placeholderTextColor={c.muted}
            style={[styles.input, { backgroundColor: c.surface2, color: c.fg, borderColor: c.border }]}
          />
          <TextInput
            value={draftBio}
            onChangeText={setDraftBio}
            multiline
            placeholder={tx('Био (о себе)', 'Bio')}
            placeholderTextColor={c.muted}
            style={[styles.input, { height: 70, paddingTop: 10, backgroundColor: c.surface2, color: c.fg, borderColor: c.border }]}
          />

          <Text style={{ color: c.muted, fontSize: 11, fontWeight: '700' }}>
            {tx('Градиент шапки', 'Banner gradient')}
          </Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
            {BANNER_PRESETS.map((p) => (
              <TouchableOpacity
                key={p.id}
                onPress={() => setDraftPreset(p.id)}
                style={{
                  borderRadius: 6,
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
            {tx('Цвет акцента', 'Accent colour')}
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
              {tx('Подтянуть артистов из лайков ({0}/8)', 'Pull artists from likes ({0}/8)', draftFavs.length)}
            </Text>
          </TouchableOpacity>

          <TouchableOpacity
            disabled={saving}
            onPress={() => void handleSave()}
            style={[styles.saveBtn, { backgroundColor: accent }]}
          >
            {saving ? <ActivityIndicator color={c.onAccent} /> : <Save size={15} color={c.onAccent} />}
            <Text style={{ color: c.onAccent, fontWeight: '800' }}>{tx('Сохранить', 'Save')}</Text>
          </TouchableOpacity>

          {((profile.extraUsernameSlots ?? 0) > 0 || status?.isAdmin) && (
            <View style={{ paddingTop: 10, borderTopWidth: 1, borderTopColor: c.border, gap: 8 }}>
              <Text style={{ color: '#22d3ee', fontSize: 11, fontWeight: '800' }}>
                {tx('МОИ ДОП. ЮЗЕРНЕЙМЫ ({0}/{1})', 'EXTRA USERNAMES ({0}/{1})', (profile.extraUsernames ?? []).length, status?.isAdmin ? 4 : profile.extraUsernameSlots ?? 0)}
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
                          appAlert('Ошибка', (e as Error).message)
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
                        appAlert('Ошибка', (e as Error).message)
                      } finally {
                        setSavingAliases(false)
                      }
                    }}
                    style={[styles.saveBtn, { backgroundColor: accent, paddingHorizontal: 16 }]}
                  >
                    <Text style={{ color: c.onAccent, fontWeight: '800', fontSize: 12 }}>+</Text>
                  </TouchableOpacity>
                </View>
              )}
            </View>
          )}
        </View>
      )}

      {/* Gifts Showcase */}
      {(data.gifts?.length ?? 0) > 0 && (
        <View style={[styles.card, { backgroundColor: c.surface, borderColor: 'rgba(168,85,247,0.3)', gap: 10 }]}>
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
              <Gift size={15} color="#fbbf24" />
              <Text style={{ color: c.muted, fontSize: 12, fontWeight: '800' }}>
                {tx('Подарки ({0})', 'GIFTS ({0})', data.gifts!.length)}
              </Text>
            </View>
            {isSelf && (
              <Text style={{ color: c.muted, fontSize: 10 }}>
                {tx('Нажми, чтобы надеть возле ника', 'Tap to equip next to name')}
              </Text>
            )}
          </View>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 9 }}>
            {data.gifts!.map((g) => {
              const imgSrc = resolveGiftImageSource(g.imageKey, g.imageData)
              const equipped = Boolean(g.isEquipped || (profile.equippedGiftId && profile.equippedGiftId === g.id))
              const rarityPalette =
                g.rarity === 'legendary'
                  ? { border: 'rgba(251,191,36,0.65)', grad: ['rgba(245,158,11,0.28)', 'rgba(18,14,24,0.92)'] as [string, string], badge: '#fbbf24' }
                  : g.rarity === 'epic'
                    ? { border: 'rgba(168,85,247,0.6)', grad: ['rgba(147,51,234,0.28)', 'rgba(18,14,26,0.92)'] as [string, string], badge: '#c084fc' }
                    : g.rarity === 'rare'
                      ? { border: 'rgba(56,189,248,0.5)', grad: ['rgba(14,165,233,0.24)', 'rgba(14,18,28,0.92)'] as [string, string], badge: '#7dd3fc' }
                      : { border: c.border, grad: ['rgba(255,255,255,0.09)', 'rgba(15,15,22,0.9)'] as [string, string], badge: '#cbd5e1' }
              const fromFriend = Boolean(g.senderUsername && g.senderId !== g.ownerId)
              return (
                <TouchableOpacity
                  key={g.id}
                  activeOpacity={0.85}
                  onPress={() => setSelectedGift(g)}
                  style={{
                    width: '48.2%',
                    borderRadius: 10,
                    overflow: 'hidden',
                    borderWidth: equipped ? 1.8 : 1,
                    borderColor: equipped ? '#22d3ee' : rarityPalette.border
                  }}
                >
                  <LinearGradient
                    colors={rarityPalette.grad}
                    style={{ alignItems: 'center', padding: 11, minHeight: 158, justifyContent: 'space-between' }}
                  >
                    <View style={{ width: '100%', flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                      {g.serialNumber ? (
                        <View style={{ backgroundColor: 'rgba(0,0,0,0.45)', paddingHorizontal: 7, paddingVertical: 2, borderRadius: 99 }}>
                          <Text style={{ color: rarityPalette.badge, fontSize: 10, fontWeight: '900' }}>
                            #{g.serialNumber}
                          </Text>
                        </View>
                      ) : (
                        <View />
                      )}
                      {equipped && (
                        <View style={{ backgroundColor: 'rgba(34,211,238,0.22)', borderWidth: 1, borderColor: 'rgba(34,211,238,0.55)', paddingHorizontal: 6, paddingVertical: 2, borderRadius: 99 }}>
                          <Text style={{ color: '#67e8f9', fontSize: 9, fontWeight: '900' }}>
                            {tx('Надет ✓', 'On ✓')}
                          </Text>
                        </View>
                      )}
                    </View>

                    {imgSrc ? (
                      <Image source={imgSrc} style={{ width: 68, height: 68, marginVertical: 4 }} resizeMode="contain" />
                    ) : (
                      <Gift size={38} color="#fbbf24" style={{ marginVertical: 14 }} />
                    )}

                    <View style={{ width: '100%', alignItems: 'center', gap: 3 }}>
                      <Text numberOfLines={1} style={{ color: '#fff', fontSize: 12, fontWeight: '900' }}>
                        {g.itemTitle}
                      </Text>
                      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
                        {fromFriend && g.senderAvatarData ? (
                          <Image source={{ uri: g.senderAvatarData }} style={{ width: 14, height: 14, borderRadius: 7 }} />
                        ) : null}
                        <Text numberOfLines={1} style={{ color: 'rgba(255,255,255,0.68)', fontSize: 10, fontWeight: '600' }}>
                          {fromFriend ? `от @${g.senderUsername}` : tx('Куплен в Маркете', 'From Market')}
                        </Text>
                      </View>
                    </View>
                  </LinearGradient>
                </TouchableOpacity>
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
              {tx('Любимые исполнители', 'Favourite artists')}
            </Text>
          </View>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', rowGap: 12 }}>
            {profile.favoriteArtists!.map((ar) => (
              <View key={ar.name} style={{ width: '25%', alignItems: 'center', paddingHorizontal: 4 }}>
                {ar.cover ? (
                  <Image source={{ uri: ar.cover }} style={styles.artist} />
                ) : (
                  <View style={[styles.artist, { backgroundColor: c.surface2, alignItems: 'center', justifyContent: 'center' }]}>
                    <Music2 size={20} color={c.muted} />
                  </View>
                )}
                <Text numberOfLines={1} style={{ color: c.fg, fontSize: 11, fontWeight: '600', marginTop: 5 }}>{ar.name}</Text>
              </View>
            ))}
          </View>
        </View>
      )}

      {/* Wall Comments */}
      {(isSelf || !profile.hideWall) && (<View style={[styles.card, { backgroundColor: c.surface, borderColor: c.border, gap: 10 }]}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
          <MessageCircle size={15} color={accent} />
          <Text style={{ color: c.muted, fontSize: 12, fontWeight: '800' }}>
            {tx('Стена и комментарии ({0})', 'WALL ({0})', data.comments.length)}
          </Text>
        </View>

        <View style={{ flexDirection: 'row', gap: 8 }}>
          <TextInput
            value={commentText}
            onChangeText={setCommentText}
            placeholder={tx('Оставить комментарий…', 'Leave a comment…')}
            placeholderTextColor={c.muted}
            style={[styles.input, { flex: 1, marginBottom: 0, backgroundColor: c.surface2, color: c.fg, borderColor: c.border }]}
          />
          <TouchableOpacity
            disabled={posting || !commentText.trim()}
            onPress={() => void handlePostComment()}
            style={[styles.sendBtn, { backgroundColor: accent }]}
          >
            {posting ? <ActivityIndicator size="small" color={c.onAccent} /> : <Send size={16} color={c.onAccent} />}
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
      </View>)}

      {/* Telegram-style Collectible Gift Detail Modal */}
      <Modal
        visible={Boolean(selectedGift)}
        transparent
        animationType="fade"
        onRequestClose={() => setSelectedGift(null)}
      >
        <View style={styles.giftModalBg}>
          {selectedGift && (() => {
            const imgSrc = resolveGiftImageSource(selectedGift.imageKey, selectedGift.imageData)
            const equipped = Boolean(
              selectedGift.isEquipped || (profile.equippedGiftId && profile.equippedGiftId === selectedGift.id)
            )
            const fromFriend = Boolean(selectedGift.senderUsername && selectedGift.senderId !== selectedGift.ownerId)
            const rarityColors: [string, string] =
              selectedGift.rarity === 'legendary'
                ? ['#451a03', '#111018']
                : selectedGift.rarity === 'epic'
                  ? ['#3b0764', '#111018']
                  : selectedGift.rarity === 'rare'
                    ? ['#082f49', '#111018']
                    : ['#27272a', '#111018']
            const dateStr = (() => {
              const d = new Date(selectedGift.createdAt)
              if (Number.isNaN(d.getTime())) return ''
              return d.toLocaleDateString(localeTag(), { day: 'numeric', month: 'long', year: 'numeric' })
            })()
            return (
              <View style={[styles.giftModalCard, { borderColor: 'rgba(168,85,247,0.45)' }]}>
                <LinearGradient colors={rarityColors} style={{ padding: 20, alignItems: 'center' }}>
                  <TouchableOpacity
                    onPress={() => setSelectedGift(null)}
                    style={{ position: 'absolute', top: 12, right: 12, padding: 6 }}
                  >
                    <X size={20} color="#cbd5e1" />
                  </TouchableOpacity>

                  {imgSrc ? (
                    <Image source={imgSrc} style={{ width: 128, height: 128, marginVertical: 6 }} resizeMode="contain" />
                  ) : (
                    <Gift size={64} color="#fbbf24" style={{ marginVertical: 24 }} />
                  )}

                  <Text style={{ color: '#fff', fontSize: 22, fontWeight: '900', textAlign: 'center' }}>
                    {selectedGift.itemTitle}
                  </Text>
                  <Text style={{ color: '#fde68a', fontSize: 13, fontWeight: '800', marginTop: 4 }}>
                    {selectedGift.serialNumber
                      ? selectedGift.maxSupply
                        ? `#${selectedGift.serialNumber} ${tx('из', 'of')} ${selectedGift.maxSupply}`
                        : `#${selectedGift.serialNumber}`
                      : tx('Коллекционный подарок', 'Collectible gift')}
                  </Text>

                  <View style={styles.giftMetaBox}>
                    <View style={styles.giftMetaRow}>
                      <Text style={styles.giftMetaKey}>{tx('От кого', 'From')}</Text>
                      <TouchableOpacity
                        disabled={!fromFriend || !selectedGift.senderId}
                        onPress={() => {
                          if (selectedGift.senderId) {
                            setSelectedGift(null)
                            onOpenProfile(selectedGift.senderId)
                          }
                        }}
                        style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}
                      >
                        {fromFriend && selectedGift.senderAvatarData && (
                          <Image source={{ uri: selectedGift.senderAvatarData }} style={{ width: 18, height: 18, borderRadius: 9 }} />
                        )}
                        <Text style={styles.giftMetaVal}>
                          {fromFriend ? `@${selectedGift.senderUsername}` : tx('Маркет SoundHub', 'SoundHub Market')}
                        </Text>
                      </TouchableOpacity>
                    </View>
                    <View style={styles.giftMetaRow}>
                      <Text style={styles.giftMetaKey}>{tx('Редкость', 'Rarity')}</Text>
                      <Text style={styles.giftMetaVal}>{selectedGift.rarity.toUpperCase()}</Text>
                    </View>
                    {dateStr ? (
                      <View style={styles.giftMetaRow}>
                        <Text style={styles.giftMetaKey}>{tx('Дата', 'Date')}</Text>
                        <Text style={styles.giftMetaVal}>{dateStr}</Text>
                      </View>
                    ) : null}
                    {selectedGift.note ? (
                      <View style={{ paddingTop: 6, borderTopWidth: 1, borderTopColor: 'rgba(255,255,255,0.08)' }}>
                        <Text style={{ color: '#e2e8f0', fontSize: 12, fontStyle: 'italic', textAlign: 'center' }}>
                          «{selectedGift.note}»
                        </Text>
                      </View>
                    ) : null}
                  </View>

                  {isSelf && (
                    <TouchableOpacity
                      disabled={equippingId === selectedGift.id}
                      onPress={async () => {
                        setEquippingId(selectedGift.id)
                        try {
                          const targetId = equipped ? null : selectedGift.id
                          const updatedProf = await mobileSocial.equipProfileGift(targetId)
                          setData((prev) =>
                            prev
                              ? {
                                  ...prev,
                                  profile: updatedProf ?? prev.profile,
                                  gifts: (prev.gifts ?? []).map((item) => ({
                                    ...item,
                                    isEquipped: item.id === targetId
                                  }))
                                }
                              : prev
                          )
                          setSelectedGift((prev) => (prev ? { ...prev, isEquipped: !equipped } : prev))
                        } catch (e) {
                          appAlert('Ошибка', (e as Error).message)
                        } finally {
                          setEquippingId(null)
                        }
                      }}
                      style={[
                        styles.saveBtn,
                        {
                          width: '100%',
                          marginTop: 14,
                          backgroundColor: equipped ? 'rgba(255,255,255,0.12)' : '#22d3ee'
                        }
                      ]}
                    >
                      {equippingId === selectedGift.id ? (
                        <ActivityIndicator color={equipped ? '#fff' : c.onAccent} />
                      ) : (
                        <Text style={{ color: equipped ? '#fff' : c.onAccent, fontWeight: '900', fontSize: 14 }}>
                          {equipped
                            ? tx('Снять с ника', 'Unequip badge')
                            : tx('Надеть возле ника', 'Equip next to name')}
                        </Text>
                      )}
                    </TouchableOpacity>
                  )}
                </LinearGradient>
              </View>
            )
          })()}
        </View>
        <DialogHost />
      </Modal>
    </ScrollView>
  )
}

const styles = StyleSheet.create({
  hero: { borderRadius: 22, overflow: 'hidden' },
  bannerWrap: { height: 130, width: '100%' },
  backBtn: { position: 'absolute', top: 10, left: 10, width: 34, height: 34, borderRadius: 17, backgroundColor: 'rgba(0,0,0,0.45)', alignItems: 'center', justifyContent: 'center' },
  bannerBtn: { flexDirection: 'row', alignItems: 'center', gap: 5, backgroundColor: 'rgba(0,0,0,0.5)', paddingHorizontal: 10, paddingVertical: 6, borderRadius: 99 },
  avatarRow: { flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between', marginTop: -38 },
  camBtn: { position: 'absolute', right: -2, bottom: -2, width: 28, height: 28, borderRadius: 14, alignItems: 'center', justifyContent: 'center', borderWidth: 2, borderColor: '#0c0c12' },
  actionBtn: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 12, paddingVertical: 8, borderRadius: 99 },
  liveCard: { flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 12, padding: 8, borderRadius: 16 },
  stat: { flex: 1, borderRadius: 14, paddingVertical: 9, paddingHorizontal: 6, alignItems: 'center' },
  artist: { width: 56, height: 56, borderRadius: 28 },
  card: { padding: 14, borderRadius: 18, borderWidth: 1 },
  input: { height: 42, borderRadius: 8, borderWidth: 1, paddingHorizontal: 12, fontSize: 14 },
  saveBtn: { height: 44, borderRadius: 99, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 },
  sendBtn: { width: 42, height: 42, borderRadius: 21, alignItems: 'center', justifyContent: 'center' },
  commentRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 10, backgroundColor: 'rgba(0,0,0,0.2)', padding: 10, borderRadius: 14 },
  giftModalBg: { flex: 1, backgroundColor: 'rgba(0,0,0,0.78)', justifyContent: 'center', padding: 20 },
  giftModalCard: { borderRadius: 14, overflow: 'hidden', borderWidth: 1 },
  giftMetaBox: { width: '100%', marginTop: 14, backgroundColor: 'rgba(0,0,0,0.34)', borderRadius: 8, padding: 12, gap: 8 },
  giftMetaRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  giftMetaKey: { color: '#94a3b8', fontSize: 12, fontWeight: '600' },
  giftMetaVal: { color: '#f8fafc', fontSize: 12, fontWeight: '800' }
})
