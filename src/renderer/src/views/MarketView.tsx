import { useEffect, useMemo, useState } from 'react'
import {
  AtSign,
  CheckCircle2,
  Clock,
  Coins,
  Crown,
  Gem,
  Gift,
  Loader2,
  ShoppingBag,
  Sparkles,
  Trophy,
  Undo2,
  X
} from 'lucide-react'
import type { LeaderboardEntry, MarketItem, MarketOrder, MarketRarity } from '@shared/types'
import { BadgeList, EquippedGiftBadge, FramedAvatar } from '@renderer/components/UserBadges'
import { cx } from '@renderer/lib/format'
import { resolveGiftImage } from '@renderer/lib/giftAssets'
import { useT } from '@renderer/lib/i18n'
import { useSocial } from '@renderer/store/social'
import { toast, useUI } from '@renderer/store/ui'

type MarketTab = 'shop' | 'leaderboard' | 'orders'

const RARITY_STYLE: Record<MarketRarity, { label: string; border: string; badge: string; glow: string }> = {
  common: {
    label: 'Обычный',
    border: 'border-fg/12',
    badge: 'bg-fg/10 text-fg/80',
    glow: ''
  },
  rare: {
    label: 'Редкий',
    border: 'border-sky-400/35',
    badge: 'bg-sky-500/20 text-sky-300',
    glow: 'shadow-[0_0_24px_rgba(56,189,248,0.12)]'
  },
  epic: {
    label: 'Эпик',
    border: 'border-purple-400/45',
    badge: 'bg-purple-500/20 text-purple-300',
    glow: 'shadow-[0_0_26px_rgba(168,85,247,0.16)]'
  },
  legendary: {
    label: 'Легендарный',
    border: 'border-amber-400/55',
    badge: 'bg-gradient-to-r from-amber-500/25 to-rose-500/25 text-amber-200',
    glow: 'shadow-[0_0_28px_rgba(251,191,36,0.18)]'
  }
}

function fmtDate(iso: string): string {
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return ''
  return `${String(d.getDate()).padStart(2, '0')}.${String(d.getMonth() + 1).padStart(2, '0')} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`
}

function SpecialItemVisual({ item }: { item: MarketItem }): JSX.Element {
  const img = resolveGiftImage(item.imageKey, item.imageData)
  if (img) {
    return (
      <img
        src={img}
        alt={item.title}
        className="h-24 w-24 rounded-2xl object-contain drop-shadow-[0_6px_18px_rgba(0,0,0,0.45)]"
      />
    )
  }
  if (item.kind === 'extra_username') {
    return (
      <div className="grid h-20 w-20 place-items-center rounded-2xl bg-gradient-to-br from-cyan-500/30 to-blue-600/30 text-cyan-300 ring-1 ring-cyan-400/40">
        <AtSign size={38} strokeWidth={2.4} />
      </div>
    )
  }
  if (item.kind === 'badge_rich') {
    return (
      <div className="grid h-20 w-20 place-items-center rounded-2xl bg-gradient-to-br from-emerald-400/30 via-yellow-400/30 to-amber-500/30 text-emerald-200 ring-1 ring-emerald-300/50">
        <Gem size={38} strokeWidth={2.2} />
      </div>
    )
  }
  if (item.kind === 'tg_bear') {
    return (
      <div className="grid h-20 w-20 place-items-center rounded-2xl bg-gradient-to-br from-amber-600/35 to-orange-500/30 text-4xl ring-1 ring-amber-400/40">
        🧸
      </div>
    )
  }
  if (item.kind === 'custom_badge') {
    return (
      <div className="grid h-20 w-20 place-items-center rounded-2xl bg-gradient-to-br from-fuchsia-500/35 to-purple-600/35 text-fuchsia-200 ring-1 ring-fuchsia-400/45">
        <Sparkles size={38} />
      </div>
    )
  }
  if (item.kind === 'tg_nft') {
    return (
      <div className="grid h-20 w-20 place-items-center rounded-2xl bg-gradient-to-br from-amber-400/35 via-rose-500/35 to-purple-600/35 text-amber-200 ring-1 ring-amber-300/55">
        <Crown size={38} />
      </div>
    )
  }
  return (
    <div className="grid h-20 w-20 place-items-center rounded-2xl bg-surface2 text-accent">
      <Gift size={36} />
    </div>
  )
}

