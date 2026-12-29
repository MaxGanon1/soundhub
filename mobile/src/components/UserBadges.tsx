import { tx } from '../lib/i18n'
import { Crown, Gem, Shield, Zap } from 'lucide-react-native'
import React from 'react'
import { Image, StyleSheet, Text, TouchableOpacity, View } from 'react-native'
import { appAlert } from '../store/dialog'
import Svg, { Circle, Defs, LinearGradient, Path, Rect, Stop } from 'react-native-svg'
import { resolveGiftImageSource } from '../lib/giftAssets'
import type { UserBadge } from '../types'

const BADGE_ORDER: UserBadge[] = ['owner', 'boss', 'rich', 'vip', 'mod']

const BADGE_META: Record<
  UserBadge,
  { title: string; tipRu: string; tipEn: string; bg: string; iconColor: string; ring: string }
> = {
  owner: {
    title: 'Owner',
    tipRu: 'Owner — Создатель SoundHub',
    tipEn: 'Owner — SoundHub Creator',
    bg: '#b45309',
    iconColor: '#fef08a',
    ring: '#fde047'
  },
  boss: {
    title: 'BOSS',
    tipRu: 'BOSS — Топ-спонсор SoundHub (от $10)',
    tipEn: 'BOSS — Top Sponsor ($10+)',
    bg: '#dc2626',
    iconColor: '#fef08a',
    ring: '#fca5a5'
  },
  vip: {
    title: 'VIP',
    tipRu: 'VIP — Поддержал SoundHub (от $5)',
    tipEn: 'VIP — SoundHub Supporter ($5+)',
    bg: '#f59e0b',
    iconColor: '#111111',
    ring: '#fde68a'
  },
  rich: {
    title: 'Богач',
    tipRu: 'Богач — Легенда Маркета SoundHub',
    tipEn: 'Rich — SoundHub Market Legend',
    bg: '#10b981',
    iconColor: '#fef08a',
    ring: '#fde047'
  },
  mod: {
    title: 'Mod',
    tipRu: 'Mod — Модератор SoundHub',
    tipEn: 'Mod — SoundHub Moderator',
    bg: '#0284c7',
    iconColor: '#ffffff',
    ring: '#7dd3fc'
  }
}

export function EquippedGiftBadge({
  imageKey,
  imageData,
  title,
  serial,
  size = 'sm'
}: {
  imageKey?: string | null
  imageData?: string | null
  title?: string | null
  serial?: number | null
  size?: 'xs' | 'sm' | 'md'
}): JSX.Element | null {
  const src = resolveGiftImageSource(imageKey, imageData)
  if (!src) return null
  const dim = size === 'xs' ? 18 : size === 'md' ? 28 : 22
  const label = `${title || 'Подарок'}${serial ? ` #${serial}` : ''}`
  return (
    <TouchableOpacity
      activeOpacity={0.75}
      onPress={() => appAlert(label, 'Коллекционный подарок SoundHub', [{ text: 'Понятно' }], <Image source={src} style={{ width: 120, height: 120 }} resizeMode="contain" />)}
      style={{ width: dim, height: dim, alignItems: 'center', justifyContent: 'center' }}
    >
      <Image source={src} style={{ width: dim, height: dim }} resizeMode="contain" />
    </TouchableOpacity>
  )
}

function BadgeIcon({ badge, size }: { badge: UserBadge; size: number }): JSX.Element {
  const color = BADGE_META[badge].iconColor
  if (badge === 'rich') return <Gem size={size} color={color} />
  const Icon = badge === 'vip' ? Zap : badge === 'mod' ? Shield : Crown
  return <Icon size={size} color={color} fill={color} />
}

