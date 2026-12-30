import { streakVisible } from '@shared/streak'
import { tx } from '@renderer/lib/i18n'
import { useEffect, useRef, useState } from 'react'
import {
  ArrowLeft,
  Camera,
  Gift,
  ImagePlus,
  Loader2,
  Lock,
  MessageCircle,
  Palette,
  Play,
  Plus,
  Save,
  Search,
  Send,
  Sparkles,
  Trash2,
  UserPlus,
  X
} from 'lucide-react'
import type { FavoriteArtist, ProfileComment, ProfilePageData } from '@shared/types'
import { Cover, Eq } from './ui'
import { ImageCropModal } from './ImageCropModal'
import { BadgeList, EquippedGiftBadge, formatBanUntil, FramedAvatar, isBanActive } from './UserBadges'
import { cx } from '@renderer/lib/format'
import { resolveGiftImage } from '@renderer/lib/giftAssets'
import { useT } from '@renderer/lib/i18n'
import { useLibrary } from '@renderer/store/library'
import { usePlayer } from '@renderer/store/player'
import { syncRecap } from '@renderer/store/recap'
import { activityToTrack, useSocial } from '@renderer/store/social'
import { toast, useUI } from '@renderer/store/ui'

const BANNER_PRESETS: { id: string; label: string; gradient: string }[] = [
  { id: 'purple', label: 'Neon Purple', gradient: 'linear-gradient(135deg, #4c1d95 0%, #9333ea 48%, #0f0a1e 100%)' },
  { id: 'cyber', label: 'Cyber Blue', gradient: 'linear-gradient(135deg, #0c4a6e 0%, #06b6d4 52%, #091326 100%)' },
  { id: 'sunset', label: 'Sunset', gradient: 'linear-gradient(135deg, #7c2d12 0%, #f97316 45%, #ec4899 100%)' },
  { id: 'emerald', label: 'Emerald', gradient: 'linear-gradient(135deg, #064e3b 0%, #10b981 52%, #071311 100%)' },
  { id: 'sakura', label: 'Sakura', gradient: 'linear-gradient(135deg, #831843 0%, #f472b6 55%, #3b0764 100%)' },
  { id: 'aurora', label: 'Aurora', gradient: 'linear-gradient(135deg, #312e81 0%, #22d3ee 48%, #4ade80 100%)' },
  { id: 'midnight', label: 'Midnight', gradient: 'linear-gradient(135deg, #09090b 0%, #27272a 50%, #18181b 100%)' },
  { id: 'gold', label: 'Gold', gradient: 'linear-gradient(135deg, #78350f 0%, #facc15 55%, #1c1917 100%)' }
]

const PROFILE_ACCENTS = ['#a855f7', '#1ed760', '#22d3ee', '#ff7a1a', '#f472b6', '#facc15']

function getBannerStyle(preset?: string, bannerData?: string): React.CSSProperties {
  if (bannerData) {
    return {
      backgroundImage: `linear-gradient(to bottom, rgba(0,0,0,0), rgba(0,0,0,0.28)), url("${bannerData}")`,
      backgroundSize: 'cover',
      backgroundPosition: 'center'
    }
  }
  const found = BANNER_PRESETS.find((p) => p.id === preset) ?? BANNER_PRESETS[0]
  return { backgroundImage: found.gradient }
}

async function compressImageToWebP(file: File, w: number, h: number, maxLen: number): Promise<string> {
  const bitmap = await createImageBitmap(file)
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('Canvas not available')
  const srcRatio = bitmap.width / bitmap.height
  const dstRatio = w / h
  let sx = 0
  let sy = 0
  let sw = bitmap.width
  let sh = bitmap.height
  if (srcRatio > dstRatio) {
    sw = bitmap.height * dstRatio
    sx = (bitmap.width - sw) / 2
  } else {
    sh = bitmap.width / dstRatio
    sy = (bitmap.height - sh) / 2
  }
  ctx.drawImage(bitmap, sx, sy, sw, sh, 0, 0, w, h)
  bitmap.close()
  let out = canvas.toDataURL('image/webp', 0.84)
  if (!out.startsWith('data:image/webp;base64,') || out.length > maxLen) {
    out = canvas.toDataURL('image/webp', 0.56)
  }
  if (!out.startsWith('data:image/webp;base64,') || out.length > maxLen) {
    out = canvas.toDataURL('image/webp', 0.36)
  }
  return out
}

function fmtCommentTime(iso: string): string {
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return ''
  const dd = String(d.getDate()).padStart(2, '0')
  const mm = String(d.getMonth() + 1).padStart(2, '0')
  const hh = String(d.getHours()).padStart(2, '0')
  const mi = String(d.getMinutes()).padStart(2, '0')
  return `${dd}.${mm} ${hh}:${mi}`
}

function ProfileAvatar({
  src,
  name,
  size = 40,
  ringColor
}: {
  src?: string
  name: string
  size?: number
  ringColor?: string
}): JSX.Element {
  const ringStyle = ringColor ? { boxShadow: `0 0 0 3px ${ringColor}` } : undefined
  if (src) {
    return (
      <img
        src={src}
        alt={name}
        className="shrink-0 rounded-full object-cover ring-2 ring-canvas"
        style={{ width: size, height: size, ...ringStyle }}
      />
    )
  }
  const initial = (name.trim()[0] || '?').toUpperCase()
  return (
    <div
      className="grid shrink-0 place-items-center rounded-full bg-gradient-to-br from-accent/85 to-purple-500/85 font-black text-white ring-2 ring-canvas"
      style={{ width: size, height: size, fontSize: Math.round(size * 0.4), ...ringStyle }}
    >
      {initial}
    </div>
  )
}

