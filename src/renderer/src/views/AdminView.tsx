import { useEffect, useMemo, useRef, useState } from 'react'
import {
  Ban,
  CheckCircle2,
  Coins,
  Crown,
  ExternalLink,
  Gift,
  Headphones,
  ImagePlus,
  Loader2,
  Plus,
  RefreshCw,
  Save,
  Search,
  Send,
  Shield,
  ShieldCheck,
  ShoppingBag,
  Trash2,
  Undo2,
  Users,
  X
} from 'lucide-react'
import type {
  AdminUserEntry,
  DonatorEntry,
  MarketItem,
  MarketItemKind,
  MarketOrder,
  MarketRarity,
  SupportMessage,
  SupportThreadSummary,
  UserBadge
} from '@shared/types'
import { BadgeList, formatBanUntil, FramedAvatar, isBanActive } from '@renderer/components/UserBadges'
import { cx } from '@renderer/lib/format'
import { resolveGiftImage } from '@renderer/lib/giftAssets'
import { useT } from '@renderer/lib/i18n'
import { useSocial } from '@renderer/store/social'
import { toast, useUI } from '@renderer/store/ui'

type AdminTab = 'users' | 'support' | 'donators' | 'market'

const ALL_BADGES: { id: UserBadge; label: string; color: string }[] = [
  { id: 'owner', label: 'Owner', color: 'from-amber-400 to-purple-600' },
  { id: 'mod', label: 'Mod', color: 'from-cyan-400 to-blue-600' },
  { id: 'vip', label: 'VIP ⚡', color: 'from-amber-300 to-orange-500' },
  { id: 'boss', label: 'BOSS 👑', color: 'from-red-500 to-rose-700' },
  { id: 'rich', label: 'Богач 💎', color: 'from-emerald-400 to-amber-500' }
]

const BAN_DURATIONS: { label: string; minutes: number }[] = [
  { label: '1 ч', minutes: 60 },
  { label: '24 ч', minutes: 60 * 24 },
  { label: '3 д', minutes: 60 * 24 * 3 },
  { label: '7 д', minutes: 60 * 24 * 7 },
  { label: '30 д', minutes: 60 * 24 * 30 },
  { label: 'Навсегда', minutes: -1 }
]

function fmtTime(iso: string): string {
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return ''
  const dd = String(d.getDate()).padStart(2, '0')
  const mm = String(d.getMonth() + 1).padStart(2, '0')
  const hh = String(d.getHours()).padStart(2, '0')
  const mi = String(d.getMinutes()).padStart(2, '0')
  return `${dd}.${mm} ${hh}:${mi}`
}