export function BadgeList({
  badges,
  size = 'sm',
  ru = true
}: {
  badges?: UserBadge[] | null
  size?: 'xs' | 'sm' | 'md'
  ru?: boolean
}): JSX.Element | null {
  if (!badges || badges.length === 0) return null
  const uniq = BADGE_ORDER.filter((b) => badges.includes(b))
  if (uniq.length === 0) return null

  const dim = size === 'xs' ? 16 : size === 'md' ? 24 : 20
  const iconPx = size === 'xs' ? 9 : size === 'md' ? 13 : 11

  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
      {uniq.map((b) => {
        const meta = BADGE_META[b]
        const tip = tx(meta.tipRu, meta.tipEn)
        return (
          <TouchableOpacity
            key={b}
            activeOpacity={0.75}
            onPress={() =>
              appAlert(
                meta.title,
                tip.split(' — ')[1] ?? tip,
                [{ text: tx('Понятно', 'OK') }],
                <View style={{ width: 84, height: 84, borderRadius: 42, backgroundColor: meta.bg, borderWidth: 3, borderColor: meta.ring, alignItems: 'center', justifyContent: 'center' }}>
                  <BadgeIcon badge={b} size={42} />
                </View>
              )
            }
            style={{
              width: dim,
              height: dim,
              borderRadius: dim / 2,
              backgroundColor: meta.bg,
              borderWidth: 1,
              borderColor: meta.ring,
              alignItems: 'center',
              justifyContent: 'center'
            }}
          >
            <BadgeIcon badge={b} size={iconPx} />
          </TouchableOpacity>
        )
      })}
    </View>
  )
}

export function BossCrownSvg({ width }: { width: number }): JSX.Element {
  const height = Math.round(width * 0.62)
  return (
    <Svg width={width} height={height} viewBox="0 0 64 40">
      <Defs>
        <LinearGradient id="mBossCrown" x1="0" y1="0" x2="64" y2="40">
          <Stop offset="0%" stopColor="#ff4d4d" />
          <Stop offset="50%" stopColor="#dc2626" />
          <Stop offset="100%" stopColor="#f59e0b" />
        </LinearGradient>
      </Defs>
      <Path
        d="M6 34L2 10L18 20L32 4L46 20L62 10L58 34H6Z"
        fill="url(#mBossCrown)"
        stroke="#fef08a"
        strokeWidth="2.5"
        strokeLinejoin="round"
      />
      <Rect x="6" y="31" width="52" height="5" rx="2.5" fill="#7f1d1d" stroke="#fde047" strokeWidth="1.4" />
      <Circle cx="32" cy="23" r="3.4" fill="#fef08a" />
      <Circle cx="17" cy="26" r="2.2" fill="#fee2e2" />
      <Circle cx="47" cy="26" r="2.2" fill="#fee2e2" />
    </Svg>
  )
}

export function FramedAvatar({
  src,
  name,
  size = 40,
  badges,
  ringColor
}: {
  src?: string
  name: string
  size?: number
  badges?: UserBadge[] | null
  ringColor?: string
}): JSX.Element {
  const hasBoss = Boolean(badges?.includes('boss'))
  const crownW = Math.max(22, Math.round(size * 0.62))
  const crownTop = -Math.round(size * 0.26)
  const borderCol = hasBoss ? '#ef4444' : ringColor || 'rgba(255,255,255,0.16)'
  const borderW = hasBoss ? 3 : ringColor ? 2 : 1

  return (
    <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>
      {hasBoss && (
        <View style={{ position: 'absolute', top: crownTop, zIndex: 10 }} pointerEvents="none">
          <BossCrownSvg width={crownW} />
        </View>
      )}
      {src ? (
        <Image
          source={{ uri: src }}
          style={{
            width: size,
            height: size,
            borderRadius: size / 2,
            borderWidth: borderW,
            borderColor: borderCol
          }}
        />
      ) : (
        <View
          style={[
            styles.fallback,
            {
              width: size,
              height: size,
              borderRadius: size / 2,
              borderWidth: borderW,
              borderColor: borderCol,
              backgroundColor: ringColor || '#7c3aed'
            }
          ]}
        >
          <Text style={{ color: '#fff', fontWeight: '900', fontSize: Math.round(size * 0.38) }}>
            {(name.trim()[0] || '?').toUpperCase()}
          </Text>
        </View>
      )}
    </View>
  )
}

export function isBanActive(until?: string | null): boolean {
  if (!until) return false
  const ms = new Date(until).getTime()
  return Number.isFinite(ms) && ms > Date.now()
}

export function formatBanUntil(until?: string | null, ru = true): string {
  if (!until) return ''
  const d = new Date(until)
  if (Number.isNaN(d.getTime())) return ''
  if (d.getUTCFullYear() >= 2090) return tx('навсегда', 'forever')
  const dd = String(d.getDate()).padStart(2, '0')
  const mm = String(d.getMonth() + 1).padStart(2, '0')
  const hh = String(d.getHours()).padStart(2, '0')
  const mi = String(d.getMinutes()).padStart(2, '0')
  return `${dd}.${mm}.${d.getFullYear()} ${hh}:${mi}`
}

const styles = StyleSheet.create({
  fallback: { alignItems: 'center', justifyContent: 'center' }
})
