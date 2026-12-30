import { fromRu, tx } from '@renderer/lib/i18n'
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
import { ContestPanel } from '@renderer/components/ContestPanel'
import { BadgeList, EquippedGiftBadge, FramedAvatar } from '@renderer/components/UserBadges'
import { cx } from '@renderer/lib/format'
import { resolveGiftImage } from '@renderer/lib/giftAssets'
import { useT } from '@renderer/lib/i18n'
import { useSocial } from '@renderer/store/social'
import { toast, useUI } from '@renderer/store/ui'

type MarketTab = 'shop' | 'contest' | 'leaderboard' | 'orders'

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

/** Compact collectible tile used for everything on the shop shelf. */
const TILE = 'card flex flex-col p-3 transition hover:-translate-y-0.5 hover:bg-fg/[0.08]'
const TILE_GRID = 'grid gap-3 [grid-template-columns:repeat(auto-fill,minmax(190px,1fr))]'
const rarityGlow = (rarity: string): string =>
  `radial-gradient(circle at 50% 55%, ${
    rarity === 'legendary' ? 'rgba(251,191,36,0.38)' : rarity === 'epic' ? 'rgba(168,85,247,0.4)' : rarity === 'rare' ? 'rgba(56,189,248,0.34)' : 'rgba(255,255,255,0.12)'
  }, transparent 68%)`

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
        alt={fromRu(item.title)}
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

