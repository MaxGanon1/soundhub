import { create } from 'zustand'
import { SERVER_TEXTS } from './serverTexts'
import { setTx } from '@shared/tx'
import { persist } from 'zustand/middleware'
import { safeStorage } from './safeStorage'

import uk from './locales/uk'
import pl from './locales/pl'
import zh from './locales/zh'

export type Lang = 'ru' | 'en' | 'uk' | 'pl' | 'zh'
/** Shown in the language picker, each in its own language */
export const LANGS: { code: Lang; name: string }[] = [
  { code: 'ru', name: 'Русский' },
  { code: 'en', name: 'English' },
  { code: 'uk', name: 'Українська' },
  { code: 'pl', name: 'Polski' },
  { code: 'zh', name: '中文' }
]

const EN = {
  // Nav & TopBar
  'nav.home': 'Home',
  'nav.search': 'Search',
  'nav.library': 'Your Library',
  'nav.pinned': 'Pinned Playlists',
  'nav.settings': 'Settings',
  'nav.liked': 'Liked Songs',
  'nav.importSpotify': 'Import Spotify link',
  'nav.newPlaylist': 'Create playlist',
  'nav.pinnedEmpty': 'Pin albums or playlists and they will show up here for quick access.',
  'topbar.back': 'Back',
  'topbar.forward': 'Forward',
  'topbar.clear': 'Clear search',
  'topbar.themes': 'Appearance & Themes',
  'search.ph.all': 'Search YouTube Music & SoundCloud, remixes, covers, or paste a link…',
  'search.ph.youtube': 'Search YouTube Music (songs, remixes, covers) or paste a link…',
  'search.ph.spotify': 'Paste a Spotify playlist, album, artist, or track link…',
  'search.ph.soundcloud': 'Search SoundCloud (originals, remixes, edits) or paste a link…',
  'search.ph.local': 'Search your local music…',

  // Filters
  'filter.all': 'All',
  'filter.spotify': 'Spotify',
  'filter.youtube': 'YouTube Music',
  'filter.soundcloud': 'SoundCloud',
  'filter.local': 'Local PC',

  // Home & Greetings
  'greet.night': 'Good night',
  'greet.morning': 'Good morning',
  'greet.afternoon': 'Good afternoon',
  'greet.evening': 'Good evening',
  'home.jumpBackIn': 'Jump Back In',
  'home.recentTracks': 'Recent Tracks',
  'home.showAll': 'Show all',
  'home.discoverSc': 'Discover SoundCloud',
  'home.discoverScDesc': 'Originals, remixes, covers, slowed & edits — direct fast HLS streaming with no matching delay.',
  'home.searchSc': 'Search SoundCloud',
  'home.discoverYt': 'Discover YouTube Music',
  'home.discoverYtDesc': 'Direct YouTube Music search with songs, remixes, covers, videos & native Up Next radio.',
  'home.searchYt': 'Search YouTube Music',
  'home.importSpTitle': 'Import your Spotify playlists',
  'home.importSpDesc': 'Paste any public Spotify playlist, album, artist, or track link. SoundHub automatically matches audio on SoundCloud.',
  'home.importSpBtn': 'Import Spotify link',

  // Welcome & Scan
  'welcome.badge': 'Welcome to SoundHub',
  'welcome.title': 'All your music. One clean hub.',
  'welcome.desc': 'Add local music folders (MP3, FLAC, WAV, OGG, M4A, OPUS), stream from SoundCloud, or search the global catalog and import Spotify links.',
  'welcome.addFolder': 'Add music folder',
  'scan.listing': 'Looking for audio files…',
  'scan.reading': 'Reading tags {a} / {b}',

  // Library & Collection
  'lib.title': 'Your Library',
  'lib.importSpotify': 'Import Spotify',
  'lib.newPlaylist': 'New playlist',
  'lib.addFolder': 'Add folder',
  'lib.playlists': 'Playlists',
  'lib.albums': 'Albums',
  'lib.artists': 'Artists',
  'lib.tracks': 'Tracks',
  'lib.createPlaylist': 'Create playlist',
  'lib.filterPlaceholder': 'Filter tracks',
  'lib.sort.added': 'Recently added',
  'lib.sort.title': 'Title',
  'lib.sort.artist': 'Artist',
  'lib.sort.album': 'Album',
  'lib.sort.duration': 'Duration',
  'lib.empty': 'Nothing here yet.',
  'lib.emptySc': 'Tracks you play or save from SoundCloud appear here.',
  'lib.emptySp': 'Search the catalog or import a Spotify playlist, album, or track to see it here.',
  'col.album': 'Album',
  'col.playlist': 'Playlist',
  'col.artist': 'Artist',
  'col.notFound': 'Not found',
  'col.notFoundDesc': 'This collection no longer exists.',
  'col.emptyPlaylist': 'This playlist is empty. Right-click any track and choose Add to playlist.',
  'col.emptyLiked': 'Click the heart icon on any track to save it to Liked Songs.',
  'col.confirmDelete': 'Delete playlist "{name}"?',
  'col.titleHeader': 'Title',
  'col.sourceHeader': 'Source',
  'col.timeHeader': 'Time',
  'col.pin': 'Pin to sidebar',
  'col.unpin': 'Unpin',
  'col.rename': 'Rename',
  'col.delete': 'Delete playlist',
  'col.shufflePlay': 'Shuffle play',
  'col.saveAsPlaylist': 'Save as playlist',

  // Search
  'search.browse': 'Browse sources',
  'search.localDesc': 'Your files on this PC',
  'search.ytDesc': 'Songs, remixes, covers & native radio',
  'search.scDesc': 'Fast HLS, remixes, slowed & edits',
  'search.spDesc': 'Import Spotify playlists by link',
  'search.searching': 'Searching online…',
  'search.topResult': 'Top result',
  'search.songs': 'Songs',
  'search.artists': 'Artists',
  'search.albums': 'Albums',
  'search.localTracks': 'Local tracks ({n})',
  'search.noResults': 'No results for “{q}”',
  'search.noResultsDesc': 'Try another query, paste a Spotify or SoundCloud link, or switch source filters.',
  'search.importToLib': 'Import to Library',
  'search.play': 'Play',
  'search.importTitle': 'Import from Spotify',
  'search.importDesc': 'Paste any public Spotify playlist, album, artist, or track link. No API key needed — audio is matched automatically via SoundCloud.',
  'search.importBtn': 'Import',
  'search.importing': 'Importing…',
  'search.tracksReady': '{n} tracks ready to play & import',
  'search.ytdlpTitle': 'yt-dlp is required for audio streaming',
  'search.ytdlpDesc': 'SoundHub can download the official yt-dlp.exe automatically for SoundCloud streaming and Spotify audio matching.',
  'search.ytdlpBtn': 'Download yt-dlp.exe',
  'search.downloading': 'Downloading…',

  // Artist & Album
  'artist.label': 'Artist',
  'artist.fans': '{n} fans',
  'artist.topTracks': 'Popular',
  'artist.discography': 'Discography',
  'artist.noTracks': 'No tracks found for this source.',
  'artist.loading': 'Loading artist…',
  'album.loading': 'Loading album…',

  // Player, Queue, Now Playing, Fullscreen, Lyrics
  'player.nothing': 'Nothing playing yet',
  'player.nowPlaying': 'Now Playing',
  'player.openNowPlaying': 'Open Now Playing',
  'player.fullscreen': 'Fullscreen',
  'player.exitFullscreen': 'Exit fullscreen',
  'player.lyrics': 'Lyrics',
  'player.queue': 'Queue',
  'player.shuffle': 'Shuffle',
  'player.prev': 'Previous',
  'player.next': 'Next',
  'player.play': 'Play',
  'player.pause': 'Pause',
  'player.repeat': 'Repeat',
  'player.mute': 'Mute',
  'player.unmute': 'Unmute',
  'player.like': 'Save to Liked Songs',
  'player.unlike': 'Remove from Liked Songs',
  'player.matchedSc': 'Matched • SC',
  'player.matchedYt': 'Matched • YT',
  'player.clickChangeMatch': 'Click to change audio match (YT / SC)',
  'player.radio': 'Autoplay Radio',
  'player.radioOn': 'Autoplay Radio is on — similar tracks will play next',
  'player.radioOff': 'Autoplay Radio is off',
  'artist.radio': 'Radio',
  'queue.title': 'Queue',
  'queue.clear': 'Clear',
  'queue.empty': 'Your queue is empty. Play something!',
  'queue.nowPlaying': 'Now playing',
  'queue.nextFrom': 'Next from',
  'lyrics.loading': 'Searching lyrics…',
  'lyrics.notFound': 'No lyrics found for this track.',
  'lyrics.instrumental': 'Instrumental track',
  'lyrics.synced': 'Synced lyrics • LRCLIB',
  'lyrics.plain': 'Plain lyrics • LRCLIB',

  // Context Menu
  'menu.playNext': 'Play next',
  'wave.title': 'My wave',
  'menu.startRadio': 'Start Track Radio',
  'menu.addQueue': 'Add to queue',
  'menu.addPlaylist': 'Add to playlist',
  'menu.newPlaylist': 'New playlist',
  'menu.removePlaylist': 'Remove from this playlist',
  'menu.like': 'Save to Liked Songs',
  'menu.unlike': 'Remove from Liked Songs',
  'menu.chooseMatch': 'Choose audio match…',
  'menu.goAlbum': 'Go to album',
  'menu.goArtist': 'Go to artist',
  'menu.showFolder': 'Show in folder',
  'menu.openBrowser': 'Open in browser',

  // Modals
  'modal.spTitle': 'Import from Spotify',
  'modal.spSub': 'Works with any public Spotify link — no API key required',
  'modal.spLabel': 'Playlist, album, artist, or track URL',
  'modal.spHint': 'Tracks are added to your library and automatically matched to full audio streams on SoundCloud when you press Play. You can switch any track’s match manually.',
  'modal.cancel': 'Cancel',
  'modal.matchTitle': 'Choose SoundCloud audio match',
  'modal.matchSearchPh': 'Search SoundCloud manually (optional)…',
  'modal.matchBtn': 'Search',
  'modal.matchLoading': 'Finding best SoundCloud matches…',
  'modal.matchEmpty': 'No SoundCloud results found. Try typing a shorter query above.',
  'modal.matchPct': '{n}% match',

  // Theme Panel
  'theme.title': 'Appearance & Themes',
  'theme.presets': 'Theme Presets',
  'theme.accent': 'Accent Color',
  'theme.effects': 'Glass & Effects',
  'theme.blur': 'Dynamic Ambient Blur',
  'theme.blurDesc': 'Blurred cover art of the current track behind the interface',
  'theme.transparency': 'Acrylic Transparency',
  'theme.solid': 'Solid',
  'theme.glass': 'Glass',
  'theme.ambiance': 'Cover Art Ambiance',
  'theme.ambianceDesc': 'Soft background glow from the dominant colors of the playing cover',
  'theme.extracted': 'Extracted from cover',
  'theme.playHint': 'Play a track with cover art to tint the background',
  'theme.reset': 'Reset effects to preset defaults',

  // Settings
  'set.title': 'Settings',
  'set.language': 'Language',
  'set.languageDesc': 'Choose interface language.',
  'set.system': 'System & Desktop',
  'set.systemDesc': 'Window tray behavior and global Windows media keys.',
  'set.tray': 'Minimize to system tray on close',
  'set.trayDesc': 'Keep music playing in the background when you close the window',
  'set.hotkeys': 'Global Windows media keys',
  'set.hotkeysDesc': 'Control Play/Pause, Next, and Previous even while playing games or browsing',
  'set.local': 'Local music',
  'set.rescan': 'Rescan',
  'set.noFolders': 'No folders yet. Supported formats: MP3, FLAC, WAV, OGG, M4A, OPUS, AAC.',
  'set.engine': 'Streaming Engine (yt-dlp)',
  'set.engineDesc': 'Powers SoundCloud streaming and automatic audio matching for Spotify/catalog tracks.',
  'set.recheck': 'Re-check',
  'set.updateYtdlp': 'Update yt-dlp',
  'set.ready': 'Ready',
  'set.notInstalled': 'Not installed',
  'set.managed': 'Managed binary',
  'set.systemPath': 'System PATH',
  'set.requiresYtdlp': 'Requires yt-dlp',
  'set.spApi': 'Spotify Web API (Optional)',
  'set.spApiDesc': 'Global catalog search and public link import work without keys. Add Spotify API credentials only if you want direct Spotify search and 100+ track playlists.',
  'set.apiConnected': 'API Connected',
  'set.keylessMode': 'Keyless mode',
  'set.save': 'Save',
  'set.clearKeys': 'Clear keys',
  'set.appearance': 'Appearance',
  'set.appearanceDesc': 'Theme presets, accent color, acrylic transparency and cover-art ambiance.',
  'set.customize': 'Customize',
  'set.shortcuts': 'Keyboard shortcuts',
  'sc.playPause': 'Play / Pause',
  'sc.nextPrev': 'Next / Previous track',
  'sc.volume': 'Volume up / down',
  'sc.mute': 'Mute',
  'sc.search': 'Search',
  'sc.history': 'Back / Forward',
  'sc.media': 'Play/Pause, Next, Previous (Windows)',

  // Toasts
  'toast.liked': 'Added to Liked Songs',
  'toast.unliked': 'Removed from Liked Songs',
  'toast.playNext': 'Will play next',
  'toast.addedQueue': 'Added to queue',
  'toast.playlistCreated': 'Created a new playlist',
  'toast.addedTo': 'Added to {name}',
  'toast.pinned': 'Pinned to sidebar',
  'toast.unpinned': 'Removed from Pinned',
  'toast.playlistDeleted': 'Playlist deleted',
  'toast.undo': 'Undo',
  'toast.removedMany': 'Songs removed: {n}',
  'toast.removedFromPlaylist': 'Removed from the playlist',
  'toast.savedPlaylist': 'Saved as playlist',
  'toast.switchedAudio': 'Switched audio to "{name}"',
  'toast.radioStarted': 'Started radio based on "{name}"',
  'toast.radioOn': 'Autoplay Radio enabled',
  'toast.radioOff': 'Autoplay Radio disabled'
}

