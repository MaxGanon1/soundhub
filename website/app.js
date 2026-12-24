const FALLBACK_MANIFEST = {
  version: '1.3.5',
  releaseDate: '2026-12-24',
  downloadUrl: 'https://github.com/MaxGanon1/soundhub/releases/download/v1.3.5/SoundHub.Setup.1.3.5.exe',
  sha256: '7bee0c0bd1e086e4091bc6acd29c89f911057b748d481d8b465a8975fc30cb86',
  sizeBytes: 118537593,
  socialEnabled: true,
  notes: [
    'Облачная синхронизация лайкнутых треков и плейлистов между ПК и телефоном (iPhone / Android) через твой аккаунт SoundHub Social.'
  ],
  history: [
    {
      version: '1.3.5',
      date: '2026-12-24',
      notes: [
        'Облачная синхронизация лайкнутых треков и плейлистов между ПК и телефоном (iPhone / Android) через твой аккаунт SoundHub Social.'
      ]
    },
    {
      version: '1.3.4',
      date: '2026-12-24',
      notes: [
        'При ошибке потока трек больше НЕ перескакивает на следующий — SoundHub автоматически переключает этот же трек между YouTube Music и SoundCloud.',
        'Ручной переключатель версии (YT Music ↔ SoundCloud) теперь доступен на любом онлайн-треке через ПКМ и панель «Сейчас играет».'
      ]
    },
    {
      version: '1.3.3',
      date: '2026-12-24',
      notes: [
        'Исправлен автоперезапуск SoundHub после тихого обновления: скрипт теперь дожидается полного завершения установщика (start "" /wait) перед запуском новой версии.'
      ]
    },
    {
      version: '1.3.2',
      "date": "2026-12-24",
      "notes": [
        "Фиты через «&» (например, OG Buda & 4n Way, Scally Milano & Big Baby Tape) теперь тоже разделяются на отдельные кликабельные ссылки (известные дуэты вроде Miyagi & Andy Panda остаются цельными).",
        "Тестовое обновление для проверки тихой фоновой автозагрузки и установки без мастера (/S)."
      ]
    },
    {
      version: '1.3.1',
      date: '2026-12-24',
      notes: [
        'Поддержка фитов и совместных треков: сохраняются все артисты из YouTube Music и Deezer, каждый кликабелен, а на странице исполнителя появился раздел «Фиты и совместные треки».',
        'Автообновление как в Spotify: новые версии сами скачиваются в фоне с проверкой SHA-256 и тихо ставятся без мастера установки — по кнопке «Перезапустить» в сайдбаре или автоматически при закрытии приложения.'
      ]
    },
    {
      version: '1.3.0',
      date: '2026-12-24',
      notes: [
        'Профили, друзья, панель «Друзья слушают» (Live Activity с кнопкой Play в один клик) и личный чат с отправкой карточек треков — вход строго по желанию.',
        'Сквозное шифрование переписок (E2EE: ECDH P-256 + HKDF-SHA256 + AES-256-GCM), хранение ключей в Windows DPAPI, WebP-аватарки без EXIF и резервный код восстановления.',
        'Серверная защита Supabase: принудительный FORCE RLS на всех таблицах, лимит 25 сообщений/мин, чёрный список и удалённое отключение соцфункций (kill-switch).'
      ]
    },
    {
      version: '1.2.3',
      date: '2026-12-24',
      notes: [
        'Жёсткий фильтр свежести в «Новинках по пятницам»: только релизы не старше 14 дней с отображением точной даты выхода на каждом треке.',
        'Основной источник — авторизованный YouTube Music (новые альбомы, синглы и клипы), дополненный похожей сценой (Deezer 2-hop) и свежими аплоадами SoundCloud строго за последние 2 недели.',
        'Автообновление кэша привязано к пятничным дропам: четверг 22:00 (Варшава) / пятница 00:00 (МСК).'
      ]
    },
    {
      version: '1.2.2',
      date: '2026-12-24',
      notes: [
        'Полностью переделаны «Новинки по пятницам»: персональный Release Radar по твоим любимым и похожим артистам (RU→RU, EN→EN), без случайного кликбейта.',
        'На баннер «Новинки по пятницам» на Главной подставляется обложка твоего топ-артиста.'
      ]
    },
    {
      version: '1.2.1',
      date: '2026-12-24',
      notes: [
        'Автоматическое удаление старых скачанных установщиков из %APPDATA%\\soundhub\\updates\\ при каждом запуске и перед новым обновлением.'
      ]
    },
    {
      version: '1.2.0',
      date: '2026-12-24',
      notes: [
        'Возвращены альбомы и дискография на страницах всех исполнителей (клик открывает полный альбом).',
        'Добавлены персональные миксы как в Spotify: «Микс дня #1–#4», «Открытия недели» и карточки «THIS IS <Артист>».',
        'Добавлен широкий баннер «Новинки по пятницам» на Главной со свежими релизами YouTube Music.',
        'Автоматическая синхронизация плейлистов из YouTube Music и SoundCloud прямо в Медиатеке и на Главной.'
      ]
    },
    {
      version: '1.1.0',
      date: '2026-12-24',
      notes: [
        'Исправлен контраст заголовка «Сейчас играет» и добавлена светлая тема Frosted Light.',
        'Исправлено наложение кнопок в полноэкранном плеере на системные кнопки Windows.',
        'Улучшена точность подбора текстов песен LRCLIB и добавлена плавная 60 FPS прокрутка + ручной сдвиг ±0.5с.',
        'Добавлены отключаемые визуальные эффекты: плавные анимации, живой градиент, фокус-размытие текста и пульсация обложки.',
        'Настройки разделены на 4 категории: Общие, Аккаунты, Музыка и движок, Обновления.',
        'Добавлено встроенное автообновление (latest.json, SHA-256) и обновлённый сайт SoundHub.'
      ]
    },
    {
      version: '1.0.0',
      date: '2026-12-24',
      notes: [
        'Первый стабильный релиз SoundHub с установщиком Windows x64 и встроенным yt-dlp.exe.',
        'Прямые вкладки YouTube Music и SoundCloud (оригиналы, ремиксы, каверы, slowed/sped up и эдиты).',
        'Локальное кэширование аудиопотоков YouTube Music (обход HTTP 403).',
        'Импорт лайкнутых треков и плейлистов из YouTube Music, SoundCloud и Spotify.',
        'Бесконечное нативное радио, тексты песен LRCLIB, системный трей и глобальные медиа-клавиши.'
      ]
    }
  ]
}

