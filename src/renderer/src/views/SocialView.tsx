import { referralError } from '@renderer/components/ContestPanel'
import { localeTag } from '@renderer/lib/i18n'
import { tx } from '@renderer/lib/i18n'
import { StreakBadge } from '@renderer/components/StreakBadge'
import { isStreakMilestone } from '@shared/streak'
import { Fragment, useEffect, useRef, useState } from 'react'
import {
  Ban,
  Check,
  Copy,
  Headphones,
  KeyRound,
  Loader2,
  Lock,
  MessageCircle,
  MoreHorizontal,
  Music2,
  Play,
  Save,
  Search,
  Send,
  Shield,
  ShieldAlert,
  ShieldCheck,
  Reply,
  SmilePlus,
  Trash2,
  UserCheck,
  UserMinus,
  UserPlus,
  X,
  Blend,
  Gift
} from 'lucide-react'
import { REACTIONS, type ChatMessage, type SocialProfile } from '@shared/types'
import { Cover } from '@renderer/components/ui'
import { BadgeList, EquippedGiftBadge, formatBanUntil, FramedAvatar, isBanActive } from '@renderer/components/UserBadges'
import { UserProfileView } from '@renderer/components/UserProfileView'
import { cx, isMac } from '@renderer/lib/format'
import { useT } from '@renderer/lib/i18n'
import { useCurrentTrack, usePlayer } from '@renderer/store/player'
import { activityToTrack, sharedPayloadToTrack, toSharedTrack, useSocial } from '@renderer/store/social'
import { loadFriendTaste, useFriendMix } from '@renderer/store/friendMix'
import { toast, useUI } from '@renderer/store/ui'
import { friendNote } from '@shared/friendMix'
import { friendMixCard } from './MixView'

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

const dayStart = (d: Date): number => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime()

/** Whole days between the message and today. */
function daysAgo(iso: string): number {
  return Math.round((dayStart(new Date()) - dayStart(new Date(iso))) / 86_400_000)
}

function fmtDay(iso: string, ru: boolean): string {
  const ago = daysAgo(iso)
  if (ago <= 0) return tx('Сегодня', 'Today')
  if (ago === 1) return tx('Вчера', 'Yesterday')
  return new Date(iso).toLocaleDateString(localeTag(), { day: 'numeric', month: 'long' })
}

/** Compact stamp for the conversation list: time, "yesterday", weekday, date. */
function fmtListTime(iso: string, ru: boolean): string {
  const ago = daysAgo(iso)
  if (ago <= 0) return fmtMsgTime(iso)
  if (ago === 1) return tx('вчера', 'yesterday')
  return new Date(iso).toLocaleDateString(
    localeTag(),
    ago < 7 ? { weekday: 'short' } : { day: 'numeric', month: 'short' }
  )
}