const RU: Record<keyof typeof EN, string> = {
  // Nav & TopBar
  'nav.home': 'Главная',
  'nav.search': 'Поиск',
  'nav.library': 'Медиатека',
  'nav.pinned': 'Закреплённые',
  'nav.settings': 'Настройки',
  'nav.liked': 'Любимые треки',
  'nav.importSpotify': 'Импорт ссылки Spotify',
  'nav.newPlaylist': 'Создать плейлист',
  'nav.pinnedEmpty': 'Закрепляйте альбомы и плейлисты — они появятся здесь для быстрого доступа.',
  'topbar.back': 'Назад',
  'topbar.forward': 'Вперёд',
  'topbar.clear': 'Очистить поиск',
  'topbar.themes': 'Оформление и темы',
  'search.ph.all': 'Поиск в YouTube Music и SoundCloud (ремиксы, каверы) или ссылка…',
  'search.ph.youtube': 'Поиск в YouTube Music (треки, ремиксы, каверы) или ссылка…',
  'search.ph.spotify': 'Вставьте ссылку на плейлист, альбом или трек Spotify…',
  'search.ph.soundcloud': 'Поиск в SoundCloud (оригиналы, ремиксы, эдиты) или ссылка…',
  'search.ph.local': 'Поиск по локальным файлам…',

  // Filters
  'filter.all': 'Все',
  'filter.spotify': 'Spotify',
  'filter.youtube': 'YouTube Music',
  'filter.soundcloud': 'SoundCloud',
  'filter.local': 'Локальные',

  // Home & Greetings
  'greet.night': 'Доброй ночи',
  'greet.morning': 'Доброе утро',
  'greet.afternoon': 'Добрый день',
  'greet.evening': 'Добрый вечер',
  'home.jumpBackIn': 'Продолжить слушать',
  'home.recentTracks': 'Недавние треки',
  'home.showAll': 'Показать все',
  'home.discoverSc': 'Откройте SoundCloud',
  'home.discoverScDesc': 'Оригиналы, ремиксы, каверы, slowed и эдиты — мгновенный HLS-стриминг без подбора похожести.',
  'home.searchSc': 'Искать в SoundCloud',
  'home.discoverYt': 'Откройте YouTube Music',
  'home.discoverYtDesc': 'Прямой поиск по YouTube Music: песни, ремиксы, каверы, видео и нативное радио.',
  'home.searchYt': 'Искать в YouTube Music',
  'home.importSpTitle': 'Импортируйте плейлисты Spotify',
  'home.importSpDesc': 'Вставьте любую публичную ссылку на плейлист, альбом, артиста или трек Spotify. SoundHub сам подберёт аудио на SoundCloud.',
  'home.importSpBtn': 'Импорт ссылки Spotify',

  // Welcome & Scan
  'welcome.badge': 'Добро пожаловать в SoundHub',
  'welcome.title': 'Вся музыка. В одном хабе.',
  'welcome.desc': 'Добавьте папки с локальной музыкой (MP3, FLAC, WAV, OGG, M4A, OPUS), слушайте SoundCloud, ищите по мировому каталогу и импортируйте ссылки Spotify.',
  'welcome.addFolder': 'Добавить папку с музыкой',
  'scan.listing': 'Поиск аудиофайлов…',
  'scan.reading': 'Чтение тегов {a} / {b}',

  // Library & Collection
  'lib.title': 'Медиатека',
  'lib.importSpotify': 'Импорт Spotify',
  'lib.newPlaylist': 'Новый плейлист',
  'lib.addFolder': 'Добавить папку',
  'lib.playlists': 'Плейлисты',
  'lib.albums': 'Альбомы',
  'lib.artists': 'Артисты',
  'lib.tracks': 'Треки',
  'lib.createPlaylist': 'Создать плейлист',
  'lib.filterPlaceholder': 'Фильтр треков',
  'lib.sort.added': 'Недавно добавленные',
  'lib.sort.title': 'По названию',
  'lib.sort.artist': 'По артисту',
  'lib.sort.album': 'По альбому',
  'lib.sort.duration': 'По длительности',
  'lib.empty': 'Здесь пока пусто.',
  'lib.emptySc': 'Треки из SoundCloud, которые вы слушали или сохраняли, появятся здесь.',
  'lib.emptySp': 'Найдите треки в каталоге или импортируйте плейлист Spotify — они появятся здесь.',
  'col.album': 'Альбом',
  'col.playlist': 'Плейлист',
  'col.artist': 'Артист',
  'col.notFound': 'Не найдено',
  'col.notFoundDesc': 'Эта коллекция больше не существует.',
  'col.emptyPlaylist': 'Плейлист пуст. Нажмите ПКМ на любом треке → Добавить в плейлист.',
  'col.emptyLiked': 'Нажимайте сердечко на любых треках, чтобы сохранять их в «Любимые треки».',
  'col.confirmDelete': 'Удалить плейлист «{name}»?',
  'col.titleHeader': 'Название',
  'col.sourceHeader': 'Источник',
  'col.timeHeader': 'Время',
  'col.pin': 'Закрепить в сайдбаре',
  'col.unpin': 'Открепить',
  'col.rename': 'Переименовать',
  'col.delete': 'Удалить плейлист',
  'col.shufflePlay': 'Перемешать',
  'col.saveAsPlaylist': 'Сохранить как плейлист',

  // Search
  'search.browse': 'Источники',
  'search.localDesc': 'Ваши файлы на ПК',
  'search.ytDesc': 'Треки, ремиксы, каверы и радио',
  'search.scDesc': 'Быстрый HLS, ремиксы и эдиты',
  'search.spDesc': 'Импорт плейлистов Spotify по ссылке',
  'search.searching': 'Поиск онлайн…',
  'search.topResult': 'Лучший результат',
  'search.songs': 'Треки',
  'search.artists': 'Артисты',
  'search.albums': 'Альбомы',
  'search.localTracks': 'Локальные треки ({n})',
  'search.noResults': 'Ничего не найдено по «{q}»',
  'search.noResultsDesc': 'Попробуйте другой запрос, вставьте ссылку Spotify или SoundCloud, или смените фильтр.',
  'search.importToLib': 'Добавить в медиатеку',
  'search.play': 'Слушать',
  'search.importTitle': 'Импорт из Spotify',
  'search.importDesc': 'Вставьте любую публичную ссылку Spotify (плейлист, альбом, артист или трек). Ключи не нужны — аудио подбирается через SoundCloud.',
  'search.importBtn': 'Импорт',
  'search.importing': 'Импорт…',
  'search.tracksReady': '{n} треков готовы к прослушиванию и импорту',
  'search.ytdlpTitle': 'Для стриминга нужен yt-dlp',
  'search.ytdlpDesc': 'SoundHub может автоматически скачать официальный yt-dlp.exe для воспроизведения SoundCloud и треков из Spotify.',
  'search.ytdlpBtn': 'Скачать yt-dlp.exe',
  'search.downloading': 'Скачивание…',

  // Artist & Album
  'artist.label': 'Артист',
  'artist.fans': '{n} слушателей',
  'artist.topTracks': 'Популярные треки',
  'artist.discography': 'Альбомы',
  'artist.noTracks': 'В этом источнике треки не найдены.',
  'artist.loading': 'Загрузка артиста…',
  'album.loading': 'Загрузка альбома…',

  // Player, Queue, Now Playing, Fullscreen, Lyrics
  'player.nothing': 'Ничего не играет',
  'player.nowPlaying': 'Сейчас играет',
  'player.openNowPlaying': 'Открыть «Сейчас играет»',
  'player.fullscreen': 'На весь экран',
  'player.exitFullscreen': 'Выйти из полноэкранного режима',
  'player.lyrics': 'Текст песни',
  'player.queue': 'Очередь',
  'player.shuffle': 'Перемешивание',
  'player.prev': 'Назад',
  'player.next': 'Вперёд',
  'player.play': 'Воспроизвести',
  'player.pause': 'Пауза',
  'player.repeat': 'Повтор',
  'player.mute': 'Выключить звук',
  'player.unmute': 'Включить звук',
  'player.like': 'Добавить в любимые',
  'player.unlike': 'Убрать из любимых',
  'player.matchedSc': 'Совпадение • SC',
  'player.matchedYt': 'Совпадение • YT',
  'player.clickChangeMatch': 'Нажмите, чтобы выбрать другой источник (YT / SC)',
  'player.radio': 'Радио (автоподбор)',
  'player.radioOn': 'Радио включено — похожие треки добавятся автоматически',
  'player.radioOff': 'Радио выключено',
  'artist.radio': 'Радио',
  'queue.title': 'Очередь',
  'queue.clear': 'Очистить',
  'queue.empty': 'Очередь пуста. Включите что-нибудь!',
  'queue.nowPlaying': 'Сейчас играет',
  'queue.nextFrom': 'Далее из',
  'lyrics.loading': 'Поиск текста песни…',
  'lyrics.notFound': 'Текст для этого трека не найден.',
  'lyrics.instrumental': 'Инструментальный трек',
  'lyrics.synced': 'Синхронный текст • LRCLIB',
  'lyrics.plain': 'Текст песни • LRCLIB',

  // Context Menu
  'menu.playNext': 'Включить следующим',
  'wave.title': 'Моя волна',
  'menu.startRadio': 'Включить радио по треку',
  'menu.addQueue': 'Добавить в очередь',
  'menu.addPlaylist': 'Добавить в плейлист',
  'menu.newPlaylist': 'Новый плейлист',
  'menu.removePlaylist': 'Удалить из плейлиста',
  'menu.like': 'Добавить в любимые',
  'menu.unlike': 'Убрать из любимых',
  'menu.chooseMatch': 'Выбрать другое аудио…',
  'menu.goAlbum': 'Перейти к альбому',
  'menu.goArtist': 'Перейти к артисту',
  'menu.showFolder': 'Показать в папке',
  'menu.openBrowser': 'Открыть в браузере',

  // Modals
  'modal.spTitle': 'Импорт из Spotify',
  'modal.spSub': 'Работает с любой публичной ссылкой — без API-ключей',
  'modal.spLabel': 'Ссылка на плейлист, альбом, артиста или трек',
  'modal.spHint': 'Треки добавятся в медиатеку и автоматически найдут аудиопоток на SoundCloud при запуске. Любой трек можно перематчить вручную.',
  'modal.cancel': 'Отмена',
  'modal.matchTitle': 'Выбор аудио с SoundCloud',
  'modal.matchSearchPh': 'Найти на SoundCloud вручную (необязательно)…',
  'modal.matchBtn': 'Найти',
  'modal.matchLoading': 'Поиск лучших вариантов на SoundCloud…',
  'modal.matchEmpty': 'Ничего не найдено. Попробуйте более короткий запрос выше.',
  'modal.matchPct': '{n}% совпадение',

  // Theme Panel
  'theme.title': 'Оформление и темы',
  'theme.presets': 'Пресеты тем',
  'theme.accent': 'Акцентный цвет',
  'theme.effects': 'Стекло и эффекты',
  'theme.blur': 'Динамическое размытие',
  'theme.blurDesc': 'Размытая обложка текущего трека позади интерфейса',
  'theme.transparency': 'Прозрачность акрила',
  'theme.solid': 'Плотно',
  'theme.glass': 'Стекло',
  'theme.ambiance': 'Подсветка от обложки',
  'theme.ambianceDesc': 'Мягкое фоновое свечение из доминирующих цветов обложки',
  'theme.extracted': 'Цвета из обложки',
  'theme.playHint': 'Включите трек с обложкой для подсветки фона',
  'theme.reset': 'Сбросить эффекты пресета',

  // Settings
  'set.title': 'Настройки',
  'set.language': 'Язык интерфейса',
  'set.languageDesc': 'Переключение языка всего приложения.',
  'set.system': 'Система и рабочий стол',
  'set.systemDesc': 'Сворачивание в трей и глобальные медиа-клавиши Windows.',
  'set.tray': 'Сворачивать в трей при закрытии',
  'set.trayDesc': 'Музыка продолжит играть в фоне, когда вы закроете окно',
  'set.hotkeys': 'Глобальные медиа-клавиши Windows',
  'set.hotkeysDesc': 'Управление Play/Pause, Next и Prev даже в играх и браузере',
  'set.local': 'Локальная музыка',
  'set.rescan': 'Пересканировать',
  'set.noFolders': 'Папок пока нет. Поддерживаются: MP3, FLAC, WAV, OGG, M4A, OPUS, AAC.',
  'set.engine': 'Движок стриминга (yt-dlp)',
  'set.engineDesc': 'Обеспечивает стриминг SoundCloud и авто-матчинг треков из Spotify/каталога.',
  'set.recheck': 'Проверить',
  'set.updateYtdlp': 'Обновить yt-dlp',
  'set.ready': 'Готово',
  'set.notInstalled': 'Не установлен',
  'set.managed': 'Встроенный',
  'set.systemPath': 'Системный PATH',
  'set.requiresYtdlp': 'Нужен yt-dlp',
  'set.spApi': 'Spotify Web API (необязательно)',
  'set.spApiDesc': 'Поиск по каталогу и импорт публичных ссылок работают без ключей. Ключи нужны только для прямого поиска Spotify и плейлистов 100+ треков.',
  'set.apiConnected': 'API подключён',
  'set.keylessMode': 'Без ключей',
  'set.save': 'Сохранить',
  'set.clearKeys': 'Очистить ключи',
  'set.appearance': 'Оформление',
  'set.appearanceDesc': 'Пресеты тем, акцентный цвет, прозрачность акрила и свечение обложек.',
  'set.customize': 'Настроить',
  'set.shortcuts': 'Горячие клавиши',
  'sc.playPause': 'Воспроизведение / Пауза',
  'sc.nextPrev': 'След. / Пред. трек',
  'sc.volume': 'Громкость выше / ниже',
  'sc.mute': 'Без звука',
  'sc.search': 'Поиск',
  'sc.history': 'Назад / Вперёд',
  'sc.media': 'Play/Pause, Next, Prev (Windows)',

  // Toasts
  'toast.liked': 'Добавлено в «Любимые треки»',
  'toast.unliked': 'Убрано из «Любимых треков»',
  'toast.playNext': 'Будет играть следующим',
  'toast.addedQueue': 'Добавлено в очередь',
  'toast.playlistCreated': 'Создан новый плейлист',
  'toast.addedTo': 'Добавлено в «{name}»',
  'toast.pinned': 'Закреплено в сайдбаре',
  'toast.unpinned': 'Убрано из закреплённых',
  'toast.playlistDeleted': 'Плейлист удалён',
  'toast.undo': 'Вернуть',
  'toast.removedMany': 'Удалено песен: {n}',
  'toast.removedFromPlaylist': 'Убрано из плейлиста',
  'toast.savedPlaylist': 'Сохранено как плейлист',
  'toast.switchedAudio': 'Аудио переключено на «{name}»',
  'toast.radioStarted': 'Запущено радио по «{name}»',
  'toast.radioOn': 'Бесконечное радио включено',
  'toast.radioOff': 'Бесконечное радио выключено'
}

