import { useMemo } from 'react'
import { ExternalLink, Lock, MessageCircle, Play, ShieldCheck, Users, X } from 'lucide-react'
import { Cover, Eq } from './ui'
import { BadgeList, EquippedGiftBadge, FramedAvatar } from './UserBadges'
import { cx } from '@renderer/lib/format'
import { useT } from '@renderer/lib/i18n'
import { usePlayer } from '@renderer/store/player'
import { activityToTrack, useSocial } from '@renderer/store/social'
import { useUI } from '@renderer/store/ui'

function Avatar({ src, name, size = 38 }: { src?: string; name: string; size?: number }): JSX.Element {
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
      style={{ width: size, height: size, fontSize: Math.round(size * 0.42) }}
    >
      {initial}
    </div>
  )
}

export function FriendsPanel(): JSX.Element | null {
  const { lang } = useT()
  const ru = lang === 'ru'
  const open = useUI((s) => s.friendsOpen)
  const toggleFriends = useUI((s) => s.toggleFriends)
  const navigate = useUI((s) => s.navigate)
  const status = useSocial((s) => s.status)
  const friends = useSocial((s) => s.friends)
  const incoming = useSocial((s) => s.incoming)
  const unreadByPeer = useSocial((s) => s.unreadByPeer)

  const sorted = useMemo(() => {
    return [...friends].sort((a, b) => {
      const ap = a.activity?.isPlaying && a.activity.trackTitle ? 1 : 0
      const bp = b.activity?.isPlaying && b.activity.trackTitle ? 1 : 0
      if (ap !== bp) return bp - ap
      return a.profile.displayName.localeCompare(b.profile.displayName)
    })
  }, [friends])

  if (!open) return null

  return (
    <aside className="panel flex w-[296px] shrink-0 animate-fade-in flex-col overflow-hidden">
      <div className="flex items-center justify-between border-b border-fg/10 px-4 py-3">
        <div className="flex items-center gap-2">
          <Users size={16} className="text-accent" />
          <span className="text-sm font-bold text-fg">{ru ? 'Друзья слушают' : 'Friend Activity'}</span>
        </div>
        <div className="flex items-center gap-1">
          <button
            onClick={() => navigate({ name: 'social', tab: 'friends' })}
            title={ru ? 'Открыть центр друзей' : 'Open Social Hub'}
            className="grid h-7 w-7 place-items-center rounded-full text-muted transition hover:bg-surface2/60 hover:text-fg"
          >
            <ExternalLink size={14} />
          </button>
          <button
            onClick={() => toggleFriends(false)}
            className="grid h-7 w-7 place-items-center rounded-full text-muted transition hover:bg-surface2/60 hover:text-fg"
          >
            <X size={15} />
          </button>
        </div>
      </div>

      <div className="flex-1 overflow-y-auto p-3">
        {!status?.enabled ? (
          <div className="rounded-2xl border border-amber-400/20 bg-amber-400/10 p-4 text-xs text-amber-200">
            {status?.disabledReason ||
              (ru ? 'Социальные функции временно отключены на техобслуживание.' : 'Social features are temporarily disabled.')}
          </div>
        ) : !status?.signedIn ? (
          <div className="space-y-3 rounded-2xl border border-fg/10 bg-surface2/30 p-4">
            <div className="flex items-center gap-2 text-sm font-bold text-fg">
              <ShieldCheck size={17} className="text-emerald-400" />
              {ru ? 'Друзья и чат' : 'Friends & Chat'}
            </div>
            <p className="text-xs leading-relaxed text-muted">
              {ru
                ? 'Смотри, что слушают друзья в реальном времени, и переписывайся со сквозным шифрованием. Вход строго по желанию.'
                : 'See what your friends are listening to live and chat with end-to-end encryption. Completely optional.'}
            </p>
            <button
              onClick={() => {
                toggleFriends(false)
                navigate({ name: 'social', tab: 'friends' })
              }}
              className="accent-btn flex h-9 w-full items-center justify-center gap-2 rounded-full text-xs font-bold"
            >
              <Lock size={13} />
              {ru ? 'Войти / Создать профиль' : 'Sign in / Create Profile'}
            </button>
          </div>
        ) : sorted.length === 0 ? (
          <div className="space-y-3 rounded-2xl border border-fg/10 bg-surface2/25 p-4 text-center">
            <p className="text-xs text-muted">
              {ru ? 'У тебя пока нет друзей. Найди их по @username!' : 'No friends yet. Find them by @username!'}
            </p>
            <button
              onClick={() => navigate({ name: 'social', tab: 'friends' })}
              className="accent-btn mx-auto flex h-8 items-center gap-1.5 rounded-full px-4 text-xs font-bold"
            >
              {ru ? 'Найти друзей' : 'Find Friends'}
              {incoming.length > 0 && (
                <span className="rounded-full bg-black/25 px-1.5 text-[10px]">{incoming.length}</span>
              )}
            </button>
          </div>
        ) : (
          <div className="space-y-2">
            {sorted.map((f) => {
              const liveTrack = f.activity?.isPlaying ? activityToTrack(f.activity) : null
              const unread = unreadByPeer[f.profile.id] ?? 0
              return (
                <div
                  key={f.friendshipId}
                  className="rounded-2xl border border-fg/[0.06] bg-surface2/25 p-2.5 transition hover:bg-surface2/45"
                >
                  <div className="flex items-center gap-2.5">
                    <button
                      onClick={() => navigate({ name: 'social', tab: 'profile', peerId: f.profile.id })}
                      className="flex min-w-0 flex-1 items-center gap-2.5 text-left transition hover:opacity-85"
                    >
                      <div className="relative">
                        <FramedAvatar
                          src={f.profile.avatarData}
                          name={f.profile.displayName}
                          size={36}
                          badges={f.profile.badges}
                          ringColor={f.profile.profileAccent}
                        />
                        {liveTrack && (
                          <span className="absolute -bottom-0.5 -right-0.5 h-3 w-3 rounded-full bg-emerald-400 ring-2 ring-canvas" />
                        )}
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1">
                          <span className="truncate text-xs font-bold text-fg">{f.profile.displayName}</span>
                          <BadgeList badges={f.profile.badges} size="xs" ru={ru} />
                          <EquippedGiftBadge
                            imageKey={f.profile.equippedGiftKey}
                            imageData={f.profile.equippedGiftData}
                            title={f.profile.equippedGiftTitle}
                            serial={f.profile.equippedGiftSerial}
                            size="xs"
                          />
                        </div>
                        <div className="truncate text-[11px] text-muted">@{f.profile.username}</div>
                      </div>
                    </button>
                    <button
                      onClick={() => navigate({ name: 'social', tab: 'chat', peerId: f.profile.id })}
                      className={cx(
                        'relative grid h-8 w-8 shrink-0 place-items-center rounded-full transition hover:bg-surface2',
                        unread > 0 ? 'text-accent' : 'text-muted hover:text-fg'
                      )}
                      title={ru ? 'Открыть чат' : 'Open chat'}
                    >
                      <MessageCircle size={15} />
                      {unread > 0 && (
                        <span className="absolute -right-0.5 -top-0.5 grid h-4 min-w-[16px] place-items-center rounded-full bg-accent px-1 text-[10px] font-black text-black">
                          {unread}
                        </span>
                      )}
                    </button>
                  </div>

                  {liveTrack ? (
                    <div className="mt-2 flex items-center gap-2 rounded-xl bg-black/20 p-1.5">
                      <Cover
                        src={liveTrack.cover}
                        seed={liveTrack.title}
                        iconSize={13}
                        className="h-9 w-9 shrink-0 rounded-lg"
                      />
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5">
                          <Eq paused={false} />
                          <span className="truncate text-xs font-semibold text-fg">{liveTrack.title}</span>
                        </div>
                        <div className="truncate text-[11px] text-muted">{liveTrack.artist}</div>
                      </div>
                      <button
                        onClick={() =>
                          usePlayer.getState().playQueue([liveTrack], 0, {
                            name: `${f.profile.displayName} • Live`
                          })
                        }
                        title={ru ? 'Слушать этот трек' : 'Play track'}
                        className="accent-btn grid h-7 w-7 shrink-0 place-items-center rounded-full shadow"
                      >
                        <Play size={12} fill="currentColor" className="ml-0.5" />
                      </button>
                    </div>
                  ) : (
                    <div className="mt-1.5 pl-1 text-[11px] text-muted/75">
                      {f.profile.shareActivity
                        ? ru
                          ? 'Сейчас не слушает музыку'
                          : 'Not playing right now'
                        : ru
                          ? 'Статус скрыт'
                          : 'Activity hidden'}
                    </div>
                  )}
                </div>
              )
            })}
          </div>
        )}
      </div>
    </aside>
  )
}
