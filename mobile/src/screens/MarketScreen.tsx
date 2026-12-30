import { fromRu, tx } from '../lib/i18n'
import { DISPLAY } from '../lib/fonts'
import { LinearGradient } from 'expo-linear-gradient'
import {
  AtSign,
  CheckCircle2,
  Clock,
  Coins,
  Crown,
  Gem,
  Gift,
  ShoppingBag,
  Sparkles,
  Trophy,
  Undo2,
  X
} from 'lucide-react-native'
import React, { useEffect, useMemo, useState } from 'react'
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
import { ContestPanel } from '../components/ContestPanel'
import { DialogHost } from '../components/DialogHost'
import { appAlert } from '../store/dialog'
import { BadgeList, EquippedGiftBadge, FramedAvatar } from '../components/UserBadges'
import { resolveGiftImageSource } from '../lib/giftAssets'
import { mobileSocial } from '../lib/social'
import { useSocial } from '../store/social'
import { useColors, useTheme } from '../store/theme'
import type { LeaderboardEntry, MarketItem, MarketOrder, MarketRarity } from '../types'

type MarketTab = 'shop' | 'contest' | 'leaderboard' | 'orders'

const RARITY_COLOR: Record<MarketRarity, { label: string; border: string; bg: string; text: string }> = {
  common: { label: 'Обычный', border: 'rgba(255,255,255,0.14)', bg: 'rgba(255,255,255,0.09)', text: '#cbd5e1' },
  rare: { label: 'Редкий', border: 'rgba(56,189,248,0.45)', bg: 'rgba(14,165,233,0.2)', text: '#7dd3fc' },
  epic: { label: 'Эпик', border: 'rgba(168,85,247,0.55)', bg: 'rgba(168,85,247,0.2)', text: '#d8b4fe' },
  legendary: { label: 'Легенд.', border: 'rgba(251,191,36,0.65)', bg: 'rgba(245,158,11,0.24)', text: '#fde68a' }
}

// ponytail: same hard-coded end as the desktop banner; read it from get_referral_state if contests become regular
const CONTEST_END = Date.parse('2027-01-11T00:00:00+01:00')

function fmtDate(iso: string): string {
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return ''
  return `${String(d.getDate()).padStart(2, '0')}.${String(d.getMonth() + 1).padStart(2, '0')} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`
}

function ItemVisual({ item, size = 72 }: { item: MarketItem; size?: number }): JSX.Element {
  const src = resolveGiftImageSource(item.imageKey, item.imageData)
  if (src) {
    return <Image source={src} style={{ width: size, height: size }} resizeMode="contain" />
  }
  const box = {
    width: size * 0.88,
    height: size * 0.88,
    borderRadius: 10,
    alignItems: 'center' as const,
    justifyContent: 'center' as const
  }
  if (item.kind === 'extra_username') {
    return <View style={[box, { backgroundColor: 'rgba(6,182,212,0.22)' }]}><AtSign size={32} color="#22d3ee" /></View>
  }
  if (item.kind === 'badge_rich') {
    return <View style={[box, { backgroundColor: 'rgba(16,185,129,0.24)' }]}><Gem size={32} color="#fef08a" /></View>
  }
  if (item.kind === 'tg_bear') {
    return <View style={[box, { backgroundColor: 'rgba(245,158,11,0.24)' }]}><Text style={{ fontSize: 32 }}>🧸</Text></View>
  }
  if (item.kind === 'custom_badge') {
    return <View style={[box, { backgroundColor: 'rgba(217,70,239,0.24)' }]}><Sparkles size={32} color="#f0abfc" /></View>
  }
  if (item.kind === 'tg_nft') {
    return <View style={[box, { backgroundColor: 'rgba(251,191,36,0.24)' }]}><Crown size={32} color="#fde68a" /></View>
  }
  return <View style={[box, { backgroundColor: 'rgba(255,255,255,0.08)' }]}><Gift size={32} color="#fbbf24" /></View>
}

