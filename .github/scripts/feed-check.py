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
state = lambda: re.findall(r'state=PlaybackState \{state=(\w+)[^,]*, position=(\d+)', sh('dumpsys media_session'))
time.sleep(4); tap('^(My wave|Моя волна)$'); time.sleep(14)
def dump(tag):
    x = ui.dump_hierarchy(); open(f'{OUT}/{tag}.xml','w',encoding='utf-8').write(x)
    for m in re.findall(r'<node [^>]*>', x):
        if 'scrollable="true"' in m or 'ScrollView' in m: print(tag, re.search(r'class="([^"]*)"', m).group(1), re.search(r'scrollable="\w+"', m).group(0), re.search(r'bounds="[^"]*"', m).group(0), flush=True)
    print(tag, [t[0] for t in nodes() if t[0]][:4], state()[:1], flush=True)
for _ in range(8):
    if find('Лента новых песен|Feed of new songs', 1): break
    sh('input swipe 540 1700 540 900 400'); time.sleep(.6)
tap('Лента новых песен|Feed of new songs')
for i in range(6): time.sleep(6); dump(f'wait{i}')
shot('feed')
for i, c in enumerate(['input swipe 540 1700 540 500 250', 'input swipe 540 1950 540 700 120', 'input swipe 300 1900 300 600 600', 'input swipe 540 1500 540 300 200']):
    sh(c); time.sleep(5); dump(f'swipe{i}'); shot(f'swipe{i}')
adb_log = adb('logcat', '-d').decode(errors='replace'); print([l[-200:] for l in adb_log.splitlines() if 'ReactNativeJS' in l][-6:])
