import { useEffect, useRef, useState } from 'react'
import {
  Ban,
  Check,
  Copy,
  Headphones,
  KeyRound,
  Loader2,
  Lock,
  MessageCircle,
  Music2,
  Play,
  Save,
  Search,
  Send,
  Shield,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  UserCheck,
  UserMinus,
  UserPlus,
  Users,
  X
} from 'lucide-react'
import type { SocialProfile } from '@shared/types'
import { Cover, Eq } from '@renderer/components/ui'
import { BadgeList, EquippedGiftBadge, formatBanUntil, FramedAvatar, isBanActive } from '@renderer/components/UserBadges'
import { UserProfileView } from '@renderer/components/UserProfileView'
import { cx } from '@renderer/lib/format'
import { useT } from '@renderer/lib/i18n'
import { useCurrentTrack, usePlayer } from '@renderer/store/player'
import { activityToTrack, sharedPayloadToTrack, toSharedTrack, useSocial } from '@renderer/store/social'
import { toast, useUI } from '@renderer/store/ui'

type SocialTab = 'chat' | 'friends' | 'profile' | 'support'

function Avatar({ src, name, size = 40 }: { src?: string; name: string; size?: number }): JSX.Element {
  if (src) {
    return (
      <img
        src={src}
        alt={name}
        className="shrink-0 rounded-full object-cover ring-1 ring-fg/15"
        style={{ width: size, height: size }}
      />
    )
  }
  const initial = (name.trim()[0] || '?').toUpperCase()
  return (
    <div
      className="grid shrink-0 place-items-center rounded-full bg-gradient-to-br from-accent/80 to-purple-500/80 font-bold text-white ring-1 ring-fg/15"
      style={{ width: size, height: size, fontSize: Math.round(size * 0.4) }}
    >
      {initial}
    </div>
  )
}

