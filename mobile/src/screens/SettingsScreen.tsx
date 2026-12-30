import { DISPLAY } from '../lib/fonts'
import { AccountCard } from '../components/AccountCard'
import { LANGS, tx } from '../lib/i18n'
import * as Clipboard from 'expo-clipboard'
import {
  ArrowDownCircle,
  Check,
  Cloud,
  Copy,
  Crown,
  Download,
  Headphones,
  Heart,
  RefreshCw,
  Sliders,
  Trash2,
  Upload,
  Volume2,
  WifiOff,
  Zap,
  ArrowLeft,
  Bell,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  Globe,
  Lock,
  Music,
  Palette,
  User
} from 'lucide-react-native'
import React, { useEffect, useRef, useState } from 'react'
import {
  ActivityIndicator,
  Linking,
  Platform,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TouchableOpacity,
  View
  , BackHandler
} from 'react-native'
import { appAlert } from '../store/dialog'
import Svg, { Circle, Defs, LinearGradient as SvgGrad, Path, Stop } from 'react-native-svg'
import { BadgeList, FramedAvatar } from '../components/UserBadges'
import { pickCustomNotifySound, playMobileNotifySound } from '../lib/notifySound'
import { mobileSocial } from '../lib/social'
import { useLibrary } from '../store/library'
import { useOffline } from '../store/offline'
import { usePlayer } from '../store/player'
import { showSnack } from '../store/snack'
import { pinWidget } from '../lib/widget'
import { useSocial } from '../store/social'
import { useTaste } from '../store/taste'
import { ACCENT_COLORS, THEME_PRESETS, useColors, useTheme } from '../store/theme'
import { MOBILE_VERSION, useUpdater } from '../store/updater'
import type { DonatorEntry, OfflineQuality, PreferredAudioSource, ThemePresetId } from '../types'

type CryptoNet = 'gram' | 'usdt_trc20' | 'solana'

const CRYPTO_NETS: { id: CryptoNet; name: string; sub: string; address: string }[] = [
  { id: 'gram', name: 'GRAM', sub: 'TON / GRAM Network', address: 'UQD8-3lyziWCqZa3spz7ay2wuicm8MrO6Wvg23g4Ab2e5NyW' },
  { id: 'usdt_trc20', name: 'USDT TRC-20', sub: 'TRON Network', address: 'TQDUyuL481QfQ6t6313crXpBFPBh98YU6U' },
  { id: 'solana', name: 'Solana', sub: 'SOL Mainnet', address: 'Dx91JEGTSgorYcV9UuGYM17RYpY532daP83z9c9ijQ1L' }
]

function CryptoIcon({ id, size = 26 }: { id: CryptoNet; size?: number }): JSX.Element {
  if (id === 'gram') {
    return (
      <Svg width={size} height={size} viewBox="0 0 32 32">
        <Circle cx="16" cy="16" r="16" fill="#0098EA" />
        <Path
          d="M10.2 10.5H21.8C22.9 10.5 23.6 11.7 23 12.6L17.2 22.8C16.7 23.7 15.3 23.7 14.8 22.8L9 12.6C8.4 11.7 9.1 10.5 10.2 10.5ZM15.2 12.4H11.5L15.2 19V12.4ZM16.8 12.4V19L20.5 12.4H16.8Z"
          fill="#FFFFFF"
        />
      </Svg>
    )
  }
  if (id === 'usdt_trc20') {
    return (
      <Svg width={size} height={size} viewBox="0 0 32 32">
        <Circle cx="16" cy="16" r="16" fill="#26A17B" />
        <Path
          d="M17.8 17.1C17.7 17.1 17 17.15 16 17.15C15.1 17.15 14.4 17.1 14.2 17.1C10.9 16.95 8.5 16.35 8.5 15.6C8.5 14.85 10.9 14.25 14.2 14.1V16.5C14.4 16.5 15.1 16.55 16.05 16.55C17.15 16.55 17.7 16.5 17.8 16.5V14.1C21.1 14.25 23.5 14.85 23.5 15.6C23.5 16.35 21.1 16.95 17.8 17.1ZM17.8 13.85V11.7H22.1V8.6H9.9V11.7H14.2V13.85C10.45 14.03 7.6 14.77 7.6 15.67C7.6 16.57 10.45 17.31 14.2 17.49V23.8H17.8V17.49C21.55 17.31 24.4 16.57 24.4 15.67C24.4 14.77 21.55 14.03 17.8 13.85Z"
          fill="#FFFFFF"
        />
      </Svg>
    )
  }
  return (
    <Svg width={size} height={size} viewBox="0 0 32 32">
      <Defs>
        <SvgGrad id="mSolGrad" x1="6" y1="26" x2="26" y2="6">
          <Stop offset="0%" stopColor="#9945FF" />
          <Stop offset="50%" stopColor="#43B4CA" />
          <Stop offset="100%" stopColor="#14F195" />
        </SvgGrad>
      </Defs>
      <Circle cx="16" cy="16" r="16" fill="#13141F" />
      <Path d="M9.6 20.6C9.8 20.4 10 20.3 10.3 20.3H23.1C23.5 20.3 23.7 20.8 23.4 21.1L21.3 23.2C21.1 23.4 20.9 23.5 20.6 23.5H7.8C7.4 23.5 7.2 23 7.5 22.7L9.6 20.6Z" fill="url(#mSolGrad)" />
      <Path d="M9.6 8.8C9.8 8.6 10 8.5 10.3 8.5H23.1C23.5 8.5 23.7 9 23.4 9.3L21.3 11.4C21.1 11.6 20.9 11.7 20.6 11.7H7.8C7.4 11.7 7.2 11.2 7.5 10.9L9.6 8.8Z" fill="url(#mSolGrad)" />
      <Path d="M21.3 14.7C21.1 14.5 20.9 14.4 20.6 14.4H7.8C7.4 14.4 7.2 14.9 7.5 15.2L9.6 17.3C9.8 17.5 10 17.6 10.3 17.6H23.1C23.5 17.6 23.7 17.1 23.4 16.8L21.3 14.7Z" fill="url(#mSolGrad)" />
    </Svg>
  )
}