export function MarketScreen(): JSX.Element {
  const c = useColors()
  const ru = useTheme((s) => s.lang) === 'ru'
  const status = useSocial((s) => s.status)
  const friends = useSocial((s) => s.friends)
  const pendingNavTab = useSocial((s) => s.pendingNavTab)
  const me = status?.profile
  const balance = me?.pointsBalance ?? 0
  const earnedTotal = me?.pointsEarnedTotal ?? 0
  const slots = me?.extraUsernameSlots ?? 0
  const hasRich = Boolean(me?.badges?.includes('rich'))

  const [tab, setTab] = useState<MarketTab>('shop')
  const [items, setItems] = useState<MarketItem[]>([])
  const [leaderboard, setLeaderboard] = useState<LeaderboardEntry[]>([])
  const [orders, setOrders] = useState<MarketOrder[]>([])
  const [loading, setLoading] = useState(true)

  const [modalItem, setModalItem] = useState<{ item: MarketItem; asGift: boolean } | null>(null)
  const [recipientId, setRecipientId] = useState('')
  const [noteInput, setNoteInput] = useState('')
  const [buying, setBuying] = useState(false)

  useEffect(() => {
    if (pendingNavTab?.tab === 'market' && pendingNavTab.marketTab) {
      setTab(pendingNavTab.marketTab)
    }
  }, [pendingNavTab])

  const loadAll = async (): Promise<void> => {
    setLoading(true)
    try {
      const [cat, lb] = await Promise.all([
        mobileSocial.getMarketCatalog(),
        mobileSocial.getPointsLeaderboard(50)
      ])
      setItems(cat)
      setLeaderboard(lb)
      if (status?.signedIn) {
        const myOrders = await mobileSocial.getMyMarketOrders().catch(() => [])
        setOrders(myOrders)
      }
    } catch (e) {
      appAlert('Ошибка', (e as Error).message)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    void loadAll()
  }, [status?.signedIn])

  const giftItems = useMemo(() => items.filter((i) => i.kind === 'gift' && i.isActive), [items])
  const specialItems = useMemo(() => items.filter((i) => i.kind !== 'gift' && i.isActive), [items])
  const liveLeaderboard = useMemo(() => {
    if (!me?.id) return leaderboard
    return leaderboard
      .map((entry) =>
        entry.userId === me.id
          ? {
              ...entry,
              pointsBalance: Math.max(entry.pointsBalance, balance),
              pointsEarnedTotal: Math.max(entry.pointsEarnedTotal, earnedTotal)
            }
          : entry
      )
      .sort((a, b) => b.pointsEarnedTotal - a.pointsEarnedTotal || b.pointsBalance - a.pointsBalance)
  }, [leaderboard, me?.id, balance, earnedTotal])

  const openPurchase = (item: MarketItem, asGift = false): void => {
    if (!status?.signedIn) {
      appAlert(
        'SoundHub Social',
        tx('Сначала войди в аккаунт во вкладке «Друзья», чтобы копить и тратить поинты.', 'Sign in first in Friends tab.'),
        [
          { text: tx('Отмена', 'Cancel'), style: 'cancel' },
          { text: tx('Войти', 'Sign in'), onPress: () => useSocial.getState().requestNavSocial(undefined, 'friends') }
        ]
      )
      return
    }
    setRecipientId(asGift && friends[0] ? friends[0].profile.id : '')
    setNoteInput('')
    setModalItem({ item, asGift })
  }

  const confirmPurchase = async (): Promise<void> => {
    if (!modalItem) return
    const { item, asGift } = modalItem
    if (item.kind === 'gift' && asGift && !recipientId) {
      appAlert('Выбери друга', 'Укажи получателя подарка')
      return
    }
    if ((item.kind === 'tg_bear' || item.kind === 'tg_nft' || item.kind === 'custom_badge') && noteInput.trim().length < 2) {
      appAlert(
        'Заполни поле',
        item.kind === 'custom_badge' ? 'Опиши, какой бейдж ты хочешь' : 'Укажи свой @username в Telegram'
      )
      return
    }
    setBuying(true)
    try {
      const res = await mobileSocial.purchaseMarketItem({
        itemId: item.id,
        recipientId: item.kind === 'gift' && asGift ? recipientId : undefined,
        note: noteInput.trim()
      })
      if (status && status.profile) {
        useSocial.getState().setStatus({
          ...status,
          profile: {
            ...status.profile,
            pointsBalance: res.balance,
            extraUsernameSlots: res.extraUsernameSlots,
            badges: res.badges
          }
        })
      }
      appAlert(
        'Готово!',
        res.status === 'pending'
          ? tx('Заказ «{0}» создан! Скоро выдадим.', 'Order "{0}" submitted!', fromRu(item.title))
          : item.kind === 'gift' && asGift
            ? tx('Подарок «{0}» отправлен другу!', 'Gift "{0}" sent!', fromRu(item.title))
            : item.kind === 'extra_username'
              ? 'Открыт +1 слот юзернейма! Настрой его в профиле.'
              : tx('Куплено: «{0}»!', 'Purchased "{0}"!', fromRu(item.title))
      )
      setModalItem(null)
      void loadAll()
    } catch (e) {
      appAlert('Ошибка', (e as Error).message)
    } finally {
      setBuying(false)
    }
  }

  return (
    <View style={[styles.root, { backgroundColor: c.bg }]}>
      <ScrollView contentContainerStyle={{ padding: 14, paddingBottom: 28, gap: 14 }}>
        <View style={styles.head}>
          <View style={{ flex: 1 }}>
            <Text style={[styles.title, { color: c.fg }]}>{tx('Маркет', 'Market')}</Text>
            <Text style={{ color: c.muted, fontSize: 12, marginTop: 3 }}>{tx('+1 поинт за 20 секунд музыки', '+1 point per 20 s of music')}</Text>
          </View>
          {status?.signedIn ? (
            <View style={{ alignItems: 'flex-end' }}>
              <View style={[styles.balChip, { backgroundColor: c.surface2 }]}>
                <Coins size={15} color={c.accent} />
                <Text style={{ color: c.fg, fontSize: 15, fontWeight: '800' }}>{balance.toLocaleString('ru-RU')}</Text>
              </View>
              <Text style={{ color: c.muted, fontSize: 10, marginTop: 3 }}>{tx('всего {0}', 'total {0}', earnedTotal)}</Text>
            </View>
          ) : (
            <TouchableOpacity
              onPress={() => useSocial.getState().requestNavSocial(undefined, 'friends')}
              style={[styles.signBtn, { backgroundColor: c.accent }]}
            >
              <Text style={{ color: c.onAccent, fontSize: 12, fontWeight: '800' }}>{tx('Войти', 'Sign in')}</Text>
            </TouchableOpacity>
          )}
        </View>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ flexGrow: 0 }} contentContainerStyle={{ gap: 8 }}>
          {([
            ['shop', tx('Подарки', 'Gifts'), ShoppingBag],
            ['contest', tx('Конкурсы', 'Contests'), Gift],
            ['leaderboard', tx('Лидеры', 'Top'), Trophy],
            ['orders', tx('Заказы', 'Orders'), Clock]
          ] as const).map(([id, label, Icon]) => {
            const active = tab === id
            return (
              <TouchableOpacity key={id} onPress={() => setTab(id)} style={[styles.tabPill, { backgroundColor: active ? c.accent : c.surface2 }]}>
                <Icon size={13} color={active ? c.onAccent : c.fg} />
                <Text style={{ color: active ? c.onAccent : c.fg, fontSize: 12, fontWeight: '700' }}>{label}</Text>
              </TouchableOpacity>
            )
          })}
        </ScrollView>
        {tab === 'shop' && Date.now() < CONTEST_END && (
          <TouchableOpacity activeOpacity={0.85} onPress={() => setTab('contest')}>
            <LinearGradient colors={['#2a1650', '#4a1d6e']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.banner}>
              <Text style={{ color: '#d8b4fe', fontSize: 10, fontWeight: '800', letterSpacing: 1 }}>{tx('КОНКУРС · 1–10 ЯНВАРЯ', 'CONTEST · JANUARY 1–10')}</Text>
              <Text style={{ color: '#fff', fontFamily: DISPLAY, fontSize: 16, letterSpacing: -0.3, marginTop: 6 }}>
                {tx('Пригласи друга — выиграй NFT', 'Invite a friend, win an NFT')}
              </Text>
              <View style={[styles.bannerBtn, { backgroundColor: c.accent }]}>
                <Text style={{ color: c.onAccent, fontSize: 12, fontWeight: '800' }}>{tx('Участвовать', 'Take part')}</Text>
              </View>
            </LinearGradient>
          </TouchableOpacity>
        )}

        {loading ? (
          <ActivityIndicator color={c.accent} style={{ marginTop: 32 }} />
        ) : tab === 'contest' ? (
          <ContestPanel />
        ) : tab === 'shop' ? (
          <>
            <Text style={[styles.secTitle, { color: c.fg }]}>
              {tx('Подарки в профиль', 'Profile Gifts')}
            </Text>
            <View style={styles.grid}>
              {giftItems.map((item) => {
                const r = RARITY_COLOR[item.rarity] ?? RARITY_COLOR.common
                const isLimited = item.maxSupply != null && item.maxSupply > 0
                const minted = item.mintedCount ?? 0
                const remaining = isLimited ? Math.max(0, item.maxSupply! - minted) : null
                const soldOut = isLimited && remaining === 0
                const pct = isLimited ? Math.min(100, Math.round((remaining! / item.maxSupply!) * 100)) : 100
                return (
                  <View
                    key={item.id}
                    style={[
                      styles.card,
                      { backgroundColor: c.surface, borderColor: soldOut ? 'rgba(239,68,68,0.4)' : r.border, opacity: soldOut ? 0.65 : 1 }
                    ]}
                  >
                    <View style={styles.cardTop}>
                      <View style={[styles.rBadge, { backgroundColor: r.bg }]}>
                        <Text style={{ color: r.text, fontSize: 9, fontWeight: '800' }}>{fromRu(r.label)}</Text>
                      </View>
                    </View>
                    <View style={{ alignItems: 'center', marginVertical: 10 }}>
                      <ItemVisual item={item} size={68} />
                    </View>
                    <Text numberOfLines={1} style={{ color: c.fg, fontSize: 13, fontWeight: '900', textAlign: 'center' }}>
                      {fromRu(item.title)}
                    </Text>
                    {isLimited && (
                      <View style={{ marginTop: 6, gap: 3 }}>
                        <Text style={{ color: soldOut ? '#f87171' : '#cbd5e1', fontSize: 10, fontWeight: '800', textAlign: 'center' }}>
                          {soldOut
                            ? tx('Распродано • 0 / {0}', 'Sold out • 0 / {0}', item.maxSupply)
                            : tx('Осталось {0} / {1}', 'Left {0} / {1}', remaining, item.maxSupply)}
                        </Text>
                        <View style={{ height: 4, borderRadius: 2, backgroundColor: 'rgba(255,255,255,0.1)', overflow: 'hidden' }}>
                          <View style={{ height: '100%', width: `${pct}%`, backgroundColor: soldOut ? '#ef4444' : '#a855f7' }} />
                        </View>
                      </View>
                    )}
                    <View style={styles.btnPair}>
                      <TouchableOpacity
                        accessibilityLabel={tx('Купить себе за {0}', 'Buy for {0}', item.price)}
                        disabled={soldOut}
                        onPress={() => openPurchase(item, false)}
                        style={[styles.smallBtn, { backgroundColor: soldOut ? c.surface2 : c.accent }]}
                      >
                        {soldOut ? (
                          <Text style={{ color: c.muted, fontSize: 12, fontWeight: '800' }}>{tx('Нет', 'Out')}</Text>
                        ) : (
                          <>
                            <Coins size={13} color={c.onAccent} />
                            <Text style={{ color: c.onAccent, fontSize: 13, fontWeight: '800' }}>{item.price}</Text>
                          </>
                        )}
                      </TouchableOpacity>
                      <TouchableOpacity
                        accessibilityLabel={tx('Подарить другу', 'Gift to a friend')}
                        disabled={soldOut}
                        onPress={() => openPurchase(item, true)}
                        style={[styles.giftBtn, { backgroundColor: c.surface2 }]}
                      >
                        <Gift size={15} color={soldOut ? c.muted : c.fg} />
                      </TouchableOpacity>
                    </View>
                  </View>
                )
              })}
            </View>

            <Text style={[styles.secTitle, { color: c.fg, marginTop: 8 }]}>
              👑 {tx('Особые награды', 'Special Rewards')}
            </Text>
            <View style={{ gap: 10 }}>
              {specialItems.map((item) => {
                const r = RARITY_COLOR[item.rarity] ?? RARITY_COLOR.common
                const maxed = item.kind === 'extra_username' && slots >= 4
                const owned = item.kind === 'badge_rich' && hasRich
                const disabled = maxed || owned
                return (
                  <View
                    key={item.id}
                    style={[styles.specialCard, { backgroundColor: c.surface, borderColor: r.border }]}
                  >
                    <ItemVisual item={item} size={56} />
                    <View style={{ flex: 1 }}>
                      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                        <Text style={{ color: c.fg, fontSize: 14, fontWeight: '900' }}>{fromRu(item.title)}</Text>
                        <View style={[styles.rBadge, { backgroundColor: r.bg }]}>
                          <Text style={{ color: r.text, fontSize: 9, fontWeight: '800' }}>{fromRu(r.label)}</Text>
                        </View>
                      </View>
                      <Text style={{ color: c.muted, fontSize: 11, marginTop: 2 }}>{fromRu(item.description)}</Text>
                      {item.kind === 'extra_username' && status?.signedIn && (
                        <Text style={{ color: '#22d3ee', fontSize: 10, fontWeight: '800', marginTop: 3 }}>
                          {tx('Открыто слотов: {0}/4 (всего {1}/5)', 'Slots: {0}/4', slots, slots + 1)}
                        </Text>
                      )}
                      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 8 }}>
                        <View style={styles.pricePill}>
                          <Coins size={11} color="#fbbf24" />
                          <Text style={{ color: '#fbbf24', fontSize: 12, fontWeight: '900' }}>
                            {item.price.toLocaleString('ru-RU')}
                          </Text>
                        </View>
                        <TouchableOpacity
                          disabled={disabled}
                          onPress={() => openPurchase(item, false)}
                          style={[
                            styles.buySpecialBtn,
                            { backgroundColor: disabled ? 'rgba(16,185,129,0.2)' : c.accent }
                          ]}
                        >
                          <Text style={{ color: disabled ? '#6ee7b7' : c.onAccent, fontSize: 11, fontWeight: '900' }}>
                            {maxed ? 'Максимум' : owned ? 'Получено ✓' : tx('Купить', 'Buy')}
                          </Text>
                        </TouchableOpacity>
                      </View>
                    </View>
                  </View>
                )
              })}
            </View>
          </>
        ) : tab === 'leaderboard' ? (
          <View style={{ gap: 8 }}>
            {liveLeaderboard.length === 0 ? (
              <Text style={{ color: c.muted, textAlign: 'center', marginTop: 24, fontSize: 13 }}>
                {tx('Пока пусто — слушай музыку и стань №1!', 'No entries yet')}
              </Text>
            ) : (
              liveLeaderboard.map((entry, idx) => {
                const medal = idx === 0 ? '🥇' : idx === 1 ? '🥈' : idx === 2 ? '🥉' : String(idx + 1)
                const isMe = me?.id === entry.userId
                return (
                  <TouchableOpacity
                    key={entry.userId}
                    onPress={() => useSocial.getState().requestNavSocial(entry.userId, 'profile')}
                    style={[
                      styles.lbRow,
                      {
                        backgroundColor: isMe ? `${c.accent}18` : c.surface,
                        borderColor: idx === 0 ? 'rgba(251,191,36,0.5)' : c.border
                      }
                    ]}
                  >
                    <Text style={{ width: 28, textAlign: 'center', color: c.muted, fontSize: idx < 3 ? 18 : 13, fontWeight: '900' }}>
                      {medal}
                    </Text>
                    <FramedAvatar
                      src={entry.avatarData}
                      name={entry.displayName}
                      size={40}
                      badges={entry.badges}
                      ringColor={entry.profileAccent}
                    />
                    <View style={{ flex: 1 }}>
                      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
                        <Text numberOfLines={1} style={{ color: c.fg, fontSize: 14, fontWeight: '800' }}>
                          {entry.displayName}
                        </Text>
                        <BadgeList badges={entry.badges} size="xs" ru={ru} />
                        <EquippedGiftBadge
                          imageKey={entry.equippedGiftKey}
                          imageData={entry.equippedGiftData}
                          title={entry.equippedGiftTitle}
                          serial={entry.equippedGiftSerial}
                          size="xs"
                        />
                      </View>
                      <Text style={{ color: c.muted, fontSize: 11 }}>
                        @{entry.username}{entry.giftsCount > 0 ? ` • ${tx('подарков', 'gifts')}: ${entry.giftsCount}` : ''}
                      </Text>
                    </View>
                    <View style={{ alignItems: 'flex-end' }}>
                      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
                        <Coins size={12} color="#fbbf24" />
                        <Text style={{ color: '#fbbf24', fontSize: 14, fontWeight: '900' }}>
                          {entry.pointsBalance.toLocaleString('ru-RU')}
                        </Text>
                      </View>
                      <Text style={{ color: c.muted, fontSize: 9 }}>
                        {tx('всего {0}', 'tot {0}', entry.pointsEarnedTotal)}
                      </Text>
                    </View>
                  </TouchableOpacity>
                )
              })
            )}
          </View>
        ) : (
          <View style={{ gap: 8 }}>
            {!status?.signedIn ? (
              <Text style={{ color: c.muted, textAlign: 'center', marginTop: 24, fontSize: 13 }}>
                {tx('Войди в аккаунт, чтобы видеть заказы.', 'Sign in to view orders.')}
              </Text>
            ) : orders.length === 0 ? (
              <Text style={{ color: c.muted, textAlign: 'center', marginTop: 24, fontSize: 13 }}>
                {tx('Покупок пока нет.', 'No orders yet.')}
              </Text>
            ) : (
              orders.map((ord) => (
                <View key={ord.id} style={[styles.orderCard, { backgroundColor: c.surface, borderColor: c.border }]}>
                  <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                    <Text style={{ color: c.fg, fontSize: 13, fontWeight: '800', flex: 1 }}>
                      {ord.itemTitle}{ord.recipientUsername ? ` → @${ord.recipientUsername}` : ''}
                    </Text>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
                      {ord.status === 'fulfilled' ? (
                        <CheckCircle2 size={13} color="#34d399" />
                      ) : ord.status === 'refunded' ? (
                        <Undo2 size={13} color="#f87171" />
                      ) : (
                        <Clock size={13} color="#fbbf24" />
                      )}
                      <Text
                        style={{
                          fontSize: 11,
                          fontWeight: '800',
                          color: ord.status === 'fulfilled' ? '#34d399' : ord.status === 'refunded' ? '#f87171' : '#fbbf24'
                        }}
                      >
                        {ord.status === 'fulfilled' ? 'Выдано' : ord.status === 'refunded' ? 'Возврат' : 'Ожидает'}
                      </Text>
                    </View>
                  </View>
                  <Text style={{ color: c.muted, fontSize: 10, marginTop: 2 }}>
                    -{ord.pricePaid} pts • {fmtDate(ord.createdAt)}
                  </Text>
                  {ord.details ? (
                    <Text style={{ color: c.fg, fontSize: 12, marginTop: 6, opacity: 0.9 }}>{ord.details}</Text>
                  ) : null}
                  {ord.adminNote ? (
                    <Text style={{ color: c.accent, fontSize: 12, marginTop: 4 }}>
                      {tx('Ответ: ', 'Note: ')}{ord.adminNote}
                    </Text>
                  ) : null}
                </View>
              ))
            )}
          </View>
        )}
      </ScrollView>

      {/* Purchase Modal */}
      <Modal visible={Boolean(modalItem)} transparent animationType="fade" onRequestClose={() => !buying && setModalItem(null)}>
        <View style={styles.modalBackdrop}>
          <View style={[styles.modalCard, { backgroundColor: c.surface, borderColor: c.border }]}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
              <Text style={{ color: c.fg, fontSize: 17, fontWeight: '900' }}>
                {modalItem?.asGift ? (tx('Подарить другу', 'Gift friend')) : fromRu(modalItem?.item.title ?? '')}
              </Text>
              <TouchableOpacity onPress={() => setModalItem(null)}>
                <X size={20} color={c.muted} />
              </TouchableOpacity>
            </View>
            {modalItem && (
              <>
                <View style={{ alignItems: 'center', marginVertical: 14 }}>
                  <ItemVisual item={modalItem.item} size={76} />
                  <Text style={{ color: '#fbbf24', fontSize: 14, fontWeight: '900', marginTop: 6 }}>
                    {modalItem.item.price} pts (у тебя {balance})
                  </Text>
                </View>

                {modalItem.item.kind === 'gift' && modalItem.asGift && (
                  <View style={{ marginBottom: 10 }}>
                    <Text style={{ color: c.muted, fontSize: 12, fontWeight: '700', marginBottom: 6 }}>
                      {tx('Выбери друга:', 'Pick friend:')}
                    </Text>
                    {friends.length === 0 ? (
                      <Text style={{ color: c.muted, fontSize: 12 }}>
                        {tx('Пока нет друзей — добавь во вкладке «Друзья».', 'No friends yet.')}
                      </Text>
                    ) : (
                      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
                        {friends.map((f) => {
                          const selected = recipientId === f.profile.id
                          return (
                            <TouchableOpacity
                              key={f.profile.id}
                              onPress={() => setRecipientId(f.profile.id)}
                              style={[
                                styles.friendChip,
                                { backgroundColor: selected ? c.accent : c.surface2 }
                              ]}
                            >
                              <Text style={{ color: selected ? c.onAccent : c.fg, fontSize: 12, fontWeight: '800' }}>
                                @{f.profile.username}
                              </Text>
                            </TouchableOpacity>
                          )
                        })}
                      </ScrollView>
                    )}
                  </View>
                )}

                {(modalItem.item.kind === 'gift' ||
                  modalItem.item.kind === 'tg_bear' ||
                  modalItem.item.kind === 'tg_nft' ||
                  modalItem.item.kind === 'custom_badge') && (
                  <TextInput
                    value={noteInput}
                    onChangeText={setNoteInput}
                    multiline
                    placeholder={
                      modalItem.item.kind === 'tg_bear' || modalItem.item.kind === 'tg_nft'
                        ? 'Твой Telegram @username'
                        : modalItem.item.kind === 'custom_badge'
                          ? 'Опиши, какой бейдж ты хочешь…'
                          : 'Подпись к подарку (необязательно)'
                    }
                    placeholderTextColor={c.muted}
                    style={[styles.input, { color: c.fg, backgroundColor: c.surface2, borderColor: c.border }]}
                  />
                )}

                <TouchableOpacity
                  disabled={buying || (modalItem.item.kind === 'gift' && modalItem.asGift && !recipientId)}
                  onPress={() => void confirmPurchase()}
                  style={[styles.confirmBtn, { backgroundColor: c.accent, opacity: buying ? 0.6 : 1 }]}
                >
                  {buying ? (
                    <ActivityIndicator color={c.onAccent} />
                  ) : (
                    <Text style={{ color: c.onAccent, fontSize: 14, fontWeight: '900' }}>
                      {tx('Подтвердить ({0} pts)', 'Confirm ({0} pts)', modalItem.item.price)}
                    </Text>
                  )}
                </TouchableOpacity>
              </>
            )}
          </View>
        </View>
        <DialogHost />
      </Modal>
    </View>
  )
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  head: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  title: { fontFamily: DISPLAY, fontSize: 20, letterSpacing: -0.4 },
  balChip: { flexDirection: 'row', alignItems: 'center', gap: 6, height: 36, paddingHorizontal: 13, borderRadius: 18 },
  banner: { borderRadius: 22, padding: 16 },
  bannerBtn: { alignSelf: 'flex-start', height: 34, paddingHorizontal: 16, borderRadius: 17, justifyContent: 'center', marginTop: 12 },
  giftBtn: { width: 34, height: 34, borderRadius: 17, alignItems: 'center', justifyContent: 'center' },
  signBtn: { paddingHorizontal: 16, paddingVertical: 9, borderRadius: 99 },
  tabPill: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 14, paddingVertical: 8, borderRadius: 99 },
  secTitle: { fontSize: 16, fontWeight: '900' },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  card: { width: '48.3%', borderRadius: 18, borderWidth: 1, padding: 11 },
  cardTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  rBadge: { paddingHorizontal: 7, paddingVertical: 2, borderRadius: 99 },
  pricePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    backgroundColor: 'rgba(251,191,36,0.16)',
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 99
  },
  btnPair: { flexDirection: 'row', gap: 6, marginTop: 10 },
  smallBtn: { flex: 1, height: 34, borderRadius: 17, flexDirection: 'row', gap: 5, alignItems: 'center', justifyContent: 'center' },
  specialCard: { flexDirection: 'row', gap: 12, borderRadius: 18, borderWidth: 1, padding: 12, alignItems: 'center' },
  buySpecialBtn: { paddingHorizontal: 16, paddingVertical: 7, borderRadius: 99 },
  lbRow: { flexDirection: 'row', alignItems: 'center', gap: 10, borderRadius: 14, borderWidth: 1, padding: 10 },
  orderCard: { borderRadius: 14, borderWidth: 1, padding: 12 },
  modalBackdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.7)', justifyContent: 'center', padding: 18 },
  modalCard: { borderRadius: 24, borderWidth: 1, padding: 18 },
  friendChip: { paddingHorizontal: 12, paddingVertical: 7, borderRadius: 99 },
  input: { borderRadius: 8, borderWidth: 1, paddingHorizontal: 12, paddingVertical: 10, minHeight: 56, fontSize: 13, marginBottom: 12 },
  confirmBtn: { height: 44, borderRadius: 99, alignItems: 'center', justifyContent: 'center' }
})