const ACCENTS = [
  ['#1ed760', '30, 215, 96', '#07120b'],
  ['#ff7a1a', '255, 122, 26', '#140902'],
  ['#a855f7', '168, 85, 247', '#ffffff'],
  ['#22d3ee', '34, 211, 238', '#041216'],
  ['#f472b6', '244, 114, 182', '#170510'],
  ['#facc15', '250, 204, 21', '#141102']
]

const ICONS = {
  bolt: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"/></svg>',
  heart: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M19 14c1.49-1.46 3-3.21 3-5.5A5.5 5.5 0 0 0 16.5 3c-1.76 0-3 .5-4.5 2-1.5-1.5-2.74-2-4.5-2A5.5 5.5 0 0 0 2 8.5c0 2.3 1.5 4.05 3 5.5l7 7Z"/></svg>',
  mic: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="m12 8-9.04 9.06a2.82 2.82 0 1 0 3.98 3.98L16 12"/><circle cx="17" cy="7" r="5"/></svg>',
  palette: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><circle cx="13.5" cy="6.5" r=".5" fill="currentColor"/><circle cx="17.5" cy="10.5" r=".5" fill="currentColor"/><circle cx="8.5" cy="7.5" r=".5" fill="currentColor"/><circle cx="6.5" cy="12.5" r=".5" fill="currentColor"/><path d="M12 2C6.5 2 2 6.5 2 12s4.5 10 10 10c.926 0 1.648-.746 1.648-1.688 0-.437-.18-.835-.437-1.125-.29-.289-.438-.652-.438-1.125a1.64 1.64 0 0 1 1.668-1.668h1.996c3.051 0 5.555-2.503 5.555-5.554C21.965 6.012 17.461 2 12 2z"/></svg>',
  radio: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M4.9 19.1C1 15.2 1 8.8 4.9 4.9"/><path d="M7.8 16.2c-2.3-2.3-2.3-6.1 0-8.5"/><circle cx="12" cy="12" r="2"/><path d="M16.2 7.8c2.3 2.3 2.3 6.1 0 8.5"/><path d="M19.1 4.9C23 8.8 23 15.1 19.1 19"/></svg>',
  refresh: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12a9 9 0 0 0-9-9 9.75 9.75 0 0 0-6.74 2.74L3 8"/><path d="M3 3v5h5"/><path d="M3 12a9 9 0 0 0 9 9 9.75 9.75 0 0 0 6.74-2.74L21 16"/><path d="M16 16h5v5"/></svg>'
}

