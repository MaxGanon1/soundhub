const FALLBACK_MANIFEST = {
  version: '1.8.2',
  releaseDate: '2026-12-27',
  downloadUrl: 'https://github.com/MaxGanon1/soundhub/releases/download/v1.8.2/SoundHub.Setup.1.8.2.exe',
  sha256: '9bab178367e5b8cc8d20902576ae804fb200cc67e554a9a2f0a324ee06ffb04e',
  sizeBytes: 118842163,
  socialEnabled: true,
  notes: [
    'Итоги месяца и года: сколько минут, любимые исполнители и треки, самый музыкальный день. ПК и телефон складываются вместе. Ищи в «Статистике».',
    'Пульт: видно, что играет на телефоне, и можно ставить паузу и переключать треки прямо с ПК. И наоборот. Нужен SoundHub 1.8.0 на телефоне.',
    'Spotify: обычный вход в аккаунт, перенос любимых треков и своих плейлистов.',
    'Плейлисты Spotify по ссылке переносятся до 1000 треков вместо 100.'
  ],
  history: [
    {
      version: '1.8.2',
      date: '2026-12-27',
      notes: [
        'Итоги месяца и года: сколько минут, любимые исполнители и треки, самый музыкальный день. ПК и телефон складываются вместе. Ищи в «Статистике».',
        'Пульт: видно, что играет на телефоне, и можно ставить паузу и переключать треки прямо с ПК. И наоборот. Нужен SoundHub 1.8.0 на телефоне.',
        'Spotify: обычный вход в аккаунт, перенос любимых треков и своих плейлистов.',
        'Плейлисты Spotify по ссылке переносятся до 1000 треков вместо 100.'
      ]
    },
    {
      version: '1.8.1',
      date: '2026-12-26',
      notes: [
        'Главная для новых пользователей: больше никаких чужих артистов. Миксы и радио появятся, когда SoundHub узнает твой вкус.',
        '«Пятничные новинки»: пока вкус неизвестен, показываются популярные песни за последние две недели, потом релизы твоих артистов.',
        'Верхняя панель на главной показывает только твоё: лайки, плейлисты и недавних артистов.'
      ]
    },
    {
      version: '1.8.0',
      date: '2026-12-26',
      notes: [
        'SoundHub переехал на свой сервер: сообщения и заявки в друзья снова приходят сразу.',
        'Новый раздел «Приватность» в настройках: можно скрыть, что ты слушаешь, и свою стену.',
        'Видно, что играет на другом твоём устройстве, и можно продолжить с того же места кнопкой «Слушать здесь». С телефоном заработает после выхода мобильной версии 1.8.0.',
        'Новый адрес сайта: soundhubapp.com',
        'Пока телефон не обновлён до 1.8.0, новые лайки и сообщения между ним и ПК не синхронизируются.'
      ]
    },
    {
      version: '1.7.3',
      date: '2026-12-26',
      notes: [
        'Лайки из SoundCloud теперь переносятся до 1000 треков вместо 300.',
        'Из YouTube Music тоже переносятся плейлисты до 1000 треков.',
        'Видны все плейлисты, которые лайкнул человек в SoundCloud: раньше часть терялась.',
        'Большие плейлисты синхронизируются с телефоном целиком, до 1000 треков.'
      ]
    },
    {
      version: '1.7.2',
      date: '2026-12-26',
      notes: [
        'Исправлена синхронизация лайков и плейлистов: приложение больше не скачивает их заново без остановки.',
        'Меньше расход интернета и нагрузка на сервер.',
        'Обновитесь, пожалуйста: старые версии сильно нагружают сервер.'
      ]
    },
    {
      version: '1.7.1',
      date: '2026-12-26',
      notes: [
        'Новый логотип SoundHub: в программе, на ярлыке и в трее.',
        'Обновлены заставка при запуске и иконка установщика.'
      ]
    },
    {
      version: '1.7.0',
      date: '2026-12-26',
      notes: [
        'Обновлённый дизайн: главная с новыми обложками миксов, медиатека, «Недавние», «Статистика», профиль, друзья и чаты.',
        'Новая страница артиста: популярные треки с числом прослушиваний, твои лайки, альбомы и синглы, клипы (со звуком), похожие исполнители и биография.',
        'Переделан полноэкранный плеер.',
        'Боковые шторки можно двигать мышкой, а левое меню — сворачивать до иконок.',
        'Исправлены пропадавшие обложки в облачных плейлистах и чатах, длительность 0:00 и неизвестные исполнители у треков YouTube Music.'
      ]
    },
    {
      version: '1.6.1',
      date: '2026-12-25',
      notes: [
        'Мгновенная синхронизация лайков в реальном времени: лайки теперь привязаны напрямую к аккаунту и моментально появляются между телефоном и ПК.',
        'Любимые треки и библиотека синхронизируются автоматически при каждом изменении без задержек и потерь.'
      ]
    },
    {
      version: '1.6.0',
      date: '2026-12-25',
      notes: [
        'Лимитированные подарки с тиражом и уникальным серийным номером (#1, #2, ...) для каждого типа.',
        'Любой полученный подарок теперь можно надеть прямо возле ника — прозрачный фон у всех 6 подарков.',
        'Обновлённая витрина «Подарки» и окно подробностей в стиле Telegram Collectibles (кто подарил, номер, дата, кнопка «Надеть возле ника»).',
        'Отдельные разделы «Недавние» (история по дням) и «Статистика» (время музыки, график за 7 дней, топ артистов и треков).',
        'Главная страница в стиле Spotify: быстрый доступ 2×4, пятничные новинки, персональные миксы с фото артистов, станции, «Похоже на» и «THIS IS».',
        'Двусторонняя синхронизация лайков между телефоном и ПК, исправлено отображение и автовосстановление обложек треков.'
      ]
    },
    {
      version: '1.5.0',
      date: '2026-12-25',
      notes: [
        'Новая вкладка «Маркет» и система очков: получай +1 поинт каждые 20 секунд прослушивания музыки.',
        'Лидерборд по очкам прямо в Маркете — соревнуйся с другими слушателями.',
        'Коллекционные подарки на витрину профиля (можно купить себе или подарить другу с подписью), а также особые награды: +1 к юзернейму (до 5 всего), бейдж «Богач», кастомный бейдж под вас, Мишка в ТГ и NFT в ТГ.',
        'Discord Rich Presence теперь работает сразу из коробки по умолчанию.'
      ]
    },
    {
      version: '1.4.2',
      date: '2026-12-25',
      notes: [
        'Исправлено подменю «Добавить в плейлист» — больше не пропадает при наведении.',
        'Умный лайк: при нажатии на сердечко можно сразу добавить трек в «Любимые» и/или в любой плейлист (или создать новый).',
        'Звуковой процессор: 10-полосный эквалайзер, Bass Boost, пресеты (Slowed + Reverb, Nightcore, Phonk, Vocal, Late Night), управление скоростью/тоном, кроссфейд (1–12 сек) и таймер сна.',
        'Плавающий мини-плеер поверх всех окон и Drag & Drop сортировка треков в очереди и плейлистах.',
        'Поддержка Discord Rich Presence (включается в Настройках → Общие).'
      ]
    },
    {
      version: '1.4.1',
      date: '2026-12-25',
      notes: [
        'Новый единый поиск в стиле Spotify: вкладки «Все», «Треки», «Исполнители», «Альбомы», «Плейлисты» и «Профили», карточка лучшего результата, смешанная выдача, недавние запросы и быстрый фильтр YouTube Music / SoundCloud.',
        'Исправлено наложение кнопки редактирования аватарки на всплывающие подсказки значков (бейджей) в профиле.'
      ]
    },
    {
      version: '1.4.0',
      date: '2026-12-25',
      notes: [
        'Новые значки (бейджи) в профилях, чате, друзьях и на стенах: VIP (круглая молния от $5) и BOSS (круглая красная корона от $10 + рамка-корона для аватарки), с подсказкой при наведении.',
        'Новая страница «Донат» в Настройках: карточки VIP и BOSS, оплата в криптовалюте (GRAM, USDT TRC-20, Solana) и стена благодарности «Спасибо за донат».',
        'Встроенный чат с поддержкой во вкладке «Друзья и чат → Поддержка».',
        'Интерактивный редактор аватарок и баннеров — фото можно свободно двигать и масштабировать перед сохранением.',
        'Уведомления Windows о новых сообщениях с быстрым звуком в стиле Discord + загрузка своего звука (до 3 сек) в Настройках.'
      ]
    },
    {
      version: '1.3.7',
      date: '2026-12-25',
      notes: [
        'Кнопка источника в плеере («HQ Stream • YT» / «HLS • SoundCloud») теперь кликабельна на любом онлайн-треке — в 1 клик открывает выбор нужной версии.',
        'Новые настраиваемые профили: аватарка, свой WebP-баннер или 8 градиентов, цвет акцента профиля, статус/настроение, био и до 8 любимых исполнителей (с подбором из лайков и поиском).',
        'Стена и комментарии в профилях друзей и в своём профиле с защитой Supabase RLS и лимитом от спама.'
      ]
    },
    {
      version: '1.3.6',
      date: '2026-12-24',
      notes: [
        'Исправлен вход и автовосстановление профилей SoundHub Social (понятные ошибки + авто-создание профиля/ключей для незавершённых регистраций).',
        'Добавлены отключаемый новогодний снегопад и анимация логотипа в цвете твоей темы при запуске.'
      ]
    },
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
    navIosGuide: 'Гайд iPhone',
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
    androidDesc: 'Прямая установка APK без Google Play. Встроенное автообновление прямо внутри приложения, фоновое аудио и синхронизация с ПК.',
    androidBtn: 'Скачать APK',
    iosTitle: 'iPhone / iPad (iOS)',
    iosDesc: 'Ставится через Sideloadly (с автопродлением по Wi-Fi), AltStore или SideStore. Обновления в 1 тап через Source URL.',
    iosBtn: 'Скачать IPA',
    altstoreBtn: 'AltStore / SideStore URL',
    altstoreCopied: 'Ссылка скопирована!',
    iosGuideBtn: 'Как установить?',
    iosGuideTitle: 'Как бесплатно установить на iPhone',
    iosGuideSub: 'Без платного сертификата разработчика — занимает 5 минут через Sideloadly или SideStore / AltStore',
    tabSideloadly: 'Sideloadly (рекомендуем)',
    tabAltstore: 'SideStore / AltStore',
    guideCopyUrl: 'Копировать Source URL',
    guideCopied: 'Скопировано!',
    guideFaqTitle: 'Частые вопросы и ошибки',
    guideSteps: {
      sideloadly: [
        ['Скачай IPA и Sideloadly', 'Скачай <a class="guide-inline-link" href="https://github.com/MaxGanon1/soundhub/releases/download/mobile-v1.2.2/SoundHub-Mobile-iOS.ipa">SoundHub-Mobile-iOS.ipa</a> и бесплатную программу <a class="guide-inline-link" href="https://sideloadly.io" target="_blank" rel="noopener">Sideloadly</a>. На Windows заранее поставь <b>iTunes</b> и <b>iCloud</b> с сайта Apple (не из Microsoft Store).'],
        ['Подключи iPhone по кабелю', 'Подключи iPhone к ПК или Mac через USB-кабель, на экране телефона нажми <b>«Доверять»</b> и введи код-пароль.'],
        ['Установи через Sideloadly', 'Перетащи скачанный <code>.ipa</code> в Sideloadly, введи Apple ID и нажми <b>Start</b> (при необходимости подтверди 2FA-код). Отметь галочку <b>Wi-Fi</b> — тогда программа будет сама продлевать приложение каждые 7 дней по домашней сети.'],
        ['Доверься сертификату', 'На iPhone открой: <i>Настройки → Основные → VPN и управление устройством</i> → выбери свой Apple ID → нажми <b>«Доверять»</b>.'],
        ['Включи режим разработчика', 'Для iOS 16+: <i>Настройки → Конфиденциальность и безопасность → Режим разработчика</i> → включи тумблер и перезагрузи iPhone, если попросит система.'],
        ['Войди в свой аккаунт', 'Запусти SoundHub, открой вкладку <b>«Друзья»</b> и войди в тот же аккаунт SoundHub Social, что и на ПК — лайкнутые треки и плейлисты подтянутся автоматически.']
      ],
      altstore: [
        ['Установи SideStore или AltStore', 'Поставь <a class="guide-inline-link" href="https://sidestore.io" target="_blank" rel="noopener">SideStore</a> (обновляет приложения прямо с iPhone без ПК) или <a class="guide-inline-link" href="https://altstore.io" target="_blank" rel="noopener">AltStore</a> на телефон.'],
        ['Скопируй Source URL', 'Нажми кнопку копирования ниже, чтобы скопировать официальную ссылку источника SoundHub для SideStore / AltStore.'],
        ['Добавь источник в приложение', 'В SideStore / AltStore открой вкладку <b>Sources</b> → нажми <b>+</b> в углу → вставь скопированный Source URL и подтверди добавление.'],
        ['Установи и обновляй в 1 тап', 'Найди <b>SoundHub</b> в списке и нажми <b>Install</b>. Все будущие обновления будут приходить прямо внутрь SideStore / AltStore в одно нажатие.']
      ]
    },
    guideFaq: [
      ['Ошибка Sideloadly -22410', 'Выключи VPN на ПК, в Sideloadly открой <i>Advanced Options → Anisette Option</i>, переключи <b>Local ↔ Remote</b> и попробуй снова.'],
      ['Не открывается через 7 дней', 'Бесплатный Apple ID подписывает приложения на 7 дней. Держи ПК и iPhone в одном Wi-Fi с галочкой Wi-Fi в Sideloadly (или просто нажми Start ещё раз) — данные и лайки сохранятся.'],
      ['Безопасно ли вводить Apple ID?', 'Данные уходят напрямую на серверы Apple только для выпуска личного бесплатного сертификата. При желании можно использовать отдельный запасной Apple ID.']
    ],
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
    navIosGuide: 'iPhone Guide',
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
    androidDesc: 'Direct APK install with no Google Play required. Built-in in-app APK auto-updater, background audio & desktop sync.',
    androidBtn: 'Download APK',
    iosTitle: 'iPhone / iPad (iOS)',
    iosDesc: 'Install via Sideloadly (Wi-Fi auto-refresh), AltStore or SideStore. 1-tap updates via Source URL.',
    iosBtn: 'Download IPA',
    altstoreBtn: 'AltStore / SideStore URL',
    altstoreCopied: 'Source URL copied!',
    iosGuideBtn: 'How to install?',
    iosGuideTitle: 'How to install free on iPhone',
    iosGuideSub: 'No paid developer certificate needed — takes 5 minutes via Sideloadly or SideStore / AltStore',
    tabSideloadly: 'Sideloadly (recommended)',
    tabAltstore: 'SideStore / AltStore',
    guideCopyUrl: 'Copy Source URL',
    guideCopied: 'Copied!',
    guideFaqTitle: 'Troubleshooting & FAQ',
    guideSteps: {
      sideloadly: [
        ['Download IPA & Sideloadly', 'Grab <a class="guide-inline-link" href="https://github.com/MaxGanon1/soundhub/releases/download/mobile-v1.2.2/SoundHub-Mobile-iOS.ipa">SoundHub-Mobile-iOS.ipa</a> and free <a class="guide-inline-link" href="https://sideloadly.io" target="_blank" rel="noopener">Sideloadly</a>. On Windows, install <b>iTunes</b> &amp; <b>iCloud</b> from Apple’s website (not the Microsoft Store).'],
        ['Connect iPhone via USB', 'Plug your iPhone into your PC or Mac via cable, tap <b>Trust</b> on the device, and enter your passcode.'],
        ['Install with Sideloadly', 'Drag the <code>.ipa</code> into Sideloadly, enter your Apple ID, and click <b>Start</b> (confirm 2FA if prompted). Check <b>Wi-Fi</b> so Sideloadly auto-refreshes every 7 days over local Wi-Fi.'],
        ['Trust the developer cert', 'On iPhone go to <i>Settings → General → VPN &amp; Device Management</i> → tap your Apple ID → <b>Trust</b>.'],
        ['Enable Developer Mode', 'On iOS 16+: <i>Settings → Privacy &amp; Security → Developer Mode</i> → toggle ON and restart your iPhone if prompted.'],
        ['Sign in & sync', 'Open SoundHub, go to the <b>Friends</b> tab, and sign in with the same SoundHub Social account as on PC — liked tracks and playlists sync automatically.']
      ],
      altstore: [
        ['Install SideStore or AltStore', 'Set up <a class="guide-inline-link" href="https://sidestore.io" target="_blank" rel="noopener">SideStore</a> (refreshes right on iPhone without a PC) or <a class="guide-inline-link" href="https://altstore.io" target="_blank" rel="noopener">AltStore</a>.'],
        ['Copy the Source URL', 'Click the copy button below to grab SoundHub’s official SideStore / AltStore source feed URL.'],
        ['Add the source', 'Open <b>Sources → +</b> inside SideStore / AltStore, paste the Source URL, and confirm.'],
        ['Install & update in 1 tap', 'Tap <b>Install</b> next to SoundHub. Future updates will appear right inside SideStore / AltStore with 1-tap refresh.']
      ]
    },
    guideFaq: [
      ['Sideloadly error -22410', 'Turn off VPN on PC, open <i>Advanced Options → Anisette Option</i> in Sideloadly, switch <b>Local ↔ Remote</b>, and try again.'],
      ['App won’t open after 7 days', 'A free Apple ID signs apps for 7 days. Keep PC &amp; iPhone on the same Wi-Fi with Sideloadly Wi-Fi auto-refresh on (or hit Start again) — all your data stays intact.'],
      ['Is entering Apple ID safe?', 'Credentials go directly to Apple’s servers to generate your personal free signing certificate. You can also use a separate burner Apple ID.']
    ],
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
let guideMode = 'sideloadly'
let manifest = FALLBACK_MANIFEST
const FALLBACK_MOBILE_MANIFEST = {
  version: '1.8.1',
  iosVersion: '1.8.0',
  androidUrl: 'https://github.com/MaxGanon1/soundhub/releases/download/mobile-v1.8.1/SoundHub-Mobile-Android.apk',
  androidSizeBytes: 67406662,
  iosUrl: 'https://github.com/MaxGanon1/soundhub/releases/download/mobile-v1.8.0/SoundHub-Mobile-iOS.ipa',
  iosSizeBytes: 8145383
}
let mobileManifest = FALLBACK_MOBILE_MANIFEST
const ALTSTORE_SOURCE_URL = 'https://maxganon1.github.io/soundhub/altstore-source.json'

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

function bindGuideTabs() {
  document.querySelectorAll('#ios-guide-tabs .preset-btn').forEach((btn) => {
    btn.onclick = () => {
      guideMode = btn.dataset.guide === 'altstore' ? 'altstore' : 'sideloadly'
      document.querySelectorAll('#ios-guide-tabs .preset-btn').forEach((b) => {
        b.classList.toggle('active', b.dataset.guide === guideMode)
      })
      renderGuide()
    }
  })
}

function renderGuide() {
  const c = COPY[lang]
  const stepsHost = document.getElementById('ios-guide-steps')
  const faqHost = document.getElementById('ios-guide-faq')
  if (!stepsHost || !faqHost) return

  const steps = c.guideSteps[guideMode] || []
  const iosDownloadUrl = mobileManifest.iosUrl || FALLBACK_MOBILE_MANIFEST.iosUrl
  let html = steps
    .map(
      ([title, text], i) => `
      <div class="guide-step">
        <div class="guide-num">${i + 1}</div>
        <div class="guide-step-body">
          <h3>${title}</h3>
          <p>${text.replace(/https:\/\/github\.com\/MaxGanon1\/soundhub\/releases\/download\/mobile-v[^"']+\/SoundHub-Mobile-iOS\.ipa/g, iosDownloadUrl)}</p>
        </div>
      </div>`
    )
    .join('')

  if (guideMode === 'altstore') {
    html += `
      <div class="guide-source-box">
        <span class="guide-source-url">${ALTSTORE_SOURCE_URL}</span>
        <button class="btn-primary btn-sm" id="guide-copy-source-btn" type="button">${c.guideCopyUrl}</button>
      </div>`
  }
  stepsHost.innerHTML = html

  const copyBtn = document.getElementById('guide-copy-source-btn')
  if (copyBtn) {
    copyBtn.onclick = () => {
      navigator.clipboard?.writeText(ALTSTORE_SOURCE_URL)
      copyBtn.textContent = c.guideCopied
      setTimeout(() => {
        copyBtn.textContent = c.guideCopyUrl
      }, 1800)
    }
  }

  faqHost.innerHTML = `
    <div class="guide-faq-title">${c.guideFaqTitle}</div>
    <div class="guide-faq-grid">
      ${c.guideFaq
        .map(
          ([q, a]) => `
          <div class="guide-faq-item">
            <h4>${q}</h4>
            <p>${a}</p>
          </div>`
        )
        .join('')}
    </div>`
}

function render() {
  const c = COPY[lang]
  document.documentElement.lang = lang
  document.getElementById('lang-toggle').textContent = c.langBtn
  document.getElementById('nav-preview').textContent = c.navPreview
  document.getElementById('nav-mobile').textContent = c.navMobile
  const navGuide = document.getElementById('nav-ios-guide')
  if (navGuide) navGuide.textContent = c.navIosGuide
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
  const mobAndroidPill = document.getElementById('mob-android-pill')
  if (mobAndroidPill) {
    mobAndroidPill.textContent = `APK • v${mobileManifest.version} • ${formatMB(mobileManifest.androidSizeBytes)}`
  }
  const mobAndroidBtn = document.getElementById('mob-android-btn')
  if (mobAndroidBtn && mobileManifest.androidUrl) {
    mobAndroidBtn.href = mobileManifest.androidUrl
  }
  document.getElementById('mob-ios-title').textContent = c.iosTitle
  document.getElementById('mob-ios-desc').textContent = c.iosDesc
  document.getElementById('mob-ios-btn-label').textContent = c.iosBtn
  const mobIosPill = document.getElementById('mob-ios-pill')
  if (mobIosPill) {
    mobIosPill.textContent = `IPA • v${mobileManifest.iosVersion || mobileManifest.version} • ${formatMB(mobileManifest.iosSizeBytes)} • iOS 15.1+`
  }
  const mobIosBtn = document.getElementById('mob-ios-btn')
  if (mobIosBtn && mobileManifest.iosUrl) {
    mobIosBtn.href = mobileManifest.iosUrl
  }
  const altBtn = document.getElementById('altstore-copy-btn')
  if (altBtn) {
    altBtn.textContent = c.altstoreBtn
    altBtn.onclick = () => {
      navigator.clipboard?.writeText(ALTSTORE_SOURCE_URL)
      altBtn.textContent = c.altstoreCopied
      setTimeout(() => {
        altBtn.textContent = c.altstoreBtn
      }, 1800)
    }
  }
  const guideBtn = document.getElementById('mob-ios-guide-btn')
  if (guideBtn) guideBtn.textContent = c.iosGuideBtn
  const guideTitle = document.getElementById('ios-guide-title')
  if (guideTitle) guideTitle.textContent = c.iosGuideTitle
  const guideSub = document.getElementById('ios-guide-sub')
  if (guideSub) guideSub.textContent = c.iosGuideSub
  const tabSide = document.getElementById('tab-sideloadly')
  if (tabSide) tabSide.textContent = c.tabSideloadly
  const tabAlt = document.getElementById('tab-altstore')
  if (tabAlt) tabAlt.textContent = c.tabAltstore
  renderGuide()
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
bindGuideTabs()
render()

const bust = `?t=${Date.now()}`
fetch(`./latest.json${bust}`, { cache: 'no-store' })
  .then((r) => (r.ok ? r.json() : null))
  .then((data) => {
    if (data && data.version) {
      manifest = data
      render()
    }
  })
  .catch(() => {})

fetch(`./mobile-latest.json${bust}`, { cache: 'no-store' })
  .then((r) => (r.ok ? r.json() : null))
  .then((data) => {
    if (data && data.version) {
      mobileManifest = data
      render()
    }
  })
  .catch(() => {})
