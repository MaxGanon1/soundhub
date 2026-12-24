# SoundHub Website & Auto-Update Feed

Эта папка — готовый статический сайт SoundHub с историей обновлений и манифестом `latest.json` для встроенного автообновления программы.

## Как разместить бесплатно (2 минуты)
1. Залейте папку `website/` на **GitHub Pages**, **Cloudflare Pages** или **Netlify** (drag & drop).
2. Выложите свежий `SoundHub Setup X.Y.Z.exe` (например, в GitHub Releases или прямо на тот же хостинг) и впишите прямую `https://...` ссылку в `downloadUrl` внутри `latest.json`.
3. В приложении откройте **Настройки → Обновления**, вставьте ссылку на `https://ваш-сайт/latest.json` и нажмите **Сохранить**.
