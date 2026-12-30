import { DISPLAY } from '../lib/fonts'
import { referralError } from '../components/ContestPanel'
import { tx } from '../lib/i18n'
import { ArrowLeft, Blend, Check, Headphones, KeyRound, Lock, MessageCircle, Play, Reply, Search, Send, Shield, UserPlus, X } from 'lucide-react-native'
import React, { useEffect, useRef, useState } from 'react'
import {
  ActivityIndicator,
  Image,
  Modal,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View
} from 'react-native'
import { appAlert } from '../store/dialog'
import { MobileProfileView } from '../components/MobileProfileView'
import { StreakBadge } from '../components/StreakBadge'
import { isStreakMilestone, streakHoursLeft, streakVisible } from '../lib/streak'
import { BadgeList, EquippedGiftBadge, formatBanUntil, FramedAvatar, isBanActive } from '../components/UserBadges'
import { mobileSocial } from '../lib/social'
import { loadFriendTaste, useFriendMix } from '../store/friendMix'
import { useCurrentTrack, usePlayer } from '../store/player'
import { useSocial } from '../store/social'
import { useColors, useTheme } from '../store/theme'
import { REACTIONS, type ChatMessage, type SocialProfile, type Track } from '../types'

export function SocialScreen(): JSX.Element {
  const c = useColors()
  const ru = useTheme((s) => s.lang) === 'ru'
  const status = useSocial((s) => s.status)
  const friends = useSocial((s) => s.friends)
  const streaks = useSocial((s) => s.streaks)
  useEffect(() => useSocial.getState().refreshStreaks(), [])
  const incoming = useSocial((s) => s.incoming)
  const messagesByPeer = useSocial((s) => s.messagesByPeer)
  const supportMessages = useSocial((s) => s.supportMessages)
  const unreadSupport = useSocial((s) => s.unreadSupport)
  const activePeerId = useSocial((s) => s.activePeerId)
  const recoveryCodeModal = useSocial((s) => s.recoveryCodeModal)
  const currentTrack = useCurrentTrack()

  const [tab, setTab] = useState<'friends' | 'chat' | 'profile' | 'support'>('friends')
  const tastes = useFriendMix((s) => s.byId)
  const friendIds = friends.map((f) => f.profile.id).join(',')
  useEffect(() => {
    if (tab === 'friends') for (const id of friendIds.split(',').filter(Boolean)) void loadFriendTaste(id).catch(() => undefined)
  }, [tab, friendIds])
  const [viewedProfileId, setViewedProfileId] = useState<string | null>(null)
  const [supportText, setSupportText] = useState('')
  const [sendingSupport, setSendingSupport] = useState(false)
  const [authMode, setAuthMode] = useState<'login' | 'signup'>('login')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [username, setUsername] = useState('')
  const [displayName, setDisplayName] = useState('')
  const [invitedBy, setInvitedBy] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const [unlockCode, setUnlockCode] = useState('')
  const [reset, setReset] = useState<null | 'email' | 'code'>(null)
  const [resetCode, setResetCode] = useState('')
  const [info, setInfo] = useState<string | null>(null)
  const [searchQ, setSearchQ] = useState('')
  const [searchRes, setSearchRes] = useState<SocialProfile[]>([])
  const [msgText, setMsgText] = useState('')
  /** The message being answered, and the message whose long-press menu is open */
  const [replyTo, setReplyTo] = useState<ChatMessage | null>(null)
  const [menuFor, setMenuFor] = useState<string | null>(null)
  const chatScroll = useRef<ScrollView>(null)
  /** Where each message sits in the list, to jump to the quoted one */
  const msgY = useRef<Record<string, number>>({})
  useEffect(() => {
    setReplyTo(null)
    setMenuFor(null)
    msgY.current = {}
  }, [activePeerId])
  const snippet = (m: ChatMessage): string =>
    !m.decrypted ? tx('Сообщение', 'Message') : m.text || (m.track ? `${m.track.artist}, ${m.track.title}` : '')
  const react = (id: string, emoji: string): void => {
    setMenuFor(null)
    void useSocial.getState().setReaction(id, emoji).catch((e) => appAlert(tx('Ошибка', 'Error'), (e as Error).message))
  }

  useEffect(() => {
    if (activePeerId) setTab('chat')
  }, [activePeerId])

  useEffect(() => {
    if (tab === 'support' && status?.signedIn && !status.isAdmin) {
      void useSocial.getState().loadSupportMessages()
    }
  }, [tab, status?.signedIn, status?.isAdmin])

  const pendingNavTab = useSocial((s) => s.pendingNavTab)
  useEffect(() => {
    if (pendingNavTab?.tab === 'social' && pendingNavTab.socialTab) {
      setTab(pendingNavTab.socialTab)
      if (pendingNavTab.socialTab === 'profile' && pendingNavTab.peerId) {
        setViewedProfileId(pendingNavTab.peerId)
      }
    }
  }, [pendingNavTab])

  if (!status?.signedIn) {
    return (
      <ScrollView style={styles.root} contentContainerStyle={{ paddingBottom: 32 }}>
        <View style={styles.heroHeader}>
          <Lock size={22} color="#10b981" />
          <Text style={[styles.heading, { color: c.fg, marginBottom: 0 }]}>SoundHub Social</Text>
        </View>
        <Text style={{ color: c.muted, fontSize: 13, marginBottom: 18 }}>
          {tx('Единый аккаунт с ПК-версией: друзья, Live Activity и защищённый чат.', 'Shared account with Desktop: friends, Live Activity & encrypted chat.')}
        </Text>

        {reset ? (
          <>
            <Text style={{ color: c.fg, fontWeight: '800', fontSize: 16, marginBottom: 6 }}>
              {tx('Сброс пароля', 'Reset password')}
            </Text>
            <Text style={{ color: c.muted, fontSize: 13, marginBottom: 12 }}>
              {reset === 'email'
                ? tx('Впиши почту аккаунта — пришлём на неё код из 6 цифр.', 'Enter your account email and we will send a 6-digit code.')
                : tx('Код отправлен на {0}. Впиши его и новый пароль.', 'We sent a code to {0}. Enter it and a new password.', email.trim())}
            </Text>
            {reset === 'email' ? (
              <TextInput
                value={email}
                onChangeText={setEmail}
                autoCapitalize="none"
                keyboardType="email-address"
                placeholder="Email"
                placeholderTextColor={c.muted}
                style={[styles.input, { backgroundColor: c.surface2, color: c.fg, borderColor: c.border }]}
              />
            ) : (
              <>
                <TextInput
                  value={resetCode}
                  onChangeText={(v) => setResetCode(v.replace(/\D/g, '').slice(0, 6))}
                  keyboardType="number-pad"
                  maxLength={6}
                  placeholder={tx('Код из письма', 'Code from the email')}
                  placeholderTextColor={c.muted}
                  style={[styles.input, { backgroundColor: c.surface2, color: c.fg, borderColor: c.border }]}
                />
                <TextInput
                  value={password}
                  onChangeText={setPassword}
                  secureTextEntry
                  placeholder={tx('Новый пароль (мин. 8 символов)', 'New password (min 8)')}
                  placeholderTextColor={c.muted}
                  style={[styles.input, { backgroundColor: c.surface2, color: c.fg, borderColor: c.border }]}
                />
              </>
            )}
            {err && <Text style={{ color: '#ff6b6b', fontSize: 12, marginBottom: 8 }}>{err}</Text>}
            <TouchableOpacity
              disabled={busy}
              onPress={async () => {
                setBusy(true)
                setErr(null)
                try {
                  if (reset === 'email') {
                    await mobileSocial.requestPasswordReset(email)
                    setPassword('')
                    setResetCode('')
                    setReset('code')
                  } else {
                    if (resetCode.length !== 6) throw new Error(tx('Впиши 6 цифр из письма', 'Enter the 6 digits from the email'))
                    await mobileSocial.confirmPasswordReset(email, resetCode, password)
                    setPassword('')
                    setReset(null)
                    setInfo(tx('Пароль изменён. Теперь войди с новым паролем.', 'Password changed. Sign in with the new one.'))
                  }
                } catch (e) {
                  setErr((e as Error).message)
                } finally {
                  setBusy(false)
                }
              }}
              style={[styles.primaryBtn, { backgroundColor: c.accent }]}
            >
              {busy ? (
                <ActivityIndicator color={c.onAccent} size="small" />
              ) : (
                <Text style={{ color: c.onAccent, fontWeight: '800', fontSize: 15 }}>
                  {reset === 'email' ? (tx('Получить код', 'Send code')) : tx('Сменить пароль', 'Change password')}
                </Text>
              )}
            </TouchableOpacity>
            <TouchableOpacity onPress={() => { setReset(null); setErr(null); setPassword('') }} style={{ paddingVertical: 14, alignItems: 'center' }}>
              <Text style={{ color: c.muted, fontSize: 13, fontWeight: '600' }}>{tx('Назад ко входу', 'Back to sign in')}</Text>
            </TouchableOpacity>
          </>
        ) : (
          <>
        {info && <Text style={{ color: c.accent, fontSize: 13, marginBottom: 10 }}>{info}</Text>}
        <View style={[styles.seg, { backgroundColor: c.surface2 }]}>
          {(['login', 'signup'] as const).map((m) => (
            <TouchableOpacity
              key={m}
              onPress={() => { setAuthMode(m); setErr(null) }}
              style={[styles.segBtn, authMode === m && { backgroundColor: c.surface }]}
            >
              <Text style={{ color: c.fg, fontWeight: '700', fontSize: 13 }}>
                {m === 'login' ? (tx('Вход', 'Sign In')) : tx('Регистрация', 'Sign Up')}
              </Text>
            </TouchableOpacity>
          ))}
        </View>

        {authMode === 'signup' && (
          <>
            <TextInput
              value={displayName}
              onChangeText={setDisplayName}
              placeholder={tx('Имя', 'Display name')}
              placeholderTextColor={c.muted}
              style={[styles.input, { backgroundColor: c.surface2, color: c.fg, borderColor: c.border }]}
            />
            <TextInput
              value={username}
              onChangeText={setUsername}
              autoCapitalize="none"
              placeholder={tx('@username (латиница, цифры, _)', '@username')}
              placeholderTextColor={c.muted}
              style={[styles.input, { backgroundColor: c.surface2, color: c.fg, borderColor: c.border }]}
            />
            <TextInput
              value={invitedBy}
              onChangeText={setInvitedBy}
              autoCapitalize="none"
              autoCorrect={false}
              maxLength={25}
              placeholder={tx('Ник друга, который пригласил (если есть)', 'Username of the friend who invited you (optional)')}
              placeholderTextColor={c.muted}
              style={[styles.input, { backgroundColor: c.surface2, color: c.fg, borderColor: c.border }]}
            />
          </>
        )}
        <TextInput
          value={email}
          onChangeText={setEmail}
          autoCapitalize="none"
          keyboardType="email-address"
          placeholder="Email"
          placeholderTextColor={c.muted}
          style={[styles.input, { backgroundColor: c.surface2, color: c.fg, borderColor: c.border }]}
        />
        <TextInput
          value={password}
          onChangeText={setPassword}
          secureTextEntry
          placeholder={tx('Пароль (мин. 8 символов)', 'Password (min 8)')}
          placeholderTextColor={c.muted}
          style={[styles.input, { backgroundColor: c.surface2, color: c.fg, borderColor: c.border }]}
        />

        {err && <Text style={{ color: '#ff6b6b', fontSize: 12, marginBottom: 8 }}>{err}</Text>}

        <TouchableOpacity
          disabled={busy}
          onPress={async () => {
            if (!email.trim() || !password) {
              setErr(tx('Введи email и пароль', 'Enter email and password'))
              return
            }
            setBusy(true)
            setErr(null)
            try {
              if (authMode === 'login') {
                const st = await mobileSocial.signIn(email.trim(), password)
                useSocial.getState().setStatus(st)
              } else {
                const res = await mobileSocial.signUp({
                  email: email.trim(),
                  password,
                  username,
                  displayName
                })
                useSocial.getState().setStatus(res.status)
                if (invitedBy.trim()) await mobileSocial.setInviter(invitedBy).catch((e) => setErr(referralError((e as Error).message)))
                useSocial.getState().setRecoveryCodeModal(res.recoveryCode)
              }
              setPassword('')
            } catch (e) {
              setErr((e as Error).message)
            } finally {
              setBusy(false)
            }
          }}
          style={[styles.primaryBtn, { backgroundColor: c.accent }]}
        >
          {busy ? (
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              <ActivityIndicator color={c.onAccent} size="small" />
              <Text style={{ color: c.onAccent, fontWeight: '800', fontSize: 14 }}>
                {tx('Подключаемся…', 'Connecting…')}
              </Text>
            </View>
          ) : (
            <Text style={{ color: c.onAccent, fontWeight: '800', fontSize: 15 }}>
              {authMode === 'login' ? (tx('Войти', 'Sign In')) : tx('Создать профиль', 'Create Profile')}
            </Text>
          )}
        </TouchableOpacity>
        {authMode === 'login' && (
          <TouchableOpacity onPress={() => { setReset('email'); setErr(null); setInfo(null) }} style={{ paddingVertical: 14, alignItems: 'center' }}>
            <Text style={{ color: c.muted, fontSize: 13, fontWeight: '600' }}>{tx('Забыли пароль?', 'Forgot password?')}</Text>
          </TouchableOpacity>
        )}
          </>
        )}
      </ScrollView>
    )
  }

  const me = status.profile!
  const chatBannedSelf = isBanActive(me.chatBanUntil)
  const activeFriend = friends.find((f) => f.profile.id === activePeerId)
  const activeMsgs = activePeerId ? messagesByPeer[activePeerId] ?? [] : []

  const openProfile = (uid: string): void => {
    setViewedProfileId(uid === me.id ? null : uid)
    setTab('profile')
  }

  return (
    <View style={styles.root}>
      {/* Tabs */}
      <View style={[styles.seg, { marginBottom: 12 }]}>
        {([
          ['friends', tx('Друзья', 'Friends'), incoming.length],
          ['chat', tx('Чат', 'Chat'), 0],
          ['profile', tx('Профиль', 'Profile'), 0],
          ['support', tx('Саппорт', 'Support'), unreadSupport]
        ] as const).map(([id, label, badge]) => (
          <TouchableOpacity
            key={id}
            onPress={() => setTab(id)}
            style={[styles.segBtn, { backgroundColor: tab === id ? c.fg : c.surface2 }]}
          >
            <Text style={{ color: tab === id ? c.bg : c.fg, fontWeight: '600', fontSize: 13 }}>
              {label}
            </Text>
            {badge > 0 && (
              <View style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: c.accent }} />
            )}
          </TouchableOpacity>
        ))}
      </View>

      {!status.keyUnlocked && status.keyUnlocking && (
        <View style={[styles.card, { borderColor: `${c.accent}44`, backgroundColor: `${c.accent}14`, marginBottom: 10 }]}>
          <ActivityIndicator color={c.accent} size="small" />
          <Text style={{ color: c.fg, fontSize: 12, fontWeight: '700', flex: 1 }}>
            {tx('Расшифровываем ключ чата…', 'Decrypting chat key…')}
          </Text>
        </View>
      )}

      {!status.keyUnlocked && !status.keyUnlocking && (
        <View style={[styles.card, { borderColor: '#f59e0b55', backgroundColor: '#f59e0b18', flexDirection: 'column' }]}>
          <Text style={{ color: '#fbbf24', fontSize: 12, fontWeight: '700' }}>
            {tx('Ключ чата заблокирован — введи код восстановления:', 'Chat key locked — enter recovery code:')}
          </Text>
          <View style={{ flexDirection: 'row', gap: 8, marginTop: 6 }}>
            <TextInput
              value={unlockCode}
              onChangeText={setUnlockCode}
              placeholder="XXXX-XXXX-..."
              placeholderTextColor={c.muted}
              style={[styles.input, { flex: 1, marginBottom: 0, backgroundColor: c.surface2, color: c.fg, borderColor: c.border }]}
            />
            <TouchableOpacity
              onPress={async () => {
                try {
                  const st = await mobileSocial.unlockWithRecoveryCode(unlockCode)
                  useSocial.getState().setStatus(st)
                  setUnlockCode('')
                } catch (e) {
                  setErr((e as Error).message)
                }
              }}
              style={[styles.smallBtn, { backgroundColor: c.accent }]}
            >
              <KeyRound size={16} color={c.onAccent} />
            </TouchableOpacity>
          </View>
        </View>
      )}

      {tab === 'friends' && (
        <ScrollView contentContainerStyle={{ paddingBottom: 24, gap: 8 }}>
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <TextInput
              value={searchQ}
              onChangeText={setSearchQ}
              autoCapitalize="none"
              placeholder={tx('Поиск по @username…', 'Search @username…')}
              placeholderTextColor={c.muted}
              style={[styles.input, { flex: 1, marginBottom: 0, backgroundColor: c.surface2, color: c.fg, borderColor: c.border }]}
            />
            <TouchableOpacity
              onPress={async () => setSearchRes(await mobileSocial.searchUsers(searchQ))}
              style={[styles.smallBtn, { backgroundColor: c.accent }]}
            >
              <Search size={18} color={c.onAccent} />
            </TouchableOpacity>
          </View>

          {searchRes.map((u) => (
            <View key={u.id} style={styles.person}>
              <TouchableOpacity
                onPress={() => openProfile(u.id)}
                style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: 10 }}
              >
                <FramedAvatar src={u.avatarData} name={u.displayName} size={36} badges={u.badges} ringColor={u.profileAccent} />
                <View style={{ flex: 1 }}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
                    <Text style={{ color: c.fg, fontWeight: '700' }}>{u.displayName}</Text>
                    <BadgeList badges={u.badges} size="xs" ru={ru} />
                    <EquippedGiftBadge imageKey={u.equippedGiftKey} imageData={u.equippedGiftData} title={u.equippedGiftTitle} serial={u.equippedGiftSerial} size="xs" />
                  </View>
                  <Text style={{ color: c.muted, fontSize: 12 }}>@{u.username}</Text>
                </View>
              </TouchableOpacity>
              <TouchableOpacity
                onPress={async () => {
                  await mobileSocial.sendFriendRequest(u.id).catch(() => undefined)
                  void useSocial.getState().refreshFriends()
                }}
                style={[styles.smallBtn, { backgroundColor: c.accent }]}
              >
                <UserPlus size={16} color={c.onAccent} />
              </TouchableOpacity>
            </View>
          ))}

          {incoming.map((r) => (
            <View key={r.friendshipId} style={[styles.card, { backgroundColor: `${c.accent}18`, borderColor: `${c.accent}44` }]}>
              <TouchableOpacity
                onPress={() => openProfile(r.profile.id)}
                style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: 10 }}
              >
                <FramedAvatar src={r.profile.avatarData} name={r.profile.displayName} size={36} badges={r.profile.badges} ringColor={r.profile.profileAccent} />
                <View style={{ flex: 1 }}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
                    <Text style={{ color: c.fg, fontWeight: '700' }}>{r.profile.displayName}</Text>
                    <BadgeList badges={r.profile.badges} size="xs" ru={ru} />
                  </View>
                  <Text style={{ color: c.muted, fontSize: 12 }}>@{r.profile.username} • {tx('заявка', 'request')}</Text>
                </View>
              </TouchableOpacity>
              <TouchableOpacity
                onPress={() => void mobileSocial.acceptFriendRequest(r.friendshipId).then(() => useSocial.getState().refreshFriends())}
                style={[styles.smallBtn, { backgroundColor: c.accent }]}
              >
                <Check size={16} color={c.onAccent} />
              </TouchableOpacity>
            </View>
          ))}

          {(() => {
            const p = friends
              .filter((f) => streakVisible(streaks[f.profile.id]) && !streaks[f.profile.id].todayDone)
              .sort((a, b) => streaks[b.profile.id].days - streaks[a.profile.id].days)[0]
            if (!p) return null
            return (
              <TouchableOpacity
                onPress={() => {
                  setTab('chat')
                  void useSocial.getState().openChat(p.profile.id)
                }}
                style={{ flexDirection: 'row', alignItems: 'center', gap: 12, padding: 12, borderRadius: 16, borderWidth: 1, borderColor: 'rgba(249,115,22,0.45)', backgroundColor: c.surface }}
              >
                <Text style={{ fontSize: 22 }}>⏳</Text>
                <View style={{ flex: 1 }}>
                  <Text style={{ color: c.fg, fontWeight: '700' }}>
                    {tx('Серия с {0} сгорит через {1} ч', 'Your streak with {0} burns in {1} h', p.profile.displayName, streakHoursLeft())}
                  </Text>
                  <Text style={{ color: c.muted, fontSize: 12 }}>{tx('Напиши или скинь трек', 'Send a message or a track')}</Text>
                </View>
              </TouchableOpacity>
            )
          })()}
          {friends.map((f) => {
            const act = f.activity
            const live: Track | null =
              act?.isPlaying && act.trackId && act.trackTitle && act.trackSource
                ? {
                    id: act.trackId,
                    source: act.trackSource,
                    title: act.trackTitle,
                    artist: act.trackArtist || 'Artist',
                    cover: act.trackCover,
                    sourceUrl: act.trackSourceUrl,
                    duration: act.trackDuration || 0,
                    addedAt: Date.now()
                  }
                : null
            return (
              <View key={f.friendshipId} style={styles.person}>
                <TouchableOpacity
                  onPress={() => openProfile(f.profile.id)}
                  style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: 10 }}
                >
                  <FramedAvatar src={f.profile.avatarData} name={f.profile.displayName} size={48} badges={f.profile.badges} ringColor={f.profile.profileAccent} />
                  <View style={{ flex: 1 }}>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
                      <Text numberOfLines={1} style={{ color: c.fg, fontWeight: '700', fontSize: 15 }}>{f.profile.displayName}</Text>
                      <BadgeList badges={f.profile.badges} size="xs" ru={ru} />
                      <EquippedGiftBadge imageKey={f.profile.equippedGiftKey} imageData={f.profile.equippedGiftData} title={f.profile.equippedGiftTitle} serial={f.profile.equippedGiftSerial} size="xs" />
                      <StreakBadge streak={streaks[f.profile.id]} />
                    </View>
                    <Text numberOfLines={1} style={{ color: c.muted, fontSize: 13 }}>
                      {live ? `${tx('Слушает', 'Listening to')} ${live.title} • ${live.artist}` : `@${f.profile.username}`}
                    </Text>
                  </View>
                </TouchableOpacity>
                {live && (
                  <TouchableOpacity
                    onPress={() => void usePlayer.getState().playQueue([live], 0)}
                    style={[styles.smallBtn, { backgroundColor: c.accent }]}
                  >
                    <Play size={15} color={c.onAccent} fill={c.onAccent} />
                  </TouchableOpacity>
                )}
                <TouchableOpacity
                  accessibilityLabel={tx('Микс с {0}', 'Mix with {0}', f.profile.displayName)}
                  onPress={() =>
                    usePlayer.getState().openDetail({
                      kind: 'collection',
                      collectionType: 'mix',
                      id: `friend-${f.profile.id}`,
                      friendId: f.profile.id,
                      title: tx('Ты и {0}', 'You and {0}', f.profile.displayName),
                      subtitle: f.profile.displayName,
                      accent: '#ff9ec4'
                    })
                  }
                  style={[styles.smallBtn, { backgroundColor: c.surface2, width: 'auto', minWidth: 42, paddingHorizontal: 11, flexDirection: 'row', gap: 6 }]}
                >
                  <Blend size={16} color={c.fg} />
                  {tastes[f.profile.id]?.match !== undefined && <Text style={{ color: c.accent, fontSize: 13, fontWeight: '800' }}>{tastes[f.profile.id].match}%</Text>}
                </TouchableOpacity>
                <TouchableOpacity
                  onPress={() => {
                    setTab('chat')
                    void useSocial.getState().openChat(f.profile.id)
                  }}
                  style={[styles.smallBtn, { backgroundColor: c.surface2 }]}
                >
                  <MessageCircle size={16} color={c.fg} />
                </TouchableOpacity>
              </View>
            )
          })}
        </ScrollView>
      )}

      {tab === 'chat' && (
        <View style={{ flex: 1 }}>
          {!activeFriend ? (
            <ScrollView contentContainerStyle={{ gap: 8 }}>
              {friends.length === 0 ? (
                <Text style={{ color: c.muted, textAlign: 'center', marginTop: 32 }}>
                  {tx('Добавь друзей во вкладке «Друзья»', 'Add friends first')}
                </Text>
              ) : (
                friends.map((f) => (
                  <TouchableOpacity
                    key={f.friendshipId}
                    onPress={() => void useSocial.getState().openChat(f.profile.id)}
                    style={styles.person}
                  >
                    <FramedAvatar src={f.profile.avatarData} name={f.profile.displayName} size={48} badges={f.profile.badges} ringColor={f.profile.profileAccent} />
                    <View style={{ flex: 1 }}>
                      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
                        <Text style={{ color: c.fg, fontWeight: '700' }}>{f.profile.displayName}</Text>
                        <BadgeList badges={f.profile.badges} size="xs" ru={ru} />
                      </View>
                      <Text style={{ color: c.muted, fontSize: 12 }}>@{f.profile.username}</Text>
                    </View>
                    <StreakBadge streak={streaks[f.profile.id]} />
                    <Lock size={14} color={c.muted} />
                  </TouchableOpacity>
                ))
              )}
            </ScrollView>
          ) : (
            <View style={{ flex: 1 }}>
              <TouchableOpacity onPress={() => void useSocial.getState().openChat(null)} style={{ flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 12 }}>
                <ArrowLeft size={20} color={c.fg} />
                <FramedAvatar src={activeFriend.profile.avatarData} name={activeFriend.profile.displayName} size={34} badges={activeFriend.profile.badges} ringColor={activeFriend.profile.profileAccent} />
                <View style={{ flex: 1 }}>
                  <Text numberOfLines={1} style={{ color: c.fg, fontSize: 16, fontWeight: '700' }}>{activeFriend.profile.displayName}</Text>
                  <Text numberOfLines={1} style={{ color: c.muted, fontSize: 12 }}>
                    {activeFriend.activity?.isPlaying && activeFriend.activity.trackTitle
                      ? `${tx('слушает', 'listening to')} ${activeFriend.activity.trackTitle}`
                      : `@${activeFriend.profile.username}`}
                  </Text>
                </View>
                <StreakBadge streak={streaks[activeFriend.profile.id]} />
              </TouchableOpacity>
              <ScrollView ref={chatScroll} style={{ flex: 1 }} contentContainerStyle={{ gap: 8, paddingBottom: 12 }}>
                {activeMsgs.map((m) => {
                  const mine = m.senderId === me.id
                  const orig = m.replyTo ? activeMsgs.find((x) => x.id === m.replyTo) : undefined
                  const reactions = Object.entries(m.reactions ?? {})
                  return (
                    <View
                      key={m.id}
                      onLayout={(e) => { msgY.current[m.id] = e.nativeEvent.layout.y }}
                      style={{ alignSelf: mine ? 'flex-end' : 'flex-start', maxWidth: '78%', alignItems: mine ? 'flex-end' : 'flex-start' }}
                    >
                    {menuFor === m.id && (
                      <View style={[styles.msgMenu, { backgroundColor: c.surface2, borderColor: c.border }]}>
                        {REACTIONS.map((e) => (
                          <TouchableOpacity key={e} onPress={() => react(m.id, e)} hitSlop={6}>
                            <Text style={{ fontSize: 22 }}>{e}</Text>
                          </TouchableOpacity>
                        ))}
                        <TouchableOpacity
                          onPress={() => { setMenuFor(null); setReplyTo(m) }}
                          hitSlop={6}
                          accessibilityLabel={tx('Ответить', 'Reply')}
                        >
                          <Reply size={22} color={c.fg} />
                        </TouchableOpacity>
                      </View>
                    )}
                    <TouchableOpacity
                      activeOpacity={0.85}
                      delayLongPress={250}
                      onLongPress={() => setMenuFor(menuFor === m.id ? null : m.id)}
                      onPress={() => menuFor && setMenuFor(null)}
                      style={[styles.bubble, { maxWidth: '100%', backgroundColor: mine ? c.accent : c.surface2 }]}
                    >
                      {m.replyTo && m.decrypted && (
                        <TouchableOpacity
                          disabled={!orig}
                          onPress={() => chatScroll.current?.scrollTo({ y: Math.max(0, (msgY.current[m.replyTo!] ?? 0) - 40), animated: true })}
                          style={{ borderLeftWidth: 2, borderLeftColor: mine ? c.onAccent : c.fg, paddingLeft: 8, marginBottom: 6, opacity: 0.85 }}
                        >
                          <Text numberOfLines={1} style={{ color: mine ? c.onAccent : c.fg, fontSize: 12, fontWeight: '700' }}>
                            {orig ? (orig.senderId === me.id ? tx('Ты', 'You') : activeFriend.profile.displayName) : tx('Ответ', 'Reply')}
                          </Text>
                          <Text numberOfLines={1} style={{ color: mine ? c.onAccent : c.muted, fontSize: 12 }}>
                            {orig ? snippet(orig) : tx('Сообщение не загружено или удалено', 'Message not loaded or deleted')}
                          </Text>
                        </TouchableOpacity>
                      )}
                      {!m.decrypted ? (
                        <Text style={{ color: c.muted, fontStyle: 'italic', fontSize: 12 }}>🔒 Encrypted</Text>
                      ) : (
                        <>
                          {m.track && (
                            <TouchableOpacity
                              onPress={() =>
                                void usePlayer.getState().playQueue(
                                  [{ ...m.track!, addedAt: Date.now() }],
                                  0
                                )
                              }
                              style={styles.trackCard}
                            >
                              {m.track.cover && <Image source={{ uri: m.track.cover }} style={styles.trackCover} />}
                              <View style={{ flex: 1 }}>
                                <Text numberOfLines={1} style={{ color: mine ? c.onAccent : c.fg, fontWeight: '600', fontSize: 14 }}>
                                  {m.track.title}
                                </Text>
                                <Text numberOfLines={1} style={{ color: mine ? c.onAccent : c.muted, opacity: 0.8, fontSize: 12 }}>
                                  {m.track.artist}
                                </Text>
                              </View>
                              <Play size={16} color={mine ? c.onAccent : c.fg} fill={mine ? c.onAccent : c.fg} />
                            </TouchableOpacity>
                          )}
                          {m.text && <Text style={{ color: mine ? c.onAccent : c.fg, fontSize: 15, lineHeight: 20 }}>{m.text}</Text>}
                        </>
                      )}
                    </TouchableOpacity>
                    {reactions.length > 0 && (
                      <View style={{ flexDirection: 'row', gap: 4, marginTop: 3 }}>
                        {reactions.map(([uid, e]) => (
                          <TouchableOpacity
                            key={uid}
                            disabled={uid !== me.id}
                            onPress={() => react(m.id, e)}
                            style={[styles.reaction, { backgroundColor: uid === me.id ? c.accent + '66' : c.surface2 }]}
                          >
                            <Text style={{ fontSize: 14 }}>{e}</Text>
                          </TouchableOpacity>
                        ))}
                      </View>
                    )}
                    </View>
                  )
                })}
                {(() => {
                  const s = streaks[activeFriend.profile.id]
                  if (!streakVisible(s)) return null
                  return (
                    <Text style={{ color: c.muted, fontSize: 12, fontWeight: '600', textAlign: 'center', marginTop: 6 }}>
                      {s.todayDone
                        ? `${isStreakMilestone(s.days) ? '🎉' : '🔥'} ${tx('Серия: {0} дн. подряд', 'Streak: {0} days in a row', s.days)}`
                        : `⏳ ${tx('Серия {0} дн. сгорит через {1} ч', 'Your {0}-day streak burns in {1} h', s.days, streakHoursLeft())}`}
                    </Text>
                  )
                })()}
              </ScrollView>
              {chatBannedSelf ? (
                <View style={{ padding: 12, borderRadius: 8, backgroundColor: '#ef444420', borderWidth: 1, borderColor: '#ef444455', marginTop: 6 }}>
                  <Text style={{ color: '#fca5a5', fontSize: 12, fontWeight: '700' }}>
                    {tx('Отправка сообщений ограничена до', 'Messaging restricted until')} {formatBanUntil(me.chatBanUntil, ru)}
                  </Text>
                </View>
              ) : (
                <>
                {replyTo && (
                  <View style={[styles.replyBar, { backgroundColor: c.surface2 }]}>
                    <Reply size={16} color={c.accent} />
                    <View style={{ flex: 1 }}>
                      <Text numberOfLines={1} style={{ color: c.fg, fontSize: 12, fontWeight: '700' }}>
                        {tx('Ответ для {0}', 'Reply to {0}', replyTo.senderId === me.id ? tx('себя', 'yourself') : activeFriend.profile.displayName)}
                      </Text>
                      <Text numberOfLines={1} style={{ color: c.muted, fontSize: 12 }}>{snippet(replyTo)}</Text>
                    </View>
                    <TouchableOpacity onPress={() => setReplyTo(null)} hitSlop={10} accessibilityLabel={tx('Отменить ответ', 'Cancel reply')}>
                      <X size={18} color={c.muted} />
                    </TouchableOpacity>
                  </View>
                )}
                <View style={{ flexDirection: 'row', gap: 8, paddingVertical: 8 }}>
                  <TextInput
                    value={msgText}
                    onChangeText={setMsgText}
                    placeholder={tx('Сообщение…', 'Message…')}
                    placeholderTextColor={c.muted}
                    style={[styles.input, { flex: 1, marginBottom: 0, backgroundColor: c.surface2, color: c.fg, borderColor: c.border }]}
                  />
                  <TouchableOpacity
                    onPress={async () => {
                      if (!msgText.trim() && !currentTrack) return
                      const text = msgText.trim() || undefined
                      setMsgText('')
                      const reply = replyTo?.id
                      setReplyTo(null)
                      await useSocial.getState().sendMessage(activeFriend.profile.id, { text, replyTo: reply }).catch((e) => {
                        appAlert('Ошибка', (e as Error).message)
                      })
                    }}
                    style={[styles.smallBtn, { backgroundColor: c.accent }]}
                  >
                    <Send size={16} color={c.onAccent} />
                  </TouchableOpacity>
                </View>
                </>
              )}
            </View>
          )}
        </View>
      )}

      {tab === 'profile' && (
        <MobileProfileView
          userId={viewedProfileId ?? me.id}
          onOpenProfile={openProfile}
          onOpenChat={(uid) => {
            setTab('chat')
            void useSocial.getState().openChat(uid)
          }}
          onBack={viewedProfileId ? () => setViewedProfileId(null) : undefined}
        />
      )}

      {tab === 'support' && (
        <View style={{ flex: 1 }}>
          {status.isAdmin ? (
            <View style={[styles.card, { backgroundColor: c.surface, borderColor: c.border, flexDirection: 'column', padding: 20, marginTop: 24 }]}>
              <Shield size={32} color="#fbbf24" />
              <Text style={{ color: c.fg, fontSize: 17, fontWeight: '800', textAlign: 'center' }}>
                {tx('Все обращения — во вкладке «Админ»', 'Tickets are in the Admin tab')}
              </Text>
              <TouchableOpacity
                onPress={() => useSocial.getState().requestNavAdmin('support')}
                style={[styles.primaryBtn, { backgroundColor: c.accent, paddingHorizontal: 22 }]}
              >
                <Text style={{ color: c.onAccent, fontWeight: '800' }}>{tx('Открыть обращения', 'Open tickets')}</Text>
              </TouchableOpacity>
            </View>
          ) : (
            <>
              <View style={[styles.card, { backgroundColor: c.surface, borderColor: c.border, marginBottom: 10 }]}>
                <Headphones size={20} color={c.accent} />
                <View style={{ flex: 1 }}>
                  <Text style={{ color: c.fg, fontWeight: '800', fontSize: 14 }}>
                    {tx('Поддержка SoundHub', 'SoundHub Support')}
                  </Text>
                  <Text style={{ color: c.muted, fontSize: 11 }}>
                    {tx('Прямой приватный чат — баги, донат, вопросы', 'Private support chat — bugs, donations, help')}
                  </Text>
                </View>
              </View>
              <ScrollView style={{ flex: 1 }} contentContainerStyle={{ gap: 8, paddingBottom: 12 }}>
                {supportMessages.length === 0 ? (
                  <Text style={{ color: c.muted, textAlign: 'center', marginTop: 32, fontSize: 12 }}>
                    {tx('Напиши сюда по любому вопросу или для подтверждения доната.', 'Message us for help or donation confirmation.')}
                  </Text>
                ) : (
                  supportMessages.map((m) => (
                    <View
                      key={m.id}
                      style={[
                        styles.bubble,
                        {
                          alignSelf: !m.isFromAdmin ? 'flex-end' : 'flex-start',
                          backgroundColor: !m.isFromAdmin ? c.accent : c.surface2
                        }
                      ]}
                    >
                      {m.isFromAdmin && (
                        <Text style={{ color: '#fbbf24', fontSize: 10, fontWeight: '800', marginBottom: 2 }}>
                          {tx('Поддержка SoundHub', 'SoundHub Support')}
                        </Text>
                      )}
                      <Text style={{ color: !m.isFromAdmin ? c.onAccent : c.fg, fontSize: 15, lineHeight: 20 }}>{m.body}</Text>
                    </View>
                  ))
                )}
              </ScrollView>
              {chatBannedSelf ? (
                <View style={{ padding: 12, borderRadius: 8, backgroundColor: '#ef444420', borderWidth: 1, borderColor: '#ef444455' }}>
                  <Text style={{ color: '#fca5a5', fontSize: 12, fontWeight: '700' }}>
                    {tx('Отправка сообщений ограничена до', 'Messaging restricted until')} {formatBanUntil(me.chatBanUntil, ru)}
                  </Text>
                </View>
              ) : (
                <View style={{ flexDirection: 'row', gap: 8, paddingVertical: 8 }}>
                  <TextInput
                    value={supportText}
                    onChangeText={setSupportText}
                    placeholder={tx('Написать в поддержку…', 'Write to Support…')}
                    placeholderTextColor={c.muted}
                    style={[styles.input, { flex: 1, marginBottom: 0, backgroundColor: c.surface2, color: c.fg, borderColor: c.border }]}
                  />
                  <TouchableOpacity
                    disabled={sendingSupport || !supportText.trim()}
                    onPress={async () => {
                      const txt = supportText.trim()
                      if (!txt) return
                      setSendingSupport(true)
                      try {
                        const msg = await mobileSocial.sendSupportMessage(txt)
                        useSocial.setState((st) => ({
                          supportMessages: st.supportMessages.some((m) => m.id === msg.id)
                            ? st.supportMessages
                            : [...st.supportMessages, msg]
                        }))
                        setSupportText('')
                      } catch (e) {
                        appAlert('Ошибка', (e as Error).message)
                      } finally {
                        setSendingSupport(false)
                      }
                    }}
                    style={[styles.smallBtn, { backgroundColor: c.accent }]}
                  >
                    <Send size={16} color={c.onAccent} />
                  </TouchableOpacity>
                </View>
              )}
            </>
          )}
        </View>
      )}

      {/* Recovery Code Modal */}
      <Modal visible={Boolean(recoveryCodeModal)} transparent animationType="fade">
        <View style={styles.modalBg}>
          <View style={[styles.modalCard, { backgroundColor: c.surface, borderColor: c.border }]}>
            <Text style={{ color: c.fg, fontSize: 18, fontWeight: '800' }}>
              {tx('Сохрани код восстановления!', 'Save your recovery code!')}
            </Text>
            <Text style={{ color: c.muted, fontSize: 12, marginVertical: 8 }}>
              {tx('Нужен для расшифровки старых чатов при входе на новом устройстве.', 'Needed to decrypt old messages on a new device.')}
            </Text>
            <Text selectable style={styles.recCode}>{recoveryCodeModal}</Text>
            <TouchableOpacity
              onPress={() => useSocial.getState().setRecoveryCodeModal(null)}
              style={[styles.primaryBtn, { backgroundColor: c.accent, marginTop: 12 }]}
            >
              <Text style={{ color: c.onAccent, fontWeight: '800' }}>{tx('Сохранил(а)', 'Saved')}</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>
    </View>
  )
}

