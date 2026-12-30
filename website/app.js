const $ = (s) => document.querySelector(s)
const $$ = (s) => [...document.querySelectorAll(s)]
// Если в системе анимации выключены, сайт их тоже выключает, но даёт кнопку «включить»
const store = (k, v) => { try { return v === undefined ? localStorage.getItem(k) : localStorage.setItem(k, v) } catch { return null } }
if (new URLSearchParams(location.search).get('anim')) store('anim', '1')
const systemCalm = matchMedia('(prefers-reduced-motion: reduce)').matches
const calm = systemCalm && store('anim') !== '1'
document.documentElement.classList.toggle('calm', calm)
const SOURCE_URL = 'https://maxganon1.github.io/soundhub/altstore-source.json'

let lang = siteLang()
const t = (ru, en) => siteT(lang, ru, en)
/* ---------- Пришёл по ссылке друга: показываем ник, который надо вписать при регистрации ---------- */
const refNick = (new URLSearchParams(location.search).get('ref') || '').replace(/^@/, '')
if (/^[\w.]{1,24}$/.test(refNick)) {
  const REF = {
    ru: ['Тебя пригласил @{0}. Впиши этот ник при регистрации в SoundHub — и вы оба получите по 600 поинтов.', 'Скопировать ник', 'Скопировано'],
    en: ['@{0} invited you. Enter this username when you sign up in SoundHub and you both get 600 points.', 'Copy username', 'Copied'],
    uk: ['Тебе запросив @{0}. Впиши цей нік під час реєстрації в SoundHub — і ви обоє отримаєте по 600 поінтів.', 'Скопіювати нік', 'Скопійовано'],
    pl: ['Zaprasza Cię @{0}. Wpisz ten nick przy rejestracji w SoundHub, a oboje dostaniecie po 600 punktów.', 'Kopiuj nick', 'Skopiowano'],
    zh: ['@{0} 邀请了你。在 SoundHub 注册时填写这个用户名，你们俩各得 600 积分。', '复制用户名', '已复制']
  }
  const [text, copy, copied] = REF[lang] || REF.en
  const bar = document.createElement('div')
  bar.className = 'refbar'
  const p = document.createElement('span')
  p.textContent = text.replace('{0}', refNick)
  const b = document.createElement('button')
  b.textContent = copy
  b.onclick = () => navigator.clipboard.writeText(refNick).then(() => { b.textContent = copied })
  bar.append(p, b)
  document.body.prepend(bar)
}
let guide = 'sideloadly'
let allUpdates = false
let pc = null
let mobile = null

/* ---------- Кнопка под устройство посетителя ---------- */
const ua = navigator.userAgent
const os = /Android/i.test(ua) ? 'android' : /iPhone|iPad|iPod/i.test(ua) ? 'ios' : /Macintosh/i.test(ua) ? 'mac' : 'win'
const mainBtn = $(`#hero-buttons [data-os="${os}"]`)
mainBtn.classList.add('main')
$('#hero-buttons').prepend(mainBtn)
if (os !== 'win') {
  const win = $('#hero-buttons [data-os=win]')
  win.innerHTML = win.dataset.en = 'Windows'
  mainBtn.innerHTML = os === 'ios' ? 'Установить на iPhone' : os === 'mac' ? 'Скачать для Mac' : 'Скачать для Android'
  mainBtn.dataset.en = os === 'ios' ? 'Install on iPhone' : os === 'mac' ? 'Download for Mac' : 'Download for Android'
}

/* ---------- Тексты и версии ---------- */
$$('[data-en]').forEach((el) => (el.dataset.ru = el.innerHTML))
$$('[data-en-label]').forEach((el) => (el.dataset.ruLabel = el.getAttribute('aria-label')))

const size = (b) => `${Math.round(b / 1048576)} ${t('МБ', 'MB')}`
const copyText = (btn, text, done) => {
  const before = btn.textContent
  navigator.clipboard?.writeText(text).then(() => {
    btn.textContent = done
    setTimeout(() => (btn.textContent = before), 1600)
  }).catch(() => {})
}

function render() {
  document.documentElement.lang = lang
  $$('[data-en]').forEach((el) => (el.innerHTML = t(el.dataset.ru, el.dataset.en)))
  $('#anim').textContent = calm ? t('Включить анимации', 'Turn on animations') : t('Выключить анимации', 'Turn off animations')
  $$('[data-en-label]').forEach((el) => el.setAttribute('aria-label', t(el.dataset.ruLabel, el.dataset.enLabel)))

  if (pc) {
    $$('[data-dl=win]').forEach((a) => (a.href = pc.downloadUrl))
    $('#v-win').textContent = `${pc.version}, ${size(pc.sizeBytes)}`
    const sha = $('#sha')
    sha.hidden = !pc.sha256
    sha.textContent = t('Скопировать SHA-256 для Windows', 'Copy SHA-256 for Windows')
    sha.onclick = () => copyText(sha, pc.sha256, t('Скопировано', 'Copied'))
  }
  if (mobile) {
    $$('[data-dl=android]').forEach((a) => (a.href = mobile.androidUrl))
    $$('[data-dl=ios]').forEach((a) => (a.href = mobile.iosUrl))
    $('#v-android').textContent = `${mobile.version}, ${size(mobile.androidSizeBytes)}`
    $('#v-ios').textContent = `${mobile.iosVersion || mobile.version}, ${size(mobile.iosSizeBytes)}, iOS 15.1+`
  }
  renderGuide()
  renderHistory()
}