export function MarketView({ initialTab }: { initialTab?: MarketTab }): JSX.Element {
  const { lang } = useT()
  const ru = lang === 'ru'
  const status = useSocial((s) => s.status)
  const friends = useSocial((s) => s.friends)
  const setStatus = useSocial((s) => s.setStatus)
  const navigate = useUI((s) => s.navigate)

  const me = status?.profile
  const balance = me?.pointsBalance ?? 0
  const earnedTotal = me?.pointsEarnedTotal ?? 0
  const slots = me?.extraUsernameSlots ?? 0
  const hasRich = Boolean(me?.badges?.includes('rich'))

  const [tab, setTab] = useState<MarketTab>(initialTab ?? 'shop')
  const [items, setItems] = useState<MarketItem[]>([])
  const [leaderboard, setLeaderboard] = useState<LeaderboardEntry[]>([])
  const [orders, setOrders] = useState<MarketOrder[]>([])
  const [loading, setLoading] = useState(true)

  // Purchase modal
  const [modalItem, setModalItem] = useState<{ item: MarketItem; asGift: boolean } | null>(null)
  const [recipientId, setRecipientId] = useState('')
  const [noteInput, setNoteInput] = useState('')
  const [buying, setBuying] = useState(false)

  useEffect(() => {
    if (initialTab) setTab(initialTab)
  }, [initialTab])

  const loadAll = async (): Promise<void> => {
    setLoading(true)
    try {
      const [cat, lb] = await Promise.all([
        window.soundhub.social.getMarketCatalog(),
        window.soundhub.social.getPointsLeaderboard(50)
      ])
      setItems(cat)
      setLeaderboard(lb)
      if (status?.signedIn) {
        const ord = await window.soundhub.social.getMyMarketOrders().catch(() => [])
        setOrders(ord)
      }
    } catch (e) {
      toast((e as Error).message, 'error')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    void loadAll()
  }, [status?.signedIn])

  const giftItems = useMemo(() => items.filter((i) => i.kind === 'gift' && i.isActive), [items])
  const specialItems = useMemo(() => items.filter((i) => i.kind !== 'gift' && i.isActive), [items])

  const openPurchase = (item: MarketItem, asGift = false): void => {
    if (!status?.signedIn) {
      toast(ru ? 'Сначала войди в аккаунт SoundHub Social' : 'Sign in to SoundHub Social first', 'info')
      navigate({ name: 'social', tab: 'friends' })
      return
    }
    setRecipientId(asGift && friends[0] ? friends[0].profile.id : '')
    setNoteInput('')
    setModalItem({ item, asGift })
  }

  const handleConfirmPurchase = async (): Promise<void> => {
    if (!modalItem) return
    const { item, asGift } = modalItem
    if (item.kind === 'gift' && asGift && !recipientId) {
      toast(ru ? 'Выбери друга для подарка' : 'Select a friend', 'error')
      return
    }
    if ((item.kind === 'tg_bear' || item.kind === 'tg_nft' || item.kind === 'custom_badge') && noteInput.trim().length < 2) {
      toast(
        item.kind === 'custom_badge'
          ? ru ? 'Опиши, какой бейдж ты хочешь' : 'Describe your custom badge'
          : ru ? 'Укажи свой @username в Telegram' : 'Enter your Telegram @username',
        'error'
      )
      return
    }
    setBuying(true)
    try {
      const res = await window.soundhub.social.purchaseMarketItem({
        itemId: item.id,
        recipientId: item.kind === 'gift' && asGift ? recipientId : undefined,
        note: noteInput.trim()
      })
      if (status && status.profile) {
        setStatus({
          ...status,
          profile: {
            ...status.profile,
            pointsBalance: res.balance,
            extraUsernameSlots: res.extraUsernameSlots,
            badges: res.badges
          }
        })
      }
      toast(
        res.status === 'pending'
          ? ru
            ? `Заказ «${item.title}» создан! Скоро выдадим.`
            : `Order "${item.title}" submitted!`
          : item.kind === 'gift' && asGift
            ? ru
              ? `Подарок «${item.title}» отправлен другу!`
              : `Gift "${item.title}" sent!`
            : item.kind === 'extra_username'
              ? ru
                ? 'Открыт +1 слот юзернейма! Настрой его в своём профиле.'
                : '+1 username slot unlocked! Edit it in your profile.'
              : ru
                ? `Куплено: «${item.title}»!`
                : `Purchased "${item.title}"!`,
        'success'
      )
      setModalItem(null)
      void loadAll()
    } catch (e) {
      toast((e as Error).message, 'error')
    } finally {
      setBuying(false)
    }
  }

  return (
    <div className="space-y-6 px-6 py-5 pb-12">
      {/* Hero Banner */}
      <section className="relative overflow-hidden rounded-3xl border border-amber-400/25 bg-gradient-to-br from-amber-500/15 via-purple-500/15 to-surface2/40 p-6 shadow-xl">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <div className="inline-flex items-center gap-1.5 rounded-full bg-amber-400/20 px-3 py-1 text-[11px] font-bold text-amber-200">
              <Coins size={13} />
              {ru ? '+1 поинт каждые 20 сек прослушивания' : '+1 point every 20s of music'}
            </div>
            <h1 className="mt-2.5 flex items-center gap-2.5 text-3xl font-black tracking-tight text-fg">
              <ShoppingBag size={28} className="text-amber-300" />
              {ru ? 'Маркет и подарки' : 'Market & Gifts'}
            </h1>
            <p className="mt-1 max-w-xl text-sm text-fg/75">
              {ru
                ? 'Просто слушай музыку — копи поинты, соревнуйся в лидерборде, дари подарки на витрину профиля и забирай редкие награды.'
                : 'Listen to music, earn points, climb the leaderboard, gift collectibles to friends, and unlock exclusive rewards.'}
            </p>
          </div>

          {status?.signedIn ? (
            <div className="flex items-center gap-3">
              <div className="rounded-2xl border border-amber-400/35 bg-black/35 px-5 py-3 text-right backdrop-blur">
                <div className="text-[10px] font-bold uppercase tracking-wider text-amber-200/80">
                  {ru ? 'Твой баланс' : 'Your balance'}
                </div>
                <div className="mt-0.5 flex items-center justify-end gap-1.5 text-2xl font-black tabular-nums text-amber-300">
                  <Coins size={20} /> {balance.toLocaleString('ru-RU')}
                </div>
                <div className="text-[11px] text-muted">
                  {ru ? `Всего заработано: ${earnedTotal.toLocaleString('ru-RU')}` : `Total earned: ${earnedTotal.toLocaleString('en-US')}`}
                </div>
              </div>
            </div>
          ) : (
            <button
              onClick={() => navigate({ name: 'social', tab: 'friends' })}
              className="accent-btn h-11 rounded-full px-6 text-sm font-bold shadow-lg"
            >
              {ru ? 'Войти, чтобы копить поинты' : 'Sign in to earn points'}
            </button>
          )}
        </div>

        {/* Tabs */}
        <div className="mt-5 flex flex-wrap gap-2">
          {([
            { id: 'shop', label: ru ? 'Маркет' : 'Shop', icon: <ShoppingBag size={14} /> },
            { id: 'leaderboard', label: ru ? 'Лидерборд' : 'Leaderboard', icon: <Trophy size={14} /> },
            { id: 'orders', label: ru ? 'Мои заказы' : 'My orders', icon: <Clock size={14} />, count: orders.filter((o) => o.status === 'pending').length }
          ] as { id: MarketTab; label: string; icon: JSX.Element; count?: number }[]).map((tItem) => (
            <button
              key={tItem.id}
              onClick={() => setTab(tItem.id)}
              className={cx(
                'flex h-9 items-center gap-2 rounded-full px-4 text-xs font-bold transition',
                tab === tItem.id ? 'bg-fg text-canvas shadow' : 'bg-black/25 text-fg/85 hover:bg-black/40'
              )}
            >
              {tItem.icon}
              {tItem.label}
              {tItem.count && tItem.count > 0 ? (
                <span className="rounded-full bg-amber-400 px-1.5 py-0.5 text-[10px] font-black text-black">
                  {tItem.count}
                </span>
              ) : null}
            </button>
          ))}
        </div>
      </section>

      {loading ? (
        <div className="grid place-items-center py-20 text-sm text-muted">
          <div className="flex items-center gap-2">
            <Loader2 size={18} className="animate-spin text-accent" />
            {ru ? 'Загружаем маркет…' : 'Loading market…'}
          </div>
        </div>
      ) : tab === 'shop' ? (
        <div className="space-y-8">
          {/* Gifts Section */}
          <section>
            <div className="mb-3 flex items-center justify-between">
              <h2 className="flex items-center gap-2 text-xl font-black">
                <Gift size={20} className="text-accent" />
                {ru ? 'Подарки на витрину профиля' : 'Profile Gifts'}
              </h2>
              <span className="text-xs text-muted">{giftItems.length} {ru ? 'шт.' : 'items'}</span>
            </div>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {giftItems.map((item) => {
                const r = RARITY_STYLE[item.rarity] ?? RARITY_STYLE.common
                const canAfford = balance >= item.price
                const maxS = item.maxSupply ?? null
                const minted = item.mintedCount ?? 0
                const left = maxS !== null ? Math.max(0, maxS - minted) : null
                const soldOut = left !== null && left <= 0
                const pctLeft = maxS && maxS > 0 ? Math.max(0, Math.min(100, Math.round((left! / maxS) * 100))) : 100
                const glowStyle =
                  item.rarity === 'legendary'
                    ? 'radial-gradient(circle at 50% 42%, rgba(251,191,36,0.24), transparent 65%)'
                    : item.rarity === 'epic'
                      ? 'radial-gradient(circle at 50% 42%, rgba(168,85,247,0.24), transparent 65%)'
                      : 'radial-gradient(circle at 50% 42%, rgba(56,189,248,0.22), transparent 65%)'
                return (
                  <div
                    key={item.id}
                    style={{ backgroundImage: soldOut ? undefined : glowStyle }}
                    className={cx(
                      'flex flex-col rounded-2xl border bg-[#141422]/85 p-4 transition',
                      soldOut ? 'border-fg/10 opacity-60 grayscale-[0.4]' : 'hover:bg-[#19192b]',
                      !soldOut && r.border,
                      !soldOut && r.glow
                    )}
                  >
                    <div className="flex items-start justify-between gap-2">
                      {soldOut ? (
                        <span className="rounded-full bg-fg/15 px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-muted">
                          {ru ? `Распродано • 0 / ${maxS}` : `Sold out • 0 / ${maxS}`}
                        </span>
                      ) : (
                        <span className={cx('rounded-full px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider', r.badge)}>
                          {r.label}
                        </span>
                      )}
                      <span className="flex items-center gap-1 rounded-full bg-amber-400/15 px-2.5 py-0.5 text-xs font-black tabular-nums text-amber-300">
                        <Coins size={12} /> {item.price.toLocaleString('ru-RU')}
                      </span>
                    </div>

                    <div className="my-4 grid place-items-center">
                      <SpecialItemVisual item={item} />
                    </div>

                    <div className="text-center">
                      <h3 className="text-base font-black text-fg">{item.title}</h3>
                      {item.description && <p className="mt-1 text-xs text-muted">{item.description}</p>}
                    </div>

                    {maxS !== null && (
                      <div className="mt-3">
                        <div className="mb-1 flex items-center justify-between text-[11px] font-bold text-muted">
                          <span>{soldOut ? (ru ? 'Тираж исчерпан' : 'Out of stock') : (ru ? `Осталось ${left} / ${maxS}` : `${left} / ${maxS} left`)}</span>
                        </div>
                        <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/10">
                          <div
                            className="h-full rounded-full transition-all"
                            style={{
                              width: `${pctLeft}%`,
                              backgroundColor: soldOut ? '#64748b' : item.rarity === 'legendary' ? '#fbbf24' : '#a855f7'
                            }}
                          />
                        </div>
                      </div>
                    )}

                    <div className="mt-4 flex gap-2">
                      {soldOut ? (
                        <button
                          disabled
                          className="h-9 flex-1 cursor-not-allowed rounded-full bg-surface2/60 text-xs font-bold text-muted"
                        >
                          {ru ? 'Распродано' : 'Sold out'}
                        </button>
                      ) : (
                        <>
                          <button
                            onClick={() => openPurchase(item, false)}
                            className={cx(
                              'h-9 flex-1 rounded-full text-xs font-bold transition',
                              canAfford || !status?.signedIn
                                ? 'accent-btn hover:brightness-110'
                                : 'bg-surface2/70 text-muted hover:bg-surface2'
                            )}
                          >
                            {ru ? 'Себе' : 'Buy for me'}
                          </button>
                          <button
                            onClick={() => openPurchase(item, true)}
                            className="h-9 flex-1 rounded-full border border-fg/15 bg-black/25 text-xs font-bold text-fg transition hover:bg-surface2"
                          >
                            {ru ? 'Подарить другу' : 'Gift friend'}
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                )
              })}
            </div>
          </section>

          {/* Special Rewards Section */}
          <section>
            <div className="mb-3 flex items-center justify-between">
              <h2 className="flex items-center gap-2 text-xl font-black">
                <Crown size={20} className="text-amber-300" />
                {ru ? 'Особые награды и улучшения' : 'Special Rewards'}
              </h2>
            </div>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {specialItems.map((item) => {
                const r = RARITY_STYLE[item.rarity] ?? RARITY_STYLE.common
                const maxedSlots = item.kind === 'extra_username' && slots >= 4
                const alreadyOwned = item.kind === 'badge_rich' && hasRich
                const disabled = maxedSlots || alreadyOwned
                return (
                  <div
                    key={item.id}
                    className={cx(
                      'flex flex-col rounded-2xl border bg-surface2/30 p-4 transition hover:bg-surface2/50',
                      r.border,
                      r.glow
                    )}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <span className={cx('rounded-full px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider', r.badge)}>
                        {r.label}
                      </span>
                      <span className="flex items-center gap-1 rounded-full bg-amber-400/15 px-2.5 py-0.5 text-xs font-black tabular-nums text-amber-300">
                        <Coins size={12} /> {item.price.toLocaleString('ru-RU')}
                      </span>
                    </div>

                    <div className="my-4 grid place-items-center">
                      <SpecialItemVisual item={item} />
                    </div>

                    <div className="text-center">
                      <h3 className="text-base font-black text-fg">{item.title}</h3>
                      <p className="mt-1 text-xs text-muted">{item.description}</p>
                      {item.kind === 'extra_username' && status?.signedIn && (
                        <div className="mt-2 inline-block rounded-full bg-cyan-500/15 px-2.5 py-0.5 text-[11px] font-bold text-cyan-300">
                          {ru ? `Открыто слотов: ${slots}/4 (всего ${slots + 1}/5)` : `Slots: ${slots}/4`}
                        </div>
                      )}
                    </div>

                    <button
                      disabled={disabled}
                      onClick={() => openPurchase(item, false)}
                      className={cx(
                        'mt-4 h-9 w-full rounded-full text-xs font-bold transition disabled:cursor-not-allowed disabled:opacity-50',
                        disabled ? 'bg-emerald-500/20 text-emerald-300' : 'accent-btn hover:brightness-110'
                      )}
                    >
                      {maxedSlots
                        ? ru ? 'Максимум открыт (5/5)' : 'Max unlocked (5/5)'
                        : alreadyOwned
                          ? ru ? 'Уже получено ✓' : 'Owned ✓'
                          : ru ? 'Купить' : 'Buy'}
                    </button>
                  </div>
                )
              })}
            </div>
          </section>
        </div>
      ) : tab === 'leaderboard' ? (
        <section className="space-y-4">
          {leaderboard.length >= 3 && (
            <div className="grid grid-cols-3 gap-3">
              {[1, 0, 2].map((rankIdx) => {
                const entry = leaderboard[rankIdx]
                if (!entry) return null
                const medal = rankIdx === 0 ? '🥇' : rankIdx === 1 ? '🥈' : '🥉'
                return (
                  <button
                    key={entry.userId}
                    onClick={() => navigate({ name: 'social', tab: 'profile', peerId: entry.userId })}
                    className={cx(
                      'flex flex-col items-center rounded-3xl border bg-surface2/35 p-4 text-center transition hover:bg-surface2/60',
                      rankIdx === 0 ? 'border-amber-400/55 shadow-[0_0_28px_rgba(251,191,36,0.18)]' : 'border-fg/10 mt-3'
                    )}
                  >
                    <div className="mb-2 text-2xl">{medal}</div>
                    <FramedAvatar
                      src={entry.avatarData}
                      name={entry.displayName}
                      size={rankIdx === 0 ? 64 : 52}
                      badges={entry.badges}
                      ringColor={entry.profileAccent}
                    />
                    <div className="mt-2.5 flex max-w-full items-center gap-1">
                      <span className="truncate text-sm font-black text-fg">{entry.displayName}</span>
                      <BadgeList badges={entry.badges} size="xs" ru={ru} />
                      <EquippedGiftBadge
                        imageKey={entry.equippedGiftKey}
                        imageData={entry.equippedGiftData}
                        title={entry.equippedGiftTitle}
                        serial={entry.equippedGiftSerial}
                        size="xs"
                      />
                    </div>
                    <div className="text-[11px] text-muted">@{entry.username}</div>
                    <div className="mt-2 flex items-center gap-1 rounded-full bg-amber-400/20 px-3 py-0.5 text-xs font-black tabular-nums text-amber-300">
                      <Coins size={12} /> {entry.pointsBalance.toLocaleString('ru-RU')}
                    </div>
                  </button>
                )
              })}
            </div>
          )}

          <div className="overflow-hidden rounded-2xl border border-fg/10 bg-surface2/25">
            {leaderboard.length === 0 ? (
              <div className="py-16 text-center text-sm text-muted">
                {ru ? 'Пока никого нет в рейтинге — включи трек и стань первым!' : 'Leaderboard is empty'}
              </div>
            ) : (
              leaderboard.map((entry, i) => {
                const isMe = me?.id === entry.userId
                return (
                  <button
                    key={entry.userId}
                    onClick={() => navigate({ name: 'social', tab: 'profile', peerId: entry.userId })}
                    className={cx(
                      'flex w-full items-center gap-3 border-b border-fg/[0.06] px-4 py-3 text-left transition last:border-b-0 hover:bg-surface2/55',
                      isMe && 'bg-accent/[0.08]'
                    )}
                  >
                    <span className="w-7 text-center text-sm font-black tabular-nums text-muted">
                      {i === 0 ? '🥇' : i === 1 ? '🥈' : i === 2 ? '🥉' : i + 1}
                    </span>
                    <FramedAvatar
                      src={entry.avatarData}
                      name={entry.displayName}
                      size={40}
                      badges={entry.badges}
                      ringColor={entry.profileAccent}
                    />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5">
                        <span className="truncate text-sm font-bold text-fg">{entry.displayName}</span>
                        <BadgeList badges={entry.badges} size="xs" ru={ru} />
                        <EquippedGiftBadge
                          imageKey={entry.equippedGiftKey}
                          imageData={entry.equippedGiftData}
                          title={entry.equippedGiftTitle}
                          serial={entry.equippedGiftSerial}
                          size="xs"
                        />
                        {isMe && (
                          <span className="rounded bg-accent/20 px-1.5 py-0.5 text-[9px] font-black text-accent">
                            {ru ? 'ТЫ' : 'YOU'}
                          </span>
                        )}
                      </div>
                      <div className="truncate text-xs text-muted">
                        @{entry.username}
                        {entry.giftsCount > 0 ? ` • 🎁 ${entry.giftsCount}` : ''}
                      </div>
                    </div>
                    <div className="text-right">
                      <div className="flex items-center justify-end gap-1 text-sm font-black tabular-nums text-amber-300">
                        <Coins size={13} /> {entry.pointsBalance.toLocaleString('ru-RU')}
                      </div>
                      <div className="text-[10px] text-muted">
                        {ru ? `всего: ${entry.pointsEarnedTotal.toLocaleString('ru-RU')}` : `total: ${entry.pointsEarnedTotal.toLocaleString('en-US')}`}
                      </div>
                    </div>
                  </button>
                )
              })
            )}
          </div>
        </section>
      ) : (
        <section className="space-y-2.5">
          {!status?.signedIn ? (
            <div className="rounded-2xl border border-fg/10 bg-surface2/25 p-10 text-center text-sm text-muted">
              {ru ? 'Войди в аккаунт SoundHub Social, чтобы видеть свои заказы.' : 'Sign in to view your orders.'}
            </div>
          ) : orders.length === 0 ? (
            <div className="rounded-2xl border border-fg/10 bg-surface2/25 p-10 text-center text-sm text-muted">
              {ru ? 'У тебя пока нет покупок в маркете.' : 'No purchases yet.'}
            </div>
          ) : (
            orders.map((ord) => (
              <div key={ord.id} className="rounded-2xl border border-fg/10 bg-surface2/25 p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-bold text-fg">{ord.itemTitle}</span>
                    {ord.recipientUsername && (
                      <span className="rounded-full bg-fg/10 px-2 py-0.5 text-[10px] font-semibold text-fg/80">
                        → @{ord.recipientUsername}
                      </span>
                    )}
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-bold tabular-nums text-amber-300">
                      -{ord.pricePaid.toLocaleString('ru-RU')} pts
                    </span>
                    <span
                      className={cx(
                        'inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-bold',
                        ord.status === 'fulfilled'
                          ? 'bg-emerald-500/20 text-emerald-300'
                          : ord.status === 'refunded'
                            ? 'bg-red-500/20 text-red-300'
                            : 'bg-amber-500/20 text-amber-300'
                      )}
                    >
                      {ord.status === 'fulfilled' ? (
                        <><CheckCircle2 size={11} /> {ru ? 'Выдано' : 'Fulfilled'}</>
                      ) : ord.status === 'refunded' ? (
                        <><Undo2 size={11} /> {ru ? 'Возврат' : 'Refunded'}</>
                      ) : (
                        <><Clock size={11} /> {ru ? 'Ожидает' : 'Pending'}</>
                      )}
                    </span>
                  </div>
                </div>
                <div className="mt-1 text-[11px] text-muted">{fmtDate(ord.createdAt)}</div>
                {ord.details && (
                  <div className="mt-2 rounded-xl bg-black/20 px-3 py-1.5 text-xs text-fg/85">
                    {ord.details}
                  </div>
                )}
                {ord.adminNote && (
                  <div className="mt-1.5 rounded-xl border border-accent/25 bg-accent/10 px-3 py-1.5 text-xs text-accent">
                    {ru ? 'Ответ: ' : 'Note: '}
                    {ord.adminNote}
                  </div>
                )}
              </div>
            ))
          )}
        </section>
      )}

      {/* Purchase Modal */}
      {modalItem && (
        <div
          className="fixed inset-0 z-[90] grid place-items-center bg-black/70 p-4 backdrop-blur-sm"
          onClick={() => !buying && setModalItem(null)}
        >
          <div
            className="panel-strong w-full max-w-md rounded-3xl border border-fg/15 p-6 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="text-lg font-black text-fg">
                  {modalItem.asGift ? (ru ? 'Подарить другу' : 'Gift a friend') : modalItem.item.title}
                </h3>
                <div className="mt-0.5 flex items-center gap-1.5 text-xs text-amber-300">
                  <Coins size={13} />
                  {modalItem.item.price.toLocaleString('ru-RU')} {ru ? 'поинтов' : 'pts'}
                  <span className="text-muted">({ru ? `у тебя ${balance.toLocaleString('ru-RU')}` : `balance ${balance}`})</span>
                </div>
              </div>
              <button
                onClick={() => setModalItem(null)}
                className="grid h-8 w-8 place-items-center rounded-full text-muted hover:bg-surface2 hover:text-fg"
              >
                <X size={16} />
              </button>
            </div>

            <div className="my-4 grid place-items-center">
              <SpecialItemVisual item={modalItem.item} />
            </div>

            {modalItem.item.kind === 'gift' && modalItem.asGift && (
              <div className="mb-3">
                <label className="mb-1 block text-xs font-semibold text-muted">
                  {ru ? 'Выбери друга' : 'Select friend'}
                </label>
                {friends.length === 0 ? (
                  <div className="rounded-xl bg-black/25 p-3 text-xs text-muted">
                    {ru ? 'У тебя пока нет друзей — добавь во вкладке «Друзья и чат».' : 'No friends yet.'}
                  </div>
                ) : (
                  <select
                    value={recipientId}
                    onChange={(e) => setRecipientId(e.target.value)}
                    className="field h-10 w-full rounded-xl px-3 text-sm outline-none"
                  >
                    {friends.map((f) => (
                      <option key={f.profile.id} value={f.profile.id}>
                        {f.profile.displayName} (@{f.profile.username})
                      </option>
                    ))}
                  </select>
                )}
              </div>
            )}

            {(modalItem.item.kind === 'gift' ||
              modalItem.item.kind === 'tg_bear' ||
              modalItem.item.kind === 'tg_nft' ||
              modalItem.item.kind === 'custom_badge') && (
              <div className="mb-4">
                <label className="mb-1 block text-xs font-semibold text-muted">
                  {modalItem.item.kind === 'tg_bear' || modalItem.item.kind === 'tg_nft'
                    ? ru ? 'Твой Telegram (@username)' : 'Your Telegram (@username)'
                    : modalItem.item.kind === 'custom_badge'
                      ? ru ? 'Опиши, какой бейдж ты хочешь' : 'Describe your desired badge'
                      : ru ? 'Подпись к подарку (необязательно)' : 'Gift note (optional)'}
                </label>
                <textarea
                  value={noteInput}
                  onChange={(e) => setNoteInput(e.target.value)}
                  rows={modalItem.item.kind === 'custom_badge' ? 3 : 2}
                  maxLength={modalItem.item.kind === 'gift' ? 140 : 250}
                  placeholder={
                    modalItem.item.kind === 'tg_bear' || modalItem.item.kind === 'tg_nft'
                      ? '@username'
                      : modalItem.item.kind === 'custom_badge'
                        ? ru ? 'Цвет, иконка, название при наведении…' : 'Color, icon, tooltip text…'
                        : ru ? 'Напиши пару тёплых слов…' : 'Write a short note…'
                  }
                  className="field w-full rounded-xl px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-accent/50"
                />
              </div>
            )}

            <button
              disabled={buying || (modalItem.item.kind === 'gift' && modalItem.asGift && !recipientId)}
              onClick={() => void handleConfirmPurchase()}
              className="accent-btn flex h-11 w-full items-center justify-center gap-2 rounded-full text-sm font-black disabled:opacity-50"
            >
              {buying ? <Loader2 size={16} className="animate-spin" /> : <Coins size={16} />}
              {ru ? `Подтвердить (${modalItem.item.price.toLocaleString('ru-RU')} pts)` : `Confirm (${modalItem.item.price} pts)`}
            </button>
          </div>
        </div>
      )}
    </div>
  )
}
