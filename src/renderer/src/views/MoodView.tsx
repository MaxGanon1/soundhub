import { tx } from '@renderer/lib/i18n'
import { useEffect, useState } from 'react'
import { Loader2 } from 'lucide-react'
import { Cover, HScroll, Section } from '@renderer/components/ui'
import { useT } from '@renderer/lib/i18n'
import { useUI } from '@renderer/store/ui'
import { moodById, moods, type MoodSection } from '@shared/moods'

/** Row of moods for the home page. */
export function MoodRow(): JSX.Element {
  const ru = useT().lang === 'ru'
  const navigate = useUI((s) => s.navigate)
  return (
    <Section title={tx('Под настроение', 'Moods')}>
      <HScroll>
        {moods().map((m) => (
          <button
            key={m.id}
            onClick={() => navigate({ name: 'mood', id: m.id })}
            className="ml-3 flex h-[92px] w-[176px] shrink-0 items-end rounded-xl p-3.5 text-left text-[19px] font-bold leading-[1.1] tracking-tight text-black/90 transition hover:brightness-110"
            style={{ backgroundColor: m.color }}
          >
            {tx(m.ru, m.en)}
          </button>
        ))}
      </HScroll>
    </Section>
  )
}

export function MoodView({ id }: { id: string }): JSX.Element {
  const lang = useT().lang === 'ru' ? 'ru' : 'en'
  const ru = lang === 'ru'
  const navigate = useUI((s) => s.navigate)
  const mood = moodById(id)
  const [sections, setSections] = useState<MoodSection[] | null>(null)
  const [failed, setFailed] = useState(false)
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    let alive = true
    setSections(null)
    setFailed(false)
    window.soundhub.catalog
      .getMood(id, lang)
      .then((s) => alive && setSections(s))
      .catch(() => alive && setFailed(true))
    return () => {
      alive = false
    }
  }, [id, lang, attempt])

  return (
    <div className="pb-12">
      <header className="flex h-44 items-end px-7 pb-6" style={{ backgroundColor: mood?.color }}>
        <h1 className="text-5xl font-bold tracking-tight text-black/90">{tx(mood?.ru ?? '', mood?.en ?? '')}</h1>
      </header>
      <div className="px-7">
        {failed ? (
          <div className="mt-8 text-[15px] text-muted">
            {tx('Не получилось загрузить плейлисты.', 'Could not load the playlists.')}
            <button onClick={() => setAttempt((n) => n + 1)} className="ml-3 rounded-full bg-surface2/70 px-4 py-2 text-sm font-semibold text-fg transition hover:bg-surface2">
              {tx('Ещё раз', 'Try again')}
            </button>
          </div>
        ) : !sections ? (
          <Loader2 size={26} className="mx-auto mt-14 animate-spin text-muted" />
        ) : (
          sections.map((s) => (
            <Section key={s.title} title={s.title}>
              <HScroll>
                {s.items.map((p) => (
                  <button
                    key={p.id}
                    onClick={() => navigate({ name: 'remote-playlist', source: 'youtube', playlistId: p.id, title: p.name, cover: p.cover })}
                    className="group w-[196px] shrink-0 self-start rounded-xl p-3 text-left transition hover:bg-surface2/50"
                  >
                    <Cover src={p.cover} seed={p.name} iconSize={36} className="aspect-square w-full rounded-lg" />
                    <span className="mt-2.5 line-clamp-2 text-[15px] font-semibold leading-snug text-fg">{p.name}</span>
                  </button>
                ))}
              </HScroll>
            </Section>
          ))
        )}
      </div>
    </div>
  )
}