const styles = StyleSheet.create({
  root: { flex: 1, paddingHorizontal: 16, paddingTop: 8 },
  heroHeader: { flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 8 },
  heading: { fontSize: 22, fontFamily: DISPLAY, marginBottom: 12 },
  seg: { flexDirection: 'row', gap: 7, marginBottom: 14 },
  segBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    height: 34,
    borderRadius: 17
  },
  input: {
    height: 44,
    borderRadius: 22,
    borderWidth: 1,
    paddingHorizontal: 12,
    fontSize: 14,
    marginBottom: 10
  },
  primaryBtn: {
    height: 46,
    borderRadius: 99,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 6
  },
  smallBtn: { width: 42, height: 42, borderRadius: 21, alignItems: 'center', justifyContent: 'center' },
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    padding: 12,
    borderRadius: 18,
    borderWidth: 1
  },
  person: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 8 },
  bubble: { maxWidth: '78%', borderRadius: 18, paddingHorizontal: 14, paddingVertical: 9 },
  msgMenu: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 12, paddingVertical: 8, borderRadius: 99, borderWidth: 1, marginBottom: 4 },
  reaction: { borderRadius: 99, paddingHorizontal: 8, paddingVertical: 3 },
  replyBar: { flexDirection: 'row', alignItems: 'center', gap: 10, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 8, marginTop: 6 },
  trackCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: 'rgba(0,0,0,0.18)',
    padding: 8,
    borderRadius: 12,
    marginBottom: 4
  },
  trackCover: { width: 38, height: 38, borderRadius: 9 },
  modalBg: { flex: 1, backgroundColor: 'rgba(0,0,0,0.7)', justifyContent: 'center', padding: 20 },
  modalCard: { borderRadius: 14, padding: 20 },
  recCode: {
    color: '#fbbf24',
    fontSize: 16,
    fontWeight: '800',
    textAlign: 'center',
    backgroundColor: 'rgba(0,0,0,0.4)',
    padding: 12,
    borderRadius: 8
  }
})
