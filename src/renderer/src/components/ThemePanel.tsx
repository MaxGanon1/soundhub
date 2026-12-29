import { tx } from '@renderer/lib/i18n'
import { Check, Palette, RotateCcw, Sparkles, X } from 'lucide-react'
import { Slider, Toggle } from './ui'
import { rgbCss } from '@renderer/lib/colors'
import { cx } from '@renderer/lib/format'
import { useT } from '@renderer/lib/i18n'
import { ACCENTS, PRESETS, useTheme, type PresetDef } from '@renderer/store/theme'

function PresetPreview({ p, accent }: { p: PresetDef; accent: string }): JSX.Element {
  const pal = p.palette
  const glass = p.id === 'glass' || p.id === 'light'
  const neon = p.id === 'neon'
  const light = Boolean(p.isLight)
  const surface = {
    background: `rgb(${pal.surface} / ${glass ? (light ? 0.78 : 0.45) : 1})`,
    border: `1px solid rgb(${pal.border} / ${neon ? 0.35 : pal.borderAlpha + 0.04})`,
    backdropFilter: glass ? 'blur(6px)' : undefined,
    boxShadow: neon ? `0 0 6px ${accent}55` : undefined
  }
  const barStrong = light ? 'bg-slate-900/25' : 'bg-white/30'
  const barSoft = light ? 'bg-slate-900/12' : 'bg-white/15'
  return (
    <div className="relative h-[74px] overflow-hidden rounded-lg" style={{ background: `rgb(${pal.bg})` }}>
      {glass && (
        <>
          <div
            className="absolute -left-3 -top-5 h-16 w-16 rounded-full blur-xl"
            style={{ background: accent, opacity: light ? 0.38 : 0.55 }}
          />
          <div
            className="absolute -bottom-6 right-0 h-14 w-14 rounded-full blur-xl"
            style={{ background: '#6d5dfc', opacity: light ? 0.3 : 0.5 }}
          />
        </>
      )}
      <div className="absolute bottom-1.5 left-1.5 top-1.5 w-5 rounded" style={surface} />
      <div className="absolute bottom-6 left-8 right-1.5 top-1.5 rounded p-1.5" style={surface}>
        <div
          className="h-1.5 w-9 rounded-full"
          style={{ background: accent, boxShadow: neon ? `0 0 8px ${accent}` : undefined }}
        />
        <div className={cx('mt-1.5 h-1 w-14 rounded-full', barStrong)} />
        <div className={cx('mt-1 h-1 w-10 rounded-full', barSoft)} />
      </div>
      <div className="absolute bottom-1.5 left-8 right-1.5 flex h-3.5 items-center rounded px-1.5" style={surface}>
        <div className={cx('h-[3px] flex-1 rounded-full', barSoft)}>
          <div className="h-[3px] w-1/2 rounded-full" style={{ background: accent }} />
        </div>
      </div>
    </div>
  )
}

