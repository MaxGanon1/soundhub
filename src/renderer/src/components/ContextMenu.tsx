import { tx } from '@renderer/lib/i18n'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import {
  ArrowDownCircle,
  Ban,
  ChevronRight,
  Disc3,
  ExternalLink,
  FolderOpen,
  Heart,
  ListEnd,
  ListPlus,
  ListStart,
  Minus,
  Plus,
  Radio,
  Send,
  SlidersHorizontal,
  Trash2,
  User, Image as ImageIcon
} from 'lucide-react'
import { albumKey } from '@renderer/lib/collections'
import { cx } from '@renderer/lib/format'
import { useT } from '@renderer/lib/i18n'
import { useLibrary } from '@renderer/store/library'
import { useOffline } from '@renderer/store/offline'
import { usePlayer } from '@renderer/store/player'
import { mainArtist } from '@renderer/store/taste'
import { useSocial } from '@renderer/store/social'
import { useSpotify } from '@renderer/store/spotify'
import { toast, useUI } from '@renderer/store/ui'

const W = 244

function Item({ icon, children, onClick, trailing }: { icon: ReactNode; children: ReactNode; onClick?: () => void; trailing?: ReactNode }): JSX.Element {
  return (
    <button
      onClick={onClick}
      className="flex w-full items-center gap-3 rounded-lg px-3 py-2 text-left text-sm text-fg/90 transition hover:bg-surface2/80 hover:text-fg"
    >
      <span className="text-muted">{icon}</span>
      <span className="flex-1 truncate">{children}</span>
      {trailing}
    </button>
  )
}

