import { readFile, readdir } from 'node:fs/promises';
import path from 'node:path';

const rawToken = (process.env.TELEGRAM_BOT_TOKEN || '').trim();
const rawChannel = (process.env.TELEGRAM_CHANNEL_ID || '').trim();
const strictSecrets = process.env.STRICT_SECRETS === '1';
const repo = (process.env.GITHUB_REPOSITORY || 'MaxGanon1/soundhub').trim();
const ghToken = (process.env.GH_TOKEN || process.env.GITHUB_TOKEN || '').trim();
const requestedTag = (process.env.RELEASE_TAG || '').trim();

const SITE_URL = 'https://soundhubapp.com/';
const IOS_GUIDE_URL = 'https://soundhubapp.com/#ios-guide';
// links are added under the text, keep room for them (Telegram allows 4096)
const MAX_MESSAGE_LENGTH = 3400;

function normalizeChannelId(value) {
  const trimmed = value.trim();
  const match = trimmed.match(/^https?:\/\/t\.me\/([A-Za-z0-9_]+)\/?$/i);
  if (match) {
    return `@${match[1]}`;
  }
  return trimmed;
}

function escapeHtml(text) {
  return String(text ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;');
}

function formatSizeMb(bytes) {
  return `${(bytes / 1048576).toFixed(1)} МБ`;
}

async function readJsonSafe(relPath) {
  try {
    const absPath = path.resolve(process.cwd(), relPath);
    const content = await readFile(absPath, 'utf8');
    return JSON.parse(content);
  } catch {
    return null;
  }
}

function parseBodyFallback(body) {
  if (!body || typeof body !== 'string') return [];
  const lines = body
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0 && !line.startsWith('#'))
    .map((line) => line.replace(/^[-*•]\s+/, '').trim())
    .filter((line) => line.length > 0);
  return lines.slice(0, 8);
}

async function resolveNotes(isMobile, cleanVersion, releaseBody) {
  if (!isMobile) {
    const latest = await readJsonSafe('website/latest.json');
    if (latest) {
      if (latest.version === cleanVersion && Array.isArray(latest.notes) && latest.notes.length > 0) {
        return latest.notes.map((n) => String(n).trim()).filter(Boolean);
      }
      if (Array.isArray(latest.history)) {
        const entry = latest.history.find((item) => item && item.version === cleanVersion);
        if (entry && Array.isArray(entry.notes) && entry.notes.length > 0) {
          return entry.notes.map((n) => String(n).trim()).filter(Boolean);
        }
      }
    }
  } else {
    const mobileLatest = await readJsonSafe('website/mobile-latest.json');
    if (
      mobileLatest &&
      mobileLatest.version === cleanVersion &&
      Array.isArray(mobileLatest.notes) &&
      mobileLatest.notes.length > 0
    ) {
      return mobileLatest.notes.map((n) => String(n).trim()).filter(Boolean);
    }
  }

  return parseBodyFallback(releaseBody);
}

async function fetchRelease(repoSlug, tag, token) {
  const endpoint = tag
    ? `https://api.github.com/repos/${repoSlug}/releases/tags/${encodeURIComponent(tag)}`
    : `https://api.github.com/repos/${repoSlug}/releases/latest`;

  const headers = {
    Accept: 'application/vnd.github+json',
    'User-Agent': 'soundhub-telegram-notifier',
  };
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  const res = await fetch(endpoint, { headers });
  if (!res.ok) {
    const text = await res.text().catch(() => '');
    throw new Error(`GitHub API error (${res.status}) for ${endpoint}: ${text.slice(0, 300)}`);
  }
  return res.json();
}

function truncateText(text, maxLength) {
  if (text.length <= maxLength) return text;
  return `${text.slice(0, maxLength - 3).trimEnd()}...`;
}