export type TranslationKey = keyof typeof EN

// Languages other than these two fall back to English text by text
const DICT: Record<Lang, Partial<Record<TranslationKey, string>>> = { en: EN, ru: RU, uk: uk.keys, pl: pl.keys, zh: zh.keys }
const TEXT: Partial<Record<Lang, Record<string, string>>> = { uk: uk.text, pl: pl.text, zh: zh.text }

// Same texts, but without Windows words on a Mac (userAgent here: format.ts imports this file)
if (navigator.userAgent.includes('Macintosh')) {
  Object.assign(EN, {
    'filter.local': 'This Mac',
    'search.localDesc': 'Your files on this Mac',
    'search.ytdlpDesc': EN['search.ytdlpDesc'].replace('.exe', ''),
    'search.ytdlpBtn': 'Download yt-dlp',
    'set.systemDesc': 'What happens when you close the window.',
    'set.tray': 'Keep playing in the menu bar on close',
    'sc.media': 'Play/Pause, Next, Previous'
  })
  Object.assign(RU, {
    'search.localDesc': 'Ваши файлы на Mac',
    'search.ytdlpDesc': RU['search.ytdlpDesc'].replace('.exe', ''),
    'search.ytdlpBtn': 'Скачать yt-dlp',
    'set.systemDesc': 'Что происходит, когда закрываешь окно.',
    'set.tray': 'Оставаться в строке меню при закрытии',
    'sc.media': 'Play/Pause, Next, Prev'
  })
}