export function ContextMenu(): JSX.Element | null {
  const { t, lang } = useT()
  const ru = lang === 'ru'
  const socialSignedIn = useSocial((s) => Boolean(s.status?.signedIn && s.status?.enabled))
  const menu = useUI((s) => s.menu)
  const close = useUI((s) => s.closeMenu)
  const navigate = useUI((s) => s.navigate)
  const playlists = useLibrary((s) => s.playlists)
  const likedIds = useLibrary((s) => s.likedIds)
  const offlineEntries = useOffline((s) => s.entries)
  const [sub, setSub] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  const closeSubTimerRef = useRef<number | null>(null)

  const openSub = (): void => {
    if (closeSubTimerRef.current != null) {
      window.clearTimeout(closeSubTimerRef.current)
      closeSubTimerRef.current = null
    }
    setSub(true)
  }

  const scheduleCloseSub = (): void => {
    if (closeSubTimerRef.current != null) window.clearTimeout(closeSubTimerRef.current)
    closeSubTimerRef.current = window.setTimeout(() => {
      setSub(false)
      closeSubTimerRef.current = null
    }, 180)
  }

  useEffect(() => {
    setSub(false)
    if (closeSubTimerRef.current != null) {
      window.clearTimeout(closeSubTimerRef.current)
      closeSubTimerRef.current = null
    }
    if (!menu) return
    const onDown = (e: MouseEvent): void => {
      if (!ref.current?.contains(e.target as Node)) close()
    }
    const onKey = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') close()
    }
    window.addEventListener('mousedown', onDown)
    window.addEventListener('keydown', onKey)
    window.addEventListener('blur', close)
    window.addEventListener('resize', close)
    return () => {
      window.removeEventListener('mousedown', onDown)
      window.removeEventListener('keydown', onKey)
      window.removeEventListener('blur', close)
      window.removeEventListener('resize', close)
      if (closeSubTimerRef.current != null) {
        window.clearTimeout(closeSubTimerRef.current)
        closeSubTimerRef.current = null
      }
    }
  }, [menu, close])

  if (!menu) return null
  const tr = menu.track
  const liked = likedIds.includes(tr.id)
  const x = Math.min(menu.x, window.innerWidth - W - 8)
  const y = Math.min(menu.y, window.innerHeight - 400)
  const subLeft = x + W * 2 + 8 > window.innerWidth
  const subUp = y + 290 > window.innerHeight
  const done = (fn: () => void) => () => {
    fn()
    close()
  }

  return (
    <div
      ref={ref}
      className="panel-strong fixed z-[60] animate-fade-in p-1.5 shadow-2xl shadow-black/60"
      style={{ left: x, top: Math.max(8, y), width: W, borderRadius: 14 }}
      onContextMenu={(e) => e.preventDefault()}
    >
      <div className="truncate px-3 pb-1.5 pt-1 text-xs font-semibold text-muted">{tr.title}</div>
      <Item
        icon={<Heart size={16} fill={liked ? 'currentColor' : 'none'} className={liked ? 'text-accent' : ''} />}
        onClick={done(() => {
          const now = useLibrary.getState().toggleLike(tr)
          if (now) toast(t('toast.liked'))
        })}
      >
        {liked ? t('menu.unlike') : t('menu.like')}
      </Item>
      <Item icon={<Radio size={16} />} onClick={done(() => void usePlayer.getState().startTrackRadio(tr))}>
        {t('menu.startRadio')}
      </Item>
      {socialSignedIn && tr.source !== 'local' && (
        <Item icon={<Send size={15} />} onClick={done(() => useSocial.getState().openShareTrack(tr))}>
          {tx('Отправить другу в чат', 'Send to friend')}
        </Item>
      )}
      <Item icon={<ImageIcon size={16} />} onClick={done(() => useUI.setState({ storyTrack: tr }))}>
        {tx('Карточка для сторис', 'Story card')}
      </Item>
      <Item icon={<ListStart size={16} />} onClick={done(() => { usePlayer.getState().playNext([tr]); toast(t('toast.playNext')) })}>
        {t('menu.playNext')}
      </Item>
      <Item icon={<ListEnd size={16} />} onClick={done(() => { usePlayer.getState().enqueue([tr]); toast(t('toast.addedQueue')) })}>
        {t('menu.addQueue')}
      </Item>
      <div className="relative" onMouseEnter={openSub} onMouseLeave={scheduleCloseSub}>
        <Item icon={<ListPlus size={16} />} onClick={() => setSub((v) => !v)} trailing={<ChevronRight size={15} className="text-muted" />}>
          {t('menu.addPlaylist')}
        </Item>
        {sub && (
          <div
            onMouseEnter={openSub}
            onMouseLeave={scheduleCloseSub}
            className={cx(
              'absolute z-[70]',
              subUp ? 'bottom-0' : 'top-0',
              subLeft ? 'right-full pr-1.5' : 'left-full pl-1.5'
            )}
          >
            <div
              className="panel-strong max-h-72 overflow-y-auto p-1.5 shadow-2xl shadow-black/60"
              style={{ width: W - 20, borderRadius: 14 }}
            >
              <Item
                icon={<Plus size={16} />}
                onClick={done(() => {
                  useLibrary.getState().rememberTrack(tr)
                  const id = useLibrary.getState().createPlaylist(undefined, [tr.id])
                  toast(t('toast.playlistCreated'), 'success')
                  navigate({ name: 'collection', id })
                })}
              >
                {t('menu.newPlaylist')}
              </Item>
              {playlists.length > 0 && <div className="mx-2 my-1 h-px bg-fg/10" />}
              {playlists.map((p) => (
                <Item
                  key={p.id}
                  icon={<Disc3 size={16} />}
                  onClick={done(() => {
                    useLibrary.getState().rememberTrack(tr)
                    useLibrary.getState().addToPlaylist(p.id, [tr.id])
                    toast(t('toast.addedTo', { name: p.name }), 'success')
                  })}
                >
                  {p.name}
                </Item>
              ))}
            </div>
          </div>
        )}
      </div>
      {menu.playlistId != null && menu.playlistId !== 'liked' && menu.index != null && (
        <Item
          icon={<Minus size={16} />}
          onClick={done(() => useLibrary.getState().removeFromPlaylist(menu.playlistId as string, [menu.index as number]))}
        >
          {t('menu.removePlaylist')}
        </Item>
      )}
      <div className="mx-2 my-1 h-px bg-fg/10" />
      {tr.album && tr.source === 'local' && (
        <Item icon={<Disc3 size={16} />} onClick={done(() => navigate({ name: 'collection', id: albumKey(tr) }))}>
          {t('menu.goAlbum')}
        </Item>
      )}
      {tr.albumId && (
        <Item icon={<Disc3 size={16} />} onClick={done(() => navigate({ name: 'online-album', albumId: tr.albumId as string, title: tr.album }))}>
          {t('menu.goAlbum')}
        </Item>
      )}
      <Item
        icon={<User size={16} />}
        onClick={done(() => navigate({ name: 'artist', artistId: tr.artistId, artistName: tr.artist || 'Unknown Artist' }))}
      >
        {t('menu.goArtist')}
      </Item>
      {tr.source !== 'local' && mainArtist(tr) && (
        <Item
          icon={<Ban size={16} />}
          onClick={done(() => {
            usePlayer.getState().blockArtist(mainArtist(tr))
            toast(tx('{0} больше не попадёт в рекомендации. Вернуть можно в настройках', '{0} will not be recommended. Undo in settings', mainArtist(tr)))
          })}
        >
          {tx('Не советовать артиста', 'Don\'t recommend artist')}
        </Item>
      )}
      {tr.source !== 'local' && (
        offlineEntries[tr.id] ? (
          <Item icon={<Trash2 size={16} />} onClick={done(() => void useOffline.getState().removeTrack(tr.id))}>
            {tx('Удалить из скачанного', 'Remove from downloads')}
          </Item>
        ) : (
          <Item icon={<ArrowDownCircle size={16} />} onClick={done(() => void useOffline.getState().downloadTracks([tr]))}>
            {tx('Скачать офлайн', 'Download offline')}
          </Item>
        )
      )}
      {tr.source !== 'local' && (
        <Item icon={<SlidersHorizontal size={16} />} onClick={done(() => useSpotify.getState().openMatchPicker(tr))}>
          {t('menu.chooseMatch')}
        </Item>
      )}
      {tr.path && (
        <Item icon={<FolderOpen size={16} />} onClick={done(() => window.soundhub.shell.showItemInFolder(tr.path as string))}>
          {t('menu.showFolder')}
        </Item>
      )}
      {tr.sourceUrl && (
        <Item icon={<ExternalLink size={16} />} onClick={done(() => window.soundhub.shell.openExternal(tr.sourceUrl as string))}>
          {t('menu.openBrowser')}
        </Item>
      )}
    </div>
  )
}
