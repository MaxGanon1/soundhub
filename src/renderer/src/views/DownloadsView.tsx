import { AlertCircle, ArrowDownCircle, Loader2, Play, RotateCcw, Shuffle, Trash2, WifiOff, X } from 'lucide-react'
import type { OfflineQuality, Track } from '@shared/types'
import { TrackList } from '@renderer/components/TrackList'
import { Cover, IconButton, Toggle } from '@renderer/components/ui'
import { cx, plural } from '@renderer/lib/format'
import { useT } from '@renderer/lib/i18n'
import { useLibrary } from '@renderer/store/library'
import { useOffline } from '@renderer/store/offline'
import { usePlayer } from '@renderer/store/player'

function formatBytes(b: number): string {
  if (!b) return '0 MB'
  if (b >= 1024 * 1024 * 1024) return `${(b / (1024 * 1024 * 1024)).toFixed(2)} GB`
  return `${(b / (1024 * 1024)).toFixed(1)} MB`
}

export function DownloadsView(): JSX.Element {
  const { lang } = useT()
  const ru = lang === 'ru'
  const entryList = useOffline((s) => s.entryList)
  const queue = useOffline((s) => s.queue)
  const settings = useOffline((s) => s.settings)
  const totalBytes = useOffline((s) => s.totalBytes)
  const networkOnline = useOffline((s) => s.networkOnline)
  const setSettings = useOffline((s) => s.setSettings)
  const retryFailed = useOffline((s) => s.retryFailed)
  const cancelAll = useOffline((s) => s.cancelAll)
  const clearAll = useOffline((s) => s.clearAll)
  const removeTrack = useOffline((s) => s.removeTrack)
  const downloadTracks = useOffline((s) => s.downloadTracks)

  const tracks: Track[] = entryList.map((e) => ({
    ...e.track,
    cover: e.coverUrl ?? e.track.cover,
    duration: e.track.duration || e.duration || 0,
    format: e.format ?? e.track.format,
    codec: e.codec ?? e.track.codec,
    bitrate: e.bitrate ?? e.track.bitrate,
    sampleRate: e.sampleRate ?? e.track.sampleRate
  }))

  const activeJobs = queue.filter((j) => j.status === 'queued' || j.status === 'downloading')
  const errorJobs = queue.filter((j) => j.status === 'error')

  return (
    <div className="pb-12">
      <div
        className="px-6 pb-6 pt-10"
        style={{ background: 'linear-gradient(180deg, rgb(var(--accent) / 0.28) 0%, transparent 100%)' }}
      >
        <div className="flex items-end gap-6">
          <div className="grid h-44 w-44 shrink-0 place-items-center rounded-2xl bg-gradient-to-br from-emerald-500/80 via-teal-500/70 to-accent text-white shadow-2xl shadow-black/50">
            <ArrowDownCircle size={74} />
          </div>
          <div className="min-w-0 pb-1">
            <div className="flex items-center gap-2 text-xs font-bold text-fg/80">
              <WifiOff size={14} className={settings.offlineMode || !networkOnline ? 'text-amber-300' : 'text-accent'} />
              {ru ? 'Офлайн-библиотека' : 'Offline library'}
            </div>
            <h1 className="mt-2 text-5xl font-black leading-tight tracking-tight">
              {ru ? 'Скачанное' : 'Downloads'}
            </h1>
            <div className="mt-3 text-sm text-fg/80">
              {plural(entryList.length, 'track')} • {formatBytes(totalBytes)}
              {!networkOnline && (
                <span className="ml-2 rounded-full bg-amber-500/20 px-2.5 py-0.5 text-xs font-semibold text-amber-300">
                  {ru ? 'Нет сети' : 'No connection'}
                </span>
              )}
            </div>
          </div>
        </div>
      </div>

      <div className="flex items-center gap-4 px-6 py-4">
        <button
          disabled={!tracks.length}
          onClick={() => usePlayer.getState().playQueue(tracks, 0, { id: 'downloads', name: ru ? 'Скачанное' : 'Downloads' })}
          className="accent-btn grid h-14 w-14 place-items-center rounded-full shadow-xl shadow-black/30 disabled:opacity-40"
          aria-label={ru ? 'Слушать' : 'Play'}
        >
          <Play size={24} fill="currentColor" className="ml-1" />
        </button>
        <IconButton
          title={ru ? 'Перемешать' : 'Shuffle'}
          disabled={!tracks.length}
          className="h-10 w-10"
          onClick={() => {
            usePlayer.setState({ shuffle: true })
            usePlayer.getState().playQueue(
              tracks,
              Math.floor(Math.random() * tracks.length),
              { id: 'downloads', name: ru ? 'Скачанное' : 'Downloads' }
            )
          }}
        >
          <Shuffle size={22} />
        </IconButton>
      </div>

      <div className="mx-6 mb-6 rounded-2xl border border-fg/10 bg-surface2/25 p-5">
        <div className="-mx-3">
          <Toggle
            checked={settings.offlineMode}
            onChange={(v) => void setSettings({ offlineMode: v })}
            label={ru ? 'Офлайн-режим' : 'Offline mode'}
            description={
              ru
                ? 'Не обращаться к сети: играют только скачанные и локальные файлы, тексты берутся из кэша'
                : 'Block online requests: play only downloaded & local files using cached lyrics'
            }
          />
          <Toggle
            checked={settings.autoDownloadLikes}
            onChange={(v) => void setSettings({ autoDownloadLikes: v })}
            label={ru ? 'Автоскачивание лайков' : 'Auto-download likes'}
            description={
              ru
                ? 'Автоматически сохранять на устройство треки, которые ты добавляешь в «Любимые»'
                : 'Automatically save newly liked tracks for offline playback'
            }
          />
        </div>

        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-fg/10 pt-4">
          <div className="flex flex-wrap items-center gap-2">
            <span className="mr-1 text-xs font-semibold text-muted">{ru ? 'Качество:' : 'Quality:'}</span>
            {(
              [
                ['economy', ru ? 'Эконом (128 kbps)' : 'Economy (128 kbps)'],
                ['high', ru ? 'Высокое' : 'High']
              ] as [OfflineQuality, string][]
            ).map(([q, label]) => (
              <button
                key={q}
                onClick={() => void setSettings({ quality: q })}
                className={cx(
                  'h-8 rounded-full px-3.5 text-xs font-semibold transition',
                  settings.quality === q
                    ? 'bg-accent/20 text-accent ring-1 ring-accent/50'
                    : 'bg-surface2/70 text-fg/75 hover:bg-surface2'
                )}
              >
                {label}
              </button>
            ))}
          </div>

          <button
            disabled={!entryList.length && !queue.length}
            onClick={() => {
              if (window.confirm(ru ? 'Удалить все скачанные треки с устройства?' : 'Delete all downloaded tracks from this device?')) {
                void clearAll()
              }
            }}
            className="flex h-8 items-center gap-1.5 rounded-full bg-surface2/70 px-3.5 text-xs font-semibold text-fg/80 transition hover:bg-red-500/15 hover:text-red-400 disabled:opacity-40"
          >
            <Trash2 size={13} />
            {ru ? 'Очистить всё' : 'Clear all'}
          </button>
        </div>
      </div>

      {queue.length > 0 && (
        <section className="mx-6 mb-6 rounded-2xl border border-fg/10 bg-surface2/25 p-5">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-base font-bold text-fg">
              {ru ? 'Очередь загрузки' : 'Download queue'} ({activeJobs.length + errorJobs.length})
            </h2>
            <div className="flex items-center gap-2">
              {errorJobs.length > 0 && (
                <button
                  onClick={() => void retryFailed()}
                  className="flex h-8 items-center gap-1.5 rounded-full bg-accent/20 px-3.5 text-xs font-semibold text-accent transition hover:bg-accent/30"
                >
                  <RotateCcw size={13} />
                  {ru ? 'Повторить ошибки' : 'Retry failed'}
                </button>
              )}
              <button
                onClick={() => void cancelAll()}
                className="flex h-8 items-center gap-1.5 rounded-full bg-surface2/70 px-3.5 text-xs font-semibold text-fg/80 transition hover:bg-surface2"
              >
                <X size={13} />
                {ru ? 'Отменить все' : 'Cancel all'}
              </button>
            </div>
          </div>
          <ul className="max-h-72 space-y-1.5 overflow-y-auto pr-1">
            {queue.map((job) => (
              <li
                key={job.id}
                className="flex items-center gap-3 rounded-xl bg-surface2/40 px-3 py-2 text-sm"
              >
                <Cover src={job.cover} seed={job.title} iconSize={14} className="h-9 w-9 shrink-0 rounded-md" />
                <div className="min-w-0 flex-1">
                  <div className="truncate font-medium text-fg">{job.title}</div>
                  <div className="truncate text-xs text-muted">
                    {job.artist}
                    {job.status === 'error' && job.error ? ` • ${job.error}` : ''}
                  </div>
                </div>
                {job.status === 'downloading' && (
                  <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-accent">
                    <Loader2 size={13} className="animate-spin" />
                    {ru ? 'Качается' : 'Downloading'}
                  </span>
                )}
                {job.status === 'queued' && (
                  <span className="text-xs font-medium text-muted">{ru ? 'В очереди' : 'Queued'}</span>
                )}
                {job.status === 'error' && (
                  <div className="flex items-center gap-1.5">
                    <AlertCircle size={15} className="text-red-400" />
                    <button
                      title={ru ? 'Повторить' : 'Retry'}
                      onClick={() => {
                        const existing = useLibrary.getState().byId[job.id]
                        if (existing) void downloadTracks([existing])
                        else void removeTrack(job.id)
                      }}
                      className="grid h-7 w-7 place-items-center rounded-full bg-surface2/80 text-fg/80 hover:text-fg"
                    >
                      <RotateCcw size={13} />
                    </button>
                  </div>
                )}
                <button
                  onClick={() => void removeTrack(job.id)}
                  title={ru ? 'Убрать' : 'Remove'}
                  className="grid h-7 w-7 place-items-center rounded-full text-muted transition hover:bg-red-500/15 hover:text-red-400"
                >
                  <X size={14} />
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}

      <div className="px-4">
        {tracks.length > 0 ? (
          <TrackList
            tracks={tracks}
            context={{ id: 'downloads', name: ru ? 'Скачанное' : 'Downloads' }}
            showHeader
          />
        ) : (
          <div className="px-3 py-10 text-center text-sm text-muted">
            {ru
              ? 'Пока ничего не скачано. Нажми «Скачать» в плейлисте или правой кнопкой по треку → «Скачать офлайн».'
              : 'Nothing downloaded yet. Click Download in a playlist or right-click any track → Download offline.'}
          </div>
        )}
      </div>
    </div>
  )
}