function renderGuide() {
  const g = GUIDE[lang] || SITE_GUIDE[lang] || GUIDE.en
  const ipa = $('[data-dl=ios]').href
  $('#steps').innerHTML = g.steps[guide]
    .map(([h, t]) => `<li><h3>${h}</h3><p>${t.replace(/https:[^"]+\.ipa/g, ipa)}</p></li>`).join('')
  $('#faq').innerHTML = g.faq.map(([q, a]) => `<details><summary>${q}</summary><p>${a}</p></details>`).join('')
  const btn = $('#copy-source')
  btn.hidden = guide !== 'altstore'
  btn.textContent = g.copy
  btn.onclick = () => copyText(btn, SOURCE_URL, g.copied)
  $$('#guide-tabs button').forEach((b) => b.setAttribute('aria-pressed', b.dataset.guide === guide))
}

function renderHistory() {
  if (!pc) return
  $('#history').replaceChildren(...(pc.history || []).slice(0, allUpdates ? undefined : 5).map((r, i) => {
    const d = document.createElement('details')
    d.open = i === 0
    const s = document.createElement('summary')
    const t = document.createElement('time')
    t.dateTime = r.date || ''
    t.textContent = r.date ? new Date(r.date + 'T12:00').toLocaleDateString(lang, { day: 'numeric', month: 'long' }) : ''
    s.append(r.version, t)
    const ul = document.createElement('ul')
    ;(r.notes || []).forEach((n) => ul.appendChild(document.createElement('li')).textContent = n)
    d.append(s, ul)
    return d
  }))
}

siteLangPicker($('#lang'), lang, (l) => { lang = l; render() })
$$('#guide-tabs button').forEach((b) => (b.onclick = () => { guide = b.dataset.guide; renderGuide() }))

$('#all-updates').onclick = () => { allUpdates = true; $('#all-updates').hidden = true; renderHistory() }

const load = (f) => fetch(`./${f}?t=${Date.now()}`, { cache: 'no-store' }).then((r) => (r.ok ? r.json() : null)).catch(() => null)
load('latest.json').then((d) => { if (d?.version) { pc = d; render() } })
load('mobile-latest.json').then((d) => { if (d?.version) { mobile = d; render() } })
render()

/* ---------- Видео играют, только когда их видно ---------- */
const seen = new Set()
const playVisible = () => $$('video').forEach((v) => {
  const panel = v.closest('.panel')
  if (seen.has(v) && !calm && (!panel || panel.classList.contains('on'))) v.play().catch(() => {})
  else v.pause()
})
const vio = new IntersectionObserver((es) => {
  es.forEach((e) => (e.isIntersecting ? seen.add(e.target) : seen.delete(e.target)))
  playVisible()
}, { threshold: 0.15 })
$$('video').forEach((v) => vio.observe(v))

/* ---------- Шкала ---------- */
const scroller = $('#scroller')
const canvas = $('#scale')
const ctx = canvas.getContext('2d')
const tabs = $$('[role=tab]')
const panels = $$('.panel')
const STEPS = 20 // делений между станциями
let pitch = 300
let current = -1
let onScreen = true

const at = (i) => i * pitch
const nearest = () => Math.max(0, Math.min(tabs.length - 1, Math.round(scroller.scrollLeft / pitch)))

function select(i) {
  if (i === current) return
  const first = current < 0
  panels.forEach((p, k) => {
    p.classList.toggle('prev', k === current)
    p.classList.toggle('on', k === i)
    p.classList.toggle('play', k === i && !first)
  })
  tabs.forEach((t, k) => { t.setAttribute('aria-selected', k === i); t.tabIndex = k === i ? 0 : -1 })
  current = i
  const v = panels[i].querySelector('video')
  if (v) v.currentTime = 0
  playVisible()
}

// Своя прокрутка: одинаково работает во всех браузерах и её можно прервать пальцем
let glide = 0
function goTo(i, ms = 650) {
  cancelAnimationFrame(glide)
  const from = scroller.scrollLeft, to = at(i), t0 = performance.now()
  if (calm || Math.abs(from - to) < 1) { scroller.scrollLeft = to; scroller.classList.remove('drag'); return }
  scroller.classList.add('drag') // прилипание выключено, пока едем
  const step = (t) => {
    const k = Math.min(1, (t - t0) / ms)
    scroller.scrollLeft = from + (to - from) * (1 - (1 - k) ** 4)
    if (k < 1) glide = requestAnimationFrame(step)
    else scroller.classList.remove('drag')
  }
  glide = requestAnimationFrame(step)
}