export function UserProfileView({
  userId,
  onOpenProfile,
  onOpenChat,
  onBack
}: {
  userId: string
  onOpenProfile: (uid: string) => void
  onOpenChat: (uid: string) => void
  onBack?: () => void
}): JSX.Element {
  const { lang } = useT()
  const ru = lang === 'ru'

  const status = useSocial((s) => s.status)
  const friends = useSocial((s) => s.friends)
  const streaks = useSocial((s) => s.streaks)
  const incoming = useSocial((s) => s.incoming)
  const outgoing = useSocial((s) => s.outgoing)
  const { setStatus, refreshFriends } = useSocial.getState()
  const navigate = useUI((s) => s.navigate)

  const me = status?.profile
  const isSelf = Boolean(me && me.id === userId)
  const bestStreak = Math.max(0, ...Object.values(streaks).map((x) => x.best))

  const [data, setData] = useState<ProfilePageData | null>(null)
  const [loading, setLoading] = useState(true)
  const [editing, setEditing] = useState(false)
  const [saving, setSaving] = useState(false)

  // Editor state
  const [draftName, setDraftName] = useState('')
  const [draftStatus, setDraftStatus] = useState('')
  const [draftBio, setDraftBio] = useState('')
  const [draftPreset, setDraftPreset] = useState('purple')
  const [draftAccent, setDraftAccent] = useState<string>('#a855f7')
  const [draftFavs, setDraftFavs] = useState<FavoriteArtist[]>([])
  const [artistQuery, setArtistQuery] = useState('')
  const [artistResults, setArtistResults] = useState<FavoriteArtist[]>([])
  const [searchingArtist, setSearchingArtist] = useState(false)

  // Comment state
  const [commentText, setCommentText] = useState('')
  const [postingComment, setPostingComment] = useState(false)
  const [myAliasDraft, setMyAliasDraft] = useState('')
  const [savingMyAliases, setSavingMyAliases] = useState(false)
  const [selectedGift, setSelectedGift] = useState<NonNullable<ProfilePageData['gifts']>[number] | null>(null)
  const [equippingGift, setEquippingGift] = useState(false)

  // Interactive cropper state
  const [cropDraft, setCropDraft] = useState<{ file: File; mode: 'avatar' | 'banner' } | null>(null)

  const avatarInputRef = useRef<HTMLInputElement>(null)
  const bannerInputRef = useRef<HTMLInputElement>(null)

  const loadProfile = async (): Promise<void> => {
    setLoading(true)
    try {
      const res = await window.soundhub.social.getUserProfile(userId)
      setData(res)
      if (me && res.profile.id === me.id) {
        setDraftName(res.profile.displayName)
        setDraftStatus(res.profile.statusText ?? '')
        setDraftBio(res.profile.bio ?? '')
        setDraftPreset(res.profile.bannerPreset ?? 'purple')
        setDraftAccent(res.profile.profileAccent ?? '#a855f7')
        setDraftFavs(res.profile.favoriteArtists ?? [])
      }
    } catch (e) {
      toast((e as Error).message, 'error')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    setEditing(false)
    setCommentText('')
    void loadProfile()
  }, [userId])

  const handleAvatarUpload = (file: File | undefined): void => {
    if (!file) return
    setCropDraft({ file, mode: 'avatar' })
  }

  const handleBannerUpload = (file: File | undefined): void => {
    if (!file) return
    setCropDraft({ file, mode: 'banner' })
  }

  const handleConfirmCrop = async (webpDataUrl: string): Promise<void> => {
    const mode = cropDraft?.mode
    if (!mode) return
    setSaving(true)
    try {
      const patch = mode === 'avatar' ? { avatarData: webpDataUrl } : { bannerData: webpDataUrl }
      const prof = await window.soundhub.social.updateProfile(patch)
      if (status) setStatus({ ...status, profile: prof })
      setData((prev) => (prev ? { ...prev, profile: prof } : prev))
      setCropDraft(null)
      toast(
        mode === 'avatar'
          ? tx('Аватарка обновлена (EXIF удалены)', 'Avatar updated')
          : tx('Баннер обновлён', 'Banner updated'),
        'success'
      )
    } catch (e) {
      toast((e as Error).message, 'error')
    } finally {
      setSaving(false)
    }
  }

  const handleRemoveBanner = async (): Promise<void> => {
    setSaving(true)
    try {
      const prof = await window.soundhub.social.updateProfile({ bannerData: null })
      if (status) setStatus({ ...status, profile: prof })
      setData((prev) => (prev ? { ...prev, profile: prof } : prev))
      toast(tx('Баннер сброшен на градиент', 'Banner reset to gradient'), 'info')
    } catch (e) {
      toast((e as Error).message, 'error')
    } finally {
      setSaving(false)
    }
  }

  const handleSave = async (): Promise<void> => {
    setSaving(true)
    try {
      const prof = await window.soundhub.social.updateProfile({
        displayName: draftName,
        statusText: draftStatus,
        bio: draftBio,
        bannerPreset: draftPreset,
        profileAccent: draftAccent,
        favoriteArtists: draftFavs
      })
      if (status) setStatus({ ...status, profile: prof })
      setData((prev) => (prev ? { ...prev, profile: prof } : prev))
      setEditing(false)
      toast(tx('Профиль сохранён!', 'Profile saved!'), 'success')
    } catch (e) {
      toast((e as Error).message, 'error')
    } finally {
      setSaving(false)
    }
  }

  const pullTopArtistsFromLibrary = (): void => {
    const lib = useLibrary.getState()
    const counts = new Map<string, { count: number; cover?: string; id?: string }>()
    for (const id of lib.likedIds.slice(0, 80)) {
      const tr = lib.byId[id] ?? lib.remoteTracks[id]
      if (!tr?.artist) continue
      const primary = tr.artist.split(/[,&]| feat\.? /i)[0]?.trim()
      if (!primary || primary.length < 2) continue
      const prev = counts.get(primary)
      counts.set(primary, {
        count: (prev?.count ?? 0) + 1,
        cover: prev?.cover ?? tr.cover,
        id: prev?.id ?? tr.artistId
      })
    }
    const top = [...counts.entries()]
      .sort((a, b) => b[1].count - a[1].count)
      .slice(0, 8)
      .map(([name, info]) => ({ name, cover: info.cover, id: info.id }))
    if (!top.length) {
      toast(tx('Сначала лайкни пару треков', 'Like a few tracks first'), 'info')
      return
    }
    const merged: FavoriteArtist[] = [...draftFavs]
    const seen = new Set(merged.map((a) => a.name.toLowerCase()))
    for (const a of top) {
      if (merged.length >= 8) break
      if (seen.has(a.name.toLowerCase())) continue
      seen.add(a.name.toLowerCase())
      merged.push(a)
    }
    setDraftFavs(merged)
    toast(tx('Подтянули исполнителей из твоих лайков', 'Pulled top artists from likes'), 'success')
  }

  const handleArtistSearch = async (): Promise<void> => {
    const q = artistQuery.trim()
    if (q.length < 2) return
    setSearchingArtist(true)
    try {
      const res = await window.soundhub.search.online({
        query: q,
        sources: ['soundcloud', 'youtube'],
        limit: 6
      })
      const found: FavoriteArtist[] = []
      const seen = new Set<string>()
      for (const ar of res.artists ?? []) {
        const key = ar.name.toLowerCase()
        if (seen.has(key)) continue
        seen.add(key)
        found.push({ name: ar.name, cover: ar.cover, id: ar.id })
      }
      for (const tr of res.tracks ?? []) {
        const primary = tr.artist.split(/[,&]| feat\.? /i)[0]?.trim()
        if (!primary) continue
        const key = primary.toLowerCase()
        if (seen.has(key)) continue
        seen.add(key)
        found.push({ name: primary, cover: tr.cover, id: tr.artistId })
      }
      setArtistResults(found.slice(0, 6))
    } catch (e) {
      toast((e as Error).message, 'error')
    } finally {
      setSearchingArtist(false)
    }
  }

  const addFavArtist = (a: FavoriteArtist): void => {
    const name = a.name.trim()
    if (!name) return
    if (draftFavs.length >= 8) {
      toast(tx('Максимум 8 любимых исполнителей', 'Max 8 favorite artists'), 'info')
      return
    }
    if (draftFavs.some((x) => x.name.toLowerCase() === name.toLowerCase())) return
    setDraftFavs((prev) => [...prev, { name, cover: a.cover, id: a.id }])
  }

  const handlePostComment = async (): Promise<void> => {
    const text = commentText.trim()
    if (!text) return
    setPostingComment(true)
    try {
      const created = await window.soundhub.social.addProfileComment(userId, text)
      setData((prev) => (prev ? { ...prev, comments: [created, ...prev.comments] } : prev))
      setCommentText('')
    } catch (e) {
      toast((e as Error).message, 'error')
    } finally {
      setPostingComment(false)
    }
  }

  const handleDeleteComment = async (comment: ProfileComment): Promise<void> => {
    try {
      await window.soundhub.social.deleteProfileComment(comment.id)
      setData((prev) =>
        prev ? { ...prev, comments: prev.comments.filter((c) => c.id !== comment.id) } : prev
      )
    } catch (e) {
      toast((e as Error).message, 'error')
    }
  }

  if (loading || !data) {
    return (
      <div className="grid flex-1 place-items-center py-20 text-sm text-muted">
        <div className="flex items-center gap-2">
          <Loader2 size={18} className="animate-spin text-accent" />
          {tx('Загружаем профиль…', 'Loading profile…')}
        </div>
      </div>
    )
  }

  const profile = data.profile
  const accentColor = (editing ? draftAccent : profile.profileAccent) || '#a855f7'
  const activePreset = editing ? draftPreset : profile.bannerPreset
  const liveTrack = data.activity?.isPlaying ? activityToTrack(data.activity) : null
  const isFriend = friends.some((f) => f.profile.id === profile.id)
  const isPending =
    incoming.some((r) => r.profile.id === profile.id) ||
    outgoing.some((r) => r.profile.id === profile.id)
  const favs = editing ? draftFavs : profile.favoriteArtists ?? []
  const profileBannedSelf = isSelf && isBanActive(profile.profileBanUntil)
  const extraUsernames = profile.extraUsernames ?? []

  return (
    <div className="flex-1 space-y-8 overflow-y-auto pb-10">
      {/* Top Hero Card with Banner */}
      <section className="card mx-6 mt-5 overflow-hidden !rounded-[24px]">
        <div
          className="relative h-[190px] w-full overflow-hidden"
          style={getBannerStyle(activePreset, profile.bannerData)}
        >
          <div
            className="pointer-events-none absolute inset-0"
            style={{
              background: `radial-gradient(circle at 80% 20%, ${accentColor}38, transparent 55%)`
            }}
          />
          {onBack && (
            <button
              onClick={onBack}
              className="absolute left-4 top-4 flex h-9 items-center gap-1.5 rounded-full bg-black/45 px-3.5 text-xs font-bold text-white backdrop-blur transition hover:bg-black/65"
            >
              <ArrowLeft size={14} /> {tx('Назад', 'Back')}
            </button>
          )}
          {isSelf && (
            <div className="absolute right-4 top-4 flex items-center gap-2">
              <button
                onClick={() => bannerInputRef.current?.click()}
                className="flex h-8 items-center gap-1.5 rounded-full bg-black/50 px-3 text-[11px] font-bold text-white backdrop-blur transition hover:bg-black/70"
              >
                <ImagePlus size={13} /> {tx('Свой баннер', 'Banner')}
              </button>
              {profile.bannerData && (
                <button
                  onClick={() => void handleRemoveBanner()}
                  title={tx('Убрать картинку баннера', 'Remove banner')}
                  className="grid h-8 w-8 place-items-center rounded-full bg-black/50 text-white backdrop-blur transition hover:bg-red-500/70"
                >
                  <X size={13} />
                </button>
              )}
              <input
                ref={bannerInputRef}
                type="file"
                accept="image/*"
                hidden
                onChange={(e) => {
                  void handleBannerUpload(e.target.files?.[0])
                  e.target.value = ''
                }}
              />
            </div>
          )}
        </div>

        <div className="relative px-6 pb-6">
          <div className="-mt-14 flex flex-wrap items-end justify-between gap-4">
            <div className="relative">
              <FramedAvatar
                src={profile.avatarData}
                name={profile.displayName}
                size={112}
                badges={profile.badges}
                ringColor={accentColor}
              />
              {isSelf && !profileBannedSelf && (
                <>
                  <button
                    onClick={() => avatarInputRef.current?.click()}
                    title={tx('Загрузить и обрезать аватарку', 'Upload & crop avatar')}
                    className="absolute -right-1 bottom-0 z-10 grid h-8 w-8 place-items-center rounded-full bg-surface2 text-fg ring-[3px] ring-surface transition hover:brightness-125"
                  >
                    <Camera size={14} />
                  </button>
                  <input
                    ref={avatarInputRef}
                    type="file"
                    accept="image/*"
                    hidden
                    onChange={(e) => {
                      handleAvatarUpload(e.target.files?.[0])
                      e.target.value = ''
                    }}
                  />
                </>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2 pt-2">
              {isSelf ? (
                <>
                  <button
                    onClick={() => setEditing((v) => !v)}
                    style={editing ? { backgroundColor: accentColor, color: '#0b0b0b' } : undefined}
                    className={cx(
                      'flex h-9 items-center gap-1.5 rounded-full px-4 text-xs font-bold transition',
                      editing ? 'shadow-lg' : 'bg-surface2/80 text-fg hover:bg-surface2'
                    )}
                  >
                    <Palette size={14} />
                    {editing
                      ? tx('Закрыть редактор', 'Close editor')
                      : tx('Украсить / Редактировать', 'Customize / Edit')}
                  </button>
                  <button
                    onClick={async () => {
                      await syncRecap().catch(() => undefined) // the last minutes of listening go to the account first
                      const next = await window.soundhub.social.signOut()
                      setStatus(next)
                      toast(tx('Вы вышли из аккаунта', 'Signed out'), 'info')
                    }}
                    className="flex h-9 items-center gap-1.5 rounded-full px-3 text-[13px] font-semibold text-muted transition hover:bg-surface2/50 hover:text-fg"
                  >
                    {tx('Выйти', 'Sign out')}
                  </button>
                </>
              ) : (
                <>
                  {/* the chat is between friends only: for anyone else the button led to an empty screen */}
                  {isFriend && (
                    <button
                      onClick={() => onOpenChat(profile.id)}
                      style={{ backgroundColor: accentColor }}
                      className="flex h-9 items-center gap-1.5 rounded-full px-4 text-xs font-bold text-black shadow transition hover:brightness-110"
                    >
                      <MessageCircle size={14} /> {tx('Написать', 'Message')}
                    </button>
                  )}
                  {!isFriend && !isPending && (
                    <button
                      onClick={async () => {
                        try {
                          await window.soundhub.social.sendFriendRequest(profile.id)
                          await refreshFriends()
                          toast(tx('Заявка отправлена!', 'Request sent!'), 'success')
                        } catch (e) {
                          toast((e as Error).message, 'error')
                        }
                      }}
                      className="flex h-9 items-center gap-1.5 rounded-full bg-surface2/80 px-4 text-xs font-bold text-fg hover:bg-surface2"
                    >
                      <UserPlus size={14} /> {tx('Добавить в друзья', 'Add friend')}
                    </button>
                  )}
                  {isPending && (
                    <span className="rounded-full bg-surface2/60 px-3.5 py-2 text-xs text-muted">
                      {tx('Заявка отправлена', 'Pending')}
                    </span>
                  )}
                </>
              )}
            </div>
          </div>

          <div className="relative z-20 mt-3">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="display text-[26px] leading-tight text-fg">{profile.displayName}</h2>
              <BadgeList badges={profile.badges} size="md" ru={ru} />
              <EquippedGiftBadge
                imageKey={profile.equippedGiftKey}
                imageData={profile.equippedGiftData}
                title={profile.equippedGiftTitle}
                serial={profile.equippedGiftSerial}
                size="md"
              />
              {(profile.statusText || '') && (
                <span
                  className="inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-semibold"
                  style={{ backgroundColor: `${accentColor}24`, color: accentColor }}
                >
                  <Sparkles size={11} /> {profile.statusText}
                </span>
              )}
            </div>
            <div className="mt-1 flex flex-wrap items-center gap-1.5 text-sm text-muted">
              <button
                type="button"
                onClick={() => {
                  void navigator.clipboard.writeText(`@${profile.username}`)
                  toast(tx('Скопировано: @{0}', 'Copied @{0}', profile.username), 'success')
                }}
                className="transition hover:text-fg"
              >
                @{profile.username}
              </button>
              {extraUsernames.map((alias) => (
                <button
                  key={alias}
                  type="button"
                  title={tx('Скопировать дополнительный юзернейм', 'Copy alias')}
                  onClick={() => {
                    void navigator.clipboard.writeText(`@${alias}`)
                    toast(tx('Скопировано: @{0}', 'Copied @{0}', alias), 'success')
                  }}
                  className="transition hover:text-fg"
                >
                  @{alias}
                </button>
              ))}
            </div>
            {profileBannedSelf && (
              <div className="mt-3 rounded-2xl border border-red-500/30 bg-red-500/10 px-4 py-2.5 text-xs text-red-200">
                <b>{tx('Профиль и комментарии временно ограничены', 'Profile & comments restricted')}</b>{' '}
                ({tx('до', 'until')} {formatBanUntil(profile.profileBanUntil, ru)}).
                {profile.profileBanReason ? ` ${tx('Причина', 'Reason')}: ${profile.profileBanReason}.` : ''}{' '}
                <span className="text-red-200/80">
                  {tx('Плеер и музыка работают без ограничений.', 'Music playback is unaffected.')}
                </span>
              </div>
            )}
            {profile.bio && (
              <p className="mt-2.5 max-w-2xl whitespace-pre-wrap text-sm leading-relaxed text-fg/90">
                {profile.bio}
              </p>
            )}

            <div className="mt-4 flex flex-wrap gap-2">
              {(
                [
                  profile.pointsBalance != null && [profile.pointsBalance.toLocaleString('ru-RU'), tx('Поинты', 'Points')],
                  [String((data.gifts ?? []).length), tx('Подарки', 'Gifts')],
                  (isSelf || !profile.hideWall) && [String(data.comments.length), tx('Стена', 'Wall')],
                  !isSelf &&
                    streakVisible(streaks[userId]) && [
                      `${streaks[userId].todayDone ? '🔥' : '⏳'} ${streaks[userId].days}`,
                      tx('Серия с тобой', 'Streak with you')
                    ],
                  isSelf && bestStreak >= 2 && [`🔥 ${bestStreak}`, tx('Рекорд серии', 'Best streak')]
                ].filter(Boolean) as [string, string][]
              ).map(([value, label]) => (
                <div key={label} className="min-w-[92px] rounded-[14px] bg-fg/[0.06] px-4 py-2.5">
                  <div className="text-lg font-black tabular-nums leading-none text-fg">{value}</div>
                  <div className="mt-1 text-[11px] text-muted">{label}</div>
                </div>
              ))}
            </div>
            {liveTrack && (
              <div className="mt-3 flex max-w-md items-center gap-3 rounded-[16px] bg-fg/[0.06] p-2.5 pr-3">
                <Cover
                  src={liveTrack.cover}
                  seed={liveTrack.title}
                  iconSize={14}
                  className="h-10 w-10 shrink-0 rounded-lg"
                />
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5 text-[11px] font-bold text-emerald-400">
                    <Eq paused={false} /> {tx('Сейчас слушает', 'Listening now')}
                  </div>
                  <div className="truncate text-xs font-bold text-fg">
                    {liveTrack.artist} — {liveTrack.title}
                  </div>
                </div>
                <button
                  onClick={() =>
                    usePlayer.getState().playQueue([liveTrack], 0, {
                      name: `${profile.displayName} • Live`
                    })
                  }
                  style={{ backgroundColor: accentColor }}
                  className="grid h-8 w-8 shrink-0 place-items-center rounded-full text-black shadow"
                >
                  <Play size={13} fill="currentColor" className="ml-0.5" />
                </button>
              </div>
            )}
          </div>
        </div>
      </section>

      {/* Inline Profile Customizer */}
      {isSelf && editing && (
        <section className="card mx-6 space-y-5 p-6">
          <h3 className="flex items-center gap-2 text-base font-black text-fg">
            <Palette size={17} style={{ color: accentColor }} />
            {tx('Оформление профиля', 'Customize Profile')}
          </h3>

          <div className="grid gap-4 md:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-semibold text-muted">
                {tx('Отображаемое имя', 'Display name')}
              </label>
              <input
                value={draftName}
                onChange={(e) => setDraftName(e.target.value)}
                maxLength={40}
                className="field h-10 w-full rounded-xl px-3 text-sm outline-none focus:ring-2 focus:ring-accent/50"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-muted">
                {tx('Статус / Настроение (до 80 символов)', 'Status / Mood (max 80)')}
              </label>
              <input
                value={draftStatus}
                onChange={(e) => setDraftStatus(e.target.value)}
                maxLength={80}
                placeholder={tx('Например, на вайбе / в ночной смене', 'e.g. Late night vibes')}
                className="field h-10 w-full rounded-xl px-3 text-sm outline-none focus:ring-2 focus:ring-accent/50"
              />
            </div>
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold text-muted">
              {tx('Био (о себе, до 160 символов)', 'Bio (max 160)')}
            </label>
            <textarea
              value={draftBio}
              onChange={(e) => setDraftBio(e.target.value)}
              maxLength={160}
              rows={2}
              className="field w-full rounded-xl px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-accent/50"
            />
          </div>

          {/* Banner Presets */}
          <div>
            <div className="mb-2 text-xs font-semibold text-muted">
              {tx('Градиент шапки', 'Banner gradient')}
            </div>
            <div className="grid grid-cols-4 gap-2 sm:grid-cols-8">
              {BANNER_PRESETS.map((p) => (
                <button
                  key={p.id}
                  onClick={() => setDraftPreset(p.id)}
                  title={p.label}
                  className={cx(
                    'h-10 rounded-xl transition hover:scale-105',
                    draftPreset === p.id && 'ring-2 ring-white ring-offset-2 ring-offset-canvas'
                  )}
                  style={{ backgroundImage: p.gradient }}
                />
              ))}
            </div>
          </div>

          {/* Accent Color */}
          <div>
            <div className="mb-2 text-xs font-semibold text-muted">
              {tx('Цвет акцента профиля', 'Profile accent color')}
            </div>
            <div className="flex flex-wrap items-center gap-2.5">
              {PROFILE_ACCENTS.map((col) => (
                <button
                  key={col}
                  onClick={() => setDraftAccent(col)}
                  className={cx(
                    'h-8 w-8 rounded-full transition hover:scale-110',
                    draftAccent.toLowerCase() === col.toLowerCase() &&
                      'ring-2 ring-white ring-offset-2 ring-offset-canvas'
                  )}
                  style={{ backgroundColor: col }}
                />
              ))}
              <label className="relative flex h-8 cursor-pointer items-center gap-1.5 rounded-full border border-fg/15 bg-black/25 px-3 text-xs font-semibold text-fg">
                <input
                  type="color"
                  value={draftAccent}
                  onChange={(e) => setDraftAccent(e.target.value)}
                  className="absolute inset-0 cursor-pointer opacity-0"
                />
                <span className="h-3.5 w-3.5 rounded-full" style={{ backgroundColor: draftAccent }} />
                {draftAccent}
              </label>
            </div>
          </div>

          {/* Favorite Artists Editor */}
          <div className="rounded-2xl border border-fg/10 bg-black/20 p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-xs font-bold text-muted">
                {tx('Любимые исполнители ({0}/8)', 'Favorite Artists ({0}/8)', draftFavs.length)}
              </div>
              <button
                type="button"
                onClick={pullTopArtistsFromLibrary}
                className="flex items-center gap-1 rounded-full bg-surface2/80 px-3 py-1 text-[11px] font-bold text-accent hover:bg-surface2"
              >
                <Sparkles size={11} /> {tx('Из моих лайков', 'From my likes')}
              </button>
            </div>

            <div className="mt-3 flex gap-2">
              <div className="relative flex-1">
                <Search size={14} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted" />
                <input
                  value={artistQuery}
                  onChange={(e) => setArtistQuery(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault()
                      void handleArtistSearch()
                    }
                  }}
                  placeholder={tx('Найти исполнителя или ввести имя…', 'Search or type artist name…')}
                  className="field h-9 w-full rounded-xl pl-8 pr-3 text-xs outline-none"
                />
              </div>
              <button
                type="button"
                disabled={searchingArtist || artistQuery.trim().length < 2}
                onClick={() => void handleArtistSearch()}
                className="rounded-full bg-surface2 px-3.5 text-xs font-bold text-fg hover:bg-surface2/80 disabled:opacity-40"
              >
                {searchingArtist ? '...' : tx('Найти', 'Search')}
              </button>
              <button
                type="button"
                disabled={!artistQuery.trim()}
                onClick={() => {
                  addFavArtist({ name: artistQuery.trim() })
                  setArtistQuery('')
                }}
                style={{ backgroundColor: accentColor }}
                className="flex items-center gap-1 rounded-full px-3.5 text-xs font-bold text-black disabled:opacity-40"
              >
                <Plus size={13} /> {tx('Добавить', 'Add')}
              </button>
            </div>

            {artistResults.length > 0 && (
              <div className="mt-2.5 flex flex-wrap gap-1.5">
                {artistResults.map((ar) => (
                  <button
                    key={ar.name}
                    type="button"
                    onClick={() => {
                      addFavArtist(ar)
                      setArtistResults([])
                      setArtistQuery('')
                    }}
                    className="flex items-center gap-1.5 rounded-full border border-fg/10 bg-surface2/60 py-1 pl-1 pr-2.5 text-xs font-semibold text-fg hover:border-accent/50"
                  >
                    <Cover src={ar.cover} seed={ar.name} iconSize={11} className="h-5 w-5 rounded-full" />
                    <span>+ {ar.name}</span>
                  </button>
                ))}
              </div>
            )}

            {draftFavs.length > 0 && (
              <div className="mt-3 flex flex-wrap gap-2">
                {draftFavs.map((ar) => (
                  <div
                    key={ar.name}
                    className="flex items-center gap-1.5 rounded-full border border-fg/15 bg-surface2/70 py-1 pl-1 pr-2 text-xs font-bold text-fg"
                  >
                    <Cover src={ar.cover} seed={ar.name} iconSize={11} className="h-6 w-6 rounded-full" />
                    <span>{ar.name}</span>
                    <button
                      type="button"
                      onClick={() => setDraftFavs((prev) => prev.filter((x) => x.name !== ar.name))}
                      className="text-muted hover:text-red-400"
                    >
                      <X size={12} />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          {((profile.extraUsernameSlots ?? 0) > 0 || status?.isAdmin) && (
            <div className="rounded-2xl border border-cyan-400/25 bg-black/20 p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="text-xs font-bold text-cyan-300">
                  {tx('Мои доп. юзернеймы ({0}/{1})', 'My Extra Usernames ({0}/{1})', (profile.extraUsernames ?? []).length, status?.isAdmin ? 4 : profile.extraUsernameSlots ?? 0)}
                </div>
                <button
                  type="button"
                  onClick={() => navigate({ name: 'market', tab: 'shop' })}
                  className="text-[11px] font-semibold text-accent hover:underline"
                >
                  {tx('Купить +1 в Маркете', 'Buy +1 in Market')}
                </button>
              </div>
              <div className="mt-2.5 flex flex-wrap gap-2">
                <span className="rounded-full border border-fg/20 bg-surface2/60 px-3 py-1 font-mono text-xs font-bold text-fg">
                  @{profile.username}
                </span>
                {(profile.extraUsernames ?? []).map((alias) => (
                  <span
                    key={alias}
                    className="inline-flex items-center gap-1.5 rounded-full border border-cyan-400/35 bg-cyan-500/15 py-1 pl-3 pr-1.5 font-mono text-xs font-bold text-cyan-200"
                  >
                    @{alias}
                    <button
                      type="button"
                      disabled={savingMyAliases}
                      onClick={async () => {
                        setSavingMyAliases(true)
                        try {
                          const next = await window.soundhub.social.setMyExtraUsernames(
                            (profile.extraUsernames ?? []).filter((x) => x !== alias)
                          )
                          setData((prev) => (prev ? { ...prev, profile: { ...prev.profile, extraUsernames: next } } : prev))
                          if (status) setStatus({ ...status, profile: { ...status.profile!, extraUsernames: next } })
                        } catch (e) {
                          toast((e as Error).message, 'error')
                        } finally {
                          setSavingMyAliases(false)
                        }
                      }}
                      className="grid h-4 w-4 place-items-center rounded-full hover:bg-red-500/30 hover:text-red-300"
                    >
                      <X size={10} />
                    </button>
                  </span>
                ))}
              </div>
              {(profile.extraUsernames ?? []).length < (status?.isAdmin ? 4 : profile.extraUsernameSlots ?? 0) && (
                <div className="mt-2.5 flex gap-2">
                  <input
                    value={myAliasDraft}
                    onChange={(e) => setMyAliasDraft(e.target.value)}
                    placeholder={tx('Новый @username (3–24 симв.)', 'New @username')}
                    className="field h-9 flex-1 rounded-xl px-3 font-mono text-xs outline-none"
                  />
                  <button
                    type="button"
                    disabled={savingMyAliases || !myAliasDraft.trim()}
                    onClick={async () => {
                      setSavingMyAliases(true)
                      try {
                        const clean = myAliasDraft.trim().toLowerCase().replace(/^@+/, '')
                        const next = await window.soundhub.social.setMyExtraUsernames([
                          ...(profile.extraUsernames ?? []),
                          clean
                        ])
                        setData((prev) => (prev ? { ...prev, profile: { ...prev.profile, extraUsernames: next } } : prev))
                        if (status) setStatus({ ...status, profile: { ...status.profile!, extraUsernames: next } })
                        setMyAliasDraft('')
                        toast(tx('Добавлен @{0}!', 'Added @{0}!', clean), 'success')
                      } catch (e) {
                        toast((e as Error).message, 'error')
                      } finally {
                        setSavingMyAliases(false)
                      }
                    }}
                    className="accent-btn flex h-9 items-center gap-1 rounded-full px-4 text-xs font-bold disabled:opacity-40"
                  >
                    <Plus size={13} /> {tx('Добавить', 'Add')}
                  </button>
                </div>
              )}
            </div>
          )}

          <div className="flex gap-2">
            <button
              disabled={saving}
              onClick={() => void handleSave()}
              style={{ backgroundColor: accentColor }}
              className="flex h-10 items-center gap-2 rounded-full px-6 text-xs font-black text-black shadow-lg disabled:opacity-40"
            >
              {saving ? <Loader2 size={14} className="animate-spin" /> : <Save size={14} />}
              {tx('Сохранить изменения', 'Save changes')}
            </button>
            <button
              onClick={() => setEditing(false)}
              className="h-10 rounded-full bg-surface2/60 px-5 text-xs font-semibold text-fg hover:bg-surface2"
            >
              {tx('Отмена', 'Cancel')}
            </button>
          </div>
        </section>
      )}

      <div
        className={cx(
          'grid gap-5 px-6',
          ((data.gifts ?? []).length > 0 || favs.length > 0) && 'lg:grid-cols-[minmax(0,1fr)_minmax(260px,320px)]'
        )}
      >
      <div className={cx('min-w-0 space-y-5 lg:order-2', (data.gifts ?? []).length === 0 && favs.length === 0 && 'hidden')}>
      {(data.gifts ?? []).length > 0 && (
        <section className="card p-5">
          <h3 className="mb-3 text-lg font-bold text-fg">
            {tx('Подарки', 'Gifts')} <span className="font-medium text-muted">{(data.gifts ?? []).length}</span>
          </h3>
          <div className={(data.gifts ?? []).length > 4 ? 'grid grid-cols-3 gap-2' : 'space-y-1'}>
            {(data.gifts ?? []).map((g) => {
              const img = resolveGiftImage(g.imageKey, g.imageData)
              const isEq = Boolean(g.isEquipped || (profile.equippedGiftId && profile.equippedGiftId === g.id))
              const fromUser = Boolean(g.senderUsername && g.senderId !== g.ownerId)
              const meta = [
                g.serialNumber && `№${g.serialNumber}${g.maxSupply ? ` ${tx('из', 'of')} ${g.maxSupply}` : ''}`,
                fromUser && `${tx('от', 'from')} @${g.senderUsername}`,
                isEq && (tx('надет', 'worn'))
              ]
                .filter(Boolean)
                .join(', ')
              const compact = (data.gifts ?? []).length > 4
              return (
                <button
                  key={g.id}
                  type="button"
                  onClick={() => setSelectedGift(g)}
                  title={compact ? [g.itemTitle, meta].filter(Boolean).join(', ') : undefined}
                  className={cx(
                    'flex w-full items-center rounded-[14px] p-2 transition hover:bg-fg/[0.07]',
                    compact ? 'flex-col gap-1.5 text-center' : '-mx-2 gap-4 text-left'
                  )}
                >
                  {img ? (
                    <img src={img} alt="" className={cx('shrink-0 object-contain', compact ? 'h-16 w-16' : 'h-[72px] w-[72px]')} />
                  ) : (
                    <Gift size={40} className="shrink-0 text-amber-300" />
                  )}
                  <span className="min-w-0 max-w-full">
                    <span className={cx('block truncate font-semibold text-fg', compact ? 'text-[13px]' : 'text-[15px]')}>
                      {g.itemTitle}
                    </span>
                    {!compact && <span className="mt-0.5 block truncate text-[13px] text-muted">{meta}</span>}
                  </span>
                </button>
              )
            })}
          </div>
        </section>
      )}

      {/* Gift Detail Modal */}
      {selectedGift && (() => {
        const img = resolveGiftImage(selectedGift.imageKey, selectedGift.imageData)
        const isEq = Boolean(selectedGift.isEquipped || (profile.equippedGiftId && profile.equippedGiftId === selectedGift.id))
        const dt = new Date(selectedGift.createdAt)
        const dateLabel = Number.isNaN(dt.getTime())
          ? ''
          : `${String(dt.getDate()).padStart(2, '0')}.${String(dt.getMonth() + 1).padStart(2, '0')}.${dt.getFullYear()}`
        const serialLabel = selectedGift.maxSupply
          ? `#${selectedGift.serialNumber ?? 1} из ${selectedGift.maxSupply}`
          : `#${selectedGift.serialNumber ?? 1}`
        const supplyLabel = selectedGift.maxSupply
          ? (tx('Лимитированный ({0} шт.)', 'Limited ({0})', selectedGift.maxSupply))
          : (tx('Обычный тираж', 'Open edition'))
        return (
          <div
            onClick={() => !equippingGift && setSelectedGift(null)}
            className="fixed inset-0 z-[200] grid place-items-center bg-black/70 p-4 backdrop-blur-sm"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="relative w-full max-w-sm overflow-hidden rounded-3xl border border-fg/15 bg-[#161524] p-6 shadow-2xl"
              style={{ backgroundImage: 'radial-gradient(circle at 50% 18%, rgba(251,191,36,0.22), rgba(168,85,247,0.12) 38%, transparent 72%)' }}
            >
              <button
                onClick={() => setSelectedGift(null)}
                className="absolute right-4 top-4 grid h-8 w-8 place-items-center rounded-full bg-black/30 text-muted hover:text-fg"
              >
                <X size={16} />
              </button>
              <div className="mt-2 grid place-items-center">
                {img ? (
                  <img src={img} alt={selectedGift.itemTitle} className="h-32 w-32 object-contain drop-shadow-[0_14px_28px_rgba(0,0,0,0.55)]" />
                ) : (
                  <Gift size={64} className="text-amber-300" />
                )}
              </div>
              <div className="mt-3 text-center">
                <span className="inline-block rounded-full border border-amber-300/35 bg-amber-500/20 px-3 py-0.5 text-xs font-black text-amber-200">
                  {serialLabel}
                </span>
                <h3 className="mt-2 text-2xl font-black text-fg">{selectedGift.itemTitle}</h3>
              </div>
              <div className="mt-4 space-y-2 rounded-2xl border border-fg/10 bg-black/30 p-3.5 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-muted">{tx('От кого:', 'From:')}</span>
                  <span className="font-bold text-accent">
                    {selectedGift.senderUsername && selectedGift.senderId !== selectedGift.ownerId
                      ? `@${selectedGift.senderUsername}`
                      : tx('Маркет SoundHub', 'SoundHub Market')}
                  </span>
                </div>
                {dateLabel && (
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-muted">{tx('Получен:', 'Received:')}</span>
                    <span className="font-bold text-fg">{dateLabel}</span>
                  </div>
                )}
                <div className="flex items-center justify-between gap-2">
                  <span className="text-muted">{tx('Тираж:', 'Edition:')}</span>
                  <span className="font-bold text-fg">{supplyLabel}</span>
                </div>
                {selectedGift.note && (
                  <div className="flex items-start justify-between gap-2">
                    <span className="text-muted">{tx('Подпись:', 'Note:')}</span>
                    <span className="text-right font-semibold italic text-fg/90">«{selectedGift.note}»</span>
                  </div>
                )}
              </div>
              {isSelf && (
                <button
                  disabled={equippingGift}
                  onClick={async () => {
                    setEquippingGift(true)
                    try {
                      const nextId = isEq ? null : selectedGift.id
                      const res = await window.soundhub.social.equipProfileGift(nextId)
                      setData((prev) =>
                        prev
                          ? {
                              ...prev,
                              profile: {
                                ...prev.profile,
                                equippedGiftId: res.equipped ? selectedGift.id : null,
                                equippedGiftKey: res.equipped ? res.imageKey ?? null : null,
                                equippedGiftData: res.equipped ? res.imageData ?? null : null,
                                equippedGiftTitle: res.equipped ? res.title ?? null : null,
                                equippedGiftSerial: res.equipped ? res.serialNumber ?? null : null
                              },
                              gifts: (prev.gifts ?? []).map((it) => ({
                                ...it,
                                isEquipped: res.equipped ? it.id === selectedGift.id : false
                              }))
                            }
                          : prev
                      )
                      if (status?.profile) {
                        setStatus({
                          ...status,
                          profile: {
                            ...status.profile,
                            equippedGiftId: res.equipped ? selectedGift.id : null,
                            equippedGiftKey: res.equipped ? res.imageKey ?? null : null,
                            equippedGiftData: res.equipped ? res.imageData ?? null : null,
                            equippedGiftTitle: res.equipped ? res.title ?? null : null,
                            equippedGiftSerial: res.equipped ? res.serialNumber ?? null : null
                          }
                        })
                      }
                      setSelectedGift(null)
                      toast(res.equipped ? (tx('Подарок надет возле ника!', 'Gift equipped!')) : (tx('Подарок снят', 'Gift unequipped')), 'success')
                    } catch (e) {
                      toast((e as Error).message, 'error')
                    } finally {
                      setEquippingGift(false)
                    }
                  }}
                  className={cx(
                    'mt-4 flex h-11 w-full items-center justify-center rounded-full text-sm font-black transition disabled:opacity-50',
                    isEq ? 'bg-surface2 text-fg hover:bg-red-500/20 hover:text-red-300' : 'accent-btn hover:brightness-110'
                  )}
                >
                  {equippingGift ? (
                    <Loader2 size={16} className="animate-spin" />
                  ) : isEq ? (
                    tx('Снять с ника', 'Remove badge')
                  ) : (
                    tx('Надеть возле ника', 'Equip next to name')
                  )}
                </button>
              )}
            </div>
          </div>
        )
      })()}

      {/* Favorite Artists Showcase */}
      {favs.length > 0 && (
        <section className="card p-5">
          <h3 className="mb-3 text-lg font-bold text-fg">{tx('Любимые исполнители', 'Favorite Artists')}</h3>
          <div className="grid grid-cols-3 gap-3">
            {favs.map((ar) => (
              <button
                key={ar.name}
                onClick={() => navigate({ name: 'artist', artistId: ar.id, artistName: ar.name })}
                className="group min-w-0 text-center"
              >
                <Cover src={ar.cover} seed={ar.name} iconSize={20} className="mx-auto aspect-square w-full max-w-[84px] rounded-full transition group-hover:scale-105" />
                <span className="mt-1.5 block truncate text-xs font-semibold text-fg">{ar.name}</span>
              </button>
            ))}
          </div>
        </section>
      )}
      </div>

      {/* Profile Wall Comments */}
      {(isSelf || !profile.hideWall) && <section className="card min-w-0 self-start p-5 lg:order-1">
        <h3 className="mb-3 text-lg font-bold text-fg">
          {tx('Стена', 'Wall')}
          {data.comments.length > 0 && <span className="font-medium text-muted"> {data.comments.length}</span>}
        </h3>

        <div className="field flex h-11 items-center rounded-full pl-[18px] pr-1.5 focus-within:ring-2 focus-within:ring-accent/50">
          <input
            value={commentText}
            onChange={(e) => setCommentText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault()
                void handlePostComment()
              }
            }}
            maxLength={500}
            placeholder={
              isSelf
                ? tx('Написать заметку на своей стене', 'Post a note on your wall')
                : tx('Написать на стене у {0}', 'Write on {0}\'s wall', profile.displayName)
            }
            className="h-full min-w-0 flex-1 bg-transparent text-sm outline-none placeholder:text-muted"
          />
          <button
            disabled={postingComment || !commentText.trim()}
            onClick={() => void handlePostComment()}
            aria-label={tx('Отправить', 'Send')}
            className={cx(
              'grid h-8 w-8 shrink-0 place-items-center rounded-full transition',
              commentText.trim() ? 'accent-btn' : 'text-muted'
            )}
          >
            {postingComment ? <Loader2 size={15} className="animate-spin" /> : <Send size={15} />}
          </button>
        </div>

        <div className="mt-4 space-y-2.5">
          {data.comments.length === 0 ? (
            <p className="text-sm text-muted">
              {tx('Пока никто ничего не написал.', 'Nothing here yet.')}
            </p>
          ) : (
            data.comments.map((cm) => {
              const canDelete = Boolean(me && (cm.authorId === me.id || isSelf))
              const authorName = cm.author?.displayName || 'User'
              return (
                <div
                  key={cm.id}
                  className="group flex items-start gap-3 py-2"
                >
                  <button
                    onClick={() => onOpenProfile(cm.authorId)}
                    className="shrink-0 transition hover:scale-105"
                  >
                    <FramedAvatar
                      src={cm.author?.avatarData}
                      name={authorName}
                      size={36}
                      badges={cm.author?.badges}
                      ringColor={cm.author?.profileAccent}
                    />
                  </button>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <button
                        onClick={() => onOpenProfile(cm.authorId)}
                        className="text-xs font-bold text-fg hover:text-accent hover:underline"
                      >
                        {authorName}
                      </button>
                      <BadgeList badges={cm.author?.badges} size="xs" ru={ru} />
                      {cm.author?.username && (
                        <span className="text-[11px] text-muted">@{cm.author.username}</span>
                      )}
                      <span className="text-[10px] tabular-nums text-muted/75">
                        {fmtCommentTime(cm.createdAt)}
                      </span>
                    </div>
                    <p className="mt-1 whitespace-pre-wrap break-words text-sm leading-snug text-fg/90">
                      {cm.body}
                    </p>
                  </div>
                  {canDelete && (
                    <button
                      onClick={() => void handleDeleteComment(cm)}
                      title={tx('Удалить комментарий', 'Delete comment')}
                      className="text-muted opacity-0 transition hover:text-red-400 group-hover:opacity-100"
                    >
                      <Trash2 size={14} />
                    </button>
                  )}
                </div>
              )
            })
          )}
        </div>
      </section>}
      </div>

      {cropDraft && (
        <ImageCropModal
          file={cropDraft.file}
          mode={cropDraft.mode}
          hasBossCrown={Boolean(profile.badges?.includes('boss'))}
          ru={ru}
          onCancel={() => setCropDraft(null)}
          onConfirm={handleConfirmCrop}
        />
      )}
    </div>
  )
}