const COPY = {
  ru: {
    langBtn: 'EN',
    navPreview: 'Превью',
    navMobile: 'Android / iOS',
    navFeatures: 'Возможности',
    navChangelog: 'Обновления',
    title: 'Вся музыка в одном <span>чистом</span> плеере',
    desc: 'SoundHub объединяет YouTube Music, SoundCloud, плейлисты Spotify и локальные файлы на ПК с плавными 60 FPS текстами, радио и кастомными темами.',
    download: 'Скачать для Windows',
    heroMobileBtn: 'Android & iOS',
    changelogLink: 'История обновлений',
    mobileTitle: 'SoundHub на телефоне',
    mobileSub: 'Единый аккаунт с ПК: друзья, «Друзья слушают», E2EE-чат, тексты LRCLIB и Новинки по пятницам',
    androidTitle: 'Android',
    androidDesc: 'Прямая установка APK без Google Play. Фоновое аудио, SoundCloud + YouTube Music и синхронизация с ПК.',
    androidBtn: 'Скачать APK',
    iosTitle: 'iPhone / iPad (iOS)',
    iosDesc: 'Ставится через Sideloadly (с автопродлением по Wi-Fi), AltStore или SideStore. Обновления в 1 тап через Source URL.',
    iosBtn: 'Скачать IPA',
    altstoreBtn: 'AltStore / SideStore URL',
    altstoreCopied: 'Ссылка скопирована!',
    featuresTitle: 'Возможности SoundHub',
    featuresSub: 'Всё необходимое для комфортного прослушивания на Windows',
    changelogTitle: 'Актуальные обновления',
    changelogSub: 'История релизов подгружается автоматически из latest.json',
    release: 'Релиз',
    size: 'Размер',
    latest: 'Актуальная',
    copied: 'SHA-256 скопирован',
    footer: 'SoundHub • Windows x64, Android & iOS • Автообновление через latest.json',
    mockSearch: 'Поиск YouTube Music и SoundCloud…',
    mockHome: 'Главная',
    mockNavSearch: 'Поиск',
    mockLib: 'Медиатека',
    mockLiked: 'Любимые',
    mockAll: 'Все',
    mockLocal: 'Локальные',
    mockNp: 'Сейчас играет',
    features: [
      ['bolt', 'YouTube Music и SoundCloud', 'Оригиналы, ремиксы, каверы, slowed и эдиты с мгновенным HLS и локальным кэшем.'],
      ['heart', 'Лайки и плейлисты', 'Удобный импорт коллекций из YouTube Music, SoundCloud и Spotify в один клик.'],
      ['mic', 'Плавные тексты 60 FPS', 'Синхронные тексты с мягким фокус-размытием, автоскроллом и ручным сдвигом ±0.5с.'],
      ['palette', '5 тем и отключаемые эффекты', 'Ambient Glass, Midnight Neon, Frosted Light, свои акценты и тумблеры всех эффектов.'],
      ['radio', 'Бесконечное радио', 'Нативные рекомендации YouTube Music и SoundCloud продолжают музыку автоматически.'],
      ['refresh', 'Автообновление', 'Тихая проверка новых версий при запуске, проверка SHA-256 и установка прямо из приложения.']
    ]
  },
  en: {
    langBtn: 'RU',
    navPreview: 'Preview',
    navMobile: 'Android / iOS',
    navFeatures: 'Features',
    navChangelog: 'Updates',
    title: 'All your music in one <span>clean</span> hub',
    desc: 'SoundHub brings YouTube Music, SoundCloud, Spotify playlists, and local PC files together with smooth 60 FPS lyrics, radio, and custom themes.',
    download: 'Download for Windows',
    heroMobileBtn: 'Android & iOS',
    changelogLink: 'Changelog',
    mobileTitle: 'SoundHub Mobile',
    mobileSub: 'Synced with Desktop: same account, friends, Live Activity, E2EE chat, LRCLIB lyrics & Release Radar',
    androidTitle: 'Android',
    androidDesc: 'Direct APK install with no Google Play required. Background audio, SoundCloud + YouTube Music & desktop sync.',
    androidBtn: 'Download APK',
    iosTitle: 'iPhone / iPad (iOS)',
    iosDesc: 'Install via Sideloadly (Wi-Fi auto-refresh), AltStore or SideStore. 1-tap updates via Source URL.',
    iosBtn: 'Download IPA',
    altstoreBtn: 'AltStore / SideStore URL',
    altstoreCopied: 'Source URL copied!',
    featuresTitle: 'SoundHub Features',
    featuresSub: 'Everything you need for a clean desktop listening experience',
    changelogTitle: 'Latest updates',
    changelogSub: 'Release feed loaded automatically from latest.json',
    release: 'Released',
    size: 'Size',
    latest: 'Latest',
    copied: 'SHA-256 copied',
    footer: 'SoundHub • Windows x64, Android & iOS • Auto-updates powered by latest.json',
    mockSearch: 'Search YouTube Music & SoundCloud…',
    mockHome: 'Home',
    mockNavSearch: 'Search',
    mockLib: 'Library',
    mockLiked: 'Liked Songs',
    mockAll: 'All',
    mockLocal: 'Local PC',
    mockNp: 'Now Playing',
    features: [
      ['bolt', 'YouTube Music & SoundCloud', 'Originals, remixes, covers, slowed & edits with fast HLS and local stream caching.'],
      ['heart', 'Likes & Playlists', 'Import your liked tracks and playlists from YouTube Music, SoundCloud, and Spotify.'],
      ['mic', 'Smooth 60 FPS Lyrics', 'Synced lyrics with soft focus blur, silky scrolling, and manual ±0.5s timing offset.'],
      ['palette', '5 Themes & Toggleable Effects', 'Ambient Glass, Midnight Neon, Frosted Light, custom accents, and per-effect toggles.'],
      ['radio', 'Endless Radio', 'Native YouTube Music & SoundCloud recommendations keep playback flowing.'],
      ['refresh', 'Auto-Updater', 'In-app update checks, SHA-256 verification, and seamless installer launch.']
    ]
  }
}

