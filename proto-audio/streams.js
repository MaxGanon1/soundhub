// Stream addresses, the same way the SoundHub phone app gets them (mobile/src/lib/ytmusic.ts, soundcloud.ts), cut down for the test.
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36'

let clientId = null
async function scClientId() {
  if (clientId) return clientId
  const html = await (await fetch('https://soundcloud.com', { headers: { 'User-Agent': UA } })).text()
  const scripts = [...html.matchAll(/https:\/\/a-v2\.sndcdn\.com\/assets\/[^"]+\.js/g)].map((m) => m[0])
  for (const s of scripts.slice(-6).reverse()) {
    const m = /client_id:"([a-zA-Z0-9]{20,40})"/.exec(await (await fetch(s, { headers: { 'User-Agent': UA } })).text())
    if (m) return (clientId = m[1])
  }
  throw new Error('SoundCloud: no client_id')
}

/** kind: 'hls' or 'progressive' */
export async function resolveSoundCloud(pageUrl, kind) {
  const cid = await scClientId()
  const raw = await (await fetch(`https://api-v2.soundcloud.com/resolve?url=${encodeURIComponent(pageUrl)}&client_id=${cid}`, { headers: { 'User-Agent': UA } })).json()
  const all = raw?.media?.transcodings ?? []
  const t = all.find((x) => x.format?.protocol === kind && (kind !== 'hls' || (x.format.mime_type ?? '').includes('mp4'))) ?? all.find((x) => x.format?.protocol === kind)
  if (!t) throw new Error(`SoundCloud: this track has no ${kind} stream (has: ${all.map((x) => x.format?.protocol + ' ' + x.format?.mime_type).join(', ')})`)
  const res = await (await fetch(`${t.url}?client_id=${cid}`, { headers: { 'User-Agent': UA } })).json()
  if (!res.url) throw new Error('SoundCloud: empty stream address')
  return { url: res.url, headers: { 'User-Agent': UA }, title: raw.title, artist: raw.user?.username, duration: Math.round((raw.duration || 0) / 1000), format: `${kind} ${t.format?.mime_type}` }
}

const YT_UA = 'com.google.ios.youtube/20.10.4 (iPhone16,2; U; CPU iOS 18_3_2 like Mac OS X;)'
export async function resolveYouTube(idOrUrl) {
  const videoId = (/(?:v=|youtu\.be\/)([\w-]{11})/.exec(idOrUrl) || [])[1] || idOrUrl.trim()
  const res = await fetch('https://www.youtube.com/youtubei/v1/player?prettyPrint=false', {
    method: 'POST',
    credentials: 'omit',
    headers: { 'Content-Type': 'application/json', 'User-Agent': YT_UA },
    body: JSON.stringify({
      context: { client: { clientName: 'IOS', clientVersion: '20.10.4', deviceMake: 'Apple', deviceModel: 'iPhone16,2', osName: 'iPhone', osVersion: '18.3.2.22D82', hl: 'en', gl: 'US' } },
      videoId,
      contentCheckOk: true,
      racyCheckOk: true
    })
  })
  const data = await res.json()
  const fmts = (data?.streamingData?.adaptiveFormats ?? []).filter((f) => typeof f.mimeType === 'string' && f.mimeType.startsWith('audio/mp4') && f.url)
  fmts.sort((a, b) => (b.bitrate ?? 0) - (a.bitrate ?? 0))
  if (!fmts[0]) throw new Error(`YouTube: no audio (${data?.playabilityStatus?.status} ${data?.playabilityStatus?.reason ?? ''})`)
  return { url: fmts[0].url, headers: { 'User-Agent': YT_UA }, title: data?.videoDetails?.title, artist: data?.videoDetails?.author, duration: Number(data?.videoDetails?.lengthSeconds) || 0, format: fmts[0].mimeType }
}