/** Drag or tap anywhere on the line: whole seconds from 0 (off) to max. */
function SecSlider({ value, max, color, track, onChange }: { value: number; max: number; color: string; track: string; onChange: (v: number) => void }): JSX.Element {
  const line = useRef<View>(null)
  const box = useRef({ x: 0, w: 1 })
  const last = useRef(value)
  last.current = value
  const move = (pageX: number): void => {
    const next = Math.round(Math.max(0, Math.min(1, (pageX - box.current.x) / box.current.w)) * max)
    if (next !== last.current) onChange(next)
  }
  const part = `${(Math.min(value, max) / max) * 100}%` as const
  return (
    <View
      accessibilityRole="adjustable"
      accessibilityValue={{ min: 0, max, now: value }}
      onStartShouldSetResponder={() => true}
      onMoveShouldSetResponder={() => true}
      onResponderTerminationRequest={() => false}
      onResponderGrant={(e) => {
        const pageX = e.nativeEvent.pageX
        line.current?.measureInWindow((x, _y, w) => {
          box.current = { x, w: w || 1 }
          move(pageX)
        })
      }}
      onResponderMove={(e) => move(e.nativeEvent.pageX)}
      style={{ height: 40, justifyContent: 'center', paddingHorizontal: 12 }}
    >
      <View ref={line} style={{ height: 6, borderRadius: 3, backgroundColor: track }}>
        <View style={{ width: part, height: 6, borderRadius: 3, backgroundColor: color }} />
        <View pointerEvents="none" style={{ position: 'absolute', top: -9, left: part, marginLeft: -12, width: 24, height: 24, borderRadius: 12, backgroundColor: '#fff', borderWidth: 3, borderColor: color }} />
      </View>
    </View>
  )
}

type Page = 'account' | 'sound' | 'offline' | 'look' | 'lang' | 'notify' | 'privacy' | 'updates' | 'donate'