let lang = 'ru'
let manifest = FALLBACK_MANIFEST

function formatMB(bytes) {
  if (!bytes) return '—'
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}

function renderAccents() {
  const host = document.getElementById('accents')
  host.innerHTML = ''
  ACCENTS.forEach(([hex, rgb, fg], idx) => {
    const btn = document.createElement('button')
    btn.className = 'accent-dot' + (idx === 0 ? ' active' : '')
    btn.style.background = hex
    btn.style.setProperty('--dot-color', hex)
    btn.onclick = () => {
      document.documentElement.style.setProperty('--accent', hex)
      document.documentElement.style.setProperty('--accent-rgb', rgb)
      document.documentElement.style.setProperty('--accent-fg', fg)
      host.querySelectorAll('.accent-dot').forEach((d) => d.classList.remove('active'))
      btn.classList.add('active')
    }
    host.appendChild(btn)
  })
}

function bindPresets() {
  const frame = document.getElementById('app-frame')
  document.querySelectorAll('#preset-bar .preset-btn').forEach((btn) => {
    btn.onclick = () => {
      const preset = btn.dataset.preset
      frame.dataset.preset = preset
      document.querySelectorAll('#preset-bar .preset-btn').forEach((b) => b.classList.remove('active'))
      btn.classList.add('active')
    }
  })
}