function buildMessageAndKeyboard(release, notes) {
  const tag = String(release.tag_name || requestedTag || '');
  const isMobile = tag.startsWith('mobile-v');
  const isMac = tag.startsWith('mac-v');
  const cleanVersion = isMobile ? tag.slice('mobile-v'.length) : tag.replace(/^(mac-)?v/, '');
  const assets = Array.isArray(release.assets) ? release.assets : [];

  const header = isMobile
    ? `📱 <b>SoundHub Mobile v${escapeHtml(cleanVersion)} вышел!</b>`
    : `🚀 <b>SoundHub v${escapeHtml(cleanVersion)} для Windows вышел!</b>`;

  const notesBlock =
    notes.length > 0
      ? `\n\n<b>Что нового:</b>\n${notes.map((n) => `• ${escapeHtml(n)}`).join('\n')}`
      : '';

  const sizeLines = [];
  const inlineKeyboard = [];

  if (isMac) {
    // two installers: Apple silicon and Intel
    const dmg = (arch) => assets.find((a) => typeof a?.name === 'string' && a.name.toLowerCase().endsWith(`${arch}.dmg`));
    const row = [];
    if (dmg('arm64')?.browser_download_url) row.push({ text: '⬇️ Mac на M1 и новее', url: dmg('arm64').browser_download_url });
    if (dmg('x64')?.browser_download_url) row.push({ text: '⬇️ Mac на Intel', url: dmg('x64').browser_download_url });
    if (row.length) inlineKeyboard.push(row);
    inlineKeyboard.push([{ text: '🌐 Сайт SoundHub', url: SITE_URL }]);
  } else if (!isMobile) {
    const exeAsset = assets.find((a) => typeof a?.name === 'string' && a.name.toLowerCase().endsWith('.exe'));
    if (exeAsset) {
      if (typeof exeAsset.size === 'number' && exeAsset.size > 0) {
        sizeLines.push(`📦 Установщик Windows (x64): <code>${escapeHtml(formatSizeMb(exeAsset.size))}</code>`);
      }
      if (exeAsset.browser_download_url) {
        inlineKeyboard.push([{ text: '⬇️ Windows', url: exeAsset.browser_download_url }]);
      }
    }
    // Mac installers ride in the same release
    for (const [arch, text] of [['arm64', '⬇️ Mac на M1 и новее'], ['x64', '⬇️ Mac на Intel']]) {
      const dmg = assets.find((x) => typeof x?.name === 'string' && x.name.toLowerCase().endsWith(`${arch}.dmg`));
      if (dmg?.browser_download_url) inlineKeyboard.push([{ text, url: dmg.browser_download_url }]);
    }
    const row2 = [{ text: '🌐 Сайт SoundHub', url: SITE_URL }];
    if (release.html_url) {
      row2.push({ text: '📋 Страница релиза', url: release.html_url });
    }
    inlineKeyboard.push(row2);
  } else {
    const apkAsset = assets.find((a) => typeof a?.name === 'string' && a.name.toLowerCase().endsWith('.apk'));
    const ipaAsset = assets.find((a) => typeof a?.name === 'string' && a.name.toLowerCase().endsWith('.ipa'));
    const downloadRow = [];

    if (apkAsset) {
      if (typeof apkAsset.size === 'number' && apkAsset.size > 0) {
        sizeLines.push(`🤖 Android APK: <code>${escapeHtml(formatSizeMb(apkAsset.size))}</code>`);
      }
      if (apkAsset.browser_download_url) {
        downloadRow.push({ text: '🤖 Скачать Android (.apk)', url: apkAsset.browser_download_url });
      }
    }
    if (ipaAsset) {
      if (typeof ipaAsset.size === 'number' && ipaAsset.size > 0) {
        sizeLines.push(`🍎 iOS IPA: <code>${escapeHtml(formatSizeMb(ipaAsset.size))}</code>`);
      }
      if (ipaAsset.browser_download_url) {
        downloadRow.push({ text: '🍎 Скачать iOS (.ipa)', url: ipaAsset.browser_download_url });
      }
    }
    if (downloadRow.length > 0) {
      inlineKeyboard.push(downloadRow);
    }
    inlineKeyboard.push([
      { text: '📖 Гайд для iPhone', url: IOS_GUIDE_URL },
      { text: '🌐 Сайт SoundHub', url: SITE_URL },
    ]);
  }

  const sizeBlock = sizeLines.length > 0 ? `\n\n${sizeLines.join('\n')}` : '';
  const footer = isMobile
    ? '\n\n✨ На Android обновление можно установить прямо из приложения (Настройки → Обновления).\n🐞 Нашли баг или есть идея? Пишите: @vyshelnabalkon'
    : '\n\n✨ Если SoundHub уже установлен — обновление скачается само в фоне.\n🐞 Нашли баг или есть идея? Пишите: @vyshelnabalkon';

  const staticLen = header.length + sizeBlock.length + footer.length;
  let finalNotesBlock = notesBlock;
  if (staticLen + finalNotesBlock.length > MAX_MESSAGE_LENGTH) {
    const available = Math.max(0, MAX_MESSAGE_LENGTH - staticLen - 16);
    finalNotesBlock = available > 0 ? truncateText(notesBlock, available) : '';
  }

  const text = truncateText(`${header}${finalNotesBlock}${sizeBlock}${footer}`, MAX_MESSAGE_LENGTH);
  return { tag, text, inlineKeyboard };
}

