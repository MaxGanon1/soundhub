import {
  Crown,
  Gift,
  Headphones,
  Plus,
  RefreshCw,
  Send,
  Shield,
  Trash2,
  Users,
  X
} from 'lucide-react-native'
import React, { useEffect, useState } from 'react'
import {
  ActivityIndicator,
  Alert,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View
} from 'react-native'
import { BadgeList, formatBanUntil, FramedAvatar, isBanActive } from '../components/UserBadges'
import { mobileSocial } from '../lib/social'
import { useSocial } from '../store/social'
import { useColors, useTheme } from '../store/theme'
import type {
  AdminUserEntry,
  DonatorEntry,
  SupportMessage,
  SupportThreadSummary,
  UserBadge
} from '../types'

const ALL_BADGES: { id: UserBadge; label: string; bg: string }[] = [
  { id: 'owner', label: 'Owner', bg: '#b45309' },
  { id: 'mod', label: 'Mod', bg: '#0284c7' },
  { id: 'vip', label: 'VIP ⚡', bg: '#f59e0b' },
  { id: 'boss', label: 'BOSS 👑', bg: '#dc2626' }
]

const BAN_DURATIONS = [
  { label: '1ч', minutes: 60 },
  { label: '24ч', minutes: 60 * 24 },
  { label: '7д', minutes: 60 * 24 * 7 },
  { label: '30д', minutes: 60 * 24 * 30 },
  { label: 'Навсегда', minutes: -1 }
]

