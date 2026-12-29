import { tx } from '@renderer/lib/i18n'
import { Crown, Gem, Shield, Zap } from 'lucide-react'
import type { UserBadge } from '@shared/types'
import { cx } from '@renderer/lib/format'
import { resolveGiftImage } from '@renderer/lib/giftAssets'

const BADGE_ORDER: UserBadge[] = ['owner', 'boss', 'rich', 'vip', 'mod']

const BADGE_META: Record<
  UserBadge,
  { label: string; tipRu: string; tipEn: string; bg: string; iconColor: string; ring: string }
> = {
  owner: {
    label: 'Owner',
    tipRu: 'Owner — Создатель SoundHub',
    tipEn: 'Owner — SoundHub Creator',
    bg: 'bg-gradient-to-br from-amber-400 via-yellow-500 to-purple-600 shadow-[0_0_8px_rgba(250,204,21,0.55)]',
    iconColor: 'text-white',
    ring: 'ring-amber-300/60'
  },
  boss: {
    label: 'BOSS',
    tipRu: 'BOSS — Топ-спонсор SoundHub (от $10)',
    tipEn: 'BOSS — Top Sponsor ($10+)',
    bg: 'bg-gradient-to-br from-red-500 via-rose-600 to-red-800 shadow-[0_0_10px_rgba(239,68,68,0.75)]',
    iconColor: 'text-yellow-100',
    ring: 'ring-red-300/75'
  },
  vip: {
    label: 'VIP',
    tipRu: 'VIP — Поддержал SoundHub (от $5)',
    tipEn: 'VIP — SoundHub Supporter ($5+)',
    bg: 'bg-gradient-to-br from-amber-300 via-yellow-400 to-orange-500 shadow-[0_0_8px_rgba(251,191,36,0.6)]',
    iconColor: 'text-black',
    ring: 'ring-amber-200/70'
  },
  rich: {
    label: 'Rich',
    tipRu: 'Богач — Легенда Маркета SoundHub',
    tipEn: 'Rich — SoundHub Market Legend',
    bg: 'bg-gradient-to-br from-emerald-300 via-yellow-300 to-amber-500 shadow-[0_0_10px_rgba(52,211,153,0.65)]',
    iconColor: 'text-emerald-950',
    ring: 'ring-emerald-200/80'
  },
  mod: {
    label: 'Mod',
    tipRu: 'Mod — Модератор SoundHub',
    tipEn: 'Mod — SoundHub Moderator',
    bg: 'bg-gradient-to-br from-cyan-400 to-blue-600 shadow-[0_0_8px_rgba(34,211,238,0.5)]',
    iconColor: 'text-white',
    ring: 'ring-cyan-200/60'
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
  const src = resolveGiftImage(imageKey, imageData)
  if (!src) return null
  const dim = size === 'xs' ? 'h-5 w-5' : size === 'md' ? 'h-8 w-8' : 'h-6 w-6'
  const tip = `${title || 'Подарок'}${serial ? ` #${serial}` : ''}`
  return (
    <span
      title={tip}
      className={cx(
        'group/giftbadge relative inline-grid shrink-0 cursor-help place-items-center transition-transform hover:z-[120] hover:scale-125',
        dim
      )}
    >
      <img
        src={src}
        alt={tip}
        className="h-full w-full object-contain drop-shadow-[0_0_6px_rgba(168,85,247,0.55)]"
      />
      <span className="pointer-events-none absolute bottom-full left-1/2 z-[130] mb-2 -translate-x-1/2 whitespace-nowrap rounded-lg border border-amber-300/30 bg-[#121218]/95 px-2.5 py-1 text-[11px] font-bold text-amber-200 opacity-0 shadow-xl transition-opacity duration-150 group-hover/giftbadge:opacity-100">
        {tip}
      </span>
    </span>
  )
}

export function BadgeList({
  badges,
  size = 'sm',
  ru = true,
  className
}: {
  badges?: UserBadge[] | null
  size?: 'xs' | 'sm' | 'md'
  ru?: boolean
  className?: string
}): JSX.Element | null {
  if (!badges || badges.length === 0) return null
  const uniq = BADGE_ORDER.filter((b) => badges.includes(b))
  if (uniq.length === 0) return null

  const dim = size === 'xs' ? 'h-4 w-4' : size === 'md' ? 'h-6 w-6' : 'h-5 w-5'
  const iconPx = size === 'xs' ? 9 : size === 'md' ? 13 : 11

  return (
    <span className={cx('inline-flex shrink-0 items-center gap-1 align-middle', className)}>
      {uniq.map((b) => {
        const meta = BADGE_META[b]
        const tip = ru ? meta.tipRu : meta.tipEn
        return (
          <span
            key={b}
            title={tip}
            className={cx(
              'group/badge relative inline-grid shrink-0 cursor-help place-items-center rounded-full ring-1 transition-transform hover:z-[120] hover:scale-110',
              dim,
              meta.bg,
              meta.iconColor,
              meta.ring
            )}
          >
            {b === 'vip' ? (
              <Zap size={iconPx} strokeWidth={2.6} fill="currentColor" />
            ) : b === 'rich' ? (
              <Gem size={iconPx} strokeWidth={2.4} />
            ) : b === 'mod' ? (
              <Shield size={iconPx} strokeWidth={2.4} fill="currentColor" />
            ) : (
              <Crown size={iconPx} strokeWidth={2.3} fill="currentColor" />
            )}
            <span className="pointer-events-none absolute bottom-full left-1/2 z-[130] mb-2 -translate-x-1/2 whitespace-nowrap rounded-lg border border-white/15 bg-[#121218]/95 px-2.5 py-1 text-[11px] font-bold text-white opacity-0 shadow-xl transition-opacity duration-150 group-hover/badge:opacity-100">
              {tip}
            </span>
          </span>
        )
      })}
    </span>
  )
}

export function BossCrownSvg({ width }: { width: number }): JSX.Element {
  return (
    <svg
      width={width}
      height={Math.round(width * 0.62)}
      viewBox="0 0 64 40"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className="drop-shadow-[0_2px_6px_rgba(239,68,68,0.85)]"
    >
      <defs>
        <linearGradient id="bossCrownGrad" x1="0" y1="0" x2="64" y2="40" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#ff4d4d" />
          <stop offset="50%" stopColor="#dc2626" />
          <stop offset="100%" stopColor="#f59e0b" />
        </linearGradient>
      </defs>
      <path
        d="M6 34L2 10L18 20L32 4L46 20L62 10L58 34H6Z"
        fill="url(#bossCrownGrad)"
        stroke="#fef08a"
        strokeWidth="2.5"
        strokeLinejoin="round"
      />
      <rect x="6" y="31" width="52" height="5" rx="2.5" fill="#7f1d1d" stroke="#fde047" strokeWidth="1.4" />
      <circle cx="32" cy="23" r="3.4" fill="#fef08a" />
      <circle cx="17" cy="26" r="2.2" fill="#fee2e2" />
      <circle cx="47" cy="26" r="2.2" fill="#fee2e2" />
    </svg>
  )
}

export function FramedAvatar({
  src,
  name,
  size = 40,
  badges,
  ringColor,
  className
}: {
  src?: string
  name: string
  size?: number
  badges?: UserBadge[] | null
  ringColor?: string
  className?: string
}): JSX.Element {
  const hasBoss = Boolean(badges?.includes('boss'))
  const crownWidth = Math.max(20, Math.round(size * 0.62))
  const crownTop = -Math.round(size * 0.25)

  const ringStyle: React.CSSProperties | undefined = hasBoss
    ? {
        boxShadow:
          '0 0 0 2.5px #ef4444, 0 0 0 4.5px rgba(250,204,21,0.75), 0 0 18px rgba(239,68,68,0.55)'
      }
    : ringColor
      ? { boxShadow: `0 0 0 2.5px ${ringColor}` }
      : undefined

  return (
    <div
      className={cx('relative inline-flex shrink-0 items-center justify-center', className)}
      style={{ width: size, height: size }}
    >
      {hasBoss && (
        <span
          className="pointer-events-none absolute left-1/2 z-20 -translate-x-1/2"
          style={{ top: crownTop }}
          aria-hidden="true"
        >
          <BossCrownSvg width={crownWidth} />
        </span>
      )}
      {src ? (
        <img
          src={src}
          alt={name}
          className={cx(
            'h-full w-full rounded-full object-cover',
            !hasBoss && 'ring-2 ring-canvas'
          )}
          style={ringStyle}
        />
      ) : (
        <div
          className={cx(
            'grid h-full w-full place-items-center rounded-full bg-gradient-to-br from-accent/85 to-purple-500/85 font-black text-white',
            !hasBoss && 'ring-2 ring-canvas'
          )}
          style={{ fontSize: Math.round(size * 0.4), ...ringStyle }}
        >
          {(name.trim()[0] || '?').toUpperCase()}
        </div>
      )}
    </div>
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
  const yyyy = d.getFullYear()
  const hh = String(d.getHours()).padStart(2, '0')
  const mi = String(d.getMinutes()).padStart(2, '0')
  return `${dd}.${mm}.${yyyy} ${hh}:${mi}`
}