function defaultLang(): Lang {
  try {
    const sys = navigator.language.toLowerCase().slice(0, 2)
    return LANGS.find((l) => l.code === sys)?.code ?? 'en'
  } catch {
    return 'ru'
  }
}

interface LocaleState {
  lang: Lang
  setLang: (lang: Lang) => void
}

export const useLocale = create<LocaleState>()(
  persist(
    (set) => ({
      lang: defaultLang(),
      setLang: (lang) => set({ lang })
    }),
    { name: 'soundhub-locale', storage: safeStorage() }
  )
)

function interpolate(str: string, vars?: Record<string, string | number>): string {
  if (!vars) return str
  return str.replace(/\{(\w+)\}/g, (_, k) => (vars[k] != null ? String(vars[k]) : `{${k}}`))
}

export function tr(key: TranslationKey, vars?: Record<string, string | number>): string {
  const lang = useLocale.getState().lang
  return interpolate(DICT[lang][key] ?? EN[key] ?? key, vars)
}

export function useT(): {
  t: (key: TranslationKey, vars?: Record<string, string | number>) => string
  lang: Lang
  setLang: (lang: Lang) => void
} {
  const lang = useLocale((s) => s.lang)
  const setLang = useLocale((s) => s.setLang)
  const t = (key: TranslationKey, vars?: Record<string, string | number>): string =>
    interpolate(DICT[lang][key] ?? EN[key] ?? key, vars)
  return { t, lang, setLang }
}

/**
 * Text written in place as a Russian / English pair. Other languages are looked up by the English text;
 * a missing translation shows English. {0}, {1} are filled from the extra arguments.
 */
const TAGS: Record<Lang, string> = { ru: 'ru-RU', en: 'en-US', uk: 'uk-UA', pl: 'pl-PL', zh: 'zh-CN' }
/** For dates and numbers */
export const localeTag = (): string => TAGS[useLocale.getState().lang]

export function tx(ruText: string, enText: string, ...args: unknown[]): string {
  const lang = useLocale.getState().lang
  const s = lang === 'ru' ? ruText : lang === 'en' ? enText : (TEXT[lang]?.[enText] ?? enText)
  return args.length ? s.replace(/\{(\d+)\}/g, (_: string, i: string) => String(args[Number(i)] ?? '')) : s
}

// Shared code (recap, friend mix) speaks through the same translator
setTx(tx, localeTag)

/** A Russian text from the server (shop item, rarity) in the chosen language; unknown texts stay as they came. */
export function fromRu(text: string): string {
  const lang = useLocale.getState().lang
  return lang === 'ru' ? text : (SERVER_TEXTS[text.trim()]?.[lang] ?? text)
}