export function SettingsScreen(): JSX.Element {
  const c = useColors()
  const preset = useTheme((s) => s.preset)
  const accent = useTheme((s) => s.accent)
  const lang = useTheme((s) => s.lang)
  const ambientGradient = useTheme((s) => s.ambientGradient)
  const pauseOnOtherAudio = useTheme((s) => s.pauseOnOtherAudio)
  const preferredSource = useTheme((s) => s.preferredSource)
  const autoFallback = useTheme((s) => s.autoFallback)
  const launchEffects = useTheme((s) => s.launchEffects)
  const snowEffect = useTheme((s) => s.snowEffect)
  const waveEffect = useTheme((s) => s.waveEffect)
  const friendNotifications = useTheme((s) => s.friendNotifications)
  const notificationSound = useTheme((s) => s.notificationSound)
  const customSoundUri = useTheme((s) => s.customSoundUri)
  const customSoundName = useTheme((s) => s.customSoundName)
  const hapticsEnabled = useTheme((s) => s.hapticsEnabled)
  const autoDownloadUpdates = useTheme((s) => s.autoDownloadUpdates)
  const autoplayRadio = usePlayer((s) => s.autoplayRadio)
  const leveling = useTheme((s) => s.leveling)
  const crossfadeSec = useTheme((s) => s.crossfadeSec)
  const blocked = useTaste((s) => s.blocked)
  const socialStatus = useSocial((s) => s.status)
  const savePrivacy = (patch: { shareActivity?: boolean; hideWall?: boolean }): void => {
    mobileSocial
      .updateProfile(patch)
      .then(() => {
        if (patch.shareActivity === false) void mobileSocial.updateActivity(false, null).catch(() => undefined)
      })
      .catch((e: Error) => appAlert('SoundHub', e.message || (tx('Не удалось сохранить', 'Could not save'))))
  }
  const lastSyncedAt = useSocial((s) => s.lastSyncedAt)
  const likedCount = useLibrary((s) => s.likedIds.length)
  const plCount = useLibrary((s) => s.playlists.length)
  const offlineCount = useOffline((s) => Object.keys(s.entries).length)
  const offlineBytes = useOffline((s) => s.totalBytes)
  const offlineSettings = useOffline((s) => s.settings)
  const updStatus = useUpdater((s) => s.status)
  const updVersion = useUpdater((s) => s.latestVersion)
  const updProgress = useUpdater((s) => s.progress)
  const updError = useUpdater((s) => s.error)
  const ru = lang === 'ru'

  const [syncing, setSyncing] = useState(false)
  const [page, setPage] = useState<Page | null>(null)
  const [more, setMore] = useState(false)
  // Android back button: from a section back to the list, not out of settings
  useEffect(() => {
    if (!page) return
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      setPage(null)
      return true
    })
    return () => sub.remove()
  }, [page])
  const [payTier, setPayTier] = useState<'vip' | 'boss'>('vip')
  const [cryptoNet, setCryptoNet] = useState<CryptoNet>('gram')
  const [copiedAddr, setCopiedAddr] = useState(false)
  const [donators, setDonators] = useState<DonatorEntry[]>([])

  useEffect(() => {
    if (page !== 'donate') return
    void mobileSocial.getDonatorsWall().then(setDonators)
  }, [page])

  const handleSyncNow = async (): Promise<void> => {
    setSyncing(true)
    try {
      await useSocial.getState().syncLibrary(false)
    } finally {
      setSyncing(false)
    }
  }

  const updateSummary =
    updStatus === 'checking'
      ? tx('Проверяем обновления…', 'Checking for updates…')
      : updStatus === 'up-to-date'
        ? tx('Установлена последняя версия (v{0})', 'Up to date (v{0})', MOBILE_VERSION)
        : updStatus === 'downloading'
          ? tx('Загрузка v{0}: {1}%', 'Downloading v{0}: {1}%', updVersion, updProgress)
          : updStatus === 'ready'
            ? tx('Обновление v{0} скачано и готово к установке', 'Update v{0} ready to install', updVersion)
            : updStatus === 'available'
              ? tx('Доступна новая версия v{0}', 'New version v{0} available', updVersion)
              : updStatus === 'error'
                ? updError || (tx('Не удалось проверить обновления', 'Could not check updates'))
                : null

  const menu: { id: Page; title: string; sub?: string; Icon: typeof Heart }[][] = [
    [{ id: 'account', title: tx('Аккаунт', 'Account'), sub: socialStatus?.signedIn ? `@${socialStatus.profile?.username}` : tx('Не выполнен вход', 'Not signed in'), Icon: User }],
    [
      { id: 'sound', title: tx('Звук и воспроизведение', 'Sound & playback'), sub: tx('Плавный переход: {0}', 'Smooth change: {0}', crossfadeSec === 0 ? tx('Выкл', 'Off') : `${crossfadeSec} ${tx('с', 's')}`), Icon: Music },
      { id: 'offline', title: tx('Скачанное и офлайн', 'Downloads & offline'), sub: tx('Скачано: {0}', 'Downloaded: {0}', offlineCount), Icon: ArrowDownCircle },
      { id: 'look', title: tx('Оформление', 'Appearance'), sub: THEME_PRESETS[preset].name, Icon: Palette },
      { id: 'lang', title: tx('Язык', 'Language'), sub: LANGS.find((l) => l.code === lang)?.name, Icon: Globe },
      { id: 'notify', title: tx('Уведомления', 'Notifications'), sub: friendNotifications ? tx('Включены', 'On') : tx('Выключены', 'Off'), Icon: Bell },
      { id: 'privacy', title: tx('Приватность', 'Privacy'), Icon: Lock },
      { id: 'updates', title: tx('Обновления', 'Updates'), sub: `v${MOBILE_VERSION}`, Icon: RefreshCw }
    ],
    [{ id: 'donate', title: tx('Поддержать проект', 'Support the project'), Icon: Heart }]
  ]
  const moreToggle = (
    <TouchableOpacity accessibilityRole="button" onPress={() => setMore((v) => !v)} style={[styles.card, styles.rowBetween, { backgroundColor: c.surface, borderColor: c.border }]}>
      <Text style={{ color: c.muted, fontSize: 14, fontWeight: '700' }}>{tx('Дополнительно', 'More')}</Text>
      {more ? <ChevronUp size={18} color={c.muted} /> : <ChevronDown size={18} color={c.muted} />}
    </TouchableOpacity>
  )

  return (
    <ScrollView key={page ?? 'menu'} style={styles.root} contentContainerStyle={{ paddingBottom: 34 }}>

      {page && (
        <TouchableOpacity accessibilityRole="button" onPress={() => setPage(null)} style={styles.subHeader}>
          <ArrowLeft size={20} color={c.fg} />
          <Text style={{ color: c.fg, fontSize: 17, fontFamily: DISPLAY, flex: 1 }} numberOfLines={1}>{menu.flat().find((m) => m.id === page)?.title}</Text>
        </TouchableOpacity>
      )}

      {page === 'donate' ? (() => {
        const activeNet = CRYPTO_NETS.find((n) => n.id === cryptoNet) ?? CRYPTO_NETS[0]
        return (
          <View style={{ gap: 12 }}>
            {/* VIP Card */}
            <View style={[styles.card, { backgroundColor: c.surface, borderColor: '#f59e0b66', gap: 10 }]}>
              <View style={styles.rowBetween}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                  <BadgeList badges={['vip']} size="md" ru={ru} />
                  <View>
                    <Text style={{ color: c.fg, fontSize: 18, fontWeight: '900' }}>VIP</Text>
                    <Text style={{ color: '#fbbf24', fontSize: 12, fontWeight: '700' }}>{tx('от $5', 'from $5')}</Text>
                  </View>
                </View>
                <Zap size={20} color="#fbbf24" />
              </View>
              <Text style={{ color: c.muted, fontSize: 12 }}>
                {tx('Круглая молния возле ника (нажми/наведи для описания) + место на стене «Спасибо за донат».', 'Round lightning badge + featured on Donators Wall.')}
              </Text>
              <TouchableOpacity
                onPress={() => setPayTier('vip')}
                style={[styles.langBtn, { backgroundColor: '#f59e0b', flexDirection: 'row', gap: 6 }]}
              >
                <Zap size={14} color={c.onAccent} fill={c.onAccent} />
                <Text style={{ color: c.onAccent, fontWeight: '900' }}>{tx('Оплата • VIP (от $5)', 'Pay • VIP ($5+)')}</Text>
              </TouchableOpacity>
            </View>

            {/* BOSS Card */}
            <View style={[styles.card, { backgroundColor: c.surface, borderColor: '#ef444488', gap: 10 }]}>
              <View style={styles.rowBetween}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                  <FramedAvatar name="B" size={44} badges={['boss']} />
                  <View>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                      <Text style={{ color: c.fg, fontSize: 18, fontWeight: '900' }}>BOSS</Text>
                      <BadgeList badges={['boss']} size="sm" ru={ru} />
                    </View>
                    <Text style={{ color: '#f87171', fontSize: 12, fontWeight: '700' }}>{tx('от $10', 'from $10')}</Text>
                  </View>
                </View>
                <Crown size={20} color="#f87171" />
              </View>
              <Text style={{ color: c.muted, fontSize: 12 }}>
                {tx('Круглая красная корона возле ника + рамка-корона для аватарки + топ на стене благодарности.', 'Red crown badge + Crown Avatar Frame + top wall spot.')}
              </Text>
              <TouchableOpacity
                onPress={() => setPayTier('boss')}
                style={[styles.langBtn, { backgroundColor: '#dc2626', flexDirection: 'row', gap: 6 }]}
              >
                <Crown size={14} color="#fff" fill="#fff" />
                <Text style={{ color: '#fff', fontWeight: '900' }}>{tx('Оплата • BOSS (от $10)', 'Pay • BOSS ($10+)')}</Text>
              </TouchableOpacity>
            </View>

            {/* Crypto Selector */}
            <View style={[styles.card, { backgroundColor: c.surface, borderColor: c.accent + '55', gap: 10 }]}>
              <Text style={{ color: c.fg, fontSize: 15, fontWeight: '900' }}>
                {tx('Оплата — {1}', 'Payment — {0}', payTier.toUpperCase(), payTier === 'boss' ? 'BOSS (от $10)' : 'VIP (от $5)')}
              </Text>
              <View style={{ gap: 8 }}>
                {CRYPTO_NETS.map((net) => {
                  const sel = cryptoNet === net.id
                  return (
                    <TouchableOpacity
                      key={net.id}
                      onPress={() => { setCryptoNet(net.id); setCopiedAddr(false) }}
                      style={{
                        flexDirection: 'row',
                        alignItems: 'center',
                        gap: 10,
                        padding: 12,
                        borderRadius: 8,
                        borderWidth: 1.5,
                        borderColor: sel ? c.accent : c.border,
                        backgroundColor: sel ? `${c.accent}1a` : c.surface2
                      }}
                    >
                      <CryptoIcon id={net.id} size={26} />
                      <View style={{ flex: 1 }}>
                        <Text style={{ color: c.fg, fontWeight: '900', fontSize: 14 }}>{net.name}</Text>
                        <Text style={{ color: c.muted, fontSize: 11 }}>{net.sub}</Text>
                      </View>
                    </TouchableOpacity>
                  )
                })}
              </View>

              <View style={{ padding: 12, borderRadius: 8, backgroundColor: 'rgba(0,0,0,0.35)', gap: 8 }}>
                <Text selectable style={{ color: c.fg, fontSize: 11, fontFamily: Platform.OS === 'ios' ? 'Courier' : 'monospace' }}>
                  {activeNet.address}
                </Text>
                <TouchableOpacity
                  onPress={async () => {
                    await Clipboard.setStringAsync(activeNet.address)
                    setCopiedAddr(true)
                    setTimeout(() => setCopiedAddr(false), 2000)
                  }}
                  style={[styles.langBtn, { backgroundColor: c.accent, flexDirection: 'row', gap: 6, height: 38 }]}
                >
                  {copiedAddr ? <Check size={15} color={c.onAccent} /> : <Copy size={15} color={c.onAccent} />}
                  <Text style={{ color: c.onAccent, fontWeight: '800', fontSize: 13 }}>
                    {copiedAddr ? (tx('Скопировано!', 'Copied!')) : tx('Скопировать адрес', 'Copy address')}
                  </Text>
                </TouchableOpacity>
              </View>

              <TouchableOpacity
                onPress={() => useSocial.getState().requestNavSocial(undefined, 'support')}
                style={[styles.langBtn, { backgroundColor: c.surface2, flexDirection: 'row', gap: 6 }]}
              >
                <Headphones size={14} color={c.accent} />
                <Text style={{ color: c.fg, fontWeight: '700', fontSize: 12 }}>
                  {tx('Написать в поддержку после оплаты', 'Message Support after payment')}
                </Text>
              </TouchableOpacity>
            </View>

            {/* Thank You Wall */}
            <View style={[styles.card, { backgroundColor: c.surface, borderColor: c.border, gap: 10 }]}>
              <Text style={{ color: c.fg, fontSize: 15, fontWeight: '900' }}>
                {tx('Спасибо за донат этим людям ❤️', 'Thank you to our supporters ❤️')}
              </Text>
              {donators.length === 0 ? (
                <Text style={{ color: c.muted, fontSize: 12 }}>
                  {tx('Стань первым на стене благодарности!', 'Be the first on the wall!')}
                </Text>
              ) : (
                donators.map((d) => (
                  <TouchableOpacity
                    key={d.id}
                    onPress={() => useSocial.getState().requestNavSocial(d.userId, 'profile')}
                    style={{ flexDirection: 'row', alignItems: 'center', gap: 10, padding: 10, borderRadius: 8, backgroundColor: c.surface2 }}
                  >
                    <FramedAvatar src={d.avatarData} name={d.displayName} size={42} badges={d.badges} ringColor={d.profileAccent} />
                    <View style={{ flex: 1 }}>
                      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
                        <Text style={{ color: c.fg, fontWeight: '800', fontSize: 14 }}>{d.displayName}</Text>
                        <BadgeList badges={d.badges} size="xs" ru={ru} />
                      </View>
                      <Text style={{ color: c.muted, fontSize: 11 }}>
                        @{d.username} {d.amountLabel ? `• ${d.amountLabel}` : ''}
                      </Text>
                      {Boolean(d.note) && <Text style={{ color: c.fg, fontSize: 11, opacity: 0.85 }}>{d.note}</Text>}
                    </View>
                  </TouchableOpacity>
                ))
              )}
            </View>
          </View>
        )
      })() : ( page === null ? (
        <View style={{ gap: 10 }}>
          {menu.map((group, gi) => (
            <View key={gi} style={[styles.menuCard, { backgroundColor: c.surface, borderColor: c.border }]}>
              {group.map((m, i) => (
                <TouchableOpacity
                  key={m.id}
                  activeOpacity={0.7}
                  accessibilityRole="button"
                  onPress={() => {
                    setMore(false)
                    setPage(m.id)
                  }}
                  style={[styles.menuRow, i > 0 && { borderTopWidth: 1, borderTopColor: c.border }]}
                >
                  <View style={[styles.menuIcon, { backgroundColor: `${c.accent}33` }]}>
                    <m.Icon size={17} color={c.accent} />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={{ color: c.fg, fontSize: 15, fontWeight: '600' }}>{m.title}</Text>
                    {!!m.sub && <Text numberOfLines={1} style={{ color: c.muted, fontSize: 12, marginTop: 1 }}>{m.sub}</Text>}
                  </View>
                  <ChevronRight size={18} color={c.muted} />
                </TouchableOpacity>
              ))}
            </View>
          ))}
        </View>
      ) : (
        <>
      {page === 'account' && (
        <>
      <View style={[styles.card, { backgroundColor: c.surface, borderColor: c.border }]}>
        <View style={styles.rowBetween}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, flex: 1 }}>
            <Cloud size={20} color={socialStatus?.signedIn ? '#10b981' : c.muted} />
            <View style={{ flex: 1 }}>
              <Text style={{ color: c.fg, fontWeight: '700', fontSize: 15 }}>
                {socialStatus?.signedIn
                  ? `@${socialStatus.profile?.username}`
                  : tx('Не выполнен вход', 'Not signed in')}
              </Text>
              <Text style={{ color: c.muted, fontSize: 12 }}>
                {socialStatus?.signedIn
                  ? tx('Лайков: {0} • Плейлистов: {1}{3}', 'Likes: {0} • Playlists: {1}{2}', likedCount, plCount, lastSyncedAt ? ` • ${lastSyncedAt}` : '', lastSyncedAt ? ` • в ${lastSyncedAt}` : '')
                  : tx('Войди во вкладке «Друзья», чтобы подтянуть лайки с ПК', 'Sign in on Friends tab to sync PC likes')}
              </Text>
            </View>
          </View>
          {socialStatus?.signedIn && (
            <TouchableOpacity
              disabled={syncing}
              onPress={() => void handleSyncNow()}
              style={[styles.pillBtn, { backgroundColor: c.accent }]}
            >
              {syncing ? (
                <ActivityIndicator size="small" color={c.onAccent} />
              ) : (
                <RefreshCw size={15} color={c.onAccent} />
              )}
            </TouchableOpacity>
          )}
        </View>
      </View>
      <AccountCard />
        </>
      )}

      {page === 'offline' && (
      <View style={[styles.card, { backgroundColor: c.surface, borderColor: c.border, gap: 12 }]}>
        <View style={styles.rowBetween}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, flex: 1 }}>
            {offlineSettings.offlineMode ? (
              <WifiOff size={20} color="#fbbf24" />
            ) : (
              <ArrowDownCircle size={20} color={c.accent} />
            )}
            <View style={{ flex: 1 }}>
              <Text style={{ color: c.fg, fontWeight: '700', fontSize: 15 }}>
                {tx('Скачано: {0}', 'Downloaded: {0}', offlineCount)}
              </Text>
              <Text style={{ color: c.muted, fontSize: 12 }}>
                {(offlineBytes / (1024 * 1024)).toFixed(1)} MB
              </Text>
            </View>
          </View>
          <TouchableOpacity
            disabled={offlineCount === 0}
            onPress={() =>
              appAlert(
                tx('Очистить скачанное?', 'Clear downloads?'),
                tx('Удалить все скачанные треки с устройства?', 'Delete all downloaded tracks from this device?'),
                [
                  { text: tx('Отмена', 'Cancel'), style: 'cancel' },
                  {
                    text: tx('Удалить', 'Delete'),
                    style: 'destructive',
                    onPress: () => void useOffline.getState().clearAll()
                  }
                ]
              )
            }
            style={[styles.pillBtn, { backgroundColor: c.surface2, opacity: offlineCount ? 1 : 0.4 }]}
          >
            <Trash2 size={15} color="#f87171" />
          </TouchableOpacity>
        </View>

        <View style={styles.rowBetween}>
          <View style={{ flex: 1, paddingRight: 12 }}>
            <Text style={{ color: c.fg, fontSize: 14 }}>{tx('Офлайн-режим', 'Offline mode')}</Text>
            <Text style={{ color: c.muted, fontSize: 12, marginTop: 2 }}>
              {tx('Блокирует онлайн-запросы: играют только скачанные треки', 'Block online requests: play downloaded tracks only')}
            </Text>
          </View>
          <Switch
            value={offlineSettings.offlineMode}
            trackColor={{ true: '#f59e0b' }}
            onValueChange={(v) => useOffline.getState().setSettings({ offlineMode: v })}
          />
        </View>

        <View style={styles.rowBetween}>
          <View style={{ flex: 1, paddingRight: 12 }}>
            <Text style={{ color: c.fg, fontSize: 14 }}>{tx('Автоскачивание лайков', 'Auto-download likes')}</Text>
            <Text style={{ color: c.muted, fontSize: 12, marginTop: 2 }}>
              {tx('Сохранять новые любимые треки автоматически', 'Automatically download newly liked tracks')}
            </Text>
          </View>
          <Switch
            value={offlineSettings.autoDownloadLikes}
            trackColor={{ true: c.accent }}
            onValueChange={(v) => useOffline.getState().setSettings({ autoDownloadLikes: v })}
          />
        </View>

        <View style={{ flexDirection: 'row', gap: 8 }}>
          {(
            [
              ['economy', tx('Эконом (128 kbps)', 'Economy (128 kbps)')],
              ['high', tx('Высокое', 'High')]
            ] as [OfflineQuality, string][]
          ).map(([q, label]) => (
            <TouchableOpacity
              key={q}
              onPress={() => useOffline.getState().setSettings({ quality: q })}
              style={[styles.langBtn, { backgroundColor: offlineSettings.quality === q ? c.accent : c.surface2 }]}
            >
              <Text style={{ color: offlineSettings.quality === q ? c.onAccent : c.fg, fontWeight: '700', fontSize: 12 }}>
                {label}
              </Text>
            </TouchableOpacity>
          ))}
        </View>
      </View>
      )}

      {page === 'privacy' && (
      <View style={[styles.card, { backgroundColor: c.surface, borderColor: c.border, gap: 14 }]}>
        {socialStatus?.profile ? (
          <>
            <View style={styles.rowBetween}>
              <View style={{ flex: 1, paddingRight: 12 }}>
                <Text style={{ color: c.fg, fontSize: 14 }}>{tx('Скрыть, что я слушаю', 'Hide what I listen to')}</Text>
                <Text style={{ color: c.muted, fontSize: 12, marginTop: 2 }}>
                  {tx('Если выключено, друзья видят текущий трек и у вас есть общий микс из лайков обоих', 'When off, friends see your live track and share a mix made of likes of both')}
                </Text>
              </View>
              <Switch
                value={!socialStatus.profile.shareActivity}
                trackColor={{ true: c.accent }}
                onValueChange={(v) => savePrivacy({ shareActivity: !v })}
              />
            </View>
            <View style={styles.rowBetween}>
              <View style={{ flex: 1, paddingRight: 12 }}>
                <Text style={{ color: c.fg, fontSize: 14 }}>{tx('Скрыть мою стену', 'Hide my wall')}</Text>
                <Text style={{ color: c.muted, fontSize: 12, marginTop: 2 }}>
                  {tx('Записи видишь только ты, другие не смогут писать', 'Only you see the notes, nobody else can post')}
                </Text>
              </View>
              <Switch
                value={Boolean(socialStatus.profile.hideWall)}
                trackColor={{ true: c.accent }}
                onValueChange={(v) => savePrivacy({ hideWall: v })}
              />
            </View>
          </>
        ) : (
          <Text style={{ color: c.muted, fontSize: 13 }}>
            {tx('Войди во вкладке «Друзья», чтобы настроить', 'Sign in on the Friends tab to change this')}
          </Text>
        )}
      </View>
      )}

      {page === 'sound' && (
        <>
      <View style={[styles.card, { backgroundColor: c.surface, borderColor: c.border, gap: 14 }]}>
        <View>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 8 }}>
            <Sliders size={14} color={c.muted} />
            <Text style={{ color: c.fg, fontWeight: '700', fontSize: 14 }}>
              {tx('Откуда играет музыка', 'Where music plays from')}
            </Text>
          </View>
          <View style={{ flexDirection: 'row', gap: 8 }}>
            {([
              ['auto', tx('Вместе', 'Both')],
              ['soundcloud', 'SoundCloud'],
              ['youtube', 'YT Music']
            ] as [PreferredAudioSource, string][]).map(([id, label]) => (
              <TouchableOpacity
                key={id}
                onPress={() => useTheme.getState().setPreferredSource(id)}
                style={[
                  styles.langBtn,
                  { backgroundColor: preferredSource === id ? c.accent : c.surface2 }
                ]}
              >
                <Text style={{ color: preferredSource === id ? c.onAccent : c.fg, fontWeight: '700', fontSize: 12 }}>
                  {label}
                </Text>
              </TouchableOpacity>
            ))}
          </View>
          <Text style={{ color: c.muted, fontSize: 12, marginTop: 8 }}>
            {preferredSource === 'auto'
              ? tx('Берём песню там, где она нашлась', 'A song plays from wherever it is found')
              : tx('Только {0}. Песни, которых там нет, пропускаются', 'Only {0}. Songs it does not have are skipped', preferredSource === 'youtube' ? 'YT Music' : 'SoundCloud')}
          </Text>
        </View>
        <View style={{ gap: 8 }}>
          <View style={styles.rowBetween}>
            <Text style={{ color: c.fg, fontSize: 14, flexShrink: 1 }}>{tx('Плавный переход между песнями', 'Smooth change of songs')}</Text>
            <Text style={{ color: crossfadeSec > 0 ? c.accent : c.muted, fontWeight: '700', fontSize: 14 }}>
              {crossfadeSec === 0 ? tx('Выкл', 'Off') : `${crossfadeSec} ${tx('с', 's')}`}
            </Text>
          </View>
          <SecSlider value={crossfadeSec} max={12} color={c.accent} track={c.surface2} onChange={(sec) => useTheme.getState().setCrossfadeSec(sec)} />
        </View>
        <View style={styles.rowBetween}>
          <View style={{ flex: 1, paddingRight: 12 }}>
            <Text style={{ color: c.fg, fontSize: 14 }}>{tx('Одинаковая громкость песен', 'Same loudness for all songs')}</Text>
            <Text style={{ color: c.muted, fontSize: 12, marginTop: 2 }}>{tx('Громкие песни играют тише. Работает со следующей песни', 'Loud songs play quieter. Applies from the next song')}</Text>
          </View>
          <Switch value={leveling} trackColor={{ true: c.accent }} onValueChange={(v) => useTheme.getState().setLeveling(v)} />
        </View>
        <View style={styles.rowBetween}>
          <Text style={{ color: c.fg, fontSize: 14, flex: 1 }}>
            {tx('Не останавливать музыку, когда плейлист закончился', 'Keep playing when the playlist ends')}
          </Text>
          <Switch
            value={autoplayRadio}
            trackColor={{ true: c.accent }}
            onValueChange={() => usePlayer.getState().toggleRadio()}
          />
        </View>
      </View>
      {moreToggle}
      {more && (
      <View style={[styles.card, { backgroundColor: c.surface, borderColor: c.border, gap: 14 }]}>
        {blocked.length > 0 && (
          <View style={{ gap: 8 }}>
            <Text style={{ color: c.fg, fontSize: 14 }}>{tx('Артисты, которых не советовать', 'Artists not recommended')}</Text>
            <Text style={{ color: c.muted, fontSize: 12 }}>{tx('Нажми, чтобы вернуть', 'Tap to restore')}</Text>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
              {blocked.map((name) => (
                <TouchableOpacity
                  key={name}
                  accessibilityLabel={tx('Вернуть: {0}', 'Restore {0}', name)}
                  onPress={() => useTaste.getState().unblock(name)}
                  style={{ height: 40, paddingHorizontal: 15, borderRadius: 20, justifyContent: 'center', backgroundColor: c.surface2 }}
                >
                  <Text style={{ color: c.fg, fontSize: 14, fontWeight: '600' }}>{name}  ×</Text>
                </TouchableOpacity>
              ))}
            </View>
          </View>
        )}
        {preferredSource === 'auto' && <View style={styles.rowBetween}>
          <Text style={{ color: c.fg, fontSize: 14, flex: 1 }}>
            {tx('Если песня не играет — искать в другом месте', 'If a song fails, look for it elsewhere')}
          </Text>
          <Switch
            value={autoFallback}
            trackColor={{ true: c.accent }}
            onValueChange={(v) => useTheme.getState().setAutoFallback(v)}
          />
        </View>}
        <View style={styles.rowBetween}>
          <View style={{ flex: 1, paddingRight: 12 }}>
            <Text style={{ color: c.fg, fontSize: 14 }}>
              {tx('Ставить на паузу, если заиграло другое приложение', 'Pause when another app plays sound')}
            </Text>
            <Text style={{ color: c.muted, fontSize: 12, marginTop: 2 }}>
              {Platform.OS === 'ios'
                ? tx('Сработает после перезапуска SoundHub. Если выключить, кнопки на экране блокировки могут пропасть', 'Applies after restarting SoundHub. When off, lock screen controls may disappear')
                : tx('Если выключить, музыка играет вместе с другими приложениями', 'When off, music keeps playing together with other apps')}
            </Text>
          </View>
          <Switch
            value={pauseOnOtherAudio}
            trackColor={{ true: c.accent }}
            onValueChange={(v) => useTheme.getState().setPauseOnOtherAudio(v)}
          />
        </View>
      </View>
      )}
        </>
      )}

      {page === 'lang' && (
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginBottom: 12 }}>
        {LANGS.map(({ code: l, name }) => (
          <TouchableOpacity
            key={l}
            onPress={() => useTheme.getState().setLang(l)}
            style={[styles.langBtn, { backgroundColor: lang === l ? c.accent : c.surface2 }]}
          >
            <Text style={{ color: lang === l ? c.onAccent : c.fg, fontWeight: '800' }}>
              {name}
            </Text>
          </TouchableOpacity>
        ))}
      </View>
      )}

      {page === 'look' && (
        <>
      <View style={{ gap: 8, marginBottom: 14 }}>
        {(Object.keys(THEME_PRESETS) as ThemePresetId[]).map((id) => (
          <TouchableOpacity
            key={id}
            onPress={() => useTheme.getState().setPreset(id)}
            style={[
              styles.presetCard,
              {
                backgroundColor: THEME_PRESETS[id].tokens.surface,
                borderColor: preset === id ? c.accent : c.border
              }
            ]}
          >
            <View
              style={{
                width: 24,
                height: 24,
                borderRadius: 12,
                backgroundColor: THEME_PRESETS[id].tokens.bg,
                borderWidth: preset === id ? 2.5 : 1.5,
                borderColor: preset === id ? c.accent : THEME_PRESETS[id].tokens.isLight ? 'rgba(0,0,0,0.22)' : 'rgba(255,255,255,0.28)',
                alignItems: 'center',
                justifyContent: 'center'
              }}
            >
              {preset === id && (
                <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: c.accent }} />
              )}
            </View>
            <Text style={{ color: THEME_PRESETS[id].tokens.fg, fontWeight: '700', fontSize: 15 }}>
              {THEME_PRESETS[id].name}
            </Text>
          </TouchableOpacity>
        ))}
      </View>
      <View style={[styles.card, { backgroundColor: c.surface, borderColor: c.border, gap: 14 }]}>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
          {ACCENT_COLORS.map((col) => (
            <TouchableOpacity
              key={col}
              onPress={() => useTheme.getState().setAccent(col)}
              style={[
                styles.swatch,
                { backgroundColor: col, borderWidth: accent === col ? 3 : 0, borderColor: c.fg }
              ]}
            />
          ))}
        </View>
        <View style={styles.rowBetween}>
          <View style={{ flex: 1, paddingRight: 10 }}>
            <Text style={{ color: c.fg, fontSize: 14 }}>{tx('Живая «Моя волна»', 'Living My wave')}</Text>
            <Text style={{ color: c.muted, fontSize: 12, marginTop: 2 }}>{tx('Пульсирующий шар на главной. Выключи, если телефон тормозит', 'Pulsing orb on Home. Turn off if the phone is slow')}</Text>
          </View>
          <Switch
            value={waveEffect}
            trackColor={{ true: c.accent }}
            onValueChange={(v) => useTheme.getState().setWaveEffect(v)}
          />
        </View>
        <View style={styles.rowBetween}>
          <Text style={{ color: c.fg, fontSize: 14, flex: 1 }}>
            {tx('Новогодний снег и гирлянда ❄️', 'New Year snow & lights ❄️')}
          </Text>
          <Switch
            value={snowEffect}
            trackColor={{ true: c.accent }}
            onValueChange={(v) => useTheme.getState().setSnowEffect(v)}
          />
        </View>
      </View>
      {moreToggle}
      {more && (
      <View style={[styles.card, { backgroundColor: c.surface, borderColor: c.border, gap: 14 }]}>
        <View style={styles.rowBetween}>
          <Text style={{ color: c.fg, fontSize: 14, flex: 1 }}>
            {tx('Живой градиент в плеере', 'Ambient gradient in player')}
          </Text>
          <Switch
            value={ambientGradient}
            trackColor={{ true: c.accent }}
            onValueChange={(v) => useTheme.getState().setAmbientGradient(v)}
          />
        </View>
        {pinWidget && (
          <TouchableOpacity accessibilityRole="button" style={styles.rowBetween} onPress={() => !pinWidget?.() && showSnack(tx('Добавь виджет сам: долгое нажатие на рабочий стол, «Виджеты», SoundHub', 'Add it by hand: hold the home screen, Widgets, SoundHub'))}>
            <View style={{ flex: 1, paddingRight: 12 }}>
              <Text style={{ color: c.fg, fontSize: 14 }}>{tx('Виджет на рабочий стол', 'Home screen widget')}</Text>
              <Text style={{ color: c.muted, fontSize: 12, marginTop: 2 }}>{tx('Песня и кнопки, не открывая приложение', 'The song and buttons without opening the app')}</Text>
            </View>
            <Text style={{ color: c.accent, fontSize: 14, fontWeight: '700' }}>{tx('Добавить', 'Add')}</Text>
          </TouchableOpacity>
        )}
        <View style={styles.rowBetween}>
          <Text style={{ color: c.fg, fontSize: 14, flex: 1 }}>
            {tx('Заставка при запуске', 'Launch animation')}
          </Text>
          <Switch
            value={launchEffects}
            trackColor={{ true: c.accent }}
            onValueChange={(v) => useTheme.getState().setLaunchEffects(v)}
          />
        </View>
        <View style={styles.rowBetween}>
          <Text style={{ color: c.fg, fontSize: 14, flex: 1 }}>
            {tx('Вибрация при нажатии', 'Vibration on tap')}
          </Text>
          <Switch
            value={hapticsEnabled}
            trackColor={{ true: c.accent }}
            onValueChange={(v) => useTheme.getState().setHapticsEnabled(v)}
          />
        </View>
      </View>
      )}
        </>
      )}

      {page === 'notify' && (
      <View style={[styles.card, { backgroundColor: c.surface, borderColor: c.border, gap: 14 }]}>
        <View style={styles.rowBetween}>
          <Text style={{ color: c.fg, fontSize: 14, flex: 1 }}>
            {tx('Уведомления от друзей', 'Friend notifications')}
          </Text>
          <Switch
            value={friendNotifications}
            trackColor={{ true: c.accent }}
            onValueChange={(v) => useTheme.getState().setFriendNotifications(v)}
          />
        </View>
        <View style={styles.rowBetween}>
          <View style={{ flex: 1 }}>
            <Text style={{ color: c.fg, fontSize: 14 }}>
              {tx('Звук уведомлений (ЛС / поддержка)', 'Notification sound')}
            </Text>
            <Text style={{ color: c.muted, fontSize: 11 }}>
              {customSoundName
                ? `${tx('Свой звук', 'Custom')}: ${customSoundName}`
                : tx('Фирменный быстрый пинг SoundHub', 'Built-in SoundHub ping')}
            </Text>
          </View>
          <Switch
            value={notificationSound}
            trackColor={{ true: c.accent }}
            onValueChange={(v) => useTheme.getState().setNotificationSound(v)}
          />
        </View>
        <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
          <TouchableOpacity
            onPress={() => void playMobileNotifySound(customSoundUri)}
            style={[styles.pillBtn, { backgroundColor: c.surface2, flexDirection: 'row', gap: 5, paddingHorizontal: 12 }]}
          >
            <Volume2 size={14} color={c.accent} />
            <Text style={{ color: c.fg, fontSize: 11, fontWeight: '700' }}>{tx('Проверить', 'Test')}</Text>
          </TouchableOpacity>
          <TouchableOpacity
            onPress={async () => {
              try {
                const picked = await pickCustomNotifySound()
                if (!picked) return
                useTheme.getState().setCustomSound(picked.uri, picked.name)
                useTheme.getState().setNotificationSound(true)
                void playMobileNotifySound(picked.uri)
              } catch (e) {
                appAlert('Ошибка', (e as Error).message)
              }
            }}
            style={[styles.pillBtn, { backgroundColor: c.surface2, flexDirection: 'row', gap: 5, paddingHorizontal: 12 }]}
          >
            <Upload size={14} color={c.fg} />
            <Text style={{ color: c.fg, fontSize: 11, fontWeight: '700' }}>
              {tx('Свой звук (≤ 3 сек)', 'Custom (≤ 3s)')}
            </Text>
          </TouchableOpacity>
          {customSoundUri && (
            <TouchableOpacity
              onPress={() => useTheme.getState().setCustomSound(null, null)}
              style={[styles.pillBtn, { backgroundColor: '#ef444425', paddingHorizontal: 12 }]}
            >
              <Text style={{ color: '#f87171', fontSize: 11, fontWeight: '700' }}>{tx('Сбросить', 'Reset')}</Text>
            </TouchableOpacity>
          )}
        </View>
      </View>
      )}

      {page === 'updates' && (
      <View style={[styles.card, { backgroundColor: c.surface, borderColor: c.border, gap: 10 }]}>
        <View style={styles.rowBetween}>
          <Text style={{ color: c.fg, fontWeight: '700', fontSize: 14 }}>SoundHub Mobile v{MOBILE_VERSION}</Text>
          <TouchableOpacity
            disabled={updStatus === 'checking' || updStatus === 'downloading'}
            onPress={() => void useUpdater.getState().checkForUpdates(false)}
            style={[styles.pillBtn, { backgroundColor: c.surface2, paddingHorizontal: 14 }]}
          >
            <Text style={{ color: c.fg, fontWeight: '700', fontSize: 12 }}>
              {updStatus === 'checking' ? '...' : tx('Проверить', 'Check')}
            </Text>
          </TouchableOpacity>
        </View>
        {Platform.OS === 'android' && (
          <View style={styles.rowBetween}>
            <Text style={{ color: c.fg, fontSize: 14, flex: 1 }}>
              {tx('Автозагрузка обновлений (APK)', 'Auto-download APK updates')}
            </Text>
            <Switch
              value={autoDownloadUpdates}
              trackColor={{ true: c.accent }}
              onValueChange={(v) => useTheme.getState().setAutoDownloadUpdates(v)}
            />
          </View>
        )}
        {updStatus === 'downloading' && (
          <View style={{ height: 5, borderRadius: 3, backgroundColor: c.surface2, overflow: 'hidden' }}>
            <View style={{ height: 5, borderRadius: 3, width: `${updProgress}%`, backgroundColor: c.accent }} />
          </View>
        )}
        {(updStatus === 'available' || updStatus === 'ready') && updVersion && (
          <TouchableOpacity
            onPress={() =>
              updStatus === 'ready' || Platform.OS === 'ios'
                ? void useUpdater.getState().installUpdate()
                : void useUpdater.getState().downloadUpdate()
            }
            style={[styles.pillBtn, { backgroundColor: c.accent, flexDirection: 'row', gap: 6, height: 38 }]}
          >
            <Download size={15} color={c.onAccent} />
            <Text style={{ color: c.onAccent, fontWeight: '800', fontSize: 13 }}>
              {updStatus === 'ready'
                ? tx('Установить v{0}', 'Install v{0}', updVersion)
                : Platform.OS === 'android'
                  ? tx('Скачать v{0}', 'Download v{0}', updVersion)
                  : tx('Обновить до v{0}', 'Update to v{0}', updVersion)}
            </Text>
          </TouchableOpacity>
        )}
        {updateSummary && <Text style={{ color: c.accent, fontSize: 12 }}>{updateSummary}</Text>}
        <TouchableOpacity onPress={() => void Linking.openURL('https://soundhubapp.com/')}>
          <Text style={{ color: c.muted, fontSize: 12, textDecorationLine: 'underline' }}>
            https://soundhubapp.com/
          </Text>
        </TouchableOpacity>
      </View>
      )}
        </>
      )
      )}
    </ScrollView>
  )
}

const styles = StyleSheet.create({
  subHeader: { flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 14 },
  menuCard: { borderRadius: 18, borderWidth: 1, overflow: 'hidden' },
  menuRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 12, paddingVertical: 11 },
  menuIcon: { width: 34, height: 34, borderRadius: 11, alignItems: 'center', justifyContent: 'center' },
  root: { flex: 1, paddingHorizontal: 14, paddingTop: 14 },
  label: { fontSize: 16, fontWeight: '600', marginBottom: 10, marginTop: 16 },
  card: { padding: 14, borderRadius: 18, borderWidth: 1, marginBottom: 6 },
  rowBetween: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 },
  langBtn: { flexGrow: 1, minWidth: '30%', height: 40, borderRadius: 8, alignItems: 'center', justifyContent: 'center' },
  pillBtn: { height: 34, minWidth: 34, borderRadius: 99, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 10 },
  presetCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 13,
    borderRadius: 8,
    borderWidth: 2
  },
  swatch: { width: 36, height: 36, borderRadius: 18 }
})