/** Messages from one sender within five minutes read as a single group. */
function sameGroup(a: ChatMessage | undefined, b: ChatMessage | undefined): boolean {
  return Boolean(
    a &&
      b &&
      a.senderId === b.senderId &&
      daysAgo(a.createdAt) === daysAgo(b.createdAt) &&
      Math.abs(Date.parse(b.createdAt) - Date.parse(a.createdAt)) < 5 * 60_000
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
  const streaks = useSocial((s) => s.streaks)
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
    setReaction,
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
  const [reset, setReset] = useState<null | 'email' | 'code'>(null)
  const [resetCode, setResetCode] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [username, setUsername] = useState('')
  const [displayName, setDisplayName] = useState('')
  const [invitedBy, setInvitedBy] = useState('')
  const [authBusy, setAuthBusy] = useState(false)

  // Recovery code modal & unlock
  const [copiedRecovery, setCopiedRecovery] = useState(false)
  const [savedRecoveryAck, setSavedRecoveryAck] = useState(false)
  const [unlockInput, setUnlockInput] = useState('')
  const [unlockBusy, setUnlockBusy] = useState(false)

  // Chat composer
  // one draft per chat: text typed for one friend must not be sent to another
  const [drafts, setDrafts] = useState<Record<string, string>>({})
  const msgText = activePeerId ? drafts[activePeerId] ?? '' : ''
  const [sending, setSending] = useState(false)
  const sendingRef = useRef(false)
  const chatEndRef = useRef<HTMLDivElement>(null)
  /** The message being answered, and the message whose reaction picker is open */
  const [replyTo, setReplyTo] = useState<ChatMessage | null>(null)
  const [reactFor, setReactFor] = useState<string | null>(null)
  useEffect(() => {
    setReplyTo(null)
    setReactFor(null)
  }, [activePeerId])
  /** First line of a message for quotes */
  const snippet = (m: ChatMessage): string =>
    !m.decrypted ? tx('Сообщение', 'Message') : m.text || (m.track ? `${m.track.artist}, ${m.track.title}` : '')
  const react = (id: string, emoji: string): void => {
    setReactFor(null)
    void setReaction(id, emoji).catch((e: Error) => toast(e.message, 'error'))
  }

  // Last message per friend, for the conversation list
  const [previews, setPreviews] = useState<Record<string, ChatMessage>>({})
  const friendIds = friends.map((f) => f.profile.id).join(',')
  const tastes = useFriendMix((s) => s.byId)
  useEffect(() => {
    if (tab === 'friends') for (const id of friendIds.split(',').filter(Boolean)) void loadFriendTaste(id).catch(() => undefined)
  }, [tab, friendIds])
  useEffect(() => {
    if (activePeerId) void loadFriendTaste(activePeerId).catch(() => undefined)
  }, [activePeerId])
  const chatReady = tab === 'chat' && Boolean(status?.signedIn && status.keyUnlocked)
  useEffect(() => {
    if (!chatReady || !friendIds) return
    let stale = false
    // ponytail: one query per friend, capped at 30; a single "latest per peer" query if lists grow
    for (const id of friendIds.split(',').slice(0, 30)) {
      window.soundhub.social
        .getMessages(id, 1)
        .then(([m]) => {
          if (m && !stale) setPreviews((p) => ({ ...p, [id]: m }))
        })
        .catch(() => undefined)
    }
    return () => {
      stale = true
    }
  }, [chatReady, friendIds])

  // Friend "…" menu
  const [menuFor, setMenuFor] = useState<string | null>(null)
  useEffect(() => {
    if (!menuFor) return
    const close = (): void => setMenuFor(null)
    const onKey = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') close()
    }
    window.addEventListener('click', close)
    window.addEventListener('keydown', onKey)
    return () => {
      window.removeEventListener('click', close)
      window.removeEventListener('keydown', onKey)
    }
  }, [menuFor])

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

  // Away from the chat no conversation is "open": new messages there must count as unread and be announced.
  useEffect(() => {
    if (tab !== 'chat') void openChat(null)
  }, [tab, openChat])
  useEffect(() => () => void openChat(null), [openChat])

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
    chatEndRef.current?.scrollIntoView()
  }, [activeMessages.length, activePeerId, tab])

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
      toast(tx('Сервер Supabase сохранён', 'Supabase server saved'), 'success')
    } catch (e) {
      toast((e as Error).message, 'error')
    } finally {
      setSavingSrv(false)
    }
  }

  const handleReset = async (): Promise<void> => {
    setAuthBusy(true)
    try {
      if (reset === 'email') {
        await window.soundhub.social.requestPasswordReset(email)
        setPassword('')
        setResetCode('')
        setReset('code')
      } else {
        if (resetCode.length !== 6) throw new Error(tx('Впиши 6 цифр из письма', 'Enter the 6 digits from the email'))
        await window.soundhub.social.confirmPasswordReset({ email, code: resetCode, password })
        setPassword('')
        setReset(null)
        toast(tx('Пароль изменён. Теперь войди с новым паролем.', 'Password changed. Sign in with the new one.'), 'success')
      }
    } catch (e) {
      toast((e as Error).message.replace(/^Error invoking remote method '[^']+': (Error: )?/, ''), 'error')
    } finally {
      setAuthBusy(false)
    }
  }

  const handleAuth = async (): Promise<void> => {
    setAuthBusy(true)
    try {
      if (authMode === 'login') {
        const next = await window.soundhub.social.signIn({ email, password })
        setStatus(next)
        toast(tx('Добро пожаловать в SoundHub Social!', 'Signed in!'), 'success')
      } else {
        const { status: next, recoveryCode } = await window.soundhub.social.signUp({
          email,
          password,
          username,
          displayName
        })
        setStatus(next)
        if (invitedBy.trim())
          void window.soundhub.social
            .setInviter(invitedBy)
            .catch((e) => toast(referralError((e as Error).message), 'error'))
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
      toast(tx('Ключ шифрования разблокирован', 'Encryption key unlocked'), 'success')
      if (activePeerId) await openChat(activePeerId)
    } catch (e) {
      toast((e as Error).message, 'error')
    } finally {
      setUnlockBusy(false)
    }
  }

  const handleSend = async (attachCurrentTrack = false): Promise<void> => {
    if (!activePeerId || sendingRef.current) return
    const peerId = activePeerId
    const text = msgText.trim()
    const track = attachCurrentTrack && currentTrack ? toSharedTrack(currentTrack) ?? undefined : undefined
    if (attachCurrentTrack && !track) {
      toast(tx('Сейчас нет онлайн-трека для отправки', 'No online track playing to share'), 'info')
      return
    }
    if (!text && !track) return
    sendingRef.current = true
    setSending(true)
    try {
      await sendMessage(peerId, { text: text || undefined, track, replyTo: replyTo?.id })
      setReplyTo(null)
      // whatever was typed meanwhile stays
      setDrafts((d) => ((d[peerId] ?? '').trim() === text ? { ...d, [peerId]: '' } : d))
    } catch (e) {
      toast((e as Error).message, 'error')
    } finally {
      sendingRef.current = false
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
            {tx('Социальные функции временно на паузе', 'Social features paused')}
          </h1>
          <p className="mt-2 text-sm text-amber-200/90">
            {status.disabledReason ||
              (tx('Мы временно отключили чат и профили для безопасности. Музыка, плейлисты и радио работают как обычно.', 'Chat and profiles are temporarily paused for maintenance. Music playback works normally.'))}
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
                {`${tx('Сквозное шифрование', 'End-to-End Encrypted')} • ${isMac ? 'macOS Keychain' : 'Windows DPAPI'} • Supabase Free`}
              </p>
            </div>
          </div>

          <p className="mt-4 text-sm leading-relaxed text-fg/80">
            {tx('Клиент профилей, друзей и зашифрованного чата уже готов. Осталось подключить твой бесплатный проект Supabase (введи Project URL и публичный anon key — секретный service_role НЕ нужен).', 'The profiles, friends, and encrypted chat client is ready. Connect your free Supabase project using its Project URL and public anon key (never paste service_role).')}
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
              {tx('Подключить сервер', 'Connect server')}
            </button>
          </div>
          <p className="mt-4 text-[11px] text-muted">
            {tx('SQL-скрипт схемы с RLS и лимитами лежит в supabase/schema.sql. Также эти ключи будут вшиты в релиз v1.3.0 после настройки.', 'The hardened SQL schema is in supabase/schema.sql.')}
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
                {tx('Сквозное шифрование (AES-256-GCM)', 'End-to-End Encrypted (AES-256-GCM)')}
              </p>
            </div>
          </div>

          <div className="mt-5 grid grid-cols-2 gap-1 rounded-2xl bg-black/20 p-1">
            {(['login', 'signup'] as const).map((m) => (
              <button
                key={m}
                onClick={() => {
                  setAuthMode(m)
                  setReset(null)
                }}
                className={cx(
                  'rounded-xl py-2 text-xs font-bold transition',
                  authMode === m ? 'bg-surface2 text-fg shadow' : 'text-muted hover:text-fg'
                )}
              >
                {m === 'login' ? (tx('Вход', 'Sign In')) : tx('Регистрация', 'Create Account')}
              </button>
            ))}
          </div>

          {reset ? (
            <div className="mt-5 space-y-3">
              <p className="text-xs leading-relaxed text-muted">
                {reset === 'email'
                  ? tx('Впиши почту аккаунта — пришлём на неё код из 6 цифр.', 'Enter your account email and we will send a 6-digit code.')
                  : tx('Код отправлен на {0}. Впиши его и новый пароль.', 'We sent a code to {0}. Enter it and a new password.', email.trim())}
              </p>
              {reset === 'email' ? (
                <input
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') void handleReset()
                  }}
                  placeholder="Email"
                  className="field h-10 w-full rounded-xl px-3 text-sm outline-none focus:ring-2 focus:ring-accent/50"
                />
              ) : (
                <>
                  <input
                    value={resetCode}
                    onChange={(e) => setResetCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                    inputMode="numeric"
                    placeholder={tx('Код из письма', 'Code from the email')}
                    className="field h-10 w-full rounded-xl px-3 text-center font-mono text-lg tracking-[0.4em] outline-none focus:ring-2 focus:ring-accent/50"
                  />
                  <input
                    type="password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') void handleReset()
                    }}
                    placeholder={tx('Новый пароль (минимум 8 символов)', 'New password (min 8 chars)')}
                    className="field h-10 w-full rounded-xl px-3 text-sm outline-none focus:ring-2 focus:ring-accent/50"
                  />
                </>
              )}
              <button
                disabled={authBusy}
                onClick={() => void handleReset()}
                className="accent-btn flex h-10 w-full items-center justify-center gap-2 rounded-full text-sm font-bold disabled:opacity-40"
              >
                {authBusy && <Loader2 size={15} className="animate-spin" />}
                {reset === 'email' ? (tx('Получить код', 'Send code')) : tx('Сменить пароль', 'Change password')}
              </button>
              <button
                onClick={() => {
                  setReset(null)
                  setPassword('')
                }}
                className="w-full text-center text-xs font-semibold text-muted hover:text-fg"
              >
                {tx('Назад ко входу', 'Back to sign in')}
              </button>
            </div>
          ) : (
          <div className="mt-5 space-y-3">
            {authMode === 'signup' && (
              <>
                <input
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  placeholder={tx('Имя (например, Макс)', 'Display name')}
                  maxLength={40}
                  className="field h-10 w-full rounded-xl px-3 text-sm outline-none focus:ring-2 focus:ring-accent/50"
                />
                <input
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  placeholder={tx('Никнейм (@username, латиница/цифры/_)', 'Username (a-z, 0-9, _)')}
                  maxLength={24}
                  spellCheck={false}
                  className="field h-10 w-full rounded-xl px-3 font-mono text-sm outline-none focus:ring-2 focus:ring-accent/50"
                />
                <input
                  value={invitedBy}
                  onChange={(e) => setInvitedBy(e.target.value)}
                  placeholder={tx('Ник друга, который пригласил (если есть)', 'Username of the friend who invited you (optional)')}
                  maxLength={25}
                  spellCheck={false}
                  className="field h-10 w-full rounded-xl px-3 text-sm outline-none focus:ring-2 focus:ring-accent/50"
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
              placeholder={tx('Пароль (минимум 8 символов)', 'Password (min 8 chars)')}
              className="field h-10 w-full rounded-xl px-3 text-sm outline-none focus:ring-2 focus:ring-accent/50"
            />
            <button
              disabled={authBusy}
              onClick={() => void handleAuth()}
              className="accent-btn flex h-10 w-full items-center justify-center gap-2 rounded-full text-sm font-bold disabled:opacity-40"
            >
              {authBusy && <Loader2 size={15} className="animate-spin" />}
              {authMode === 'login' ? (tx('Войти', 'Sign In')) : tx('Создать профиль и ключи', 'Create Profile & Keys')}
            </button>
            {authMode === 'login' && (
              <button
                onClick={() => setReset('email')}
                className="w-full text-center text-xs font-semibold text-muted hover:text-fg"
              >
                {tx('Забыли пароль?', 'Forgot password?')}
              </button>
            )}
          </div>
          )}

          <p className="mt-4 text-[11px] leading-relaxed text-muted">
            {tx('Ключи шифрования создаются прямо на твоём {1}. Переписки зашифрованы.', 'Encryption keys are generated locally and protected by {0}. Your messages are encrypted.', isMac ? 'the macOS Keychain' : 'Windows DPAPI', isMac ? 'Mac и хранятся в Связке ключей' : 'ПК и хранятся в защищённом хранилище Windows (DPAPI)')}
          </p>
        </div>
      </div>
    )
  }

  const me = status.profile!
  const totalUnread = Object.values(unreadByPeer).reduce((a, b) => a + b, 0)
  const chatBannedSelf = isBanActive(me.chatBanUntil)

  /** Live messages win over the one fetched for the list. */
  const lastMessage = (peerId: string): ChatMessage | undefined => {
    const live = messagesByPeer[peerId]?.at(-1)
    const fetched = previews[peerId]
    // An opened chat is complete, so an empty one really is empty (e.g. everything was deleted).
    if (peerId === activePeerId && messagesByPeer[peerId] && !loadingMessages) return live
    return live && (!fetched || live.createdAt >= fetched.createdAt) ? live : fetched
  }
  const lastOf = (peerId: string): string => lastMessage(peerId)?.createdAt ?? ''
  const previewText = (m: ChatMessage): string => {
    const body = !m.decrypted
      ? tx('сообщение', 'message')
      : m.text || (m.track ? `${m.track.artist}, ${m.track.title}` : '')
    return m.senderId === me.id ? `${tx('Ты', 'You')}: ${body}` : body
  }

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
      {/* Tabs */}
      <div className="flex shrink-0 flex-wrap items-center gap-2 px-6 pb-3 pt-4">
        {(
          [
            ['chat', tx('Чат', 'Chat'), totalUnread],
            ['friends', tx('Друзья', 'Friends'), incoming.length],
            ['profile', tx('Профиль', 'Profile'), 0],
            ['support', tx('Поддержка', 'Support'), unreadSupport]
          ] as const
        ).map(([id, label, badge]) => (
          <button
            key={id}
            onClick={() => {
              if (id === 'profile') setViewedProfileId(null)
              setTab(id)
            }}
            className={cx(
              'flex h-9 items-center gap-2 rounded-full px-4 text-[13px] font-semibold transition',
              tab === id ? 'bg-accent text-accent-fg' : 'bg-surface2/60 text-fg hover:bg-surface2'
            )}
          >
            {label}
            {badge > 0 && (
              <span className={cx('grid h-5 min-w-[20px] place-items-center rounded-full px-1.5 text-xs font-bold', tab === id ? 'bg-black/25' : 'bg-accent text-accent-fg')}>
                {badge}
              </span>
            )}
          </button>
        ))}
      </div>

      {/* Recovery Key Unlock Banner if key isn't unlocked */}
      {!status.keyUnlocked && (
        <div className="mx-6 mt-4 flex flex-wrap items-center gap-3 rounded-2xl border border-amber-400/30 bg-amber-400/10 p-3.5 text-xs">
          <KeyRound size={18} className="shrink-0 text-amber-300" />
          <div className="min-w-0 flex-1 text-amber-100">
            {tx('Ключ шифрования заблокирован (например, после смены пароля). Введи свой код восстановления, чтобы читать и отправлять сообщения.', 'Your encryption key is locked. Enter your recovery code to decrypt and send messages.')}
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
              {tx('Открыть', 'Unlock')}
            </button>
          </div>
        </div>
      )}

      {/* ─── TAB 1: E2EE CHAT ───────────────────────────────────────────────── */}
      {tab === 'chat' && (
        <div className="flex min-h-0 flex-1 gap-3 px-5 pb-4">
          {/* Friends list sidebar */}
          <div className="card w-[clamp(220px,25%,300px)] shrink-0 overflow-y-auto overflow-x-hidden p-2.5">
            {friends.length === 0 ? (
              <div className="p-3 text-center text-xs text-muted">
                {tx('Сначала добавь друзей во вкладке «Друзья».', 'Add friends first in the Friends tab.')}
              </div>
            ) : (
              [...friends]
                .sort((a, b) => lastOf(b.profile.id).localeCompare(lastOf(a.profile.id)))
                .map((f) => {
                const last = lastMessage(f.profile.id)
                const active = activePeerId === f.profile.id
                const unread = unreadByPeer[f.profile.id] ?? 0
                const live = f.activity?.isPlaying && f.activity.trackTitle
                return (
                  <button
                    key={f.friendshipId}
                    onClick={() => void openChat(f.profile.id)}
                    className={cx(
                      'flex h-16 w-full items-center gap-3.5 rounded-[14px] px-2.5 text-left transition',
                      active ? 'bg-accent/20' : 'hover:bg-surface2/35'
                    )}
                  >
                    <div className="relative">
                      <FramedAvatar
                        src={f.profile.avatarData}
                        name={f.profile.displayName}
                        size={40}
                        badges={f.profile.badges}
                        ringColor={f.profile.profileAccent}
                      />
                      {live && (
                        <span className="absolute -bottom-0.5 -right-0.5 h-2.5 w-2.5 rounded-full bg-emerald-400 ring-2 ring-canvas" />
                      )}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1">
                        <span className="truncate text-sm font-semibold text-fg">{f.profile.displayName}</span>
                        <BadgeList badges={f.profile.badges} size="xs" ru={ru} />
                        <EquippedGiftBadge
                          imageKey={f.profile.equippedGiftKey}
                          imageData={f.profile.equippedGiftData}
                          title={f.profile.equippedGiftTitle}
                          serial={f.profile.equippedGiftSerial}
                          size="xs"
                        />
                        <StreakBadge streak={streaks[f.profile.id]} />
                      </div>
                      <div className="mt-0.5 truncate text-[13px] text-muted">
                        {last ? previewText(last) : live ? (tx('слушает «{0}»', 'listening to {0}', f.activity?.trackTitle)) : `@${f.profile.username}`}
                      </div>
                    </div>
                    <span className="flex shrink-0 flex-col items-end gap-1 self-start pt-[13px]">
                      {last && <span className="text-xs tabular-nums text-muted">{fmtListTime(last.createdAt, ru)}</span>}
                      {unread > 0 && (
                        <span className="grid h-5 min-w-[20px] place-items-center rounded-full bg-accent px-1.5 text-xs font-bold text-accent-fg">
                          {unread}
                        </span>
                      )}
                    </span>
                  </button>
                )
              })
            )}
          </div>

          {/* Conversation pane */}
          <div className="card flex min-w-0 flex-1 flex-col overflow-hidden">
            {!activeFriend ? (
              <div className="grid flex-1 place-items-center text-sm text-muted">
                {tx('Выбери, кому написать', 'Select a friend to start an encrypted chat')}
              </div>
            ) : (
              <>
                <button
                  onClick={() => {
                    setViewedProfileId(activeFriend.profile.id)
                    setTab('profile')
                  }}
                  className="flex h-[68px] shrink-0 items-center justify-between border-b border-fg/10 px-6 text-left transition hover:bg-surface2/25"
                >
                  <div className="flex min-w-0 items-center gap-3.5">
                    <FramedAvatar
                      src={activeFriend.profile.avatarData}
                      name={activeFriend.profile.displayName}
                      size={40}
                      badges={activeFriend.profile.badges}
                      ringColor={activeFriend.profile.profileAccent}
                    />
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 text-[15px] font-semibold text-fg">
                        {activeFriend.profile.displayName}
                        <BadgeList badges={activeFriend.profile.badges} size="xs" ru={ru} />
                        <EquippedGiftBadge
                          imageKey={activeFriend.profile.equippedGiftKey}
                          imageData={activeFriend.profile.equippedGiftData}
                          title={activeFriend.profile.equippedGiftTitle}
                          serial={activeFriend.profile.equippedGiftSerial}
                          size="xs"
                        />
                        <StreakBadge streak={streaks[activeFriend.profile.id]} />
                      </div>
                      <div className="mt-0.5 truncate text-[13px] text-muted">
                        {activeFriend.activity?.isPlaying && activeFriend.activity.trackTitle
                          ? `${tx('слушает', 'listening to')} «${activeFriend.activity.trackTitle}»`
                          : `@${activeFriend.profile.username}`}
                      </div>
                    </div>
                  </div>
                  <span
                    title={tx('Переписка зашифрована, читаете только вы двое', 'End-to-end encrypted')}
                    className="shrink-0 text-muted"
                  >
                    <Lock size={16} />
                  </span>
                </button>

                <div className="flex-1 overflow-y-auto px-6 pb-4 pt-5">
                  {loadingMessages && activeMessages.length === 0 ? (
                    <div className="flex items-center gap-2 text-sm text-muted">
                      <Loader2 size={14} className="animate-spin" />
                      {tx('Загружаем переписку…', 'Loading messages…')}
                    </div>
                  ) : activeMessages.length === 0 ? (
                    <div className="py-12 text-center text-sm text-muted">
                      {tx('Сообщений пока нет. Напиши привет или скинь трек.', 'No messages yet. Say hi or share a track.')}
                    </div>
                  ) : (
                    activeMessages.map((m, i) => {
                      const mine = m.senderId === me.id
                      const prev = activeMessages[i - 1]
                      const newDay = !prev || daysAgo(prev.createdAt) !== daysAgo(m.createdAt)
                      const groupStart = !sameGroup(prev, m)
                      const groupEnd = !sameGroup(m, activeMessages[i + 1])
                      const time = groupEnd ? fmtMsgTime(m.createdAt) : ''
                      const trackOnly = m.decrypted && Boolean(m.track) && !m.text
                      return (
                        <Fragment key={m.id}>
                          {newDay && (
                            <div className={cx('mb-3.5 text-center text-[13px] text-muted', i > 0 && 'mt-7')}>
                              {fmtDay(m.createdAt, ru)}
                            </div>
                          )}
                          <div
                            id={`msg-${m.id}`}
                            title={fmtMsgTime(m.createdAt)}
                            className={cx(
                              'group flex items-center gap-2 rounded-[18px] transition-colors duration-700',
                              mine ? 'justify-end' : 'justify-start',
                              !newDay && (groupStart ? 'mt-3.5' : 'mt-1')
                            )}
                          >
                            <div
                              className={cx(
                                'flex shrink-0 items-center gap-1.5 text-muted transition focus-within:opacity-100 group-hover:opacity-100',
                                reactFor === m.id ? 'opacity-100' : 'opacity-0',
                                !mine && 'order-last'
                              )}
                            >
                              {reactFor === m.id ? (
                                REACTIONS.map((e) => (
                                  <button key={e} onClick={() => react(m.id, e)} className="text-lg leading-none transition hover:scale-125">
                                    {e}
                                  </button>
                                ))
                              ) : (
                                <>
                                  {mine && (
                                    <button
                                      onClick={() => void deleteMessage(activeFriend.profile.id, m.id)}
                                      title={tx('Удалить сообщение', 'Delete message')}
                                      className="hover:text-red-400"
                                    >
                                      <Trash2 size={14} />
                                    </button>
                                  )}
                                  <button onClick={() => setReactFor(m.id)} title={tx('Реакция', 'React')} className="hover:text-fg">
                                    <SmilePlus size={15} />
                                  </button>
                                  <button onClick={() => setReplyTo(m)} title={tx('Ответить', 'Reply')} className="hover:text-fg">
                                    <Reply size={15} />
                                  </button>
                                </>
                              )}
                            </div>
                            <div className={cx('flex min-w-0 max-w-[min(74%,460px)] flex-col', mine ? 'items-end' : 'items-start')}>
                            <div
                              className={cx(
                                'max-w-full rounded-[16px] text-[15px] text-fg',
                                m.track && m.decrypted ? 'p-2' : 'px-3.5 py-2',
                                mine ? 'bg-accent/40' : 'bg-surface2/70'
                              )}
                            >
                              {m.replyTo && m.decrypted && (() => {
                                const orig = activeMessages.find((x) => x.id === m.replyTo)
                                return (
                                  <button
                                    disabled={!orig}
                                    onClick={() => {
                                      const el = document.getElementById(`msg-${m.replyTo}`)
                                      if (!el) return
                                      el.scrollIntoView({ block: 'center', behavior: 'smooth' })
                                      el.classList.add('bg-fg/10')
                                      setTimeout(() => el.classList.remove('bg-fg/10'), 1200)
                                    }}
                                    className={cx('mb-1.5 block w-full max-w-[300px] border-l-2 border-fg/50 pl-2 text-left text-[13px] leading-tight', m.track && 'mx-1.5 mt-1')}
                                  >
                                    <span className="block font-semibold">
                                      {orig ? (orig.senderId === me.id ? tx('Ты', 'You') : activeFriend.profile.displayName) : tx('Ответ', 'Reply')}
                                    </span>
                                    <span className="block truncate text-fg/70">
                                      {orig ? snippet(orig) : tx('Сообщение не загружено или удалено', 'Message not loaded or deleted')}
                                    </span>
                                  </button>
                                )
                              })()}
                              {!m.decrypted ? (
                                <span className="flex items-center gap-1.5 text-sm text-muted">
                                  <Lock size={13} />
                                  {tx('Не удалось расшифровать', 'Could not decrypt')}
                                </span>
                              ) : (
                                <>
                                  {m.track && (
                                    <div className="flex w-[300px] max-w-full items-center gap-3">
                                      <Cover
                                        src={m.track.cover}
                                        seed={m.track.title}
                                        iconSize={18}
                                        className="h-14 w-14 shrink-0 rounded-[10px]"
                                      />
                                      <div className="min-w-0 flex-1">
                                        <div className="truncate font-semibold">{m.track.title}</div>
                                        <div className="truncate text-[13px] text-fg/75">{m.track.artist}</div>
                                      </div>
                                      <button
                                        aria-label={tx('Слушать', 'Play')}
                                        onClick={() => {
                                          const tr = sharedPayloadToTrack(m.track!)
                                          usePlayer.getState().playQueue([tr], 0, {
                                            name: tx('Из чата с {0}', 'From {0}', activeFriend.profile.displayName)
                                          })
                                        }}
                                        className="mr-1.5 grid h-9 w-9 shrink-0 place-items-center rounded-full bg-fg text-canvas transition hover:scale-105"
                                      >
                                        <Play size={15} fill="currentColor" className="ml-0.5" />
                                      </button>
                                    </div>
                                  )}
                                  {m.text && (
                                    <p className={cx('whitespace-pre-wrap break-words leading-snug', m.track && 'px-1.5 pb-0.5 pt-2')}>
                                      {m.text}
                                      {time && (
                                        <span className="float-right ml-3 mt-[5px] text-xs leading-none tabular-nums text-fg/60">
                                          {time}
                                        </span>
                                      )}
                                    </p>
                                  )}
                                </>
                              )}
                            </div>
                            {m.reactions && Object.keys(m.reactions).length > 0 && (
                              <div className="mt-1 flex gap-1">
                                {Object.entries(m.reactions).map(([uid, e]) => (
                                  <button
                                    key={uid}
                                    disabled={uid !== me.id}
                                    onClick={() => react(m.id, e)}
                                    title={uid === me.id ? tx('Убрать реакцию', 'Remove reaction') : activeFriend.profile.displayName}
                                    className={cx('rounded-full px-2 py-0.5 text-sm leading-none', uid === me.id ? 'bg-accent/40 hover:bg-accent/60' : 'bg-surface2')}
                                  >
                                    {e}
                                  </button>
                                ))}
                              </div>
                            )}
                            </div>
                          </div>
                          {trackOnly && time && (
                            <div className={cx('mt-1 px-1 text-xs tabular-nums text-muted', mine && 'text-right')}>{time}</div>
                          )}
                        </Fragment>
                      )
                    })
                  )}
                  {(() => {
                    const s = activeFriend ? streaks[activeFriend.profile.id] : undefined
                    if (!s?.todayDone || !isStreakMilestone(s.days)) return null
                    return (
                      <div className="py-3 text-center text-xs font-semibold text-muted">
                        🎉 {tx('Серия: {0} дн. подряд', 'Streak: {0} days in a row', s.days)}
                      </div>
                    )
                  })()}
                  <div ref={chatEndRef} />
                </div>

                {/* Composer */}
                {chatBannedSelf ? (
                  <div className="border-t border-red-500/25 bg-red-500/10 px-5 py-3 text-xs text-red-200">
                    <b>{tx('Отправка сообщений ограничена', 'Messaging restricted')}</b>{' '}
                    ({tx('до', 'until')} {formatBanUntil(me.chatBanUntil, ru)}).
                    {me.chatBanReason ? ` ${tx('Причина', 'Reason')}: ${me.chatBanReason}.` : ''}{' '}
                    <span className="opacity-80">
                      {tx('Музыкальный плеер работает как обычно.', 'Playback is unaffected.')}
                    </span>
                  </div>
                ) : (
                <>
                {replyTo && (
                  <div className="mx-6 mb-2 flex shrink-0 items-center gap-3 rounded-2xl bg-surface2/60 py-2 pl-4 pr-2">
                    <Reply size={16} className="shrink-0 text-accent" />
                    <div className="min-w-0 flex-1 text-[13px] leading-tight">
                      <div className="font-semibold text-fg">
                        {tx('Ответ для {0}', 'Reply to {0}', replyTo.senderId === me.id ? tx('себя', 'yourself') : activeFriend.profile.displayName)}
                      </div>
                      <div className="truncate text-muted">{snippet(replyTo)}</div>
                    </div>
                    <button onClick={() => setReplyTo(null)} aria-label={tx('Отменить ответ', 'Cancel reply')} className="grid h-8 w-8 place-items-center rounded-full text-muted hover:text-fg">
                      <X size={16} />
                    </button>
                  </div>
                )}
                <div className="field mx-6 mb-5 flex h-12 shrink-0 items-center gap-1.5 rounded-full px-1.5 focus-within:ring-2 focus-within:ring-accent/50">
                  <button
                    disabled={sending || !currentTrack}
                    onClick={() => void handleSend(true)}
                    title={
                      currentTrack
                        ? tx('Прикрепить: {0} — {1}', 'Share: {0} — {1}', currentTrack.artist, currentTrack.title)
                        : tx('Включи трек, чтобы отправить его', 'Play a track to share')
                    }
                    className="grid h-9 w-9 shrink-0 place-items-center rounded-full text-fg/75 transition hover:text-fg disabled:opacity-40"
                  >
                    <Music2 size={17} />
                  </button>
                  <input
                    value={msgText}
                    onChange={(e) => activePeerId && setDrafts((d) => ({ ...d, [activePeerId]: e.target.value }))}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' && !e.shiftKey) {
                        e.preventDefault()
                        void handleSend(false)
                      }
                    }}
                    maxLength={2000}
                    placeholder={tx('Сообщение', 'Message')}
                    className="h-full min-w-0 flex-1 bg-transparent text-[15px] outline-none placeholder:text-muted"
                  />
                  <button
                    disabled={sending || !msgText.trim()}
                    onClick={() => void handleSend(false)}
                    className="accent-btn grid h-9 w-9 shrink-0 place-items-center rounded-full disabled:opacity-40"
                  >
                    <Send size={16} />
                  </button>
                </div>
                </>
                )}
              </>
            )}
          </div>

          {/* Who you are talking to */}
          {activeFriend && (
            <aside className="card hidden w-[240px] shrink-0 flex-col items-center overflow-y-auto p-5 text-center xl:flex">
              <FramedAvatar
                src={activeFriend.profile.avatarData}
                name={activeFriend.profile.displayName}
                size={88}
                badges={activeFriend.profile.badges}
                ringColor={activeFriend.profile.profileAccent}
              />
              <div className="display mt-3 max-w-full truncate text-lg text-fg">{activeFriend.profile.displayName}</div>
              <div className="text-[13px] text-muted">@{activeFriend.profile.username}</div>
              <div className="mt-2 flex flex-wrap items-center justify-center gap-1">
                <BadgeList badges={activeFriend.profile.badges} size="xs" ru={ru} />
                <EquippedGiftBadge
                  imageKey={activeFriend.profile.equippedGiftKey}
                  imageData={activeFriend.profile.equippedGiftData}
                  title={activeFriend.profile.equippedGiftTitle}
                  serial={activeFriend.profile.equippedGiftSerial}
                  size="xs"
                />
              </div>
              {(() => {
                const s = streaks[activeFriend.profile.id]
                if (!s || s.best < 2) return null
                return (
                  <div className="mt-4 w-full rounded-[14px] bg-fg/[0.06] p-3">
                    <div className="text-lg font-bold tabular-nums text-fg">
                      {s.days >= 2 ? `${s.todayDone ? '🔥' : '⏳'} ${s.days}` : '—'}
                    </div>
                    <div className="text-xs text-muted">{tx('серия с тобой, дней', 'day streak with you')}</div>
                    <div className="mt-1.5 text-[11px] text-muted">{tx('Рекорд — {0}', 'Best: {0}', s.best)}</div>
                  </div>
                )
              })()}
              {(() => {
                const live = activeFriend.activity?.isPlaying ? activityToTrack(activeFriend.activity) : null
                if (!live) return null
                return (
                  <div className="mt-4 w-full rounded-[14px] bg-fg/[0.06] p-3 text-left">
                    <div className="text-[10px] font-bold uppercase tracking-[0.14em] text-muted">{tx('слушает', 'listening to')}</div>
                    <div className="mt-2 flex items-center gap-2.5">
                      <Cover src={live.cover} seed={live.title} iconSize={14} className="h-10 w-10 shrink-0 rounded-lg" />
                      <div className="min-w-0 flex-1">
                        <div className="truncate text-[13px] font-semibold text-fg">{live.title}</div>
                        <div className="truncate text-xs text-muted">{live.artist}</div>
                      </div>
                    </div>
                    <button
                      onClick={() => usePlayer.getState().playQueue([live], 0, { name: `${activeFriend.profile.displayName} • Live` })}
                      className="accent-btn mt-3 h-9 w-full rounded-full text-xs font-bold"
                    >
                      {tx('Включить трек друга', 'Play track')}
                    </button>
                  </div>
                )
              })()}
              {tastes[activeFriend.profile.id]?.match !== undefined && (
                <div className="mt-2 w-full rounded-[14px] bg-fg/[0.06] p-3">
                  <div className="text-lg font-bold tabular-nums text-fg">{tastes[activeFriend.profile.id].match}%</div>
                  <div className="text-xs text-muted">{tx('вкусы совпадают', 'taste match')}</div>
                </div>
              )}
              {(activeFriend.profile.favoriteArtists?.length ?? 0) > 0 && (
                <div className="mt-4 w-full">
                  <div className="text-[10px] font-bold uppercase tracking-[0.14em] text-muted">
                    {tx('Любимые исполнители', 'Favourite artists')}
                  </div>
                  <div className="mt-2.5 grid grid-cols-3 gap-2">
                    {activeFriend.profile.favoriteArtists!.slice(0, 6).map((ar) => (
                      <div key={ar.name} className="min-w-0">
                        <Cover src={ar.cover} seed={ar.name} iconSize={14} className="mx-auto h-12 w-12 rounded-full" />
                        <div className="mt-1 truncate text-[11px] text-fg/90">{ar.name}</div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
              <div className="mt-4 flex w-full shrink-0 flex-col gap-2">
                <button
                  onClick={() => navigate({ name: 'market', tab: 'shop', giftTo: activeFriend.profile.id })}
                  className="accent-btn flex h-9 w-full items-center justify-center gap-2 rounded-full text-xs font-bold"
                >
                  <Gift size={14} /> {tx('Подарить подарок', 'Send a gift')}
                </button>
                <button
                  onClick={() => navigate({ name: 'mix', mix: friendMixCard(activeFriend.profile, ru) })}
                  className="flex h-9 w-full items-center justify-center gap-2 rounded-full bg-surface2/60 text-xs font-bold text-fg transition hover:bg-surface2"
                >
                  <Blend size={14} /> {tx('Микс на двоих', 'Mix for two')}
                </button>
                <button
                  onClick={() => {
                    setViewedProfileId(activeFriend.profile.id)
                    setTab('profile')
                  }}
                  className="h-9 w-full rounded-full bg-surface2/60 text-xs font-bold text-fg transition hover:bg-surface2"
                >
                  {tx('Профиль', 'Profile')}
                </button>
              </div>
            </aside>
          )}
        </div>
      )}

      {/* ─── TAB 2: FRIENDS & SEARCH ────────────────────────────────────────── */}
      {tab === 'friends' && (
        <div className="flex-1 space-y-8 overflow-y-auto px-6 py-6">
          {/* Title + user search */}
          <section>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h1 className="display text-[26px] text-fg">{tx('Друзья', 'Friends')}</h1>
              <form
                onSubmit={(e) => {
                  e.preventDefault()
                  void handleUserSearch()
                }}
                className="field flex h-10 w-80 max-w-full items-center rounded-full pl-4 pr-1 focus-within:ring-2 focus-within:ring-accent/50"
              >
                <Search size={16} className="shrink-0 text-muted" />
                <input
                  value={userQuery}
                  onChange={(e) => {
                    setUserQuery(e.target.value)
                    if (!e.target.value) setSearchResults([])
                  }}
                  placeholder={tx('Найти по @username', 'Find by @username')}
                  className="h-full min-w-0 flex-1 bg-transparent px-2.5 text-sm outline-none placeholder:text-muted"
                />
                {userQuery.trim().length >= 2 && (
                  <button disabled={searching} className="accent-btn h-8 rounded-full px-3.5 text-[13px] font-semibold disabled:opacity-50">
                    {searching ? <Loader2 size={14} className="animate-spin" /> : tx('Найти', 'Search')}
                  </button>
                )}
              </form>
            </div>
            {searchResults.length > 0 && (
              <div className="mt-4 rounded-lg bg-surface2/30 px-4 py-1">
                {searchResults.map((u) => {
                  const isFriend = friends.some((f) => f.profile.id === u.id)
                  const isPending =
                    incoming.some((r) => r.profile.id === u.id) || outgoing.some((r) => r.profile.id === u.id)
                  return (
                    <div key={u.id} className="flex h-16 items-center gap-3">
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
                        <span className="text-xs font-semibold text-emerald-400">{tx('Уже в друзьях', 'Friends')}</span>
                      ) : isPending ? (
                        <span className="text-xs text-muted">{tx('Заявка отправлена', 'Pending')}</span>
                      ) : (
                        <button
                          onClick={async () => {
                            try {
                              await window.soundhub.social.sendFriendRequest(u.id)
                              toast(tx('Заявка отправлена → @{0}', 'Request sent to @{0}', u.username), 'success')
                              await refreshFriends()
                            } catch (e) {
                              toast((e as Error).message, 'error')
                            }
                          }}
                          className="accent-btn flex h-8 items-center gap-1.5 rounded-full px-3.5 text-xs font-bold"
                        >
                          <UserPlus size={13} /> {tx('Добавить', 'Add')}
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
            <section>
              <h2 className="text-lg font-bold text-fg">
                {tx('Хотят добавить тебя', 'Friend requests')}
              </h2>
              <div className="mt-1">
                {incoming.map((r) => (
                  <div key={r.friendshipId} className="flex h-16 items-center gap-3">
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
                      <UserCheck size={13} /> {tx('Принять', 'Accept')}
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
          <section className="!mt-4">
            {friends.length === 0 ? (
              <p className="py-4 text-sm text-muted">
                {tx('Пока никого. Найди друзей по юзернейму справа сверху.', 'No friends yet — search above.')}
              </p>
            ) : (
              <div>
                {friends.map((f) => {
                  const live = f.activity?.isPlaying ? activityToTrack(f.activity) : null
                  return (
                    <div key={f.friendshipId} className="-mx-3 flex h-[72px] items-center gap-4 rounded-lg px-3 transition hover:bg-surface2/30">
                      <button
                        onClick={() => {
                          setViewedProfileId(f.profile.id)
                          setTab('profile')
                        }}
                        className="flex w-[34%] min-w-[170px] items-center gap-4 text-left transition hover:opacity-85"
                      >
                        <FramedAvatar
                          src={f.profile.avatarData}
                          name={f.profile.displayName}
                          size={42}
                          badges={f.profile.badges}
                          ringColor={f.profile.profileAccent}
                        />
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-1.5">
                            <span className="truncate text-[15px] font-semibold text-fg">{f.profile.displayName}</span>
                            <BadgeList badges={f.profile.badges} size="xs" ru={ru} />
                            <EquippedGiftBadge
                              imageKey={f.profile.equippedGiftKey}
                              imageData={f.profile.equippedGiftData}
                              title={f.profile.equippedGiftTitle}
                              serial={f.profile.equippedGiftSerial}
                              size="xs"
                            />
                          </div>
                          <div className="mt-0.5 truncate text-[13px] text-muted">@{f.profile.username}</div>
                        </div>
                      </button>
                      <div className="flex min-w-0 flex-1 items-center gap-3">
                        {live ? (
                          <>
                            <Cover src={live.cover} seed={live.title} iconSize={16} className="h-11 w-11 shrink-0 rounded" />
                            <div className="min-w-0">
                              <div className="truncate text-sm font-semibold text-fg">{live.title}</div>
                              <div className="truncate text-[13px] text-muted">{live.artist}</div>
                            </div>
                            <button
                              onClick={() =>
                                usePlayer.getState().playQueue([live], 0, { name: `${f.profile.displayName} • Live` })
                              }
                              className="ml-2 grid h-[34px] w-[34px] shrink-0 place-items-center rounded-full bg-surface2 text-fg transition hover:brightness-125"
                              title={tx('Включить трек друга', 'Play track')}
                            >
                              <Play size={14} fill="currentColor" className="ml-0.5" />
                            </button>
                          </>
                        ) : (
                          <span className="truncate text-[13px] text-muted">
                            {tx('сейчас ничего не слушает', 'not listening right now')}
                          </span>
                        )}
                      </div>
                      <button
                        onClick={() => useUI.getState().navigate({ name: 'mix', mix: friendMixCard(f.profile, ru) })}
                        title={friendNote(tastes[f.profile.id], f.profile.displayName, ru)}
                        className="flex h-9 shrink-0 items-center gap-2 rounded-full bg-surface2/60 px-4 text-[13px] font-semibold text-fg transition hover:bg-surface2"
                      >
                        <Blend size={15} /> {tx('Микс', 'Mix')}
                        {tastes[f.profile.id]?.match !== undefined && <span className="tabular-nums text-accent">{tastes[f.profile.id].match}%</span>}
                      </button>
                      <button
                        onClick={() => {
                          setTab('chat')
                          void openChat(f.profile.id)
                        }}
                        className="flex h-9 shrink-0 items-center gap-2 rounded-full bg-surface2/60 px-4 text-[13px] font-semibold text-fg transition hover:bg-surface2"
                      >
                        <MessageCircle size={15} /> {tx('Чат', 'Chat')}
                      </button>
                      <div className="relative shrink-0">
                        <button
                          onClick={(e) => {
                            e.stopPropagation()
                            setMenuFor((v) => (v === f.friendshipId ? null : f.friendshipId))
                          }}
                          aria-label={tx('Ещё', 'More')}
                          aria-expanded={menuFor === f.friendshipId}
                          className="grid h-9 w-9 place-items-center rounded-full text-muted transition hover:bg-surface2/60 hover:text-fg"
                        >
                          <MoreHorizontal size={19} />
                        </button>
                        {menuFor === f.friendshipId && (
                          <div className="absolute right-0 top-10 z-30 w-52 rounded-lg bg-surface2 p-1 shadow-xl shadow-black/50">
                            <button
                              onClick={() => void window.soundhub.social.removeFriendship(f.friendshipId).then(refreshFriends)}
                              className="flex h-9 w-full items-center gap-2.5 rounded px-3 text-left text-[13px] font-medium text-fg hover:bg-fg/10"
                            >
                              <UserMinus size={15} /> {tx('Удалить из друзей', 'Unfriend')}
                            </button>
                            <button
                              onClick={() => void window.soundhub.social.blockUser(f.profile.id).then(refreshFriends)}
                              className="flex h-9 w-full items-center gap-2.5 rounded px-3 text-left text-[13px] font-medium text-red-400 hover:bg-fg/10"
                            >
                              <Ban size={15} /> {tx('Заблокировать', 'Block')}
                            </button>
                          </div>
                        )}
                      </div>
                    </div>
                  )
                })}
              </div>
            )}
          </section>

          {/* Outgoing */}
          {outgoing.length > 0 && (
            <section>
              <h2 className="text-lg font-bold text-fg">
                {tx('Отправленные заявки', 'Outgoing requests')}
              </h2>
              <div className="mt-1">
                {outgoing.map((r) => (
                  <div key={r.friendshipId} className="flex h-16 items-center gap-4">
                    <Avatar src={r.profile.avatarData} name={r.profile.displayName} size={40} />
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-[15px] font-semibold text-fg">{r.profile.displayName}</div>
                      <div className="mt-0.5 truncate text-[13px] text-muted">{tx('ждём ответа', 'waiting for a reply')}</div>
                    </div>
                    <button
                      onClick={() => void window.soundhub.social.removeFriendship(r.friendshipId).then(refreshFriends)}
                      className="flex h-9 items-center gap-1.5 rounded-full px-3 text-[13px] font-semibold text-muted transition hover:bg-surface2/50 hover:text-fg -mr-3"
                    >
                      {tx('Отменить', 'Cancel')}
                    </button>
                  </div>
                ))}
              </div>
            </section>
          )}

          {/* Blocked */}
          {blocked.length > 0 && (
            <section>
              <h2 className="text-lg font-bold text-fg">
                {tx('Чёрный список', 'Blocked users')}
              </h2>
              <div className="mt-1">
                {blocked.map((u) => (
                  <div key={u.id} className="flex h-11 items-center gap-3 text-sm">
                    <span className="flex-1 text-fg">@{u.username}</span>
                    <button
                      onClick={() => void window.soundhub.social.unblockUser(u.id).then(refreshFriends)}
                      className="text-accent hover:underline"
                    >
                      {tx('Разблокировать', 'Unblock')}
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
                {tx('Ты администратор поддержки', 'You are the Support admin')}
              </h2>
              <p className="mt-1.5 text-xs text-muted">
                {tx('Все входящие обращения пользователей находятся во вкладке «Поддержка» в Админ-панели.', 'All incoming support tickets are in the Admin Panel.')}
              </p>
              <button
                onClick={() => navigate({ name: 'admin', tab: 'support' })}
                className="accent-btn mt-4 inline-flex h-10 items-center gap-2 rounded-full px-6 text-xs font-bold"
              >
                <Headphones size={14} /> {tx('Открыть обращения', 'Open tickets')}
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
                    {tx('Поддержка SoundHub', 'SoundHub Support')}
                  </div>
                  <div className="text-[11px] text-muted">
                    {tx('Прямой приватный чат с поддержкой — баги, донат, вопросы', 'Private chat with SoundHub Support')}
                  </div>
                </div>
              </div>

              <div className="flex-1 space-y-2.5 overflow-y-auto px-6 py-4">
                {supportMessages.length === 0 ? (
                  <div className="py-12 text-center text-xs text-muted">
                    {tx('Напиши сюда по любому вопросу — баг, идея или подтверждение доната (VIP / BOSS).', 'Write here about bugs, ideas, or donation verification (VIP / BOSS).')}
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
                            {tx('Поддержка SoundHub', 'SoundHub Support')}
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
                  <b>{tx('Отправка сообщений ограничена', 'Messaging restricted')}</b>{' '}
                  ({tx('до', 'until')} {formatBanUntil(me.chatBanUntil, ru)}).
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
                    placeholder={tx('Написать в поддержку SoundHub…', 'Message SoundHub Support…')}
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
                {tx('Сохрани код восстановления!', 'Save your recovery code!')}
              </h2>
            </div>
            <p className="mt-2 text-xs leading-relaxed text-fg/80">
              {tx('Этот код нужен для расшифровки старых переписок, если ты забудешь пароль или войдёшь на новом ПК. Он показывается только один раз.', 'Use this code to restore your encrypted chat history if you ever reset your password or switch PCs. Shown only once.')}
            </p>
            <div className="mt-4 flex items-center gap-2 rounded-2xl border border-amber-400/30 bg-black/40 p-3.5">
              <code className="flex-1 select-all text-center font-mono text-sm font-bold tracking-wider text-amber-200">
                {recoveryCodeModal}
              </code>
              <button
                onClick={() => {
                  void navigator.clipboard.writeText(recoveryCodeModal)
                  setCopiedRecovery(true)
                  toast(tx('Код скопирован', 'Copied'), 'success')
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
              {tx('Я сохранил(а) этот код в надёжном месте', 'I have saved this code safely')}
            </label>
            <button
              disabled={!savedRecoveryAck}
              onClick={() => setRecoveryCodeModal(null)}
              className="accent-btn mt-4 h-10 w-full rounded-full text-sm font-bold disabled:opacity-40"
            >
              {tx('Готово', 'Done')}
            </button>
          </div>
        </div>
      )}
    </div>
  )
}