async function sendTelegramMessage(token, channelId, text, inlineKeyboard) {
  const endpoint = `https://api.telegram.org/bot${token}/sendMessage`;
  const payload = {
    chat_id: channelId,
    text: `${text}\n\n${linksText(inlineKeyboard)}`,
    parse_mode: 'HTML',
    disable_web_page_preview: true,
  };

  let res;
  try {
    res = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
  } catch {
    console.error('Telegram API request failed due to a network error.');
    process.exit(1);
  }

  let data = null;
  try {
    data = await res.json();
  } catch {
    data = null;
  }

  if (!res.ok || !data || !data.ok) {
    const code = data?.error_code ?? res.status;
    const desc = data?.description ?? 'Unknown Telegram API error';
    console.error(`Telegram API error (${code}): ${desc}`);
    process.exit(1);
  }

  return data;
}

// No buttons under posts: the same links go into the text.
function linksText(inlineKeyboard) {
  return inlineKeyboard
    .flat()
    .filter((b) => b?.url)
    .map((b) => `<a href="${escapeHtml(b.url)}">${escapeHtml(b.text)}</a>`)
    .join('\n');
}

// Pictures replace the text post: .github/news/<tag>/*.png is an album (up to 10), .github/news/<tag>.png one picture.
async function readPictures(tag) {
  const base = path.resolve(process.cwd(), '.github/news', path.basename(tag));
  const names = (await readdir(base).catch(() => [])).filter((n) => /\.(png|jpe?g)$/i.test(n)).sort().slice(0, 10);
  if (names.length > 0) return Promise.all(names.map((n) => readFile(path.join(base, n))));
  const one = await readFile(`${base}.png`).catch(() => null);
  return one ? [one] : [];
}

async function sendTelegramPictures(token, channelId, pictures, tag, inlineKeyboard) {
  const version = escapeHtml(tag.replace(/^(mobile-|mac-)?v/, ''));
  const title = tag.startsWith('mac-v')
    ? `🚀 <b>SoundHub ${version} для macOS</b>`
    : tag.startsWith('mobile-v')
      ? `📱 <b>SoundHub ${version} на iPhone и Android</b>`
      : `🚀 <b>SoundHub ${version} для Windows и Mac</b>`;
  const caption = `${title}\n\n${linksText(inlineKeyboard)}`;
  const form = new FormData();
  form.set('chat_id', channelId);
  let method = 'sendPhoto';
  if (pictures.length === 1) {
    form.set('photo', new Blob([pictures[0]]), 'news.png');
    form.set('parse_mode', 'HTML');
    form.set('caption', caption);
  } else {
    method = 'sendMediaGroup';
    form.set(
      'media',
      JSON.stringify(pictures.map((_, i) => ({ type: 'photo', media: `attach://p${i}`, ...(i ? {} : { caption, parse_mode: 'HTML' }) }))),
    );
    pictures.forEach((p, i) => form.set(`p${i}`, new Blob([p]), `news${i}.png`));
  }
  const res = await fetch(`https://api.telegram.org/bot${token}/${method}`, { method: 'POST', body: form }).catch(() => null);
  const data = await res?.json().catch(() => null);
  if (!data?.ok) {
    console.error(`Telegram API error: ${data?.description ?? 'no answer'}`);
    process.exit(1);
  }
  // an album answers with a list of messages
  return { result: Array.isArray(data.result) ? data.result[0] : data.result };
}

async function main() {
  const channelId = normalizeChannelId(rawChannel);

  if (!rawToken || !channelId) {
    if (strictSecrets) {
      console.error('Missing TELEGRAM_BOT_TOKEN or TELEGRAM_CHANNEL_ID.');
      process.exit(1);
    }
    console.log('Telegram secrets not configured; skipping Telegram notification.');
    return;
  }

  const release = await fetchRelease(repo, requestedTag, ghToken);
  const tag = String(release.tag_name || requestedTag || '');
  const isMobile = tag.startsWith('mobile-v');
  const cleanVersion = isMobile ? tag.slice('mobile-v'.length) : tag.replace(/^v/, '');
  const notes = await resolveNotes(isMobile, cleanVersion, release.body);

  const { text, inlineKeyboard } = buildMessageAndKeyboard(release, notes);
  const pictures = await readPictures(tag);
  const result = pictures.length
    ? await sendTelegramPictures(rawToken, channelId, pictures, tag, inlineKeyboard)
    : await sendTelegramMessage(rawToken, channelId, text, inlineKeyboard);
  console.log(`Posted release ${tag} to ${channelId} (message_id: ${result.result?.message_id})`);
}

main().catch((err) => {
  const safeMessage = err instanceof Error ? err.message : 'Unexpected error';
  console.error(safeMessage);
  process.exit(1);
});