function fmtMsgTime(iso: string): string {
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return ''
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`
}

export function SocialView({
  initialTab,
  initialPeerId
}: {
  initialTab?: SocialTab
  initialPeerId?: string
}): JSX.Element {
  const { lang } = useT()
  const ru = lang === 'ru'

  const status = useSocial((s) => s.status)
  const friends = useSocial((s) => s.friends)
  const incoming = useSocial((s) => s.incoming)
  const outgoing = useSocial((s) => s.outgoing)
  const blocked = useSocial((s) => s.blocked)
  const messagesByPeer = useSocial((s) => s.messagesByPeer)
  const supportMessages = useSocial((s) => s.supportMessages)
  const activePeerId = useSocial((s) => s.activePeerId)
  const unreadByPeer = useSocial((s) => s.unreadByPeer)
  const unreadSupport = useSocial((s) => s.unreadSupport)
  const loadingMessages = useSocial((s) => s.loadingMessages)
  const recoveryCodeModal = useSocial((s) => s.recoveryCodeModal)
  const {
    init,
    refreshFriends,
    openChat,
    loadSupportMessages,
    sendMessage,
    deleteMessage,
    setStatus,
    setRecoveryCodeModal
  } = useSocial.getState()
  const navigate = useUI((s) => s.navigate)

  const currentTrack = useCurrentTrack()
  const [tab, setTab] = useState<SocialTab>(initialTab ?? 'friends')
  const [viewedProfileId, setViewedProfileId] = useState<string | null>(
    initialTab === 'profile' && initialPeerId ? initialPeerId : null
  )

  // Server setup form (when not configured)
  const [srvUrl, setSrvUrl] = useState(status?.supabaseUrl ?? '')
  const [srvKey, setSrvKey] = useState('')
  const [savingSrv, setSavingSrv] = useState(false)

  // Auth form
  const [authMode, setAuthMode] = useState<'login' | 'signup'>('login')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [username, setUsername] = useState('')
  const [displayName, setDisplayName] = useState('')
  const [authBusy, setAuthBusy] = useState(false)

  // Recovery code modal & unlock
  const [copiedRecovery, setCopiedRecovery] = useState(false)
  const [savedRecoveryAck, setSavedRecoveryAck] = useState(false)
  const [unlockInput, setUnlockInput] = useState('')
  const [unlockBusy, setUnlockBusy] = useState(false)

  // Chat composer
  const [msgText, setMsgText] = useState('')
  const [sending, setSending] = useState(false)
  const chatEndRef = useRef<HTMLDivElement>(null)

  // Friend search
  const [userQuery, setUserQuery] = useState('')
  const [searchResults, setSearchResults] = useState<SocialProfile[]>([])
  const [searching, setSearching] = useState(false)

  // Support chat composer
  const [supportText, setSupportText] = useState('')
  const [sendingSupport, setSendingSupport] = useState(false)
  const supportEndRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    void init()
  }, [init])

  useEffect(() => {
    if (initialTab) setTab(initialTab)
  }, [initialTab])

  useEffect(() => {
    if (initialPeerId) {
      if (initialTab === 'profile') {
        setTab('profile')
        setViewedProfileId(initialPeerId)
      } else {
        setTab('chat')
        void openChat(initialPeerId)
      }
    }
  }, [initialPeerId, initialTab, openChat])

  const activeMessages = activePeerId ? messagesByPeer[activePeerId] ?? [] : []
  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [activeMessages.length, activePeerId])

  useEffect(() => {
    if (tab === 'support' && status?.signedIn && !status.isAdmin) {
      void loadSupportMessages()
    }
  }, [tab, status?.signedIn, status?.isAdmin, loadSupportMessages])

  useEffect(() => {
    if (tab === 'support') supportEndRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [supportMessages.length, tab])

  const activeFriend = friends.find((f) => f.profile.id === activePeerId)

  const handleSaveServer = async (): Promise<void> => {
    setSavingSrv(true)
    try {
      const next = await window.soundhub.social.setServerConfig({ url: srvUrl, anonKey: srvKey })
      setStatus(next)
      toast(ru ? 'Сервер Supabase сохранён' : 'Supabase server saved', 'success')
    } catch (e) {
      toast((e as Error).message, 'error')
    } finally {
      setSavingSrv(false)
    }
  }

  const handleAuth = async (): Promise<void> => {
    setAuthBusy(true)
    try {
      if (authMode === 'login') {
        const next = await window.soundhub.social.signIn({ email, password })
        setStatus(next)
        toast(ru ? 'Добро пожаловать в SoundHub Social!' : 'Signed in!', 'success')
      } else {
        const { status: next, recoveryCode } = await window.soundhub.social.signUp({
          email,
          password,
          username,
          displayName
        })
        setStatus(next)
        setRecoveryCodeModal(recoveryCode)
        setSavedRecoveryAck(false)
        setCopiedRecovery(false)
      }
      setPassword('')
    } catch (e) {
      toast((e as Error).message, 'error')
    } finally {
      setAuthBusy(false)
    }
  }

  const handleUnlock = async (): Promise<void> => {
    if (!unlockInput.trim()) return
    setUnlockBusy(true)
    try {
      const next = await window.soundhub.social.unlockWithRecoveryCode(unlockInput)
      setStatus(next)
      setUnlockInput('')
      toast(ru ? 'Ключ шифрования разблокирован' : 'Encryption key unlocked', 'success')
      if (activePeerId) await openChat(activePeerId)
    } catch (e) {
      toast((e as Error).message, 'error')
    } finally {
      setUnlockBusy(false)
    }
  }

  const handleSend = async (attachCurrentTrack = false): Promise<void> => {
    if (!activePeerId) return
    const text = msgText.trim()
    const track = attachCurrentTrack && currentTrack ? toSharedTrack(currentTrack) ?? undefined : undefined
    if (attachCurrentTrack && !track) {
      toast(ru ? 'Сейчас нет онлайн-трека для отправки' : 'No online track playing to share', 'info')
      return
    }
    if (!text && !track) return
    setSending(true)
    try {
      await sendMessage(activePeerId, { text: text || undefined, track })
      setMsgText('')
    } catch (e) {
      toast((e as Error).message, 'error')
    } finally {
      setSending(false)
    }
  }

  const handleUserSearch = async (): Promise<void> => {
    if (userQuery.trim().length < 2) return
    setSearching(true)
    try {
      setSearchResults(await window.soundhub.social.searchUsers(userQuery))
    } catch (e) {
      toast((e as Error).message, 'error')
    } finally {
      setSearching(false)
    }
  }

  // ─── Kill-switch / maintenance ───────────────────────────────────────────────
  if (status && !status.enabled) {
    return (
      <div className="mx-auto max-w-xl px-6 py-16">
        <div className="rounded-3xl border border-amber-400/25 bg-amber-400/10 p-8 text-center">
          <ShieldAlert size={40} className="mx-auto text-amber-300" />
          <h1 className="mt-4 text-2xl font-black text-fg">
            {ru ? 'Социальные функции временно на паузе' : 'Social features paused'}
          </h1>
          <p className="mt-2 text-sm text-amber-200/90">
            {status.disabledReason ||
              (ru
                ? 'Мы временно отключили чат и профили для безопасности. Музыка, плейлисты и радио работают как обычно.'
                : 'Chat and profiles are temporarily paused for maintenance. Music playback works normally.')}
          </p>
        </div>
      </div>
    )
  }

  // ─── Server not configured yet ───────────────────────────────────────────────
  if (status && !status.configured) {
    return (
      <div className="mx-auto max-w-xl px-6 py-12">
        <div className="rounded-3xl border border-fg/10 bg-surface2/25 p-7">
          <div className="flex items-center gap-3">
            <div className="accent-btn grid h-12 w-12 place-items-center rounded-2xl">
              <ShieldCheck size={24} />
            </div>
            <div>
              <h1 className="text-2xl font-black tracking-tight text-fg">SoundHub Social</h1>
              <p className="text-xs text-muted">
                {ru ? 'Сквозное шифрование • Windows DPAPI • Supabase Free' : 'End-to-End Encrypted • Windows DPAPI • Supabase Free'}
              </p>
            </div>
          </div>

          <p className="mt-4 text-sm leading-relaxed text-fg/80">
            {ru
              ? 'Клиент профилей, друзей и зашифрованного чата уже готов. Осталось подключить твой бесплатный проект Supabase (введи Project URL и публичный anon key — секретный service_role НЕ нужен).'
              : 'The profiles, friends, and encrypted chat client is ready. Connect your free Supabase project using its Project URL and public anon key (never paste service_role).'}
          </p>

          <div className="mt-5 space-y-3">
            <div>
              <label className="mb-1 block text-xs font-semibold text-muted">Project URL</label>
              <input
                value={srvUrl}
                onChange={(e) => setSrvUrl(e.target.value)}
                placeholder="https://xxxx.supabase.co"
                spellCheck={false}
                className="field h-10 w-full rounded-xl px-3 font-mono text-xs outline-none focus:ring-2 focus:ring-accent/50"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-muted">Anon / Public Key</label>
              <input
                value={srvKey}
                onChange={(e) => setSrvKey(e.target.value)}
                placeholder="eyJhbGciOi..."
                spellCheck={false}
                className="field h-10 w-full rounded-xl px-3 font-mono text-xs outline-none focus:ring-2 focus:ring-accent/50"
              />
            </div>
            <button
              disabled={savingSrv || !srvUrl.trim() || !srvKey.trim()}
              onClick={() => void handleSaveServer()}
              className="accent-btn flex h-10 w-full items-center justify-center gap-2 rounded-full text-sm font-bold disabled:opacity-40"
            >
              {savingSrv ? <Loader2 size={16} className="animate-spin" /> : <Save size={15} />}
              {ru ? 'Подключить сервер' : 'Connect server'}
            </button>
          </div>
          <p className="mt-4 text-[11px] text-muted">
            {ru
              ? 'SQL-скрипт схемы с RLS и лимитами лежит в supabase/schema.sql. Также эти ключи будут вшиты в релиз v1.3.0 после настройки.'
              : 'The hardened SQL schema is in supabase/schema.sql.'}
          </p>
        </div>
      </div>
    )
  }

  // ─── Auth screen (Sign In / Sign Up) ─────────────────────────────────────────
  if (!status?.signedIn) {
    return (
      <div className="mx-auto max-w-md px-6 py-10">
        <div className="rounded-3xl border border-fg/10 bg-surface2/25 p-7">
          <div className="flex items-center gap-3">
            <div className="accent-btn grid h-11 w-11 place-items-center rounded-2xl">
              <Lock size={20} />
            </div>
            <div>
              <h1 className="text-xl font-black tracking-tight text-fg">SoundHub Social</h1>
              <p className="flex items-center gap-1 text-[11px] text-emerald-400">
                <ShieldCheck size={12} />
                {ru ? 'Сквозное шифрование (AES-256-GCM)' : 'End-to-End Encrypted (AES-256-GCM)'}
              </p>
            </div>
          </div>

          <div className="mt-5 grid grid-cols-2 gap-1 rounded-2xl bg-black/20 p-1">
            {(['login', 'signup'] as const).map((m) => (
              <button
                key={m}
                onClick={() => setAuthMode(m)}
                className={cx(
                  'rounded-xl py-2 text-xs font-bold transition',
                  authMode === m ? 'bg-surface2 text-fg shadow' : 'text-muted hover:text-fg'
                )}
              >
                {m === 'login' ? (ru ? 'Вход' : 'Sign In') : ru ? 'Регистрация' : 'Create Account'}
              </button>
            ))}
          </div>

          <div className="mt-5 space-y-3">
            {authMode === 'signup' && (
              <>
                <input
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  placeholder={ru ? 'Имя (например, Макс)' : 'Display name'}
                  maxLength={40}
                  className="field h-10 w-full rounded-xl px-3 text-sm outline-none focus:ring-2 focus:ring-accent/50"
                />
                <input
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  placeholder={ru ? 'Никнейм (@username, латиница/цифры/_)' : 'Username (a-z, 0-9, _)'}
                  maxLength={24}
                  spellCheck={false}
                  className="field h-10 w-full rounded-xl px-3 font-mono text-sm outline-none focus:ring-2 focus:ring-accent/50"
                />
              </>
            )}
            <input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="Email"
              className="field h-10 w-full rounded-xl px-3 text-sm outline-none focus:ring-2 focus:ring-accent/50"
            />
            <input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') void handleAuth()
              }}
              placeholder={ru ? 'Пароль (минимум 8 символов)' : 'Password (min 8 chars)'}
              className="field h-10 w-full rounded-xl px-3 text-sm outline-none focus:ring-2 focus:ring-accent/50"
            />
            <button
              disabled={authBusy}
              onClick={() => void handleAuth()}
              className="accent-btn flex h-10 w-full items-center justify-center gap-2 rounded-full text-sm font-bold disabled:opacity-40"
            >
              {authBusy && <Loader2 size={15} className="animate-spin" />}
              {authMode === 'login' ? (ru ? 'Войти' : 'Sign In') : ru ? 'Создать профиль и ключи' : 'Create Profile & Keys'}
            </button>
          </div>

          <p className="mt-4 text-[11px] leading-relaxed text-muted">
            {ru
              ? 'Ключи шифрования создаются прямо на твоём ПК и хранятся в защищённом хранилище Windows (DPAPI). Даже администратор сервера не сможет прочитать переписки.'
              : 'Encryption keys are generated locally and protected by Windows DPAPI. Even the server admin cannot read your messages.'}
          </p>
        </div>
      </div>
    )
  }

  const me = status.profile!
  const totalUnread = Object.values(unreadByPeer).reduce((a, b) => a + b, 0)
  const chatBannedSelf = isBanActive(me.chatBanUntil)

  const handleSendSupport = async (): Promise<void> => {
    const text = supportText.trim()
    if (!text) return
    setSendingSupport(true)
    try {
      const msg = await window.soundhub.social.sendSupportMessage(text)
      useSocial.setState((st) => ({
        supportMessages: st.supportMessages.some((m) => m.id === msg.id)
          ? st.supportMessages
          : [...st.supportMessages, msg]
      }))
      setSupportText('')
    } catch (e) {
      toast((e as Error).message, 'error')
    } finally {
      setSendingSupport(false)
    }
  }

  return (
    <div className="flex h-full flex-col">
      {/* Top header + tabs */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-fg/10 px-6 py-4">
        <button
          onClick={() => {
            setViewedProfileId(null)
            setTab('profile')
          }}
          className="flex items-center gap-3 text-left transition hover:opacity-90"
        >
          <FramedAvatar
            src={me.avatarData}
            name={me.displayName}
            size={40}
            badges={me.badges}
            ringColor={me.profileAccent}
          />
          <div>
            <div className="flex items-center gap-1.5">
              <h1 className="text-lg font-black tracking-tight text-fg">{me.displayName}</h1>
              <BadgeList badges={me.badges} size="sm" ru={ru} />
              <EquippedGiftBadge
                imageKey={me.equippedGiftKey}
                imageData={me.equippedGiftData}
                title={me.equippedGiftTitle}
                serial={me.equippedGiftSerial}
                size="sm"
              />
              <span className="sr-only">Protected</span>
            </div>
            <div className="text-xs text-muted">@{me.username}</div>
          </div>
        </button>

        <div className="flex items-center gap-1 rounded-2xl bg-black/20 p-1">
          {(
            [
              ['chat', ru ? 'Чат' : 'Chat', MessageCircle, totalUnread],
              ['friends', ru ? 'Друзья' : 'Friends', Users, incoming.length],
              ['profile', ru ? 'Профиль' : 'Profile', ShieldCheck, 0],
              ['support', ru ? 'Поддержка' : 'Support', Headphones, unreadSupport]
            ] as const
          ).map(([id, label, Icon, badge]) => (
            <button
              key={id}
              onClick={() => setTab(id)}
              className={cx(
                'flex items-center gap-1.5 rounded-xl px-3.5 py-1.5 text-xs font-bold transition',
                tab === id ? 'bg-surface2 text-fg shadow' : 'text-muted hover:text-fg'
              )}
            >
              <Icon size={14} />
              {label}
              {badge > 0 && (
                <span className="rounded-full bg-accent px-1.5 text-[10px] font-black text-black">{badge}</span>
              )}
            </button>
          ))}
        </div>
      </div>

      {/* Recovery Key Unlock Banner if key isn't unlocked */}
      {!status.keyUnlocked && (
        <div className="mx-6 mt-4 flex flex-wrap items-center gap-3 rounded-2xl border border-amber-400/30 bg-amber-400/10 p-3.5 text-xs">
          <KeyRound size={18} className="shrink-0 text-amber-300" />
          <div className="min-w-0 flex-1 text-amber-100">
            {ru
              ? 'Ключ шифрования заблокирован (например, после смены пароля). Введи свой код восстановления, чтобы читать и отправлять сообщения.'
              : 'Your encryption key is locked. Enter your recovery code to decrypt and send messages.'}
          </div>
          <div className="flex items-center gap-2">
            <input
              value={unlockInput}
              onChange={(e) => setUnlockInput(e.target.value)}
              placeholder="XXXX-XXXX-XXXX-..."
              className="field h-8 w-44 rounded-lg px-2.5 font-mono text-[11px] outline-none"
            />
            <button
              disabled={unlockBusy}
              onClick={() => void handleUnlock()}
              className="accent-btn h-8 rounded-full px-3.5 text-xs font-bold"
            >
              {ru ? 'Открыть' : 'Unlock'}
            </button>
          </div>
        </div>
      )}

      {/* ─── TAB 1: E2EE CHAT ───────────────────────────────────────────────── */}
      {tab === 'chat' && (
        <div className="flex min-h-0 flex-1">
          {/* Friends list sidebar */}
          <div className="w-64 shrink-0 overflow-y-auto border-r border-fg/10 p-3">
            {friends.length === 0 ? (
              <div className="p-3 text-center text-xs text-muted">
                {ru ? 'Сначала добавь друзей во вкладке «Друзья».' : 'Add friends first in the Friends tab.'}
              </div>
            ) : (
              friends.map((f) => {
                const active = activePeerId === f.profile.id
                const unread = unreadByPeer[f.profile.id] ?? 0
                const live = f.activity?.isPlaying && f.activity.trackTitle
                return (
                  <button
                    key={f.friendshipId}
                    onClick={() => void openChat(f.profile.id)}
                    className={cx(
                      'mb-1 flex w-full items-center gap-2.5 rounded-xl p-2 text-left transition',
                      active ? 'bg-surface2/80 text-fg' : 'hover:bg-surface2/35'
                    )}
                  >
                    <div className="relative">
                      <FramedAvatar
                        src={f.profile.avatarData}
                        name={f.profile.displayName}
                        size={36}
                        badges={f.profile.badges}
                        ringColor={f.profile.profileAccent}
                      />
                      {live && (
                        <span className="absolute -bottom-0.5 -right-0.5 h-2.5 w-2.5 rounded-full bg-emerald-400 ring-2 ring-canvas" />
                      )}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1">
                        <span className="truncate text-xs font-bold text-fg">{f.profile.displayName}</span>
                        <BadgeList badges={f.profile.badges} size="xs" ru={ru} />
                        <EquippedGiftBadge
                          imageKey={f.profile.equippedGiftKey}
                          imageData={f.profile.equippedGiftData}
                          title={f.profile.equippedGiftTitle}
                          serial={f.profile.equippedGiftSerial}
                          size="xs"
                        />
                      </div>
                      <div className="truncate text-[11px] text-muted">
                        {live ? `♫ ${f.activity?.trackTitle}` : `@${f.profile.username}`}
                      </div>
                    </div>
                    {unread > 0 && (
                      <span className="grid h-5 min-w-[20px] place-items-center rounded-full bg-accent px-1 text-[10px] font-black text-black">
                        {unread}
                      </span>
                    )}
                  </button>
                )
              })
            )}
          </div>

          {/* Conversation pane */}
          <div className="flex min-w-0 flex-1 flex-col">
            {!activeFriend ? (
              <div className="grid flex-1 place-items-center text-sm text-muted">
                {ru ? 'Выбери друга слева, чтобы начать зашифрованный чат' : 'Select a friend to start an encrypted chat'}
              </div>
            ) : (
              <>
                <button
                  onClick={() => {
                    setViewedProfileId(activeFriend.profile.id)
                    setTab('profile')
                  }}
                  className="flex items-center justify-between border-b border-fg/10 px-5 py-3 text-left transition hover:bg-surface2/25"
                >
                  <div className="flex items-center gap-2.5">
                    <FramedAvatar
                      src={activeFriend.profile.avatarData}
                      name={activeFriend.profile.displayName}
                      size={34}
                      badges={activeFriend.profile.badges}
                      ringColor={activeFriend.profile.profileAccent}
                    />
                    <div>
                      <div className="flex items-center gap-1.5 text-sm font-bold text-fg">
                        {activeFriend.profile.displayName}
                        <BadgeList badges={activeFriend.profile.badges} size="xs" ru={ru} />
                        <EquippedGiftBadge
                          imageKey={activeFriend.profile.equippedGiftKey}
                          imageData={activeFriend.profile.equippedGiftData}
                          title={activeFriend.profile.equippedGiftTitle}
                          serial={activeFriend.profile.equippedGiftSerial}
                          size="xs"
                        />
                      </div>
                      <div className="flex items-center gap-1 text-[11px] text-emerald-400">
                        <Lock size={10} />
                        {ru ? 'Сквозное шифрование • AES-256-GCM' : 'End-to-End Encrypted • AES-256-GCM'}
                      </div>
                    </div>
                  </div>
                </button>

                <div className="flex-1 space-y-2.5 overflow-y-auto px-5 py-4">
                  {loadingMessages ? (
                    <div className="flex items-center gap-2 text-xs text-muted">
                      <Loader2 size={14} className="animate-spin" />
                      {ru ? 'Расшифровываем сообщения…' : 'Decrypting messages…'}
                    </div>
                  ) : activeMessages.length === 0 ? (
                    <div className="py-12 text-center text-xs text-muted">
                      {ru
                        ? 'Сообщений пока нет. Отправь привет или трек!'
                        : 'No messages yet. Say hi or share a track!'}
                    </div>
                  ) : (
                    activeMessages.map((m) => {
                      const mine = m.senderId === me.id
                      return (
                        <div key={m.id} className={cx('group flex items-end gap-2', mine ? 'justify-end' : 'justify-start')}>
                          {mine && (
                            <button
                              onClick={() => void deleteMessage(activeFriend.profile.id, m.id)}
                              title={ru ? 'Удалить сообщение' : 'Delete message'}
                              className="mb-1 text-muted opacity-0 transition hover:text-red-400 group-hover:opacity-100"
                            >
                              <Trash2 size={13} />
                            </button>
                          )}
                          <div
                            className={cx(
                              'max-w-[74%] rounded-2xl px-3.5 py-2 text-sm shadow-sm',
                              mine ? 'bg-accent/20 text-fg' : 'bg-surface2/60 text-fg'
                            )}
                          >
                            {!m.decrypted ? (
                              <div className="flex items-center gap-1.5 text-xs italic text-muted">
                                <Lock size={12} />
                                {ru ? 'Не удалось расшифровать сообщение' : 'Could not decrypt message'}
                              </div>
                            ) : (
                              <>
                                {m.track && (
                                  <div className="mb-1.5 flex items-center gap-2.5 rounded-xl bg-black/25 p-2">
                                    <Cover
                                      src={m.track.cover}
                                      seed={m.track.title}
                                      iconSize={15}
                                      className="h-11 w-11 shrink-0 rounded-lg"
                                    />
                                    <div className="min-w-0 flex-1">
                                      <div className="truncate text-xs font-bold text-fg">{m.track.title}</div>
                                      <div className="truncate text-[11px] text-muted">{m.track.artist}</div>
                                    </div>
                                    <button
                                      onClick={() => {
                                        const tr = sharedPayloadToTrack(m.track!)
                                        usePlayer.getState().playQueue([tr], 0, {
                                          name: ru ? `Из чата с ${activeFriend.profile.displayName}` : `From ${activeFriend.profile.displayName}`
                                        })
                                      }}
                                      className="accent-btn grid h-8 w-8 shrink-0 place-items-center rounded-full shadow"
                                    >
                                      <Play size={13} fill="currentColor" className="ml-0.5" />
                                    </button>
                                  </div>
                                )}
                                {m.text && <p className="whitespace-pre-wrap break-words leading-snug">{m.text}</p>}
                              </>
                            )}
                            <div className="mt-1 text-right text-[10px] tabular-nums text-muted/80">
                              {fmtMsgTime(m.createdAt)}
                            </div>
                          </div>
                        </div>
                      )
                    })
                  )}
                  <div ref={chatEndRef} />
                </div>

                {/* Composer */}
                {chatBannedSelf ? (
                  <div className="border-t border-red-500/25 bg-red-500/10 px-5 py-3 text-xs text-red-200">
                    <b>{ru ? 'Отправка сообщений ограничена' : 'Messaging restricted'}</b>{' '}
                    ({ru ? 'до' : 'until'} {formatBanUntil(me.chatBanUntil, ru)}).
                    {me.chatBanReason ? ` ${ru ? 'Причина' : 'Reason'}: ${me.chatBanReason}.` : ''}{' '}
                    <span className="opacity-80">
                      {ru ? 'Музыкальный плеер работает как обычно.' : 'Playback is unaffected.'}
                    </span>
                  </div>
                ) : (
                <div className="flex items-center gap-2 border-t border-fg/10 px-4 py-3">
                  <button
                    disabled={sending || !currentTrack}
                    onClick={() => void handleSend(true)}
                    title={
                      currentTrack
                        ? ru
                          ? `Прикрепить: ${currentTrack.artist} — ${currentTrack.title}`
                          : `Share: ${currentTrack.artist} — ${currentTrack.title}`
                        : ru
                          ? 'Включи трек, чтобы отправить его'
                          : 'Play a track to share'
                    }
                    className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-surface2/60 text-muted transition hover:bg-surface2 hover:text-accent disabled:opacity-35"
                  >
                    <Music2 size={17} />
                  </button>
                  <input
                    value={msgText}
                    onChange={(e) => setMsgText(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' && !e.shiftKey) {
                        e.preventDefault()
                        void handleSend(false)
                      }
                    }}
                    maxLength={2000}
                    placeholder={ru ? 'Написать зашифрованное сообщение…' : 'Write an encrypted message…'}
                    className="field h-10 flex-1 rounded-full px-4 text-sm outline-none placeholder:text-muted focus:ring-2 focus:ring-accent/50"
                  />
                  <button
                    disabled={sending || !msgText.trim()}
                    onClick={() => void handleSend(false)}
                    className="accent-btn grid h-10 w-10 shrink-0 place-items-center rounded-full disabled:opacity-40"
                  >
                    <Send size={16} />
                  </button>
                </div>
                )}
              </>
            )}
          </div>
        </div>
      )}

      {/* ─── TAB 2: FRIENDS & SEARCH ────────────────────────────────────────── */}
      {tab === 'friends' && (
        <div className="flex-1 space-y-6 overflow-y-auto px-6 py-5">
          {/* Search users */}
          <section className="rounded-2xl border border-fg/10 bg-surface2/25 p-5">
            <h2 className="text-sm font-bold text-fg">{ru ? 'Найти друзей по @username' : 'Find friends by @username'}</h2>
            <div className="mt-3 flex gap-2">
              <div className="relative flex-1">
                <Search size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted" />
                <input
                  value={userQuery}
                  onChange={(e) => setUserQuery(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') void handleUserSearch()
                  }}
                  placeholder={ru ? 'Например, alex_music' : 'e.g. alex_music'}
                  className="field h-10 w-full rounded-xl pl-9 pr-3 text-sm outline-none focus:ring-2 focus:ring-accent/50"
                />
              </div>
              <button
                disabled={searching || userQuery.trim().length < 2}
                onClick={() => void handleUserSearch()}
                className="accent-btn h-10 rounded-full px-5 text-xs font-bold disabled:opacity-40"
              >
                {searching ? '...' : ru ? 'Найти' : 'Search'}
              </button>
            </div>
            {searchResults.length > 0 && (
              <div className="mt-3 space-y-2">
                {searchResults.map((u) => {
                  const isFriend = friends.some((f) => f.profile.id === u.id)
                  const isPending =
                    incoming.some((r) => r.profile.id === u.id) || outgoing.some((r) => r.profile.id === u.id)
                  return (
                    <div key={u.id} className="flex items-center gap-3 rounded-xl bg-black/20 p-2.5">
                      <button
                        onClick={() => {
                          setViewedProfileId(u.id)
                          setTab('profile')
                        }}
                        className="flex min-w-0 flex-1 items-center gap-3 text-left transition hover:opacity-85"
                      >
                        <FramedAvatar
                          src={u.avatarData}
                          name={u.displayName}
                          size={36}
                          badges={u.badges}
                          ringColor={u.profileAccent}
                        />
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-1">
                            <span className="truncate text-sm font-bold text-fg">{u.displayName}</span>
                            <BadgeList badges={u.badges} size="xs" ru={ru} />
                            <EquippedGiftBadge
                              imageKey={u.equippedGiftKey}
                              imageData={u.equippedGiftData}
                              title={u.equippedGiftTitle}
                              serial={u.equippedGiftSerial}
                              size="xs"
                            />
                          </div>
                          <div className="truncate text-xs text-muted">@{u.username}</div>
                        </div>
                      </button>
                      {isFriend ? (
                        <span className="text-xs font-semibold text-emerald-400">{ru ? 'Уже в друзьях' : 'Friends'}</span>
                      ) : isPending ? (
                        <span className="text-xs text-muted">{ru ? 'Заявка отправлена' : 'Pending'}</span>
                      ) : (
                        <button
                          onClick={async () => {
                            try {
                              await window.soundhub.social.sendFriendRequest(u.id)
                              toast(ru ? `Заявка отправлена → @${u.username}` : `Request sent to @${u.username}`, 'success')
                              await refreshFriends()
                            } catch (e) {
                              toast((e as Error).message, 'error')
                            }
                          }}
                          className="accent-btn flex h-8 items-center gap-1.5 rounded-full px-3.5 text-xs font-bold"
                        >
                          <UserPlus size={13} /> {ru ? 'Добавить' : 'Add'}
                        </button>
                      )}
                    </div>
                  )
                })}
              </div>
            )}
          </section>

          {/* Incoming requests */}
          {incoming.length > 0 && (
            <section className="rounded-2xl border border-accent/25 bg-accent/[0.06] p-5">
              <h2 className="text-sm font-bold text-fg">
                {ru ? `Входящие заявки (${incoming.length})` : `Incoming requests (${incoming.length})`}
              </h2>
              <div className="mt-3 space-y-2">
                {incoming.map((r) => (
                  <div key={r.friendshipId} className="flex items-center gap-3 rounded-xl bg-black/20 p-2.5">
                    <button
                      onClick={() => {
                        setViewedProfileId(r.profile.id)
                        setTab('profile')
                      }}
                      className="flex min-w-0 flex-1 items-center gap-3 text-left transition hover:opacity-85"
                    >
                      <Avatar src={r.profile.avatarData} name={r.profile.displayName} size={36} />
                      <div className="min-w-0 flex-1">
                        <div className="truncate text-sm font-bold text-fg">{r.profile.displayName}</div>
                        <div className="truncate text-xs text-muted">@{r.profile.username}</div>
                      </div>
                    </button>
                    <button
                      onClick={() => void window.soundhub.social.acceptFriendRequest(r.friendshipId).then(refreshFriends)}
                      className="accent-btn flex h-8 items-center gap-1 rounded-full px-3 text-xs font-bold"
                    >
                      <UserCheck size={13} /> {ru ? 'Принять' : 'Accept'}
                    </button>
                    <button
                      onClick={() => void window.soundhub.social.removeFriendship(r.friendshipId).then(refreshFriends)}
                      className="grid h-8 w-8 place-items-center rounded-full bg-surface2/70 text-muted hover:text-red-400"
                    >
                      <X size={14} />
                    </button>
                  </div>
                ))}
              </div>
            </section>
          )}

          {/* Friends list */}
          <section className="rounded-2xl border border-fg/10 bg-surface2/25 p-5">
            <h2 className="text-sm font-bold text-fg">
              {ru ? `Мои друзья (${friends.length})` : `Friends (${friends.length})`}
            </h2>
            {friends.length === 0 ? (
              <p className="mt-2 text-xs text-muted">
                {ru ? 'Пока пусто — найди друзей выше.' : 'No friends yet — search above.'}
              </p>
            ) : (
              <div className="mt-3 space-y-2">
                {friends.map((f) => {
                  const live = f.activity?.isPlaying ? activityToTrack(f.activity) : null
                  return (
                    <div key={f.friendshipId} className="flex flex-wrap items-center gap-3 rounded-xl bg-black/20 p-3">
                      <button
                        onClick={() => {
                          setViewedProfileId(f.profile.id)
                          setTab('profile')
                        }}
                        className="flex min-w-0 flex-1 items-center gap-3 text-left transition hover:opacity-85"
                      >
                        <FramedAvatar
                          src={f.profile.avatarData}
                          name={f.profile.displayName}
                          size={40}
                          badges={f.profile.badges}
                          ringColor={f.profile.profileAccent}
                        />
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-1.5">
                            <span className="truncate text-sm font-bold text-fg">{f.profile.displayName}</span>
                            <BadgeList badges={f.profile.badges} size="xs" ru={ru} />
                            <EquippedGiftBadge
                              imageKey={f.profile.equippedGiftKey}
                              imageData={f.profile.equippedGiftData}
                              title={f.profile.equippedGiftTitle}
                              serial={f.profile.equippedGiftSerial}
                              size="xs"
                            />
                          </div>
                          <div className="flex items-center gap-1.5 text-xs text-muted">
                            <span>@{f.profile.username}</span>
                            {live && (
                              <>
                                <span>•</span>
                                <Eq paused={false} />
                                <span className="truncate text-emerald-400">{live.title}</span>
                              </>
                            )}
                          </div>
                        </div>
                      </button>
                      {live && (
                        <button
                          onClick={() =>
                            usePlayer.getState().playQueue([live], 0, { name: `${f.profile.displayName} • Live` })
                          }
                          className="accent-btn grid h-8 w-8 place-items-center rounded-full"
                          title={ru ? 'Включить трек друга' : 'Play track'}
                        >
                          <Play size={13} fill="currentColor" className="ml-0.5" />
                        </button>
                      )}
                      <button
                        onClick={() => {
                          setTab('chat')
                          void openChat(f.profile.id)
                        }}
                        className="flex h-8 items-center gap-1.5 rounded-full bg-surface2/70 px-3 text-xs font-semibold hover:bg-surface2"
                      >
                        <MessageCircle size={13} /> {ru ? 'Чат' : 'Chat'}
                      </button>
                      <button
                        onClick={() => void window.soundhub.social.removeFriendship(f.friendshipId).then(refreshFriends)}
                        title={ru ? 'Удалить из друзей' : 'Unfriend'}
                        className="grid h-8 w-8 place-items-center rounded-full bg-surface2/60 text-muted hover:text-amber-300"
                      >
                        <UserMinus size={14} />
                      </button>
                      <button
                        onClick={() => void window.soundhub.social.blockUser(f.profile.id).then(refreshFriends)}
                        title={ru ? 'Заблокировать' : 'Block'}
                        className="grid h-8 w-8 place-items-center rounded-full bg-surface2/60 text-muted hover:text-red-400"
                      >
                        <Ban size={14} />
                      </button>
                    </div>
                  )
                })}
              </div>
            )}
          </section>

          {/* Outgoing */}
          {outgoing.length > 0 && (
            <section className="rounded-2xl border border-fg/10 bg-surface2/20 p-4">
              <h3 className="text-xs font-bold uppercase tracking-wider text-muted">
                {ru ? 'Исходящие заявки' : 'Outgoing requests'}
              </h3>
              <div className="mt-2 space-y-1.5">
                {outgoing.map((r) => (
                  <div key={r.friendshipId} className="flex items-center gap-3 rounded-xl px-2 py-1.5 text-xs">
                    <Avatar src={r.profile.avatarData} name={r.profile.displayName} size={28} />
                    <span className="flex-1 font-semibold text-fg">
                      {r.profile.displayName} <span className="text-muted">@{r.profile.username}</span>
                    </span>
                    <button
                      onClick={() => void window.soundhub.social.removeFriendship(r.friendshipId).then(refreshFriends)}
                      className="text-muted hover:text-red-400"
                    >
                      {ru ? 'Отменить' : 'Cancel'}
                    </button>
                  </div>
                ))}
              </div>
            </section>
          )}

          {/* Blocked */}
          {blocked.length > 0 && (
            <section className="rounded-2xl border border-fg/10 bg-surface2/20 p-4">
              <h3 className="text-xs font-bold uppercase tracking-wider text-muted">
                {ru ? 'Чёрный список' : 'Blocked users'}
              </h3>
              <div className="mt-2 space-y-1.5">
                {blocked.map((u) => (
                  <div key={u.id} className="flex items-center gap-3 rounded-xl px-2 py-1.5 text-xs">
                    <span className="flex-1 text-fg">@{u.username}</span>
                    <button
                      onClick={() => void window.soundhub.social.unblockUser(u.id).then(refreshFriends)}
                      className="text-accent hover:underline"
                    >
                      {ru ? 'Разблокировать' : 'Unblock'}
                    </button>
                  </div>
                ))}
              </div>
            </section>
          )}
        </div>
      )}

      {/* ─── TAB 3: RICH PROFILE & WALL COMMENTS ────────────────────────────── */}
      {tab === 'profile' && (
        <UserProfileView
          userId={viewedProfileId ?? me.id}
          onOpenProfile={(uid) => {
            setViewedProfileId(uid === me.id ? null : uid)
            setTab('profile')
          }}
          onOpenChat={(uid) => {
            setTab('chat')
            void openChat(uid)
          }}
          onBack={viewedProfileId ? () => setViewedProfileId(null) : undefined}
        />
      )}

      {/* ─── TAB 4: DIRECT SUPPORT CHAT (ONLY WITH @crow) ───────────────────── */}
      {tab === 'support' && (
        <div className="flex min-h-0 flex-1 flex-col">
          {status.isAdmin ? (
            <div className="mx-auto my-auto max-w-md rounded-3xl border border-amber-400/25 bg-surface2/30 p-7 text-center">
              <Shield size={36} className="mx-auto text-amber-300" />
              <h2 className="mt-3 text-lg font-black text-fg">
                {ru ? 'Ты администратор поддержки' : 'You are the Support admin'}
              </h2>
              <p className="mt-1.5 text-xs text-muted">
                {ru
                  ? 'Все входящие обращения пользователей находятся во вкладке «Поддержка» в Админ-панели.'
                  : 'All incoming support tickets are in the Admin Panel.'}
              </p>
              <button
                onClick={() => navigate({ name: 'admin', tab: 'support' })}
                className="accent-btn mt-4 inline-flex h-10 items-center gap-2 rounded-full px-6 text-xs font-bold"
              >
                <Headphones size={14} /> {ru ? 'Открыть обращения' : 'Open tickets'}
              </button>
            </div>
          ) : (
            <>
              <div className="flex items-center gap-3 border-b border-fg/10 px-6 py-3">
                <div className="grid h-9 w-9 place-items-center rounded-full bg-gradient-to-br from-amber-400 to-purple-600 text-white shadow">
                  <Headphones size={17} />
                </div>
                <div>
                  <div className="text-sm font-black text-fg">
                    {ru ? 'Поддержка SoundHub' : 'SoundHub Support'}
                  </div>
                  <div className="text-[11px] text-muted">
                    {ru
                      ? 'Прямой приватный чат с поддержкой — баги, донат, вопросы'
                      : 'Private chat with SoundHub Support'}
                  </div>
                </div>
              </div>

              <div className="flex-1 space-y-2.5 overflow-y-auto px-6 py-4">
                {supportMessages.length === 0 ? (
                  <div className="py-12 text-center text-xs text-muted">
                    {ru
                      ? 'Напиши сюда по любому вопросу — баг, идея или подтверждение доната (VIP / BOSS).'
                      : 'Write here about bugs, ideas, or donation verification (VIP / BOSS).'}
                  </div>
                ) : (
                  supportMessages.map((m) => (
                    <div
                      key={m.id}
                      className={cx('flex', !m.isFromAdmin ? 'justify-end' : 'justify-start')}
                    >
                      <div
                        className={cx(
                          'max-w-[76%] rounded-2xl px-3.5 py-2 text-sm',
                          !m.isFromAdmin
                            ? 'bg-accent/20 text-fg'
                            : 'border border-amber-400/25 bg-amber-500/10 text-fg'
                        )}
                      >
                        {m.isFromAdmin && (
                          <div className="mb-0.5 text-[10px] font-bold text-amber-300">
                            {ru ? 'Поддержка SoundHub' : 'SoundHub Support'}
                          </div>
                        )}
                        <p className="whitespace-pre-wrap break-words leading-snug">{m.body}</p>
                        <div className="mt-1 text-right text-[10px] tabular-nums text-muted/80">
                          {fmtMsgTime(m.createdAt)}
                        </div>
                      </div>
                    </div>
                  ))
                )}
                <div ref={supportEndRef} />
              </div>

              {chatBannedSelf ? (
                <div className="border-t border-red-500/25 bg-red-500/10 px-6 py-3 text-xs text-red-200">
                  <b>{ru ? 'Отправка сообщений ограничена' : 'Messaging restricted'}</b>{' '}
                  ({ru ? 'до' : 'until'} {formatBanUntil(me.chatBanUntil, ru)}).
                </div>
              ) : (
                <div className="flex gap-2 border-t border-fg/10 px-5 py-3">
                  <input
                    value={supportText}
                    onChange={(e) => setSupportText(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' && !e.shiftKey) {
                        e.preventDefault()
                        void handleSendSupport()
                      }
                    }}
                    maxLength={2000}
                    placeholder={ru ? 'Написать в поддержку SoundHub…' : 'Message SoundHub Support…'}
                    className="field h-10 flex-1 rounded-full px-4 text-sm outline-none focus:ring-2 focus:ring-accent/50"
                  />
                  <button
                    disabled={sendingSupport || !supportText.trim()}
                    onClick={() => void handleSendSupport()}
                    className="accent-btn grid h-10 w-10 shrink-0 place-items-center rounded-full disabled:opacity-40"
                  >
                    <Send size={16} />
                  </button>
                </div>
              )}
            </>
          )}
        </div>
      )}

      {/* One-time Recovery Code Modal right after Sign Up */}
      {recoveryCodeModal && (
        <div className="fixed inset-0 z-[80] grid place-items-center bg-black/75 p-4 backdrop-blur-sm">
          <div className="panel-strong w-full max-w-md rounded-3xl p-6 shadow-2xl">
            <div className="flex items-center gap-2.5 text-amber-300">
              <KeyRound size={22} />
              <h2 className="text-lg font-black text-fg">
                {ru ? 'Сохрани код восстановления!' : 'Save your recovery code!'}
              </h2>
            </div>
            <p className="mt-2 text-xs leading-relaxed text-fg/80">
              {ru
                ? 'Этот код нужен для расшифровки старых переписок, если ты забудешь пароль или войдёшь на новом ПК. Он показывается только один раз.'
                : 'Use this code to restore your encrypted chat history if you ever reset your password or switch PCs. Shown only once.'}
            </p>
            <div className="mt-4 flex items-center gap-2 rounded-2xl border border-amber-400/30 bg-black/40 p-3.5">
              <code className="flex-1 select-all text-center font-mono text-sm font-bold tracking-wider text-amber-200">
                {recoveryCodeModal}
              </code>
              <button
                onClick={() => {
                  void navigator.clipboard.writeText(recoveryCodeModal)
                  setCopiedRecovery(true)
                  toast(ru ? 'Код скопирован' : 'Copied', 'success')
                }}
                className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-surface2 hover:text-accent"
              >
                {copiedRecovery ? <Check size={15} className="text-emerald-400" /> : <Copy size={15} />}
              </button>
            </div>
            <label className="mt-4 flex cursor-pointer items-center gap-2 text-xs text-fg/85">
              <input
                type="checkbox"
                checked={savedRecoveryAck}
                onChange={(e) => setSavedRecoveryAck(e.target.checked)}
                className="accent-emerald-500"
              />
              {ru ? 'Я сохранил(а) этот код в надёжном месте' : 'I have saved this code safely'}
            </label>
            <button
              disabled={!savedRecoveryAck}
              onClick={() => setRecoveryCodeModal(null)}
              className="accent-btn mt-4 h-10 w-full rounded-full text-sm font-bold disabled:opacity-40"
            >
              {ru ? 'Готово' : 'Done'}
            </button>
          </div>
        </div>
      )}
    </div>
  )
}