function layout() {
  const keep = Math.max(current, 0)
  pitch = tabs[0].offsetWidth
  const pad = scroller.clientWidth / 2 - pitch / 2
  $('.stations').style.paddingInline = `${pad}px`
  const dpr = Math.min(devicePixelRatio || 1, 2)
  canvas.width = canvas.clientWidth * dpr
  canvas.height = canvas.clientHeight * dpr
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
  cancelAnimationFrame(glide)
  scroller.classList.remove('drag')
  scroller.scrollLeft = at(keep)
  draw(performance.now())
}

function draw(time) {
  const w = canvas.clientWidth, h = canvas.clientHeight, x0 = w / 2 - scroller.scrollLeft, gap = pitch / STEPS
  ctx.clearRect(0, 0, w, h)
  for (let n = Math.ceil(-x0 / gap); n * gap + x0 < w; n++) {
    const x = n * gap + x0
    const d = (x - w / 2) / 130
    const near = Math.exp(-d * d)
    const station = n % STEPS === 0 && n >= 0 && n < tabs.length * STEPS
    const base = station ? 96 : n % 5 === 0 ? 48 : 26
    // рядом со стрелкой деления качаются, как эквалайзер
    const beat = calm ? 0.4 : (Math.sin(time / 210 + n * 1.7) + Math.sin(time / 340 + n * 2.9)) / 4 + 0.5
    const len = Math.min(h * 0.56, base + near * 58 * beat)
    ctx.globalAlpha = station ? 1 : 0.3 + near * 0.6
    ctx.fillStyle = near > 0.12 && !station ? '#c58bff' : '#f4f2f8'
    ctx.fillRect(x - 1, h - len, 2, len)
  }
  ctx.globalAlpha = 1
  tabs.forEach((t, i) => {
    const k = Math.max(0, 1 - Math.abs(at(i) - scroller.scrollLeft) / pitch)
    t.style.transform = `scale(${1 + k * 0.32})`
  })
}
const loop = (t) => { if (onScreen) { draw(t); if (!calm) requestAnimationFrame(loop) } }
new IntersectionObserver(([e]) => {
  const was = onScreen
  onScreen = e.isIntersecting
  if (onScreen && !was) requestAnimationFrame(loop)
}).observe($('#tuner'))

scroller.addEventListener('scroll', () => { if (ready) select(nearest()); if (calm) draw(0) }, { passive: true })
tabs.forEach((t, i) => {
  t.addEventListener('click', () => { if (!moved) goTo(i) })
  t.addEventListener('keydown', (e) => {
    const d = { ArrowRight: 1, ArrowLeft: -1 }[e.key]
    if (!d) return
    e.preventDefault()
    const k = (i + d + tabs.length) % tabs.length
    goTo(k)
    tabs[k].focus({ preventScroll: true })
  })
})

// Мышью шкалу можно тащить; пальцем это делает сам браузер
let drag = null
let moved = false
scroller.addEventListener('pointerdown', (e) => {
  cancelAnimationFrame(glide)
  moved = false
  if (e.pointerType === 'touch' || e.button) { scroller.classList.remove('drag'); return }
  drag = { x: e.clientX, left: scroller.scrollLeft, v: 0, last: e.clientX }
})
addEventListener('pointermove', (e) => {
  if (!drag) return
  if (Math.abs(e.clientX - drag.x) > 5) { moved = true; scroller.classList.add('drag') }
  if (!moved) return
  drag.v = e.clientX - drag.last
  drag.last = e.clientX
  scroller.scrollLeft = drag.left - (e.clientX - drag.x)
})
const drop = () => {
  if (!drag) return
  const v = drag.v
  drag = null
  if (moved) goTo(Math.max(0, Math.min(tabs.length - 1, Math.round((scroller.scrollLeft - v * 3) / pitch))), 500)
}
addEventListener('pointerup', drop)
addEventListener('pointercancel', drop)

// При открытии шкала сама доезжает до SoundCloud
let ready = false
select(1)
layout()
if (!calm) {
  scroller.classList.add('drag')
  scroller.scrollLeft = at(3)
  requestAnimationFrame(loop)
  goTo(1, 1500)
}
setTimeout(() => (ready = true), calm ? 50 : 1550)
let width = innerWidth
addEventListener('resize', () => { if (innerWidth !== width) { width = innerWidth; layout() } })
document.fonts?.ready.then(() => draw(0))

$('#anim').hidden = !systemCalm
$('#anim').onclick = () => { store('anim', calm ? '1' : '0'); location.replace(location.pathname) }

/* ---------- Подарки подпрыгивают по клику ---------- */
$$('#gifts button').forEach((b) => {
  b.onclick = () => { b.classList.remove('spin'); void b.offsetWidth; b.classList.add('spin') }
})
