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
tap(r'^(Library|Медиатека)$', 15) or sh('input tap 920 2268'); print('library', [x[:3] for x in nodes() if any(x[:3])], flush=True); tap('or import|или импорт'); shot('panel')
tap('SoundCloud username|ник в SoundCloud'); ui(focused=True).set_text('https://open.spotify.com/playlist/5S8SJdl1BDc0ugpkEvFsIL'); time.sleep(2)
print('typed', [x[0] for x in nodes() if 'spotify.com' in x[0]], flush=True)
tap(r'^(Import|Перенести)$'); t = time.time(); time.sleep(12); shot('progress'); print('progress', [x[0] for x in nodes() if re.search('Загружено|Loaded', x[0])], flush=True)
r = find(r'^(Imported|Could not|Готово|Не получилось|Нужна)', 180); shot('spotify')
print('SPOTIFY RESULT after %.0fs:' % (time.time() - t), r and (r[0] or r[1]), flush=True)
for tab in sys.argv[2:]:
    sh('input swipe 500 1500 500 900'); tap(f'^{tab}$'); tap(f'^(Sign in to|Войти в) {tab}$'); time.sleep(9); shot('login-' + tab.split()[0]); 
    if tab == 'SoundCloud' and tap('Continue with Google|Google', 10): time.sleep(4); shot('sc-google'); tap('(?i)^(OK|Понятно)$', 5)
    tap('^(Close|Закрыть)$', 6)
sh('am force-stop com.soundhub.mobile'); sh('monkey -p com.soundhub.mobile -c android.intent.category.LAUNCHER 1'); time.sleep(12)
tap(r'^(Library|Медиатека)$', 15) or sh('input tap 920 2268'); time.sleep(3); shot('after-restart')
print('AFTER RESTART:', [x[0] for x in nodes() if re.search('part|часть|tracks|трек', x[0])], flush=True)
sys.exit(0 if r and re.match('Imported|Готово', r[0] or r[1]) else 1)
