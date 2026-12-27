"""Drives the installed app in an emulator: imports a public Spotify playlist and opens the sign-in screens."""
import re, subprocess, sys, time
OUT = sys.argv[1]
adb = lambda *a: subprocess.run(['adb', *a], capture_output=True, timeout=60).stdout
sh = lambda c: adb('shell', c).decode(errors='replace')
n = 0
import uiautomator2
ui = uiautomator2.connect(); ui.jsonrpc.setConfigurator({'waitForIdleTimeout': 0, 'waitForSelectorTimeout': 0})  # snow never lets the screen go idle
def shot(name):
    global n; n += 1
    open(f'{OUT}/{n:02d}-{name}.png', 'wb').write(adb('exec-out', 'screencap', '-p'))
def nodes():
    x = ui.dump_hierarchy()
    return [(re.search(r' text="([^"]*)"', m).group(1), re.search(r'content-desc="([^"]*)"', m).group(1), re.search(r'hint="([^"]*)"', m).group(1) if 'hint=' in m else '', list(map(int, re.search(r'bounds="\[(\d+),(\d+)\]\[(\d+),(\d+)\]"', m).groups()))) for m in re.findall(r'<node [^>]*>', x)]
def find(pat, wait=20):
    end = time.time() + wait
    while time.time() < end:
        hit = [x for x in nodes() if any(re.search(pat, t) for t in x[:3])]
        if hit: return hit[-1]
        time.sleep(1)
def tap(pat, wait=20):
    x = find(pat, wait); print('tap', pat, bool(x), flush=True)
    if x: b = x[3]; sh(f'input tap {(b[0]+b[2])//2} {(b[1]+b[3])//2}'); time.sleep(1.5)
    return bool(x)
print('sees', [t for x in nodes() for t in x[:2] if t][:12], flush=True)
sh('settings put global hide_error_dialogs 1'); sh('am force-stop com.google.android.apps.nexuslauncher')
sh('pm grant com.soundhub.mobile android.permission.POST_NOTIFICATIONS')
sh('monkey -p com.soundhub.mobile -c android.intent.category.LAUNCHER 1'); time.sleep(12); shot('start')
print('webview', re.findall(r'Current WebView package[^\n]*', sh('dumpsys webviewupdate')))
# the wave: orb on screen, press, music starts; then a mood playlist
state = lambda: re.findall(r'state=PlaybackState \{state=(\w+)[^,]*, position=(\d+)', sh('dumpsys media_session'))
print('orb webview', any('WebView' in m for m in re.findall(r'class="([^"]*)"', ui.dump_hierarchy())), flush=True)
time.sleep(6); t = time.time(); ok = tap('^(My wave|Моя волна)$'); start = None
while time.time() - t < 40 and not start:
    if any(x[0] in ('3', 'PLAYING') and int(x[1]) >= 0 for x in state()): start = time.time() - t
    time.sleep(.3)
print('WAVE STARTED after', start, state(), flush=True); time.sleep(3); shot('wave'); time.sleep(1); shot('wave2')
print('gfx', re.findall(r'(?:Janky frames|50th|90th)[^\n]*', sh('dumpsys gfxinfo com.soundhub.mobile'))[:3], re.findall(r'TOTAL PSS:\s*\d+', sh('dumpsys meminfo com.soundhub.mobile')), flush=True)
sh('input swipe 500 1700 500 700 600'); time.sleep(1); shot('scrolled'); mood = tap('^(Feel good|Хорошее настроение)$', 8); time.sleep(5); shot('mood')
sh('input tap 220 1000'); time.sleep(6); shot('playlist')
# feed of new songs, story card, home screen widget
def scroll_to(pat, up=12, wait=1):
    for _ in range(up):
        if find(pat, wait): return True
        sh('input swipe 540 1700 540 800 400'); time.sleep(.6)
    return False
