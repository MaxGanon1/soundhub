// Opens the installed Mac app, walks through every screen, plays a song and records the desktop.
import { execFileSync, spawn } from 'node:child_process'
import fs from 'node:fs'
const D = process.argv[2]
const APP = '/Applications/SoundHub.app/Contents/MacOS/SoundHub'
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const failed = []
const check = (name, ok, info = '') => {
  console.log(ok ? 'PASS' : 'FAIL', name, info)
  if (!ok) failed.push(name)
}
const desk = (n) => { try { execFileSync('screencapture', ['-x', `${D}/${n}.png`], { timeout: 15000 }) } catch (e) { console.log('no desktop picture', e.message) } }

const log = fs.openSync(`${D}/app.log`, 'w')
const app = spawn(APP, ['--remote-debugging-port=9482', '--lang=ru'], { stdio: ['ignore', log, log] })
let exited = null
app.on('exit', (c, s) => (exited = `${c} ${s}`))
let page
for (let i = 0; i < 100 && !page && exited === null; i++) {
  await sleep(400)
  page = await fetch('http://127.0.0.1:9482/json').then((r) => r.json()).then((l) => l.find((x) => x.type === 'page' && /index\.html/.test(x.url))).catch(() => null)
}
check('app starts', !!page, exited ?? '')
if (!page) { desk('00-start'); process.exit(1) }
const video = spawn('screencapture', ['-v', '-V', '75', '-x', `${D}/video.mov`], { stdio: 'inherit' })
video.on('error', () => undefined)
const videoDone = new Promise((r) => video.on('exit', r))

const ws = new WebSocket(page.webSocketDebuggerUrl)
await new Promise((r) => (ws.onopen = r))
let id = 0
const wait = {}
const errors = []
ws.onmessage = (m) => {
  m = JSON.parse(m.data)
  if (wait[m.id]) { wait[m.id](m); delete wait[m.id] }
  else if (m.method === 'Runtime.exceptionThrown') errors.push(m.params.exceptionDetails.exception?.description?.slice(0, 300))
}
const cmd = (method, params = {}) => new Promise((r) => { wait[++id] = r; ws.send(JSON.stringify({ id, method, params })) })
const ev = async (e) => {
  const r = await cmd('Runtime.evaluate', { expression: `(async()=>{${e}})()`, awaitPromise: true, returnByValue: true })
  if (r.result?.exceptionDetails) console.log('ERR', r.result.exceptionDetails.exception?.description?.slice(0, 300))
  return r.result?.result?.value
}
const shot = async (n) => fs.writeFileSync(`${D}/${n}.png`, Buffer.from((await cmd('Page.captureScreenshot', { format: 'png' })).result.data, 'base64'))
const click = async (...names) => {
  const ok = await ev(`const n=${JSON.stringify(names)};const e=[...document.querySelectorAll('button,a')].filter(x=>x.offsetWidth&&n.some(t=>x.innerText.trim().startsWith(t)||x.title===t||x.getAttribute('aria-label')===t)).at(-1);e?.click();return !!e`)
  await sleep(1500)
  return ok
}
await cmd('Page.enable')
await cmd('Runtime.enable')
await sleep(4000)
desk('01-desktop')
await shot('01-start')
console.log('version', await ev('return window.soundhub.updater.getVersion()'), 'agent', await ev('return navigator.userAgent'))
for (const [n, ...names] of [['02-home', 'Главная', 'Home'], ['03-search', 'Поиск', 'Search'], ['04-library', 'Медиатека', 'Your Library', 'Library'], ['05-stats', 'Статистика', 'Stats', 'Statistics'], ['06-friends', 'Друзья и чат', 'Friends'], ['07-market', 'Маркет', 'Market'], ['08-settings', 'Настройки', 'Settings']]) {
  check(n, await click(...names))
  await shot(n)
}
const yt = await ev('return window.soundhub.ytdlp.status()')
check('yt-dlp', yt?.installed, JSON.stringify(yt))

// Search and play a song
await ev(`const i=document.getElementById('global-search');i.focus();Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(i,'MiyaGi Kosandra');i.dispatchEvent(new Event('input',{bubbles:true}))`)
for (const type of ['keyDown', 'keyUp']) await cmd('Input.dispatchKeyEvent', { type, key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13, text: type === 'keyDown' ? '\r' : undefined })
await sleep(9000)
await shot('09-found')
const row = await ev(`const e=[...document.querySelectorAll('main *')].filter(x=>!x.children.length&&/kosandra|косандра/i.test(x.textContent)).at(0);if(!e)return null;const r=e.getBoundingClientRect();return {x:r.x+20,y:r.y+r.height/2}`)
check('song found', !!row)
if (row) for (const n of [1, 2]) for (const type of ['mousePressed', 'mouseReleased']) await cmd('Input.dispatchMouseEvent', { type, ...row, button: 'left', clickCount: n })
const clock = () => ev(`return [...document.querySelectorAll('footer *,div *')].filter(x=>!x.children.length&&/^\\d+:\\d\\d$/.test(x.textContent.trim())&&x.getBoundingClientRect().top>innerHeight-120).map(x=>x.textContent.trim()).join(' ')`)
let a, b
for (let i = 0; i < 12; i++) { a = await clock(); await sleep(2500); b = await clock(); if (a && b && a.split(' ')[0] !== b.split(' ')[0]) break }
check('song plays', !!a && !!b && a.split(' ')[0] !== b.split(' ')[0], `${a} -> ${b}`)
await shot('10-playing')
desk('10-desktop')
await click('На весь экран', 'Fullscreen', 'Во весь экран')
await sleep(1500)
await shot('11-full')
desk('11-desktop')
await cmd('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 })
check('no page errors', errors.length === 0, errors.join('\n'))
check('still running', exited === null, exited ?? '')
await Promise.race([videoDone, sleep(60000)])
const quit = new Promise((r) => app.on('exit', r))
execFileSync('osascript', ['-e', 'tell application id "com.soundhub.app" to quit'], { timeout: 20000 })
check('quits like a Mac app', (await Promise.race([quit.then(() => true), sleep(10000).then(() => false)])))
app.kill('SIGKILL')
console.log(failed.length ? `FAILED: ${failed.join(', ')}` : 'ALL PASSED')
process.exit(failed.length ? 1 : 0)
