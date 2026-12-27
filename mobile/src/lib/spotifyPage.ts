/**
 * Script for Spotify's own web page: it waits for the page to request a list, repeats that request with the next
 * offsets and hands the rows over through `window.shPost(json)`. Playlists work without sign-in.
 * Desktop has its own copy (src/main/spotifyPage.ts). This one also takes a higher limit and reports progress.
 */
export const SPOTIFY_MAX = 1000

export interface PageTrack {
  id: string
  title: string
  artist: string
  album?: string
  cover?: string
  duration: number
}

export interface PagePlaylist {
  id: string
  name: string
  cover?: string
  owner?: string
}

export type SpotifyRequest = { kind: 'playlist'; id: string } | { kind: 'liked' } | { kind: 'playlists' }

export type PageMessage =
  | { type: 'done'; name?: string; cover?: string; total: number; tracks: PageTrack[]; playlists: PagePlaylist[] }
  | { type: 'progress'; loaded: number; total: number }
  | { type: 'error'; message: string }

export function spotifyPageUrl(r: SpotifyRequest): string {
  if (r.kind === 'playlist') return `https://open.spotify.com/playlist/${r.id}`
  return r.kind === 'liked' ? 'https://open.spotify.com/collection/tracks' : 'https://open.spotify.com/'
}

export function spotifyPageScript(r: SpotifyRequest, max = SPOTIFY_MAX): string {
  // Liked Songs arrive as a playlist on some accounts and as a library list on others
  const ops = r.kind === 'playlist' ? ['fetchPlaylist'] : r.kind === 'liked' ? ['fetchLibraryTracks', 'fetchPlaylist'] : ['libraryV3']
  const uri = r.kind === 'playlist' ? `spotify:playlist:${r.id}` : ''
  return `(function () {
  if (window.top !== window || window.__shSpotify || location.hostname !== 'open.spotify.com') return
  window.__shSpotify = true
  var OPS = ${JSON.stringify(ops)}, URI = ${JSON.stringify(uri)}, MAX = ${max}
  var realFetch = window.fetch, started = false
  function post(m) { window.shPost(JSON.stringify(m)) }
  function text(s) { return String(s || '').replace(/\\s+/g, ' ').trim() }
  function image(sources) {
    var list = (sources || []).filter(function (s) { return s && /^https:/.test(s.url) })
    list.sort(function (a, b) { return Math.abs((a.width || 300) - 300) - Math.abs((b.width || 300) - 300) })
    return list[0] && list[0].url
  }
  function track(item) {
    var w = item.itemV2 || item.track || {}, d = w.data || {}
    var id = /^spotify:track:(\\w+)$/.exec(d.uri || w._uri || '')
    if (!id || !d.name) return null
    var artists = ((d.artists || {}).items || []).map(function (a) { return text((a.profile || {}).name) }).filter(Boolean)
    var album = d.albumOfTrack || {}
    return { id: id[1], title: text(d.name), artist: artists.join(', ') || 'Spotify', album: text(album.name) || undefined,
      cover: image((album.coverArt || {}).sources), duration: Math.round(((d.trackDuration || d.duration || {}).totalMilliseconds || 0) / 1000) }
  }
  function playlist(item) {
    var w = item.item || {}, d = w.data || {}
    var id = /^spotify:playlist:(\\w+)$/.exec(d.uri || w._uri || '')
    if (!id || !d.name) return null
    var img = ((d.images || {}).items || [])[0] || {}
    return { id: id[1], name: text(d.name), cover: image(img.sources), owner: text((((d.ownerV2 || {}).data) || {}).name) || undefined }
  }
  // A long list is dozens of requests: one refused part is asked for again before giving up
  async function ask(url, options) {
    for (var i = 0; ; i++) {
      var res = await realFetch.call(window, url, options).catch(function () { return { status: 0 } })
      if (res.ok || i === 3 || (res.status > 0 && res.status < 500 && res.status !== 429)) return res
      await new Promise(function (r) { setTimeout(r, 2000 * (i + 1)) })
    }
  }
  async function run(OP, url, headers, body) {
    var STEP = OP === 'fetchPlaylist' ? 100 : 50
    try {
      var q = JSON.parse(body), tracks = [], playlists = [], total = 1, info = {}
      if (OP === 'libraryV3') Object.assign(q.variables, { flatten: true, filters: ['Playlists'], textFilter: '', folderUri: null })
      for (var offset = 0; offset < Math.min(total, MAX); offset += STEP) {
        q.variables.offset = offset
        q.variables.limit = STEP
        var res = await ask(url, { method: 'POST', headers: headers, body: JSON.stringify(q) })
        if (!res.ok && offset > 0) break
        if (!res.ok) throw new Error('HTTP ' + res.status)
        var data = (await res.json()).data || {}, me = data.me || {}, pl = data.playlistV2
        var page = pl ? pl.content : OP === 'libraryV3' ? me.libraryV3 : (me.library || {}).tracks
        if (!page || !page.items) throw new Error('unavailable')
        if (pl && offset === 0) info = { name: text(pl.name), cover: image((((pl.images || {}).items || [])[0] || {}).sources) }
        total = page.totalCount || 0
        page.items.forEach(function (it) {
          var x = OP === 'libraryV3' ? playlist(it) : track(it)
          if (x) (OP === 'libraryV3' ? playlists : tracks).push(x)
        })
        if (!page.items.length) break
        post({ type: 'progress', loaded: Math.min(offset + STEP, total), total: total })
      }
      post({ type: 'done', name: info.name, cover: info.cover, total: total, tracks: tracks.slice(0, MAX), playlists: playlists })
    } catch (e) {
      post({ type: 'error', message: String((e && e.message) || e) })
    }
  }
  window.fetch = function (input, init) {
    var args = arguments
    if (!started) {
      try {
        var url = typeof input === 'string' ? input : input.url || String(input)
        if (/api-partner\\.spotify\\.com\\/pathfinder/.test(url)) {
          var req = new Request(input instanceof Request ? input.clone() : input, init)
          var headers = {}
          req.headers.forEach(function (v, k) { headers[k] = v })
          req.text().then(function (body) {
            var op = OPS.filter(function (o) { return body.indexOf('"operationName":"' + o + '"') >= 0 })[0]
            if (started || !op || (URI && body.indexOf(URI) < 0)) return
            started = true
            run(op, url, headers, body)
          }).catch(function () {})
        }
      } catch (e) {}
    }
    return realFetch.apply(this, args)
  }
})();true;`
}