export function AdminScreen(): JSX.Element {
  const c = useColors()
  const ru = useTheme((s) => s.lang) === 'ru'
  const status = useSocial((s) => s.status)
  const pendingNavTab = useSocial((s) => s.pendingNavTab)

  const [tab, setTab] = useState<'users' | 'support' | 'donators'>('users')
  const [users, setUsers] = useState<AdminUserEntry[]>([])
  const [loading, setLoading] = useState(false)
  const [search, setSearch] = useState('')
  const [aliasInput, setAliasInput] = useState('')

  const [banTarget, setBanTarget] = useState<{ userId: string; scope: 'chat' | 'profile' } | null>(null)
  const [banMinutes, setBanMinutes] = useState(60 * 24)
  const [banReason, setBanReason] = useState('')

  const [threads, setThreads] = useState<SupportThreadSummary[]>([])
  const [selectedUid, setSelectedUid] = useState<string | null>(null)
  const [messages, setMessages] = useState<SupportMessage[]>([])
  const [reply, setReply] = useState('')

  const [donators, setDonators] = useState<DonatorEntry[]>([])
  const [donUid, setDonUid] = useState('')
  const [donTier, setDonTier] = useState<'vip' | 'boss' | 'supporter'>('vip')
  const [donAmount, setDonAmount] = useState('$5')
  const [donNote, setDonNote] = useState('')

  useEffect(() => {
    if (pendingNavTab?.tab === 'admin' && pendingNavTab.adminTab) {
      setTab(pendingNavTab.adminTab)
    }
  }, [pendingNavTab])

  const loadAll = async (): Promise<void> => {
    if (!status?.isAdmin) return
    setLoading(true)
    try {
      const [u, t, d] = await Promise.all([
        mobileSocial.adminListUsers(search),
        mobileSocial.adminListSupportThreads(),
        mobileSocial.getDonatorsWall()
      ])
      setUsers(u)
      setThreads(t)
      setDonators(d)
    } catch (e) {
      Alert.alert('Ошибка', (e as Error).message)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    if (status?.isAdmin) void loadAll()
  }, [status?.isAdmin])

  useEffect(() => {
    if (!selectedUid || !status?.isAdmin) return
    void mobileSocial.getSupportMessages(selectedUid).then(setMessages)
  }, [selectedUid, status?.isAdmin])

  useEffect(() => {
    if (!status?.isAdmin) return
    return mobileSocial.onEvent((ev) => {
      if (ev.type !== 'support-message') return
      void mobileSocial.adminListSupportThreads().then(setThreads)
      if (ev.message.userId === selectedUid) {
        setMessages((prev) => (prev.some((m) => m.id === ev.message.id) ? prev : [...prev, ev.message]))
      }
    })
  }, [status?.isAdmin, selectedUid])

  if (!status?.isAdmin || !status.profile) {
    return (
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24 }}>
        <Shield size={40} color="#f87171" />
        <Text style={{ color: c.fg, fontSize: 18, fontWeight: '900', marginTop: 10 }}>
          {ru ? 'Доступ ограничен' : 'Access Denied'}
        </Text>
      </View>
    )
  }

  const me = status.profile
  const myExtras = me.extraUsernames ?? []

  return (
    <View style={styles.root}>
      <Text style={[styles.heading, { color: c.fg }]}>{ru ? 'Админка' : 'Admin'}</Text>

      <View style={[styles.seg, { backgroundColor: c.surface2 }]}>
        {([
          ['users', ru ? 'Юзеры' : 'Users', Users],
          ['support', ru ? 'Саппорт' : 'Support', Headphones],
          ['donators', ru ? 'Донатеры' : 'Donators', Gift]
        ] as const).map(([id, label, Icon]) => (
          <TouchableOpacity
            key={id}
            onPress={() => setTab(id)}
            style={[styles.segBtn, tab === id && { backgroundColor: c.surface }]}
          >
            <Icon size={14} color={tab === id ? c.accent : c.muted} />
            <Text style={{ color: tab === id ? c.fg : c.muted, fontWeight: '700', fontSize: 12 }}>{label}</Text>
          </TouchableOpacity>
        ))}
      </View>

      {tab === 'users' && (
        <ScrollView contentContainerStyle={{ gap: 10, paddingBottom: 32 }}>
          {/* My 5 Usernames */}
          <View style={[styles.card, { backgroundColor: c.surface, borderColor: '#f59e0b55', gap: 8 }]}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
              <Crown size={15} color="#fbbf24" />
              <Text style={{ color: c.fg, fontWeight: '900', fontSize: 14 }}>
                {ru ? `Мои юзернеймы (${1 + myExtras.length}/5)` : `My usernames (${1 + myExtras.length}/5)`}
              </Text>
            </View>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
              <View style={[styles.chip, { backgroundColor: '#f59e0b33' }]}>
                <Text style={{ color: '#fde68a', fontWeight: '800', fontSize: 12 }}>@{me.username}</Text>
              </View>
              {myExtras.map((alias) => (
                <View key={alias} style={[styles.chip, { backgroundColor: c.surface2, flexDirection: 'row', gap: 4 }]}>
                  <Text style={{ color: c.fg, fontWeight: '700', fontSize: 12 }}>@{alias}</Text>
                  <TouchableOpacity
                    onPress={() =>
                      void mobileSocial
                        .adminSetExtraUsernames(me.id, myExtras.filter((x) => x !== alias))
                        .catch((e) => Alert.alert('Ошибка', (e as Error).message))
                    }
                  >
                    <X size={12} color="#f87171" />
                  </TouchableOpacity>
                </View>
              ))}
            </View>
            {myExtras.length < 4 && (
              <View style={{ flexDirection: 'row', gap: 8 }}>
                <TextInput
                  value={aliasInput}
                  onChangeText={setAliasInput}
                  autoCapitalize="none"
                  placeholder="@alias"
                  placeholderTextColor={c.muted}
                  style={[styles.input, { flex: 1, marginBottom: 0, backgroundColor: c.surface2, color: c.fg, borderColor: c.border }]}
                />
                <TouchableOpacity
                  onPress={async () => {
                    const clean = aliasInput.trim().toLowerCase().replace(/^@+/, '')
                    if (!clean) return
                    try {
                      await mobileSocial.adminSetExtraUsernames(me.id, [...myExtras, clean])
                      setAliasInput('')
                    } catch (e) {
                      Alert.alert('Ошибка', (e as Error).message)
                    }
                  }}
                  style={[styles.smallBtn, { backgroundColor: c.accent }]}
                >
                  <Plus size={18} color="#0b0b0b" />
                </TouchableOpacity>
              </View>
            )}
          </View>

          <View style={{ flexDirection: 'row', gap: 8 }}>
            <TextInput
              value={search}
              onChangeText={setSearch}
              placeholder={ru ? 'Поиск юзера…' : 'Search user…'}
              placeholderTextColor={c.muted}
              style={[styles.input, { flex: 1, marginBottom: 0, backgroundColor: c.surface2, color: c.fg, borderColor: c.border }]}
            />
            <TouchableOpacity onPress={() => void loadAll()} style={[styles.smallBtn, { backgroundColor: c.surface2 }]}>
              {loading ? <ActivityIndicator size="small" color={c.accent} /> : <RefreshCw size={16} color={c.fg} />}
            </TouchableOpacity>
          </View>

          {users.map((u) => {
            const chatBan = isBanActive(u.chatBanUntil)
            const profBan = isBanActive(u.profileBanUntil)
            const isSelf = u.id === me.id
            const editingScope = banTarget?.userId === u.id ? banTarget.scope : null
            return (
              <View key={u.id} style={[styles.card, { backgroundColor: c.surface, borderColor: c.border, gap: 8 }]}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                  <FramedAvatar src={u.avatarData} name={u.displayName} size={40} badges={u.badges} ringColor={u.profileAccent} />
                  <View style={{ flex: 1 }}>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
                      <Text style={{ color: c.fg, fontWeight: '800', fontSize: 14 }}>{u.displayName}</Text>
                      <BadgeList badges={u.badges} size="xs" ru={ru} />
                    </View>
                    <Text style={{ color: c.muted, fontSize: 11 }}>@{u.username}</Text>
                  </View>
                </View>

                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
                  {ALL_BADGES.map((b) => {
                    const active = u.badges.includes(b.id)
                    return (
                      <TouchableOpacity
                        key={b.id}
                        onPress={async () => {
                          const next = active ? u.badges.filter((x) => x !== b.id) : [...u.badges, b.id]
                          await mobileSocial.adminSetBadges(u.id, next).catch((e) => Alert.alert('Ошибка', (e as Error).message))
                          setUsers((prev) => prev.map((x) => (x.id === u.id ? { ...x, badges: next } : x)))
                        }}
                        style={[styles.chip, { backgroundColor: active ? b.bg : c.surface2 }]}
                      >
                        <Text style={{ color: active ? '#fff' : c.muted, fontSize: 11, fontWeight: '800' }}>
                          {active ? '✓ ' : '+ '}
                          {b.label}
                        </Text>
                      </TouchableOpacity>
                    )
                  })}
                </View>

                {(chatBan || profBan) && (
                  <Text style={{ color: '#fca5a5', fontSize: 11 }}>
                    {chatBan ? `Чат до ${formatBanUntil(u.chatBanUntil, ru)} ` : ''}
                    {profBan ? `Профиль до ${formatBanUntil(u.profileBanUntil, ru)}` : ''}
                  </Text>
                )}

                {!isSelf && (
                  <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
                    <TouchableOpacity
                      onPress={() =>
                        chatBan
                          ? void mobileSocial.adminSetBan({ userId: u.id, scope: 'chat', durationMinutes: 0 }).then(() => loadAll())
                          : setBanTarget({ userId: u.id, scope: 'chat' })
                      }
                      style={[styles.chip, { backgroundColor: chatBan ? '#10b98126' : '#ef444426' }]}
                    >
                      <Text style={{ color: chatBan ? '#6ee7b7' : '#fca5a5', fontSize: 11, fontWeight: '700' }}>
                        {chatBan ? 'Разбанить чат' : 'Бан чата'}
                      </Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                      onPress={() =>
                        profBan
                          ? void mobileSocial.adminSetBan({ userId: u.id, scope: 'profile', durationMinutes: 0 }).then(() => loadAll())
                          : setBanTarget({ userId: u.id, scope: 'profile' })
                      }
                      style={[styles.chip, { backgroundColor: profBan ? '#10b98126' : '#f9731626' }]}
                    >
                      <Text style={{ color: profBan ? '#6ee7b7' : '#fdba74', fontSize: 11, fontWeight: '700' }}>
                        {profBan ? 'Разбанить проф.' : 'Бан профиля'}
                      </Text>
                    </TouchableOpacity>
                  </View>
                )}

                {editingScope && (
                  <View style={{ padding: 10, borderRadius: 12, backgroundColor: 'rgba(0,0,0,0.3)', gap: 8 }}>
                    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
                      {BAN_DURATIONS.map((d) => (
                        <TouchableOpacity
                          key={d.minutes}
                          onPress={() => setBanMinutes(d.minutes)}
                          style={[styles.chip, { backgroundColor: banMinutes === d.minutes ? '#ef4444' : c.surface2 }]}
                        >
                          <Text style={{ color: '#fff', fontSize: 11, fontWeight: '700' }}>{d.label}</Text>
                        </TouchableOpacity>
                      ))}
                    </View>
                    <TextInput
                      value={banReason}
                      onChangeText={setBanReason}
                      placeholder={ru ? 'Причина' : 'Reason'}
                      placeholderTextColor={c.muted}
                      style={[styles.input, { marginBottom: 0, backgroundColor: c.surface2, color: c.fg, borderColor: c.border }]}
                    />
                    <View style={{ flexDirection: 'row', gap: 8 }}>
                      <TouchableOpacity
                        onPress={async () => {
                          await mobileSocial.adminSetBan({
                            userId: u.id,
                            scope: editingScope,
                            durationMinutes: banMinutes,
                            reason: banReason
                          })
                          setBanTarget(null)
                          setBanReason('')
                          await loadAll()
                        }}
                        style={[styles.chip, { backgroundColor: '#ef4444', paddingHorizontal: 16, paddingVertical: 8 }]}
                      >
                        <Text style={{ color: '#fff', fontWeight: '800', fontSize: 12 }}>Выдать бан</Text>
                      </TouchableOpacity>
                      <TouchableOpacity onPress={() => setBanTarget(null)} style={[styles.chip, { backgroundColor: c.surface2, paddingVertical: 8 }]}>
                        <Text style={{ color: c.muted, fontSize: 12 }}>Отмена</Text>
                      </TouchableOpacity>
                    </View>
                  </View>
                )}
              </View>
            )
          })}
        </ScrollView>
      )}

      {tab === 'support' && (
        <View style={{ flex: 1 }}>
          {!selectedUid ? (
            <ScrollView contentContainerStyle={{ gap: 8 }}>
              {threads.map((t) => (
                <TouchableOpacity
                  key={t.userId}
                  onPress={() => setSelectedUid(t.userId)}
                  style={[styles.card, { backgroundColor: c.surface, borderColor: c.border, flexDirection: 'row', alignItems: 'center', gap: 10 }]}
                >
                  <FramedAvatar src={t.avatarData} name={t.displayName} size={38} badges={t.badges} />
                  <View style={{ flex: 1 }}>
                    <Text style={{ color: c.fg, fontWeight: '800' }}>{t.displayName} (@{t.username})</Text>
                    <Text numberOfLines={1} style={{ color: c.muted, fontSize: 12 }}>{t.lastBody}</Text>
                  </View>
                </TouchableOpacity>
              ))}
            </ScrollView>
          ) : (
            <View style={{ flex: 1 }}>
              <TouchableOpacity onPress={() => setSelectedUid(null)} style={{ marginBottom: 8 }}>
                <Text style={{ color: c.accent, fontWeight: '800' }}>← Назад к обращениям</Text>
              </TouchableOpacity>
              <ScrollView style={{ flex: 1 }} contentContainerStyle={{ gap: 8, paddingBottom: 12 }}>
                {messages.map((m) => (
                  <View
                    key={m.id}
                    style={{
                      maxWidth: '78%',
                      alignSelf: m.isFromAdmin ? 'flex-end' : 'flex-start',
                      backgroundColor: m.isFromAdmin ? `${c.accent}33` : c.surface2,
                      paddingHorizontal: 12,
                      paddingVertical: 8,
                      borderRadius: 14
                    }}
                  >
                    <Text style={{ color: c.fg, fontSize: 14 }}>{m.body}</Text>
                  </View>
                ))}
              </ScrollView>
              <View style={{ flexDirection: 'row', gap: 8, paddingTop: 6 }}>
                <TextInput
                  value={reply}
                  onChangeText={setReply}
                  placeholder="Ответ поддержки…"
                  placeholderTextColor={c.muted}
                  style={[styles.input, { flex: 1, marginBottom: 0, backgroundColor: c.surface2, color: c.fg, borderColor: c.border }]}
                />
                <TouchableOpacity
                  onPress={async () => {
                    if (!reply.trim()) return
                    const msg = await mobileSocial.sendSupportMessage(reply, selectedUid)
                    setMessages((prev) => (prev.some((m) => m.id === msg.id) ? prev : [...prev, msg]))
                    setReply('')
                  }}
                  style={[styles.smallBtn, { backgroundColor: c.accent }]}
                >
                  <Send size={16} color="#0b0b0b" />
                </TouchableOpacity>
              </View>
            </View>
          )}
        </View>
      )}

      {tab === 'donators' && (
        <ScrollView contentContainerStyle={{ gap: 10, paddingBottom: 32 }}>
          <View style={[styles.card, { backgroundColor: c.surface, borderColor: c.border, gap: 8 }]}>
            <Text style={{ color: c.fg, fontWeight: '900', fontSize: 14 }}>Добавить донатера</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
              {users.map((u) => (
                <TouchableOpacity
                  key={u.id}
                  onPress={() => setDonUid(u.id)}
                  style={[styles.chip, { backgroundColor: donUid === u.id ? c.accent : c.surface2 }]}
                >
                  <Text style={{ color: donUid === u.id ? '#0b0b0b' : c.fg, fontSize: 11, fontWeight: '700' }}>
                    @{u.username}
                  </Text>
                </TouchableOpacity>
              ))}
            </ScrollView>
            <View style={{ flexDirection: 'row', gap: 6 }}>
              {(['vip', 'boss', 'supporter'] as const).map((tier) => (
                <TouchableOpacity
                  key={tier}
                  onPress={() => { setDonTier(tier); setDonAmount(tier === 'boss' ? '$10' : tier === 'vip' ? '$5' : '') }}
                  style={[styles.chip, { backgroundColor: donTier === tier ? c.accent : c.surface2 }]}
                >
                  <Text style={{ color: donTier === tier ? '#0b0b0b' : c.fg, fontSize: 11, fontWeight: '800' }}>
                    {tier.toUpperCase()}
                  </Text>
                </TouchableOpacity>
              ))}
            </View>
            <TextInput value={donAmount} onChangeText={setDonAmount} placeholder="$10" placeholderTextColor={c.muted} style={[styles.input, { marginBottom: 0, backgroundColor: c.surface2, color: c.fg, borderColor: c.border }]} />
            <TextInput value={donNote} onChangeText={setDonNote} placeholder="Спасибо за поддержку!" placeholderTextColor={c.muted} style={[styles.input, { marginBottom: 0, backgroundColor: c.surface2, color: c.fg, borderColor: c.border }]} />
            <TouchableOpacity
              onPress={async () => {
                if (!donUid) return
                await mobileSocial.adminUpsertDonator({ userId: donUid, tier: donTier, amountLabel: donAmount, note: donNote })
                if (donTier === 'vip' || donTier === 'boss') {
                  const u = users.find((x) => x.id === donUid)
                  if (u && !u.badges.includes(donTier)) {
                    await mobileSocial.adminSetBadges(donUid, [...u.badges, donTier])
                  }
                }
                setDonNote('')
                await loadAll()
              }}
              style={[styles.chip, { backgroundColor: c.accent, paddingVertical: 10, alignItems: 'center' }]}
            >
              <Text style={{ color: '#0b0b0b', fontWeight: '900', fontSize: 13 }}>Сохранить на стене</Text>
            </TouchableOpacity>
          </View>

          {donators.map((d) => (
            <View key={d.id} style={[styles.card, { backgroundColor: c.surface, borderColor: c.border, flexDirection: 'row', alignItems: 'center', gap: 10 }]}>
              <FramedAvatar src={d.avatarData} name={d.displayName} size={38} badges={d.badges} />
              <View style={{ flex: 1 }}>
                <Text style={{ color: c.fg, fontWeight: '800' }}>{d.displayName} • {d.tier.toUpperCase()} {d.amountLabel}</Text>
                <Text style={{ color: c.muted, fontSize: 11 }}>@{d.username}</Text>
              </View>
              <TouchableOpacity
                onPress={async () => {
                  await mobileSocial.adminRemoveDonator(d.userId)
                  await loadAll()
                }}
              >
                <Trash2 size={16} color="#f87171" />
              </TouchableOpacity>
            </View>
          ))}
        </ScrollView>
      )}
    </View>
  )
}

const styles = StyleSheet.create({
  root: { flex: 1, paddingHorizontal: 14, paddingTop: 14 },
  heading: { fontSize: 28, fontWeight: '900', marginBottom: 12 },
  seg: { flexDirection: 'row', borderRadius: 14, padding: 3, gap: 4, marginBottom: 12 },
  segBtn: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 5, paddingVertical: 9, borderRadius: 11 },
  card: { padding: 12, borderRadius: 16, borderWidth: 1 },
  input: { height: 42, borderRadius: 12, borderWidth: 1, paddingHorizontal: 12, fontSize: 14, marginBottom: 8 },
  smallBtn: { width: 42, height: 42, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  chip: { paddingHorizontal: 10, paddingVertical: 6, borderRadius: 99, alignItems: 'center', justifyContent: 'center' }
})