sh('am force-stop com.soundhub.mobile'); sh('monkey -p com.soundhub.mobile -c android.intent.category.LAUNCHER 1'); time.sleep(10); shot('restart')
if scroll_to('Feed of new songs|Лента новых песен'):
    tap('Feed of new songs|Лента новых песен'); print('FEED', bool(find('^(Full song|Целиком)$', 25)), flush=True); time.sleep(8); shot('feed'); names = lambda: [x[0] for x in nodes() if x[0]][:6]; print('feed first', names(), flush=True)
    for k, sw in enumerate(['540 1700 540 500 250', '540 1950 540 700 120', '300 1900 300 600 600', '540 600 540 1700 250']):
        sh('input swipe ' + sw); time.sleep(3); print('FEED swipe', k, names()[:2], flush=True)
    shot('feed2'); print('feed state', state(), flush=True)
    if tap('^(More|Другие действия)$', 5) and tap('Story card|Карточка для сторис', 5):
        time.sleep(7); [sh(f'input tap 400 {y}') for y in (1600, 1700, 1800, 1900)]; time.sleep(2); shot('story'); tap('^(Share|Поделиться)$', 5); time.sleep(6); shot('share'); print('SHARE', re.findall(r'(?:mCurrentFocus|topResumedActivity)[^\n]*', sh('dumpsys window; dumpsys activity activities'))[:2], flush=True)
        sh('input keyevent BACK'); time.sleep(2); shot('story-back'); sh('input keyevent BACK'); time.sleep(2); print('STORY CLOSED', not find('^(Share|Поделиться)$', 1), 'FEED STILL', bool(find('^(More|Другие действия)$', 5)), flush=True); shot('story-closed')
sh('am force-stop com.soundhub.mobile'); sh('monkey -p com.soundhub.mobile -c android.intent.category.LAUNCHER 1'); time.sleep(10)
sh('input tap 85 200'); time.sleep(2); tap('^(Market|Маркет)$', 5); time.sleep(5); tap('^(Buy|Себе|Купить)$', 10); time.sleep(1); print('DIALOG', bool(find('^(Cancel|Отмена)$', 5)), flush=True); shot('dialog'); sh('input keyevent BACK'); time.sleep(1); print('DIALOG CLOSED', not find('^(Cancel|Отмена)$', 1), flush=True)
sh('am force-stop com.soundhub.mobile'); sh('monkey -p com.soundhub.mobile -c android.intent.category.LAUNCHER 1'); time.sleep(10)
tap('^(My wave|Моя волна)$'); time.sleep(12); shot('playing')
sh('input tap 85 200'); time.sleep(2); shot('drawer')
if tap('^(Settings|Настройки)$', 5) and scroll_to('Home screen widget|Виджет на рабочий стол'):
    shot('settings'); tap('Home screen widget|Виджет на рабочий стол'); time.sleep(4); shot('pin'); tap('(?i)add to home|add automatically|на главный', 8); time.sleep(3)
    sh('input keyevent HOME'); time.sleep(4); shot('home'); print('WIDGET', re.findall(r'provider=[^\n]*soundhub[^\n]*', sh('dumpsys appwidget'))[:2], flush=True)
    print('before', state()); tap('^(Play or pause|Слушать или пауза)$', 5); time.sleep(3); print('after pause', state()); shot('paused')
    tap('^(Next|Дальше)$', 5); time.sleep(8); print('after next', state()); shot('next')
    sh('am kill com.soundhub.mobile'); sh('run-as com.soundhub.mobile true'); adb('shell', 'su 0 kill -9 $(pidof com.soundhub.mobile)'); time.sleep(3); shot('killed'); print('killed', not sh('pidof com.soundhub.mobile').strip())
    tap('^(Play or pause|Слушать или пауза)$', 5); time.sleep(20); print('AFTER COLD PLAY', state(), [x[0] for x in nodes() if x[0]][-8:], flush=True); shot('cold')
sh('monkey -p com.soundhub.mobile -c android.intent.category.LAUNCHER 1'); time.sleep(5)
alive = bool(sh('pidof com.soundhub.mobile').strip()); print('ALIVE', alive, flush=True)
print('crashes', re.findall(r'FATAL EXCEPTION[^\n]*', adb('logcat', '-d').decode(errors='replace')), flush=True)
sys.exit(0 if ok and alive and mood else 1)