export function MarketView({ initialTab, giftTo }: { initialTab?: MarketTab; giftTo?: string }): JSX.Element {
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

  // Opened from a chat with «Send a gift»: that friend is the recipient and the main button gifts
  const giftFriend = giftTo ? friends.find((f) => f.profile.id === giftTo) : undefined
  const openPurchase = (item: MarketItem, asGift = false): void => {
    if (!status?.signedIn) {
      toast(tx('Сначала войди в аккаунт SoundHub Social', 'Sign in to SoundHub Social first'), 'info')
      navigate({ name: 'social', tab: 'friends' })
      return
    }
    setRecipientId(asGift ? (giftFriend ?? friends[0])?.profile.id ?? '' : '')
    setNoteInput('')
    setModalItem({ item, asGift })
  }

  const handleConfirmPurchase = async (): Promise<void> => {
    if (!modalItem) return
    const { item, asGift } = modalItem
    if (item.kind === 'gift' && asGift && !recipientId) {
      toast(tx('Выбери друга для подарка', 'Select a friend'), 'error')
      return
    }
    if ((item.kind === 'tg_bear' || item.kind === 'tg_nft' || item.kind === 'custom_badge') && noteInput.trim().length < 2) {
      toast(
        item.kind === 'custom_badge'
          ? tx('Опиши, какой бейдж ты хочешь', 'Describe your custom badge')
          : tx('Укажи свой @username в Telegram', 'Enter your Telegram @username'),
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
          ? tx('Заказ «{0}» создан! Скоро выдадим.', 'Order "{0}" submitted!', fromRu(item.title))
          : item.kind === 'gift' && asGift
            ? tx('Подарок «{0}» отправлен другу!', 'Gift "{0}" sent!', fromRu(item.title))
            : item.kind === 'extra_username'
              ? tx('Открыт +1 слот юзернейма! Настрой его в своём профиле.', '+1 username slot unlocked! Edit it in your profile.')
              : tx('Куплено: «{0}»!', 'Purchased "{0}"!', fromRu(item.title)),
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
      <section>
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="display text-[26px] text-fg">{tx('Маркет и подарки', 'Market & Gifts')}</h1>
            <p className="mt-1.5 flex items-center gap-1.5 text-[13px] text-muted">
              <Coins size={14} className="text-accent" />
              {tx('+1 поинт каждые 20 сек прослушивания', '+1 point every 20s of music')}
            </p>
          </div>
          {status?.signedIn ? (
            <div className="card flex items-center gap-3 px-4 py-2.5">
              <Coins size={22} className="text-accent" />
              <div>
                <div className="text-xl font-black tabular-nums leading-none text-fg">{balance.toLocaleString('ru-RU')}</div>
                <div className="mt-1 text-[11px] text-muted">
                  {tx('Всего заработано: {1}', 'Total earned: {0}', earnedTotal.toLocaleString('en-US'), earnedTotal.toLocaleString('ru-RU'))}
                </div>
              </div>
            </div>
          ) : (
            <button
              onClick={() => navigate({ name: 'social', tab: 'friends' })}
              className="accent-btn h-11 rounded-full px-6 text-sm font-bold shadow-lg"
            >
              {tx('Войти, чтобы копить поинты', 'Sign in to earn points')}
            </button>
          )}
        </div>

        <div className="mt-4 flex flex-wrap gap-2">
          {([
            { id: 'shop', label: tx('Маркет', 'Shop'), icon: <ShoppingBag size={14} /> },
            { id: 'contest', label: tx('Конкурсы', 'Contests'), icon: <Gift size={14} /> },
            { id: 'leaderboard', label: tx('Лидерборд', 'Leaderboard'), icon: <Trophy size={14} /> },
            { id: 'orders', label: tx('Мои заказы', 'My orders'), icon: <Clock size={14} />, count: orders.filter((o) => o.status === 'pending').length }
          ] as { id: MarketTab; label: string; icon: JSX.Element; count?: number }[]).map((tItem) => (
            <button
              key={tItem.id}
              onClick={() => setTab(tItem.id)}
              className={cx(
                'flex h-9 items-center gap-2 rounded-full px-4 text-xs font-bold transition',
                tab === tItem.id ? 'bg-accent text-accent-fg' : 'bg-surface2/60 text-fg hover:bg-surface2'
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

      {tab === 'shop' && giftFriend && (
        <div className="card flex items-center gap-3 px-4 py-3 text-sm text-fg">
          <Gift size={16} className="shrink-0 text-accent" />
          <span className="min-w-0 flex-1 truncate">{tx('Выбери подарок для {0}', 'Pick a gift for {0}', giftFriend.profile.displayName)}</span>
        </div>
      )}

      {/* ponytail: contest end date is fixed here; read it from the server once there is a second contest */}
      {tab === 'shop' && Date.now() < Date.parse('2027-01-11T00:00:00+01:00') && (
        <button
          onClick={() => setTab('contest')}
          className="relative block w-full overflow-hidden rounded-[20px] border border-fg/10 bg-gradient-to-r from-[#1c1130] via-[#2a1546] to-[#4a1d5e] p-6 text-left text-white transition hover:brightness-110"
        >
          <div
            aria-hidden
            className="absolute right-10 top-1/2 hidden h-[98px] w-[170px] -translate-y-1/2 -rotate-6 rounded-2xl bg-gradient-to-br from-[#a855f7] to-[#ff6ad5] p-3.5 text-3xl shadow-[0_18px_40px_rgba(168,85,247,0.45)] md:grid md:place-items-center"
          >
            🎁 🧸
          </div>
          <div className="text-[10px] font-bold uppercase tracking-[0.14em] text-purple-200">{tx('Конкурсы', 'Contests')}</div>
          <div className="display mt-1 text-[22px]">{tx('Конкурс «Пригласи друга»', 'Contest: invite a friend')}</div>
          <span className="mt-4 inline-flex h-9 items-center rounded-full bg-white px-5 text-xs font-bold text-black">{tx('Открыть', 'Open')}</span>
        </button>
      )}

      {loading ? (
        <div className="grid place-items-center py-20 text-sm text-muted">
          <div className="flex items-center gap-2">
            <Loader2 size={18} className="animate-spin text-accent" />
            {tx('Загружаем маркет…', 'Loading market…')}
          </div>
        </div>
      ) : tab === 'contest' ? (
        <ContestPanel />
      ) : tab === 'shop' ? (
        <div className="space-y-8">
          {/* Gifts Section */}
          <section>
            <div className="mb-3 flex items-baseline gap-2">
              <h2 className="text-[17px] font-bold text-fg">{tx('Подарки на витрину профиля', 'Profile Gifts')}</h2>
              <span className="text-xs text-muted">{giftItems.length} {tx('шт.', 'items')}</span>
            </div>
            <div className={TILE_GRID}>
              {giftItems.map((item) => {
                const r = RARITY_STYLE[item.rarity] ?? RARITY_STYLE.common
                const canAfford = balance >= item.price
                const maxS = item.maxSupply ?? null
                const minted = item.mintedCount ?? 0
                const left = maxS !== null ? Math.max(0, maxS - minted) : null
                const soldOut = left !== null && left <= 0
                const pctLeft = maxS && maxS > 0 ? Math.max(0, Math.min(100, Math.round((left! / maxS) * 100))) : 100
                return (
                  <div key={item.id} className={cx(TILE, soldOut && 'opacity-60 grayscale-[0.4]')}>
                    <div className="relative grid aspect-[4/3] place-items-center rounded-[14px]" style={{ backgroundImage: soldOut ? undefined : rarityGlow(item.rarity) }}>
                      <span className={cx('absolute left-2 top-2 rounded-full px-2 py-0.5 text-[10px] font-bold', soldOut ? 'bg-fg/15 text-muted' : r.badge)}>
                        {soldOut ? tx('Распродано', 'Sold out') : fromRu(r.label)}
                      </span>
                      {maxS !== null && !soldOut && (
                        <span title={tx('Осталось {0} / {1}', '{0} / {1} left', left, maxS)} className="absolute right-2 top-2 text-[10px] font-bold tabular-nums text-muted">
                          {left} / {maxS}
                        </span>
                      )}
                      <SpecialItemVisual item={item} />
                    </div>
                    <div className="mt-3 px-1">
                      <h3 className="truncate text-[15px] font-bold text-fg">{fromRu(item.title)}</h3>
                      <p className="mt-0.5 line-clamp-2 min-h-[32px] text-xs leading-4 text-muted">{item.description ? fromRu(item.description) : ''}</p>
                    </div>
                    {maxS !== null && (
                      <div className="mx-1 mt-2 h-1 overflow-hidden rounded-full bg-fg/10">
                        <div className="h-full rounded-full bg-accent transition-all" style={{ width: `${pctLeft}%` }} />
                      </div>
                    )}
                    <div className="mt-3 flex gap-2">
                      {soldOut ? (
                        <button disabled className="h-9 flex-1 cursor-not-allowed rounded-full bg-surface2/60 text-xs font-bold text-muted">
                          {tx('Распродано', 'Sold out')}
                        </button>
                      ) : (
                        <>
                          <button
                            onClick={() => openPurchase(item, Boolean(giftFriend))}
                            title={giftFriend ? tx('В подарок', 'As a gift') : tx('Себе', 'Buy for me')}
                            className={cx(
                              'flex h-9 min-w-0 flex-1 items-center justify-center gap-1.5 rounded-full text-xs font-bold tabular-nums transition',
                              canAfford || !status?.signedIn ? 'accent-btn hover:brightness-110' : 'bg-surface2/70 text-muted hover:bg-surface2'
                            )}
                          >
                            <Coins size={13} /> {item.price.toLocaleString('ru-RU')}
                          </button>
                          <button
                            onClick={() => openPurchase(item, true)}
                            title={tx('Подарить другу', 'Gift friend')}
                            aria-label={tx('Подарить другу', 'Gift friend')}
                            className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-surface2/70 text-fg transition hover:bg-surface2"
                          >
                            <Gift size={15} />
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
            <h2 className="mb-3 text-[17px] font-bold text-fg">{tx('Особые награды и улучшения', 'Special Rewards')}</h2>
            <div className={TILE_GRID}>
              {specialItems.map((item) => {
                const r = RARITY_STYLE[item.rarity] ?? RARITY_STYLE.common
                const maxedSlots = item.kind === 'extra_username' && slots >= 4
                const alreadyOwned = item.kind === 'badge_rich' && hasRich
                const disabled = maxedSlots || alreadyOwned
                return (
                  <div key={item.id} className={TILE}>
                    <div className="relative grid aspect-[4/3] place-items-center rounded-[14px]" style={{ backgroundImage: rarityGlow(item.rarity) }}>
                      <span className={cx('absolute left-2 top-2 rounded-full px-2 py-0.5 text-[10px] font-bold', r.badge)}>{fromRu(r.label)}</span>
                      <SpecialItemVisual item={item} />
                    </div>
                    <div className="mt-3 px-1">
                      <h3 className="truncate text-[15px] font-bold text-fg">{fromRu(item.title)}</h3>
                      <p className="mt-0.5 line-clamp-2 min-h-[32px] text-xs leading-4 text-muted">{fromRu(item.description)}</p>
                      {item.kind === 'extra_username' && status?.signedIn && (
                        <div className="mt-1.5 text-[11px] font-bold text-accent">
                          {tx('Открыто слотов: {0}/4 (всего {1}/5)', 'Slots: {0}/4', slots, slots + 1)}
                        </div>
                      )}
                    </div>
                    <button
                      disabled={disabled}
                      onClick={() => openPurchase(item, false)}
                      title={tx('Купить', 'Buy')}
                      className={cx(
                        'mt-auto flex h-9 w-full items-center justify-center gap-1.5 rounded-full text-xs font-bold tabular-nums transition disabled:cursor-not-allowed disabled:opacity-60',
                        disabled ? 'bg-emerald-500/20 text-emerald-300' : 'accent-btn hover:brightness-110'
                      )}
                    >
                      {maxedSlots ? (
                        tx('Максимум открыт (5/5)', 'Max unlocked (5/5)')
                      ) : alreadyOwned ? (
                        tx('Уже получено ✓', 'Owned ✓')
                      ) : (
                        <>
                          <Coins size={13} /> {item.price.toLocaleString('ru-RU')}
                        </>
                      )}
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
                      'card flex flex-col items-center p-4 text-center transition hover:bg-fg/[0.09]',
                      rankIdx === 0 ? '!border-accent/50 !bg-accent/[0.12]' : 'mt-3'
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
                    <div className="mt-2 flex items-center gap-1 rounded-full bg-fg/10 px-3 py-0.5 text-xs font-black tabular-nums text-fg">
                      <Coins size={12} /> {entry.pointsBalance.toLocaleString('ru-RU')}
                    </div>
                  </button>
                )
              })}
            </div>
          )}

          <div className="card overflow-hidden">
            {leaderboard.length === 0 ? (
              <div className="py-16 text-center text-sm text-muted">
                {tx('Пока никого нет в рейтинге — включи трек и стань первым!', 'Leaderboard is empty')}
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
                            {tx('ТЫ', 'YOU')}
                          </span>
                        )}
                      </div>
                      <div className="truncate text-xs text-muted">
                        @{entry.username}
                        {entry.giftsCount > 0 ? ` • 🎁 ${entry.giftsCount}` : ''}
                      </div>
                    </div>
                    <div className="text-right">
                      <div className="flex items-center justify-end gap-1 text-sm font-black tabular-nums text-fg">
                        <Coins size={13} /> {entry.pointsBalance.toLocaleString('ru-RU')}
                      </div>
                      <div className="text-[10px] text-muted">
                        {tx('всего: {1}', 'total: {0}', entry.pointsEarnedTotal.toLocaleString('en-US'), entry.pointsEarnedTotal.toLocaleString('ru-RU'))}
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
            <div className="card p-10 text-center text-sm text-muted">
              {tx('Войди в аккаунт SoundHub Social, чтобы видеть свои заказы.', 'Sign in to view your orders.')}
            </div>
          ) : orders.length === 0 ? (
            <div className="card p-10 text-center text-sm text-muted">
              {tx('У тебя пока нет покупок в маркете.', 'No purchases yet.')}
            </div>
          ) : (
            orders.map((ord) => (
              <div key={ord.id} className="card p-4">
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
                    <span className="text-xs font-bold tabular-nums text-fg">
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
                        <><CheckCircle2 size={11} /> {tx('Выдано', 'Fulfilled')}</>
                      ) : ord.status === 'refunded' ? (
                        <><Undo2 size={11} /> {tx('Возврат', 'Refunded')}</>
                      ) : (
                        <><Clock size={11} /> {tx('Ожидает', 'Pending')}</>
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
                    {tx('Ответ: ', 'Note: ')}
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
                  {modalItem.asGift ? (tx('Подарить другу', 'Gift a friend')) : fromRu(modalItem.item.title)}
                </h3>
                <div className="mt-0.5 flex items-center gap-1.5 text-xs text-fg">
                  <Coins size={13} />
                  {modalItem.item.price.toLocaleString('ru-RU')} {tx('поинтов', 'pts')}
                  <span className="text-muted">({tx('у тебя {1}', 'balance {0}', balance, balance.toLocaleString('ru-RU'))})</span>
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
                  {tx('Выбери друга', 'Select friend')}
                </label>
                {friends.length === 0 ? (
                  <div className="rounded-xl bg-black/25 p-3 text-xs text-muted">
                    {tx('У тебя пока нет друзей — добавь во вкладке «Друзья и чат».', 'No friends yet.')}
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
                    ? tx('Твой Telegram (@username)', 'Your Telegram (@username)')
                    : modalItem.item.kind === 'custom_badge'
                      ? tx('Опиши, какой бейдж ты хочешь', 'Describe your desired badge')
                      : tx('Подпись к подарку (необязательно)', 'Gift note (optional)')}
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
                        ? tx('Цвет, иконка, название при наведении…', 'Color, icon, tooltip text…')
                        : tx('Напиши пару тёплых слов…', 'Write a short note…')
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
              {tx('Подтвердить ({1} pts)', 'Confirm ({0} pts)', modalItem.item.price, modalItem.item.price.toLocaleString('ru-RU'))}
            </button>
          </div>
        </div>
      )}
    </div>
  )
}