export function AdminView({ initialTab }: { initialTab?: AdminTab }): JSX.Element {
  const { lang } = useT()
  const ru = lang === 'ru'
  const status = useSocial((s) => s.status)
  const refreshStatus = useSocial((s) => s.refreshStatus)
  const navigate = useUI((s) => s.navigate)

  const [tab, setTab] = useState<AdminTab>(initialTab ?? 'users')
  const [users, setUsers] = useState<AdminUserEntry[]>([])
  const [search, setSearch] = useState('')
  const [loadingUsers, setLoadingUsers] = useState(false)

  // My extra usernames (1 primary + up to 4 extra = 5 total)
  const [aliasInput, setAliasInput] = useState('')
  const [savingAliases, setSavingAliases] = useState(false)

  // Ban modal/drawer inline per user
  const [banTarget, setBanTarget] = useState<{ userId: string; scope: 'chat' | 'profile' } | null>(null)
  const [banMinutes, setBanMinutes] = useState<number>(60 * 24)
  const [banReason, setBanReason] = useState('')
  const [busyId, setBusyId] = useState<string | null>(null)

  // Support Inbox
  const [threads, setThreads] = useState<SupportThreadSummary[]>([])
  const [selectedThreadId, setSelectedThreadId] = useState<string | null>(null)
  const [threadMessages, setThreadMessages] = useState<SupportMessage[]>([])
  const [replyText, setReplyText] = useState('')
  const [sendingReply, setSendingReply] = useState(false)
  const endRef = useRef<HTMLDivElement>(null)

  // Donators Wall manager
  const [donators, setDonators] = useState<DonatorEntry[]>([])
  const [donUserId, setDonUserId] = useState('')
  const [donTier, setDonTier] = useState<'vip' | 'boss' | 'supporter'>('vip')
  const [donAmount, setDonAmount] = useState('$5')
  const [donNote, setDonNote] = useState('')
  const [donGrantBadge, setDonGrantBadge] = useState(true)
  const [savingDonator, setSavingDonator] = useState(false)

  // Market management state
  const [marketItems, setMarketItems] = useState<MarketItem[]>([])
  const [marketOrders, setMarketOrders] = useState<MarketOrder[]>([])
  const [orderFilter, setOrderFilter] = useState<'all' | 'pending' | 'fulfilled' | 'refunded'>('all')
  const [orderNotes, setOrderNotes] = useState<Record<string, string>>({})
  const [editingItem, setEditingItem] = useState<{
    id?: string
    kind: MarketItemKind
    title: string
    description: string
    price: number
    rarity: MarketRarity
    isActive: boolean
    sortOrder: number
    imageKey?: string | null
    imageData?: string | null
    maxSupply?: number | null
    clearMaxSupply?: boolean
  } | null>(null)
  const [savingItem, setSavingItem] = useState(false)
  const giftImgInputRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    if (initialTab) setTab(initialTab)
  }, [initialTab])

  const loadUsers = async (q = search): Promise<void> => {
    if (!status?.isAdmin) return
    setLoadingUsers(true)
    try {
      const list = await window.soundhub.social.adminListUsers(q)
      setUsers(list)
    } catch (e) {
      toast((e as Error).message, 'error')
    } finally {
      setLoadingUsers(false)
    }
  }

  const loadThreads = async (): Promise<void> => {
    if (!status?.isAdmin) return
    try {
      const list = await window.soundhub.social.adminListSupportThreads()
      setThreads(list)
    } catch (e) {
      toast((e as Error).message, 'error')
    }
  }

  const loadThreadMessages = async (uid: string): Promise<void> => {
    try {
      const list = await window.soundhub.social.getSupportMessages(uid)
      setThreadMessages(list)
    } catch (e) {
      toast((e as Error).message, 'error')
    }
  }

  const loadDonators = async (): Promise<void> => {
    try {
      setDonators(await window.soundhub.social.getDonatorsWall())
    } catch {
      /* ignore */
    }
  }

  const loadMarketAdmin = async (): Promise<void> => {
    if (!status?.isAdmin) return
    try {
      const [cat, ords] = await Promise.all([
        window.soundhub.social.getMarketCatalog(),
        window.soundhub.social.adminListMarketOrders('all')
      ])
      setMarketItems(cat)
      setMarketOrders(ords)
    } catch (e) {
      toast((e as Error).message, 'error')
    }
  }

  const adjustPoints = async (userId: string, delta: number): Promise<void> => {
    try {
      const newBal = await window.soundhub.social.adminAdjustUserPoints(userId, delta)
      setUsers((prev) => prev.map((u) => (u.id === userId ? { ...u, pointsBalance: newBal } : u)))
      toast(`${delta > 0 ? '+' : ''}${delta} поинтов → баланс ${newBal}`, 'success')
    } catch (e) {
      toast((e as Error).message, 'error')
    }
  }

  const handleUploadGiftImage = async (file: File | undefined): Promise<void> => {
    if (!file || !editingItem) return
    try {
      const bitmap = await createImageBitmap(file)
      const canvas = document.createElement('canvas')
      canvas.width = 256
      canvas.height = 256
      const ctx = canvas.getContext('2d')
      if (!ctx) return
      const scale = Math.min(256 / bitmap.width, 256 / bitmap.height)
      const dw = Math.round(bitmap.width * scale)
      const dh = Math.round(bitmap.height * scale)
      ctx.drawImage(bitmap, Math.round((256 - dw) / 2), Math.round((256 - dh) / 2), dw, dh)
      bitmap.close()
      let dataUrl = canvas.toDataURL('image/webp', 0.85)
      if (dataUrl.length > 160_000) dataUrl = canvas.toDataURL('image/webp', 0.55)
      setEditingItem((prev) => (prev ? { ...prev, imageData: dataUrl, imageKey: null } : prev))
    } catch (e) {
      toast((e as Error).message, 'error')
    }
  }

  const saveMarketItem = async (): Promise<void> => {
    if (!editingItem) return
    if (!editingItem.title.trim()) {
      toast(ru ? 'Укажи название товара' : 'Enter title', 'error')
      return
    }
    setSavingItem(true)
    try {
      await window.soundhub.social.adminUpsertMarketItem({
        ...editingItem,
        maxSupply: editingItem.maxSupply && editingItem.maxSupply > 0 ? editingItem.maxSupply : null,
        clearMaxSupply: !editingItem.maxSupply || editingItem.maxSupply <= 0
      })
      setEditingItem(null)
      await loadMarketAdmin()
      toast(ru ? 'Товар сохранён!' : 'Item saved!', 'success')
    } catch (e) {
      toast((e as Error).message, 'error')
    } finally {
      setSavingItem(false)
    }
  }

  useEffect(() => {
    if (!status?.isAdmin) return
    void loadUsers('')
    void loadThreads()
    void loadDonators()
    void loadMarketAdmin()
  }, [status?.isAdmin])

  useEffect(() => {
    if (!status?.isAdmin || !selectedThreadId) return
    void loadThreadMessages(selectedThreadId)
  }, [selectedThreadId, status?.isAdmin])

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [threadMessages.length])

  // Real-time support messages inside Admin Panel
  useEffect(() => {
    if (!status?.isAdmin) return
    return window.soundhub.social.onEvent((ev) => {
      if (ev.type !== 'support-message') return
      void loadThreads()
      if (ev.message.userId === selectedThreadId) {
        setThreadMessages((prev) =>
          prev.some((m) => m.id === ev.message.id) ? prev : [...prev, ev.message]
        )
      }
    })
  }, [status?.isAdmin, selectedThreadId])

  const stats = useMemo(() => {
    const playing = users.filter((u) => u.isPlaying && u.trackTitle).length
    const banned = users.filter((u) => isBanActive(u.chatBanUntil) || isBanActive(u.profileBanUntil)).length
    return { total: users.length, playing, banned }
  }, [users])

  if (!status?.isAdmin || !status.profile) {
    return (
      <div className="mx-auto max-w-lg px-6 py-20 text-center">
        <div className="rounded-3xl border border-red-500/25 bg-red-500/10 p-8">
          <Shield size={40} className="mx-auto text-red-400" />
          <h1 className="mt-4 text-xl font-black text-fg">
            {ru ? 'Доступ ограничен' : 'Access Denied'}
          </h1>
          <p className="mt-2 text-xs text-muted">
            {ru
              ? 'Эта панель доступна строго только владельцу SoundHub.'
              : 'This panel is restricted strictly to the SoundHub owner.'}
          </p>
        </div>
      </div>
    )
  }

  const me = status.profile
  const myExtras = me.extraUsernames ?? []
  const totalNames = 1 + myExtras.length

  const saveMyAliases = async (next: string[]): Promise<void> => {
    setSavingAliases(true)
    try {
      const saved = await window.soundhub.social.adminSetExtraUsernames(me.id, next)
      await refreshStatus()
      setUsers((prev) => prev.map((u) => (u.id === me.id ? { ...u, extraUsernames: saved } : u)))
      toast(ru ? 'Список юзернеймов обновлён!' : 'Usernames updated!', 'success')
    } catch (e) {
      toast((e as Error).message, 'error')
    } finally {
      setSavingAliases(false)
    }
  }

  const handleAddAlias = async (): Promise<void> => {
    const clean = aliasInput.trim().toLowerCase().replace(/^@+/, '')
    if (!/^[a-z0-9_]{3,24}$/.test(clean)) {
      toast(ru ? 'Юзернейм: 3–24 символа (a-z, 0-9, _)' : 'Use 3–24 chars: a-z, 0-9, _', 'error')
      return
    }
    if (clean === me.username.toLowerCase() || myExtras.includes(clean)) {
      toast(ru ? 'Этот юзернейм уже добавлен' : 'Already added', 'info')
      return
    }
    if (myExtras.length >= 4) {
      toast(ru ? 'Максимум 5 юзернеймов (1 основной + 4 доп.)' : 'Max 5 usernames total', 'info')
      return
    }
    await saveMyAliases([...myExtras, clean])
    setAliasInput('')
  }

  const toggleBadge = async (user: AdminUserEntry, badge: UserBadge): Promise<void> => {
    setBusyId(user.id)
    try {
      const has = user.badges.includes(badge)
      const next = has ? user.badges.filter((b) => b !== badge) : [...user.badges, badge]
      await window.soundhub.social.adminSetBadges(user.id, next)
      setUsers((prev) => prev.map((u) => (u.id === user.id ? { ...u, badges: next } : u)))
      toast(
        `${has ? (ru ? 'Снят' : 'Removed') : (ru ? 'Выдан' : 'Granted')} ${badge.toUpperCase()} → @${user.username}`,
        'success'
      )
    } catch (e) {
      toast((e as Error).message, 'error')
    } finally {
      setBusyId(null)
    }
  }

  const applyBan = async (userId: string, scope: 'chat' | 'profile', minutes: number, reason: string): Promise<void> => {
    setBusyId(userId)
    try {
      await window.soundhub.social.adminSetBan({ userId, scope, durationMinutes: minutes, reason })
      setBanTarget(null)
      setBanReason('')
      await loadUsers(search)
      toast(
        minutes === 0
          ? ru ? 'Ограничение снято' : 'Ban removed'
          : ru ? 'Ограничение выдано (плеер не затронут)' : 'Ban applied (player unaffected)',
        'success'
      )
    } catch (e) {
      toast((e as Error).message, 'error')
    } finally {
      setBusyId(null)
    }
  }

  const resetField = async (
    userId: string,
    field: 'resetAvatar' | 'resetBanner' | 'resetBio'
  ): Promise<void> => {
    setBusyId(userId)
    try {
      await window.soundhub.social.adminResetProfile({ userId, [field]: true })
      await loadUsers(search)
      toast(ru ? 'Поле сброшено' : 'Field reset', 'success')
    } catch (e) {
      toast((e as Error).message, 'error')
    } finally {
      setBusyId(null)
    }
  }

  const handleSendReply = async (): Promise<void> => {
    if (!selectedThreadId || !replyText.trim()) return
    setSendingReply(true)
    try {
      const msg = await window.soundhub.social.sendSupportMessage(replyText, selectedThreadId)
      setThreadMessages((prev) => (prev.some((m) => m.id === msg.id) ? prev : [...prev, msg]))
      setReplyText('')
      void loadThreads()
    } catch (e) {
      toast((e as Error).message, 'error')
    } finally {
      setSendingReply(false)
    }
  }

  const handleUpsertDonator = async (): Promise<void> => {
    if (!donUserId) {
      toast(ru ? 'Выбери пользователя' : 'Select a user', 'error')
      return
    }
    setSavingDonator(true)
    try {
      await window.soundhub.social.adminUpsertDonator({
        userId: donUserId,
        tier: donTier,
        amountLabel: donAmount,
        note: donNote
      })
      if (donGrantBadge && (donTier === 'vip' || donTier === 'boss')) {
        const target = users.find((u) => u.id === donUserId)
        if (target && !target.badges.includes(donTier)) {
          const nextBadges: UserBadge[] = [...target.badges, donTier]
          await window.soundhub.social.adminSetBadges(donUserId, nextBadges)
          setUsers((prev) => prev.map((u) => (u.id === donUserId ? { ...u, badges: nextBadges } : u)))
        }
      }
      setDonNote('')
      await loadDonators()
      toast(ru ? 'Донатер добавлен на страницу «Донат»!' : 'Added to Donators Wall!', 'success')
    } catch (e) {
      toast((e as Error).message, 'error')
    } finally {
      setSavingDonator(false)
    }
  }

  const selectedThread = threads.find((t) => t.userId === selectedThreadId)

  return (
    <div className="flex h-full flex-col">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-fg/10 px-6 py-4">
        <div className="flex items-center gap-3">
          <div className="grid h-10 w-10 place-items-center rounded-2xl bg-gradient-to-br from-amber-400 via-red-500 to-purple-600 text-white shadow-lg">
            <Shield size={20} />
          </div>
          <div>
            <h1 className="flex items-center gap-2 text-lg font-black text-fg">
              {ru ? 'Админ-панель SoundHub' : 'SoundHub Admin Panel'}
              <span className="rounded-full bg-amber-400/20 px-2 py-0.5 text-[10px] font-bold text-amber-300">
                @{me.username}
              </span>
            </h1>
            <p className="text-xs text-muted">
              {ru
                ? 'Защита Supabase RLS + app_admins • баны не ограничивают музыкальный плеер'
                : 'Protected by Supabase RLS + app_admins • bans never affect playback'}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1 rounded-2xl bg-black/20 p-1">
          {(
            [
              ['users', ru ? 'Пользователи' : 'Users', Users, 0],
              ['market', ru ? 'Маркет' : 'Market', ShoppingBag, marketOrders.filter((o) => o.status === 'pending').length],
              ['support', ru ? 'Поддержка' : 'Support', Headphones, threads.length],
              ['donators', ru ? 'Донатеры' : 'Donators', Gift, donators.length]
            ] as const
          ).map(([id, label, Icon, count]) => (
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
              {count > 0 && (
                <span className="rounded-full bg-accent/20 px-1.5 text-[10px] font-black text-accent">
                  {count}
                </span>
              )}
            </button>
          ))}
        </div>
      </div>

      {/* ─── TAB 1: USERS, BADGES, BANS, MY 5 USERNAMES ─────────────────────── */}
      {tab === 'users' && (
        <div className="flex-1 space-y-5 overflow-y-auto px-6 py-5">
          {/* My Extra Usernames Card (up to 5 total) */}
          <section className="rounded-2xl border border-amber-400/25 bg-gradient-to-br from-amber-500/[0.07] via-purple-500/[0.05] to-transparent p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="flex items-center gap-2 text-sm font-black text-fg">
                  <Crown size={15} className="text-amber-300" />
                  {ru ? `Мои юзернеймы (${totalNames}/5)` : `My Usernames (${totalNames}/5)`}
                </h2>
                <p className="text-[11px] text-muted">
                  {ru
                    ? 'Другие пользователи смогут найти тебя по любому из этих юзернеймов.'
                    : 'Others can find your profile by any of these usernames.'}
                </p>
              </div>
            </div>

            <div className="mt-3 flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-300/40 bg-amber-400/15 px-3 py-1 font-mono text-xs font-bold text-amber-200">
                @{me.username}
                <span className="text-[10px] opacity-75">{ru ? '(основной)' : '(primary)'}</span>
              </span>
              {myExtras.map((alias) => (
                <span
                  key={alias}
                  className="inline-flex items-center gap-1.5 rounded-full border border-fg/15 bg-surface2/80 py-1 pl-3 pr-1.5 font-mono text-xs font-bold text-fg"
                >
                  @{alias}
                  <button
                    disabled={savingAliases}
                    onClick={() => void saveMyAliases(myExtras.filter((x) => x !== alias))}
                    className="grid h-4 w-4 place-items-center rounded-full text-muted hover:bg-red-500/20 hover:text-red-400"
                    title={ru ? 'Удалить юзернейм' : 'Remove alias'}
                  >
                    <X size={11} />
                  </button>
                </span>
              ))}
            </div>

            {myExtras.length < 4 && (
              <div className="mt-3 flex max-w-md gap-2">
                <input
                  value={aliasInput}
                  onChange={(e) => setAliasInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') void handleAddAlias()
                  }}
                  placeholder={ru ? 'Добавить доп. @username…' : 'Add extra @username…'}
                  className="field h-9 flex-1 rounded-xl px-3 font-mono text-xs outline-none focus:ring-2 focus:ring-amber-400/50"
                />
                <button
                  disabled={savingAliases || !aliasInput.trim()}
                  onClick={() => void handleAddAlias()}
                  className="accent-btn flex h-9 items-center gap-1 rounded-full px-4 text-xs font-bold disabled:opacity-40"
                >
                  {savingAliases ? <Loader2 size={13} className="animate-spin" /> : <Plus size={13} />}
                  {ru ? 'Добавить' : 'Add'}
                </button>
              </div>
            )}
          </section>

          {/* Stats row */}
          <div className="grid grid-cols-3 gap-3">
            <div className="rounded-2xl border border-fg/10 bg-surface2/25 p-3.5">
              <div className="text-[11px] font-bold uppercase text-muted">
                {ru ? 'Всего аккаунтов' : 'Total users'}
              </div>
              <div className="mt-1 text-2xl font-black text-fg">{stats.total}</div>
            </div>
            <div className="rounded-2xl border border-fg/10 bg-surface2/25 p-3.5">
              <div className="text-[11px] font-bold uppercase text-muted">
                {ru ? 'Слушают сейчас' : 'Listening now'}
              </div>
              <div className="mt-1 text-2xl font-black text-emerald-400">{stats.playing}</div>
            </div>
            <div className="rounded-2xl border border-fg/10 bg-surface2/25 p-3.5">
              <div className="text-[11px] font-bold uppercase text-muted">
                {ru ? 'Активных банов' : 'Active bans'}
              </div>
              <div className="mt-1 text-2xl font-black text-red-400">{stats.banned}</div>
            </div>
          </div>

          {/* Search bar */}
          <div className="flex gap-2">
            <div className="relative flex-1">
              <Search size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted" />
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') void loadUsers(search)
                }}
                placeholder={ru ? 'Поиск по имени или @username…' : 'Search by name or @username…'}
                className="field h-10 w-full rounded-xl pl-9 pr-3 text-sm outline-none focus:ring-2 focus:ring-accent/50"
              />
            </div>
            <button
              onClick={() => void loadUsers(search)}
              className="flex h-10 items-center gap-1.5 rounded-full bg-surface2/70 px-4 text-xs font-bold hover:bg-surface2"
            >
              <RefreshCw size={14} className={cx(loadingUsers && 'animate-spin')} />
              {ru ? 'Обновить' : 'Refresh'}
            </button>
          </div>

          {/* User cards */}
          <div className="space-y-3">
            {users.map((u) => {
              const chatBanned = isBanActive(u.chatBanUntil)
              const profBanned = isBanActive(u.profileBanUntil)
              const isSelfRow = u.id === me.id
              const editingBan = banTarget?.userId === u.id ? banTarget.scope : null

              return (
                <div
                  key={u.id}
                  className="rounded-2xl border border-fg/10 bg-surface2/25 p-4 transition hover:border-fg/20"
                >
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="flex min-w-0 items-center gap-3">
                      <FramedAvatar
                        src={u.avatarData}
                        name={u.displayName}
                        size={44}
                        badges={u.badges}
                        ringColor={u.profileAccent}
                      />
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="truncate text-sm font-black text-fg">{u.displayName}</span>
                          <BadgeList badges={u.badges} size="sm" ru={ru} />
                          {isSelfRow && (
                            <span className="rounded-full bg-amber-400/20 px-2 py-0.5 text-[10px] font-bold text-amber-300">
                              ВЫ
                            </span>
                          )}
                        </div>
                        <div className="flex flex-wrap items-center gap-1.5 text-xs text-muted">
                          <span>@{u.username}</span>
                          {(u.extraUsernames ?? []).map((a) => (
                            <span key={a} className="font-mono text-[10px] text-fg/65">
                              @{a}
                            </span>
                          ))}
                          {u.isPlaying && u.trackTitle && (
                            <span className="text-[11px] text-emerald-400">
                              • ♫ {u.trackArtist} — {u.trackTitle}
                            </span>
                          )}
                        </div>
                      </div>
                    </div>

                    <button
                      onClick={() => navigate({ name: 'social', tab: 'profile', peerId: u.id })}
                      className="flex h-8 items-center gap-1 rounded-full bg-surface2/60 px-3 text-[11px] font-bold text-fg hover:bg-surface2"
                    >
                      <ExternalLink size={12} /> {ru ? 'Профиль' : 'Profile'}
                    </button>
                  </div>

                  {/* Badges toggle row */}
                  <div className="mt-3 flex flex-wrap items-center gap-1.5">
                    <span className="mr-1 text-[11px] font-bold text-muted">{ru ? 'Галочки:' : 'Badges:'}</span>
                    {ALL_BADGES.map((b) => {
                      const active = u.badges.includes(b.id)
                      return (
                        <button
                          key={b.id}
                          disabled={busyId === u.id}
                          onClick={() => void toggleBadge(u, b.id)}
                          className={cx(
                            'rounded-full px-3 py-1 text-[11px] font-bold transition',
                            active
                              ? `bg-gradient-to-r ${b.color} text-white shadow`
                              : 'border border-fg/15 bg-black/25 text-muted hover:text-fg'
                          )}
                        >
                          {active ? '✓ ' : '+ '}
                          {b.label}
                        </button>
                      )
                    })}
                  </div>

                  {/* Quick Points row */}
                  <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
                    <span className="mr-1 inline-flex items-center gap-1 text-[11px] font-bold text-amber-300">
                      <Coins size={12} /> {(u.pointsBalance ?? 0).toLocaleString('ru-RU')} pts
                    </span>
                    {[100, 500, 1000, -100].map((d) => (
                      <button
                        key={d}
                        onClick={() => void adjustPoints(u.id, d)}
                        className={cx(
                          'rounded-full px-2.5 py-0.5 text-[10px] font-bold transition',
                          d > 0
                            ? 'bg-amber-400/15 text-amber-200 hover:bg-amber-400/25'
                            : 'bg-red-500/15 text-red-300 hover:bg-red-500/25'
                        )}
                      >
                        {d > 0 ? `+${d}` : d}
                      </button>
                    ))}
                  </div>

                  {/* Active bans indicators */}
                  {(chatBanned || profBanned) && (
                    <div className="mt-2.5 flex flex-wrap gap-2">
                      {chatBanned && (
                        <span className="inline-flex items-center gap-1.5 rounded-full bg-red-500/15 px-3 py-1 text-[11px] font-bold text-red-300">
                          <Ban size={11} />
                          {ru ? 'Чат до' : 'Chat ban until'} {formatBanUntil(u.chatBanUntil, ru)}
                          {u.chatBanReason ? ` (${u.chatBanReason})` : ''}
                        </span>
                      )}
                      {profBanned && (
                        <span className="inline-flex items-center gap-1.5 rounded-full bg-orange-500/15 px-3 py-1 text-[11px] font-bold text-orange-300">
                          <Ban size={11} />
                          {ru ? 'Профиль до' : 'Profile ban until'} {formatBanUntil(u.profileBanUntil, ru)}
                          {u.profileBanReason ? ` (${u.profileBanReason})` : ''}
                        </span>
                      )}
                    </div>
                  )}

                  {/* Moderation actions */}
                  {!isSelfRow && (
                    <div className="mt-3 flex flex-wrap items-center gap-1.5 border-t border-fg/[0.07] pt-3">
                      {chatBanned ? (
                        <button
                          onClick={() => void applyBan(u.id, 'chat', 0, '')}
                          className="h-7 rounded-full bg-emerald-500/15 px-3 text-[11px] font-bold text-emerald-300 hover:bg-emerald-500/25"
                        >
                          {ru ? 'Разбанить чат' : 'Unban chat'}
                        </button>
                      ) : (
                        <button
                          onClick={() => setBanTarget({ userId: u.id, scope: 'chat' })}
                          className="h-7 rounded-full bg-red-500/15 px-3 text-[11px] font-bold text-red-300 hover:bg-red-500/25"
                        >
                          {ru ? 'Бан сообщений' : 'Chat ban'}
                        </button>
                      )}
                      {profBanned ? (
                        <button
                          onClick={() => void applyBan(u.id, 'profile', 0, '')}
                          className="h-7 rounded-full bg-emerald-500/15 px-3 text-[11px] font-bold text-emerald-300 hover:bg-emerald-500/25"
                        >
                          {ru ? 'Разбанить профиль' : 'Unban profile'}
                        </button>
                      ) : (
                        <button
                          onClick={() => setBanTarget({ userId: u.id, scope: 'profile' })}
                          className="h-7 rounded-full bg-orange-500/15 px-3 text-[11px] font-bold text-orange-300 hover:bg-orange-500/25"
                        >
                          {ru ? 'Бан профиля' : 'Profile ban'}
                        </button>
                      )}
                      <button
                        onClick={() => void resetField(u.id, 'resetAvatar')}
                        className="h-7 rounded-full bg-surface2/50 px-2.5 text-[11px] font-semibold text-muted hover:text-fg"
                      >
                        {ru ? 'Сброс авы' : 'Reset avatar'}
                      </button>
                      <button
                        onClick={() => void resetField(u.id, 'resetBanner')}
                        className="h-7 rounded-full bg-surface2/50 px-2.5 text-[11px] font-semibold text-muted hover:text-fg"
                      >
                        {ru ? 'Сброс баннера' : 'Reset banner'}
                      </button>
                      <button
                        onClick={() => void resetField(u.id, 'resetBio')}
                        className="h-7 rounded-full bg-surface2/50 px-2.5 text-[11px] font-semibold text-muted hover:text-fg"
                      >
                        {ru ? 'Сброс био' : 'Reset bio'}
                      </button>
                    </div>
                  )}

                  {/* Inline timed ban form */}
                  {editingBan && (
                    <div className="mt-3 space-y-2 rounded-xl border border-red-500/25 bg-black/30 p-3">
                      <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-bold text-red-300">
                        <span>
                          {editingBan === 'chat'
                            ? ru ? 'Ограничение на сообщения (чат + поддержка)' : 'Chat restriction'
                            : ru ? 'Ограничение на профиль и комментарии' : 'Profile restriction'}
                        </span>
                        <button onClick={() => setBanTarget(null)} className="text-muted hover:text-fg">
                          <X size={14} />
                        </button>
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {BAN_DURATIONS.map((d) => (
                          <button
                            key={d.minutes}
                            onClick={() => setBanMinutes(d.minutes)}
                            className={cx(
                              'rounded-full px-3 py-1 text-[11px] font-bold transition',
                              banMinutes === d.minutes ? 'bg-red-500 text-white' : 'bg-surface2/70 text-fg/80'
                            )}
                          >
                            {d.label}
                          </button>
                        ))}
                      </div>
                      <div className="flex gap-2">
                        <input
                          value={banReason}
                          onChange={(e) => setBanReason(e.target.value)}
                          placeholder={ru ? 'Причина (необязательно)' : 'Reason (optional)'}
                          className="field h-8 flex-1 rounded-lg px-3 text-xs outline-none"
                        />
                        <button
                          onClick={() => void applyBan(u.id, editingBan, banMinutes, banReason)}
                          className="h-8 rounded-full bg-red-500 px-4 text-xs font-bold text-white hover:bg-red-600"
                        >
                          {ru ? 'Выдать бан' : 'Apply ban'}
                        </button>
                      </div>
                      <p className="text-[10px] text-muted">
                        {ru
                          ? 'Плеер, поиск и плейлисты продолжат работать у пользователя без ограничений.'
                          : 'Playback, search and playlists stay fully functional.'}
                      </p>
                    </div>
                  )}
                </div>
              )
            })}
          </div>
        </div>
      )}

      {/* ─── TAB 2: SUPPORT INBOX ───────────────────────────────────────────── */}
      {tab === 'support' && (
        <div className="flex min-h-0 flex-1">
          <div className="w-72 shrink-0 overflow-y-auto border-r border-fg/10 p-3">
            <div className="mb-2 flex items-center justify-between px-1">
              <span className="text-[11px] font-bold uppercase tracking-wider text-muted">
                {ru ? 'Обращения' : 'Tickets'}
              </span>
              <button onClick={() => void loadThreads()} className="text-muted hover:text-fg">
                <RefreshCw size={13} />
              </button>
            </div>
            {threads.length === 0 ? (
              <p className="p-3 text-xs text-muted">{ru ? 'Пока нет обращений.' : 'No support threads yet.'}</p>
            ) : (
              threads.map((t) => (
                <button
                  key={t.userId}
                  onClick={() => setSelectedThreadId(t.userId)}
                  className={cx(
                    'mb-1.5 flex w-full items-center gap-2.5 rounded-xl p-2.5 text-left transition',
                    selectedThreadId === t.userId ? 'bg-surface2/85' : 'hover:bg-surface2/40'
                  )}
                >
                  <FramedAvatar
                    src={t.avatarData}
                    name={t.displayName}
                    size={36}
                    badges={t.badges}
                    ringColor={t.profileAccent}
                  />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1">
                      <span className="truncate text-xs font-bold text-fg">{t.displayName}</span>
                      <BadgeList badges={t.badges} size="xs" ru={ru} />
                    </div>
                    <div className="truncate text-[11px] text-muted">
                      {t.lastFromAdmin ? 'Вы: ' : ''}
                      {t.lastBody}
                    </div>
                  </div>
                </button>
              ))
            )}
          </div>

          <div className="flex min-w-0 flex-1 flex-col">
            {!selectedThread ? (
              <div className="grid flex-1 place-items-center text-sm text-muted">
                {ru ? 'Выбери диалог поддержки слева' : 'Select a support thread'}
              </div>
            ) : (
              <>
                <div className="flex items-center justify-between border-b border-fg/10 px-5 py-3">
                  <div className="flex items-center gap-2.5">
                    <FramedAvatar
                      src={selectedThread.avatarData}
                      name={selectedThread.displayName}
                      size={34}
                      badges={selectedThread.badges}
                    />
                    <div>
                      <div className="flex items-center gap-1.5 text-sm font-bold text-fg">
                        {selectedThread.displayName}
                        <BadgeList badges={selectedThread.badges} size="xs" ru={ru} />
                      </div>
                      <div className="text-[11px] text-muted">@{selectedThread.username}</div>
                    </div>
                  </div>
                  <button
                    onClick={() => navigate({ name: 'social', tab: 'profile', peerId: selectedThread.userId })}
                    className="rounded-full bg-surface2/60 px-3 py-1 text-[11px] font-bold hover:bg-surface2"
                  >
                    {ru ? 'Открыть профиль' : 'Open profile'}
                  </button>
                </div>

                <div className="flex-1 space-y-2.5 overflow-y-auto px-5 py-4">
                  {threadMessages.map((m) => (
                    <div
                      key={m.id}
                      className={cx('flex', m.isFromAdmin ? 'justify-end' : 'justify-start')}
                    >
                      <div
                        className={cx(
                          'max-w-[75%] rounded-2xl px-3.5 py-2 text-sm',
                          m.isFromAdmin ? 'bg-accent/25 text-fg' : 'bg-surface2/65 text-fg'
                        )}
                      >
                        <p className="whitespace-pre-wrap break-words">{m.body}</p>
                        <div className="mt-1 text-right text-[10px] text-muted/80">{fmtTime(m.createdAt)}</div>
                      </div>
                    </div>
                  ))}
                  <div ref={endRef} />
                </div>

                <div className="flex gap-2 border-t border-fg/10 px-4 py-3">
                  <input
                    value={replyText}
                    onChange={(e) => setReplyText(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' && !e.shiftKey) {
                        e.preventDefault()
                        void handleSendReply()
                      }
                    }}
                    placeholder={ru ? 'Ответить от имени поддержки SoundHub…' : 'Reply as Support…'}
                    className="field h-10 flex-1 rounded-full px-4 text-sm outline-none focus:ring-2 focus:ring-accent/50"
                  />
                  <button
                    disabled={sendingReply || !replyText.trim()}
                    onClick={() => void handleSendReply()}
                    className="accent-btn grid h-10 w-10 shrink-0 place-items-center rounded-full disabled:opacity-40"
                  >
                    <Send size={15} />
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
      )}

      {/* ─── TAB 3: DONATORS WALL MANAGER ───────────────────────────────────── */}
      {tab === 'donators' && (
        <div className="flex-1 space-y-5 overflow-y-auto px-6 py-5">
          <section className="rounded-2xl border border-fg/10 bg-surface2/25 p-5">
            <h2 className="text-sm font-black text-fg">
              {ru ? 'Добавить на стену «Спасибо за донат»' : 'Add to Donators Wall'}
            </h2>
            <div className="mt-3 grid gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs text-muted">{ru ? 'Пользователь' : 'User'}</label>
                <select
                  value={donUserId}
                  onChange={(e) => setDonUserId(e.target.value)}
                  className="field h-10 w-full rounded-xl px-3 text-xs outline-none"
                >
                  <option value="">{ru ? '— Выбери аккаунт —' : '— Select user —'}</option>
                  {users.map((u) => (
                    <option key={u.id} value={u.id}>
                      {u.displayName} (@{u.username})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs text-muted">{ru ? 'Уровень' : 'Tier'}</label>
                <select
                  value={donTier}
                  onChange={(e) => {
                    const next = e.target.value as 'vip' | 'boss' | 'supporter'
                    setDonTier(next)
                    if (next === 'vip') setDonAmount('$5')
                    else if (next === 'boss') setDonAmount('$10')
                  }}
                  className="field h-10 w-full rounded-xl px-3 text-xs outline-none"
                >
                  <option value="vip">VIP ⚡ (от $5)</option>
                  <option value="boss">BOSS 👑 (от $10)</option>
                  <option value="supporter">Supporter</option>
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs text-muted">{ru ? 'Сумма / метка' : 'Amount label'}</label>
                <input
                  value={donAmount}
                  onChange={(e) => setDonAmount(e.target.value)}
                  placeholder="$10 / 500 GRAM"
                  className="field h-10 w-full rounded-xl px-3 text-xs outline-none"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs text-muted">{ru ? 'Комментарий / спасибо' : 'Note'}</label>
                <input
                  value={donNote}
                  onChange={(e) => setDonNote(e.target.value)}
                  placeholder={ru ? 'Спасибо за поддержку проекта!' : 'Thank you!'}
                  className="field h-10 w-full rounded-xl px-3 text-xs outline-none"
                />
              </div>
            </div>
            <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
              <label className="flex cursor-pointer items-center gap-2 text-xs text-fg/85">
                <input
                  type="checkbox"
                  checked={donGrantBadge}
                  onChange={(e) => setDonGrantBadge(e.target.checked)}
                  className="accent-accent"
                />
                {ru ? 'Также автоматически выдать бейдж VIP / BOSS' : 'Also auto-grant VIP / BOSS badge'}
              </label>
              <button
                disabled={savingDonator || !donUserId}
                onClick={() => void handleUpsertDonator()}
                className="accent-btn flex h-9 items-center gap-1.5 rounded-full px-5 text-xs font-bold disabled:opacity-40"
              >
                {savingDonator ? <Loader2 size={14} className="animate-spin" /> : <Plus size={14} />}
                {ru ? 'Добавить / обновить' : 'Save donator'}
              </button>
            </div>
          </section>

          <section className="rounded-2xl border border-fg/10 bg-surface2/20 p-5">
            <h2 className="text-sm font-black text-fg">
              {ru ? `Текущие донатеры (${donators.length})` : `Current Donators (${donators.length})`}
            </h2>
            {donators.length === 0 ? (
              <p className="mt-3 text-xs text-muted">{ru ? 'Список пока пуст.' : 'No donators yet.'}</p>
            ) : (
              <div className="mt-3 space-y-2">
                {donators.map((d) => (
                  <div key={d.id} className="flex items-center gap-3 rounded-xl bg-black/25 p-3">
                    <FramedAvatar
                      src={d.avatarData}
                      name={d.displayName}
                      size={40}
                      badges={d.badges}
                      ringColor={d.profileAccent}
                    />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5">
                        <span className="text-sm font-bold text-fg">{d.displayName}</span>
                        <BadgeList badges={d.badges} size="xs" ru={ru} />
                        <span className="rounded-full bg-accent/15 px-2 py-0.5 text-[10px] font-bold uppercase text-accent">
                          {d.tier} {d.amountLabel && `• ${d.amountLabel}`}
                        </span>
                      </div>
                      <div className="text-xs text-muted">
                        @{d.username} {d.note && `• ${d.note}`}
                      </div>
                    </div>
                    <button
                      onClick={async () => {
                        await window.soundhub.social.adminRemoveDonator(d.userId)
                        await loadDonators()
                        toast(ru ? 'Удалено со стены донатеров' : 'Removed', 'info')
                      }}
                      className="grid h-8 w-8 place-items-center rounded-full bg-surface2/60 text-muted hover:text-red-400"
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      )}

      {/* ─── TAB 4: MARKET ORDERS & GIFT EDITOR ────────────────────────────── */}
      {tab === 'market' && (
        <div className="flex-1 space-y-6 overflow-y-auto px-6 py-5">
          {/* Orders Queue */}
          <section className="rounded-2xl border border-fg/10 bg-surface2/25 p-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="flex items-center gap-2 text-sm font-black text-fg">
                <ShoppingBag size={16} className="text-amber-300" />
                {ru ? `Заказы маркета (${marketOrders.length})` : `Market Orders (${marketOrders.length})`}
              </h2>
              <div className="flex flex-wrap items-center gap-1">
                {(['all', 'pending', 'fulfilled', 'refunded'] as const).map((st) => (
                  <button
                    key={st}
                    onClick={() => setOrderFilter(st)}
                    className={cx(
                      'rounded-full px-3 py-1 text-[11px] font-bold transition',
                      orderFilter === st ? 'bg-accent text-black' : 'bg-black/25 text-muted hover:text-fg'
                    )}
                  >
                    {st === 'all' ? 'Все' : st === 'pending' ? 'Ожидают' : st === 'fulfilled' ? 'Выдано' : 'Возврат'}
                  </button>
                ))}
                <button
                  onClick={() => void loadMarketAdmin()}
                  className="ml-1 grid h-7 w-7 place-items-center rounded-full bg-black/25 text-muted hover:text-fg"
                >
                  <RefreshCw size={13} />
                </button>
              </div>
            </div>

            <div className="mt-3 space-y-2.5">
              {marketOrders.filter((o) => orderFilter === 'all' || o.status === orderFilter).length === 0 ? (
                <p className="py-4 text-center text-xs text-muted">{ru ? 'Заказов пока нет.' : 'No orders.'}</p>
              ) : (
                marketOrders
                  .filter((o) => orderFilter === 'all' || o.status === orderFilter)
                  .map((ord) => (
                    <div key={ord.id} className="rounded-xl border border-fg/10 bg-black/25 p-3.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="text-xs font-bold text-fg">
                          <span className="text-accent">@{ord.buyerUsername || ord.userId}</span> • {ord.itemTitle}{' '}
                          {ord.recipientUsername ? `→ @${ord.recipientUsername}` : ''}
                        </div>
                        <div className="flex items-center gap-2 text-[11px]">
                          <span className="font-bold text-amber-300">{ord.pricePaid} pts</span>
                          <span className="text-muted">{fmtTime(ord.createdAt)}</span>
                        </div>
                      </div>
                      {ord.details && (
                        <div className="mt-1.5 rounded-lg bg-surface2/50 px-2.5 py-1.5 text-xs text-fg/90">
                          {ord.details}
                        </div>
                      )}
                      {ord.status === 'pending' ? (
                        <div className="mt-2.5 flex flex-wrap items-center gap-2">
                          <input
                            value={orderNotes[ord.id] ?? ''}
                            onChange={(e) => setOrderNotes((prev) => ({ ...prev, [ord.id]: e.target.value }))}
                            placeholder={ru ? 'Ответ/комментарий покупателю…' : 'Note for buyer…'}
                            className="field h-8 min-w-[200px] flex-1 rounded-lg px-2.5 text-xs outline-none"
                          />
                          <button
                            onClick={async () => {
                              await window.soundhub.social.adminUpdateMarketOrder({
                                orderId: ord.id,
                                status: 'fulfilled',
                                adminNote: orderNotes[ord.id] ?? ''
                              })
                              await loadMarketAdmin()
                              toast(ru ? 'Отмечено как выдано!' : 'Marked fulfilled', 'success')
                            }}
                            className="flex h-8 items-center gap-1 rounded-full bg-emerald-500/20 px-3 text-[11px] font-bold text-emerald-300 hover:bg-emerald-500/30"
                          >
                            <CheckCircle2 size={13} /> Выдано
                          </button>
                          <button
                            onClick={async () => {
                              await window.soundhub.social.adminUpdateMarketOrder({
                                orderId: ord.id,
                                status: 'refunded',
                                adminNote: orderNotes[ord.id] ?? ''
                              })
                              await loadMarketAdmin()
                              await loadUsers()
                              toast(ru ? 'Поинты возвращены покупателю' : 'Refunded', 'info')
                            }}
                            className="flex h-8 items-center gap-1 rounded-full bg-red-500/20 px-3 text-[11px] font-bold text-red-300 hover:bg-red-500/30"
                          >
                            <Undo2 size={13} /> Возврат
                          </button>
                        </div>
                      ) : (
                        <div className="mt-1.5 text-[11px] font-bold text-muted">
                          {ord.status === 'fulfilled' ? '✓ Выдано' : '↩ Возвращено'}
                          {ord.adminNote ? ` — ${ord.adminNote}` : ''}
                        </div>
                      )}
                    </div>
                  ))
              )}
            </div>
          </section>

          {/* Items / Gifts Catalog Editor */}
          <section className="rounded-2xl border border-fg/10 bg-surface2/25 p-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="flex items-center gap-2 text-sm font-black text-fg">
                <Gift size={16} className="text-accent" />
                {ru ? `Товары и подарки (${marketItems.length})` : `Catalog (${marketItems.length})`}
              </h2>
              <button
                onClick={() =>
                  setEditingItem({
                    kind: 'gift',
                    title: '',
                    description: '',
                    price: 250,
                    rarity: 'rare',
                    isActive: true,
                    sortOrder: 70
                  })
                }
                className="accent-btn flex h-8 items-center gap-1 rounded-full px-3.5 text-xs font-bold"
              >
                <Plus size={14} /> {ru ? 'Добавить подарок' : 'Add item'}
              </button>
            </div>

            {editingItem && (
              <div className="mt-4 space-y-3 rounded-2xl border border-accent/40 bg-black/30 p-4">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-black text-accent">
                    {editingItem.id ? 'Редактирование товара' : 'Новый товар / подарок'}
                  </span>
                  <button onClick={() => setEditingItem(null)} className="text-muted hover:text-fg">
                    <X size={15} />
                  </button>
                </div>
                <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
                  <input
                    value={editingItem.title}
                    onChange={(e) => setEditingItem({ ...editingItem, title: e.target.value })}
                    placeholder="Название"
                    className="field h-9 rounded-xl px-3 text-xs outline-none"
                  />
                  <input
                    type="number"
                    min={1}
                    value={editingItem.price}
                    onChange={(e) => setEditingItem({ ...editingItem, price: Number(e.target.value) || 1 })}
                    placeholder="Цена (поинты)"
                    className="field h-9 rounded-xl px-3 text-xs outline-none"
                  />
                  <input
                    type="number"
                    min={1}
                    value={editingItem.maxSupply ?? ''}
                    onChange={(e) => {
                      const v = e.target.value.trim()
                      setEditingItem({
                        ...editingItem,
                        maxSupply: v ? Math.max(1, Number(v) || 1) : null,
                        clearMaxSupply: !v
                      })
                    }}
                    placeholder="Лимит (пусто = ∞)"
                    className="field h-9 rounded-xl px-3 text-xs outline-none"
                  />
                  <select
                    value={editingItem.rarity}
                    onChange={(e) => setEditingItem({ ...editingItem, rarity: e.target.value as MarketRarity })}
                    className="field h-9 rounded-xl px-3 text-xs outline-none"
                  >
                    <option value="common">Обычный</option>
                    <option value="rare">Редкий</option>
                    <option value="epic">Эпик</option>
                    <option value="legendary">Легендарный</option>
                  </select>
                  <select
                    value={editingItem.kind}
                    onChange={(e) => setEditingItem({ ...editingItem, kind: e.target.value as MarketItemKind })}
                    className="field h-9 rounded-xl px-3 text-xs outline-none"
                  >
                    <option value="gift">Подарок в профиль</option>
                    <option value="extra_username">+1 юзернейм</option>
                    <option value="badge_rich">Бейдж «Богач»</option>
                    <option value="tg_bear">Мишка в ТГ</option>
                    <option value="custom_badge">Бейдж под вас</option>
                    <option value="tg_nft">NFT в ТГ</option>
                  </select>
                </div>
                <input
                  value={editingItem.description}
                  onChange={(e) => setEditingItem({ ...editingItem, description: e.target.value })}
                  placeholder="Описание товара"
                  className="field h-9 w-full rounded-xl px-3 text-xs outline-none"
                />
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <button
                      type="button"
                      onClick={() => giftImgInputRef.current?.click()}
                      className="flex h-8 items-center gap-1.5 rounded-full bg-surface2 px-3 text-xs font-bold text-fg hover:bg-surface2/80"
                    >
                      <ImagePlus size={13} /> Загрузить картинку
                    </button>
                    <input
                      ref={giftImgInputRef}
                      type="file"
                      accept="image/*"
                      hidden
                      onChange={(e) => {
                        void handleUploadGiftImage(e.target.files?.[0])
                        e.target.value = ''
                      }}
                    />
                    <label className="flex items-center gap-1.5 text-xs text-fg/85">
                      <input
                        type="checkbox"
                        checked={editingItem.isActive}
                        onChange={(e) => setEditingItem({ ...editingItem, isActive: e.target.checked })}
                        className="accent-accent"
                      />
                      Активен в маркете
                    </label>
                  </div>
                  <button
                    disabled={savingItem}
                    onClick={() => void saveMarketItem()}
                    className="accent-btn flex h-9 items-center gap-1.5 rounded-full px-5 text-xs font-bold disabled:opacity-40"
                  >
                    {savingItem ? <Loader2 size={13} className="animate-spin" /> : <Save size={13} />}
                    Сохранить
                  </button>
                </div>
              </div>
            )}

            <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {marketItems.map((it) => {
                const img = resolveGiftImage(it.imageKey, it.imageData)
                return (
                  <div
                    key={it.id}
                    className={cx(
                      'flex items-center gap-3 rounded-xl border bg-black/25 p-3',
                      it.isActive ? 'border-fg/10' : 'border-red-500/30 opacity-60'
                    )}
                  >
                    {img ? (
                      <img src={img} alt={it.title} className="h-12 w-12 shrink-0 rounded-lg object-contain" />
                    ) : (
                      <div className="grid h-12 w-12 shrink-0 place-items-center rounded-lg bg-surface2 text-amber-300">
                        <Gift size={20} />
                      </div>
                    )}
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-xs font-black text-fg">{it.title}</div>
                      <div className="text-[11px] font-bold text-amber-300">
                        {it.price} pts • {it.rarity}
                        {it.maxSupply ? ` • ${Math.max(0, it.maxSupply - (it.mintedCount ?? 0))}/${it.maxSupply}` : (it.mintedCount ? ` • выд. ${it.mintedCount}` : '')}
                      </div>
                    </div>
                    <button
                      onClick={() =>
                        setEditingItem({
                          id: it.id,
                          kind: it.kind,
                          title: it.title,
                          description: it.description,
                          price: it.price,
                          rarity: it.rarity,
                          isActive: it.isActive,
                          sortOrder: it.sortOrder,
                          imageKey: it.imageKey,
                          imageData: it.imageData,
                          maxSupply: it.maxSupply ?? null,
                          clearMaxSupply: !it.maxSupply
                        })
                      }
                      className="rounded-full bg-surface2/80 px-2.5 py-1 text-[10px] font-bold text-fg hover:bg-surface2"
                    >
                      Изм.
                    </button>
                    <button
                      onClick={async () => {
                        await window.soundhub.social.adminDeleteMarketItem(it.id)
                        await loadMarketAdmin()
                        toast('Удалено', 'info')
                      }}
                      className="grid h-7 w-7 place-items-center rounded-full bg-red-500/15 text-red-300 hover:bg-red-500/25"
                    >
                      <Trash2 size={12} />
                    </button>
                  </div>
                )
              })}
            </div>
          </section>
        </div>
      )}
    </div>
  )
}
