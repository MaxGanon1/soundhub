// Инструкция для iPhone: шаги и частые вопросы
const GUIDE = {
  "ru": {
    "steps": {
      "sideloadly": [
        [
          "Скачай IPA и Sideloadly",
          "Скачай <a href=\"https://github.com/MaxGanon1/soundhub/releases/download/mobile-v1.2.2/SoundHub-Mobile-iOS.ipa\">SoundHub-Mobile-iOS.ipa</a> и бесплатную программу <a href=\"https://sideloadly.io\" target=\"_blank\" rel=\"noopener\">Sideloadly</a>. На Windows заранее поставь <b>iTunes</b> и <b>iCloud</b> с сайта Apple (не из Microsoft Store)."
        ],
        [
          "Подключи iPhone по кабелю",
          "Подключи iPhone к ПК или Mac через USB-кабель, на экране телефона нажми <b>«Доверять»</b> и введи код-пароль."
        ],
        [
          "Установи через Sideloadly",
          "Перетащи скачанный <code>.ipa</code> в Sideloadly, введи Apple ID и нажми <b>Start</b> (при необходимости подтверди 2FA-код). Отметь галочку <b>Wi-Fi</b> — тогда программа будет сама продлевать приложение каждые 7 дней по домашней сети."
        ],
        [
          "Доверься сертификату",
          "На iPhone открой: <i>Настройки → Основные → VPN и управление устройством</i> → выбери свой Apple ID → нажми <b>«Доверять»</b>."
        ],
        [
          "Включи режим разработчика",
          "Для iOS 16+: <i>Настройки → Конфиденциальность и безопасность → Режим разработчика</i> → включи тумблер и перезагрузи iPhone, если попросит система."
        ],
        [
          "Войди в свой аккаунт",
          "Запусти SoundHub, открой вкладку <b>«Друзья»</b> и войди в тот же аккаунт SoundHub Social, что и на ПК — лайкнутые треки и плейлисты подтянутся автоматически."
        ]
      ],
      "altstore": [
        [
          "Установи SideStore или AltStore",
          "Поставь <a href=\"https://sidestore.io\" target=\"_blank\" rel=\"noopener\">SideStore</a> (обновляет приложения прямо с iPhone без ПК) или <a href=\"https://altstore.io\" target=\"_blank\" rel=\"noopener\">AltStore</a> на телефон."
        ],
        [
          "Скопируй Source URL",
          "Нажми кнопку копирования ниже, чтобы скопировать официальную ссылку источника SoundHub для SideStore / AltStore."
        ],
        [
          "Добавь источник в приложение",
          "В SideStore / AltStore открой вкладку <b>Sources</b> → нажми <b>+</b> в углу → вставь скопированный Source URL и подтверди добавление."
        ],
        [
          "Установи и обновляй в 1 тап",
          "Найди <b>SoundHub</b> в списке и нажми <b>Install</b>. Все будущие обновления будут приходить прямо внутрь SideStore / AltStore в одно нажатие."
        ]
      ]
    },
    "faq": [
      [
        "Ошибка Sideloadly -22410",
        "Выключи VPN на ПК, в Sideloadly открой <i>Advanced Options → Anisette Option</i>, переключи <b>Local ↔ Remote</b> и попробуй снова."
      ],
      [
        "Не открывается через 7 дней",
        "Бесплатный Apple ID подписывает приложения на 7 дней. Держи ПК и iPhone в одном Wi-Fi с галочкой Wi-Fi в Sideloadly (или просто нажми Start ещё раз) — данные и лайки сохранятся."
      ],
      [
        "Безопасно ли вводить Apple ID?",
        "Данные уходят напрямую на серверы Apple только для выпуска личного бесплатного сертификата. При желании можно использовать отдельный запасной Apple ID."
      ]
    ],
    "copy": "Копировать Source URL",
    "copied": "Скопировано!"
  },
  "en": {
    "steps": {
      "sideloadly": [
        [
          "Download IPA & Sideloadly",
          "Grab <a href=\"https://github.com/MaxGanon1/soundhub/releases/download/mobile-v1.2.2/SoundHub-Mobile-iOS.ipa\">SoundHub-Mobile-iOS.ipa</a> and free <a href=\"https://sideloadly.io\" target=\"_blank\" rel=\"noopener\">Sideloadly</a>. On Windows, install <b>iTunes</b> &amp; <b>iCloud</b> from Apple’s website (not the Microsoft Store)."
        ],
        [
          "Connect iPhone via USB",
          "Plug your iPhone into your PC or Mac via cable, tap <b>Trust</b> on the device, and enter your passcode."
        ],
        [
          "Install with Sideloadly",
          "Drag the <code>.ipa</code> into Sideloadly, enter your Apple ID, and click <b>Start</b> (confirm 2FA if prompted). Check <b>Wi-Fi</b> so Sideloadly auto-refreshes every 7 days over local Wi-Fi."
        ],
        [
          "Trust the developer cert",
          "On iPhone go to <i>Settings → General → VPN &amp; Device Management</i> → tap your Apple ID → <b>Trust</b>."
        ],
        [
          "Enable Developer Mode",
          "On iOS 16+: <i>Settings → Privacy &amp; Security → Developer Mode</i> → toggle ON and restart your iPhone if prompted."
        ],
        [
          "Sign in & sync",
          "Open SoundHub, go to the <b>Friends</b> tab, and sign in with the same SoundHub Social account as on PC — liked tracks and playlists sync automatically."
        ]
      ],
      "altstore": [
        [
          "Install SideStore or AltStore",
          "Set up <a href=\"https://sidestore.io\" target=\"_blank\" rel=\"noopener\">SideStore</a> (refreshes right on iPhone without a PC) or <a href=\"https://altstore.io\" target=\"_blank\" rel=\"noopener\">AltStore</a>."
        ],
        [
          "Copy the Source URL",
          "Click the copy button below to grab SoundHub’s official SideStore / AltStore source feed URL."
        ],
        [
          "Add the source",
          "Open <b>Sources → +</b> inside SideStore / AltStore, paste the Source URL, and confirm."
        ],
        [
          "Install & update in 1 tap",
          "Tap <b>Install</b> next to SoundHub. Future updates will appear right inside SideStore / AltStore with 1-tap refresh."
        ]
      ]
    },
    "faq": [
      [
        "Sideloadly error -22410",
        "Turn off VPN on PC, open <i>Advanced Options → Anisette Option</i> in Sideloadly, switch <b>Local ↔ Remote</b>, and try again."
      ],
      [
        "App won’t open after 7 days",
        "A free Apple ID signs apps for 7 days. Keep PC &amp; iPhone on the same Wi-Fi with Sideloadly Wi-Fi auto-refresh on (or hit Start again) — all your data stays intact."
      ],
      [
        "Is entering Apple ID safe?",
        "Credentials go directly to Apple’s servers to generate your personal free signing certificate. You can also use a separate burner Apple ID."
      ]
    ],
    "copy": "Copy Source URL",
    "copied": "Copied!"
  }
}