function render() {
  const c = COPY[lang]
  document.documentElement.lang = lang
  document.getElementById('lang-toggle').textContent = c.langBtn
  document.getElementById('nav-preview').textContent = c.navPreview
  document.getElementById('nav-mobile').textContent = c.navMobile
  document.getElementById('nav-features').textContent = c.navFeatures
  document.getElementById('nav-changelog').textContent = c.navChangelog
  document.getElementById('hero-pill').textContent = `Windows x64 • v${manifest.version}`
  document.getElementById('hero-title').innerHTML = c.title
  document.getElementById('hero-desc').textContent = c.desc
  document.getElementById('download-label').textContent = `${c.download} (v${manifest.version})`
  document.getElementById('download-btn').href = manifest.downloadUrl
  document.getElementById('hero-mobile-btn').textContent = c.heroMobileBtn
  document.getElementById('changelog-link').textContent = c.changelogLink
  document.getElementById('mobile-title').textContent = c.mobileTitle
  document.getElementById('mobile-sub').textContent = c.mobileSub
  document.getElementById('mob-android-title').textContent = c.androidTitle
  document.getElementById('mob-android-desc').textContent = c.androidDesc
  document.getElementById('mob-android-btn-label').textContent = c.androidBtn
  document.getElementById('mob-ios-title').textContent = c.iosTitle
  document.getElementById('mob-ios-desc').textContent = c.iosDesc
  document.getElementById('mob-ios-btn-label').textContent = c.iosBtn
  const altBtn = document.getElementById('altstore-copy-btn')
  if (altBtn) {
    altBtn.textContent = c.altstoreBtn
    altBtn.onclick = () => {
      navigator.clipboard?.writeText('https://maxganon1.github.io/soundhub/altstore-source.json')
      altBtn.textContent = c.altstoreCopied
      setTimeout(() => {
        altBtn.textContent = c.altstoreBtn
      }, 1800)
    }
  }
  document.getElementById('features-title').textContent = c.featuresTitle
  document.getElementById('features-sub').textContent = c.featuresSub
  document.getElementById('changelog-title').textContent = c.changelogTitle
  document.getElementById('changelog-sub').textContent = c.changelogSub
  document.getElementById('meta-date').textContent = `${c.release}: ${manifest.releaseDate || '—'}`
  document.getElementById('meta-size').textContent = `${c.size}: ${formatMB(manifest.sizeBytes)}`
  document.getElementById('footer-text').textContent = c.footer

  document.getElementById('mock-search').textContent = c.mockSearch
  document.getElementById('m-home').textContent = c.mockHome
  document.getElementById('m-nav-search').textContent = c.mockNavSearch
  document.getElementById('m-lib').textContent = c.mockLib
  document.getElementById('m-liked-title').textContent = c.mockLiked
  document.getElementById('m-all').textContent = c.mockAll
  document.getElementById('m-local').textContent = c.mockLocal
  document.getElementById('m-np-title').textContent = c.mockNp

  const shaBtn = document.getElementById('sha-btn')
  if (manifest.sha256) {
    shaBtn.style.display = 'inline-flex'
    shaBtn.textContent = `SHA-256: ${manifest.sha256.slice(0, 12)}…`
    shaBtn.onclick = () => {
      navigator.clipboard?.writeText(manifest.sha256)
      shaBtn.textContent = c.copied
      setTimeout(() => {
        shaBtn.textContent = `SHA-256: ${manifest.sha256.slice(0, 12)}…`
      }, 1600)
    }
  } else {
    shaBtn.style.display = 'none'
  }

  document.getElementById('features-grid').innerHTML = c.features
    .map(
      ([iconKey, title, text]) => `
      <div class="card">
        <div class="card-icon">${ICONS[iconKey] || ''}</div>
        <h3>${title}</h3>
        <p>${text}</p>
      </div>`
    )
    .join('')

  const history =
    Array.isArray(manifest.history) && manifest.history.length
      ? manifest.history
      : [{ version: manifest.version, date: manifest.releaseDate || '', notes: manifest.notes || [] }]

  document.getElementById('changelog-list').innerHTML = history
    .map(
      (item, i) => `
      <article class="release ${i === 0 ? 'latest' : ''}">
        <div class="release-head">
          <div class="release-ver">
            <span>v${item.version}</span>
            ${i === 0 ? `<span class="badge-latest">${c.latest}</span>` : ''}
          </div>
          <span class="release-date">${item.date || ''}</span>
        </div>
        <ul>${(item.notes || []).map((n) => `<li>${n}</li>`).join('')}</ul>
      </article>`
    )
    .join('')
}

document.getElementById('lang-toggle').onclick = () => {
  lang = lang === 'ru' ? 'en' : 'ru'
  render()
}

renderAccents()
bindPresets()
render()

fetch('./latest.json', { cache: 'no-store' })
  .then((r) => (r.ok ? r.json() : null))
  .then((data) => {
    if (data && data.version) {
      manifest = data
      render()
    }
  })
  .catch(() => {})