export function ThemePanel(): JSX.Element {
  const { t, lang } = useT()
  const ru = lang === 'ru'
  const open = useTheme((s) => s.panelOpen)
  const preset = useTheme((s) => s.preset)
  const accent = useTheme((s) => s.accent)
  const transparency = useTheme((s) => s.transparency)
  const ambientBlur = useTheme((s) => s.ambientBlur)
  const coverAmbiance = useTheme((s) => s.coverAmbiance)
  const smoothMotion = useTheme((s) => s.smoothMotion)
  const animatedAmbient = useTheme((s) => s.animatedAmbient)
  const lyricsBlur = useTheme((s) => s.lyricsBlur)
  const coverPulse = useTheme((s) => s.coverPulse)
  const snowEffect = useTheme((s) => s.snowEffect)
  const launchEffects = useTheme((s) => s.launchEffects)
  const waveEffect = useTheme((s) => s.waveEffect)
  const blurStrength = useTheme((s) => s.blurStrength)
  const ambient = useTheme((s) => s.ambient)
  const {
    setPreset,
    setAccent,
    setTransparency,
    setAmbientBlur,
    setCoverAmbiance,
    setSmoothMotion,
    setAnimatedAmbient,
    setLyricsBlur,
    setCoverPulse,
    setSnowEffect,
    setLaunchEffects,
    setBlurStrength,
    togglePanel,
    resetEffects
  } = useTheme.getState()

  return (
    <aside
      className={cx(
        'panel-strong fixed bottom-[104px] right-2 top-12 z-40 flex w-[360px] flex-col shadow-2xl shadow-black/50 transition-all duration-300 ease-out',
        open ? 'translate-x-0 opacity-100' : 'pointer-events-none translate-x-[110%] opacity-0'
      )}
      aria-hidden={!open}
    >
      <div className="flex items-center justify-between px-5 pb-3 pt-5">
        <div className="flex items-center gap-2.5">
          <div className="accent-btn grid h-8 w-8 place-items-center rounded-lg">
            <Palette size={16} />
          </div>
          <h3 className="text-base font-bold text-fg">{t('theme.title')}</h3>
        </div>
        <button
          onClick={() => togglePanel(false)}
          className="grid h-8 w-8 place-items-center rounded-full text-muted hover:bg-surface2/60 hover:text-fg"
          aria-label="Close"
        >
          <X size={17} />
        </button>
      </div>

      <div className="flex-1 space-y-6 overflow-y-auto px-5 pb-6">
        {/* Presets */}
        <section>
          <h4 className="mb-2.5 text-[11px] font-bold text-muted">{t('theme.presets')}</h4>
          <div className="grid grid-cols-2 gap-2.5">
            {PRESETS.map((p) => {
              const active = preset === p.id
              return (
                <button
                  key={p.id}
                  onClick={() => setPreset(p.id)}
                  className={cx(
                    'relative rounded-xl p-1.5 text-left transition',
                    active ? 'is-active bg-accent/10 ring-2 ring-accent' : 'bg-surface2/40 hover:bg-surface2/70'
                  )}
                >
                  <PresetPreview p={p} accent={accent} />
                  <div className="px-1 pb-0.5 pt-2">
                    <div className="text-[13px] font-semibold text-fg">{p.name}</div>
                    <div className="mt-0.5 line-clamp-2 text-[11px] leading-snug text-muted">{p.description}</div>
                  </div>
                  {active && (
                    <span className="accent-btn absolute right-2.5 top-2.5 grid h-5 w-5 place-items-center rounded-full">
                      <Check size={12} strokeWidth={3} />
                    </span>
                  )}
                </button>
              )
            })}
          </div>
        </section>

        {/* Accent */}
        <section>
          <h4 className="mb-2.5 text-[11px] font-bold text-muted">{t('theme.accent')}</h4>
          <div className="flex flex-wrap items-center gap-3">
            {ACCENTS.map((a) => {
              const active = accent.toLowerCase() === a.hex
              return (
                <button
                  key={a.id}
                  title={a.name}
                  onClick={() => setAccent(a.hex)}
                  className={cx(
                    'grid h-9 w-9 place-items-center rounded-full transition hover:scale-110',
                    active && 'ring-2 ring-fg/80 ring-offset-2 ring-offset-transparent'
                  )}
                  style={{ background: a.hex, boxShadow: active ? `0 0 18px ${a.hex}aa` : undefined }}
                >
                  {active && <Check size={16} strokeWidth={3} className="text-black/80" />}
                </button>
              )
            })}
            <label
              title="Custom color"
              className={cx(
                'relative grid h-9 w-9 cursor-pointer place-items-center overflow-hidden rounded-full transition hover:scale-110',
                !ACCENTS.some((a) => a.hex === accent.toLowerCase()) && 'ring-2 ring-fg/80 ring-offset-2 ring-offset-transparent'
              )}
              style={{ background: 'conic-gradient(#f43f5e, #f59e0b, #84cc16, #06b6d4, #8b5cf6, #f43f5e)' }}
            >
              <input
                type="color"
                value={accent}
                onChange={(e) => setAccent(e.target.value)}
                className="absolute inset-0 cursor-pointer opacity-0"
              />
              <span className="h-4 w-4 rounded-full border-2 border-white/90" style={{ background: accent }} />
            </label>
          </div>
        </section>

        {/* Glass & Effects */}
        <section>
          <h4 className="mb-1.5 text-[11px] font-bold text-muted">{t('theme.effects')}</h4>
          <div className="-mx-3 space-y-0.5">
            <Toggle
              checked={ambientBlur}
              onChange={setAmbientBlur}
              label={t('theme.blur')}
              description={t('theme.blurDesc')}
            />
            <Toggle
              checked={coverAmbiance}
              onChange={setCoverAmbiance}
              label={t('theme.ambiance')}
              description={t('theme.ambianceDesc')}
            />
            <Toggle
              checked={smoothMotion}
              onChange={setSmoothMotion}
              label={tx('Плавные анимации', 'Smooth animations')}
              description={tx('Плавные переходы панелей, кнопок и прокрутка текста', 'Fluid transitions for panels, buttons & lyrics scroll')}
            />
            <Toggle
              checked={animatedAmbient}
              onChange={setAnimatedAmbient}
              label={tx('Живой фоновый градиент', 'Animated ambient drift')}
              description={tx('Медленное «дыхание» цветовых пятен на фоне', 'Slow drifting movement of background glow blobs')}
            />
            <Toggle
              checked={lyricsBlur}
              onChange={setLyricsBlur}
              label={tx('Фокус-размытие текста', 'Lyrics focus blur')}
              description={tx('Лёгкое размытие неактивных строк как в Apple Music', 'Soft blur on inactive lyric lines like Apple Music')}
            />
            <Toggle
              checked={coverPulse}
              onChange={setCoverPulse}
              label={tx('Пульсация обложки', 'Playing cover glow')}
              description={tx('Мягкое свечение обложки во время воспроизведения', 'Subtle pulsing accent glow while a track plays')}
            />
            <Toggle
              checked={snowEffect}
              onChange={setSnowEffect}
              label={tx('Новогодний снег ❄️', 'New Year snow ❄️')}
              description={tx('Лёгкий праздничный снегопад поверх интерфейса', 'Gentle festive snowfall overlay across the app')}
            />
            <Toggle
              checked={waveEffect}
              onChange={(v) => useTheme.getState().setWaveEffect(v)}
              label={tx('Живая «Моя волна»', 'Living My wave')}
              description={tx('Шар на главной пульсирует под музыку. Выключи, если компьютер слабый', 'The orb on Home pulses with the music. Turn off on a slow computer')}
            />
            <Toggle
              checked={launchEffects}
              onChange={setLaunchEffects}
              label={tx('Эффекты при запуске', 'Launch effects')}
              description={tx('Логотип в цвете акцента с анимацией при входе', 'Accent-tinted animated logo splash on startup')}
            />
          </div>

          <div className="mt-2 rounded-xl px-0 py-2">
            <div className="mb-2 flex items-center justify-between text-sm">
              <span className="font-medium text-fg">{t('theme.transparency')}</span>
              <span className="rounded-md bg-surface2/60 px-1.5 py-0.5 text-xs tabular-nums text-muted">{transparency}%</span>
            </div>
            <Slider value={transparency} max={100} onChange={setTransparency} label={t('theme.transparency')} />
            <div className="mt-1 flex justify-between text-[10px] text-muted">
              <span>{t('theme.solid')}</span>
              <span>{t('theme.glass')}</span>
            </div>
          </div>

          <div className="mt-1 rounded-xl px-0 py-2">
            <div className="mb-2 flex items-center justify-between text-sm">
              <span className="font-medium text-fg">{tx('Сила размытия фона', 'Ambient blur strength')}</span>
              <span className="rounded-md bg-surface2/60 px-1.5 py-0.5 text-xs tabular-nums text-muted">{blurStrength}px</span>
            </div>
            <Slider
              value={blurStrength - 20}
              max={120}
              onChange={(v) => setBlurStrength(v + 20)}
              label={tx('Сила размытия фона', 'Ambient blur strength')}
            />
          </div>

          {coverAmbiance && (
            <div className="mt-2 flex items-center gap-2 rounded-xl bg-surface2/40 px-3 py-2.5 text-xs text-muted">
              <Sparkles size={14} className="text-accent" />
              {ambient ? (
                <>
                  <span className="flex-1">{t('theme.extracted')}</span>
                  {ambient.map((c, i) => (
                    <span key={i} className="h-5 w-5 rounded-full ring-1 ring-fg/20" style={{ background: rgbCss(c) }} />
                  ))}
                </>
              ) : (
                <span>{t('theme.playHint')}</span>
              )}
            </div>
          )}
        </section>

        <button
          onClick={resetEffects}
          className="flex w-full items-center justify-center gap-2 rounded-xl bg-surface2/50 py-2.5 text-sm font-medium text-fg/80 transition hover:bg-surface2 hover:text-fg"
        >
          <RotateCcw size={15} /> {t('theme.reset')}
        </button>
      </div>
    </aside>
  )
}
