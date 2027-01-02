const fs = require('fs')
const path = require('path')

const target = path.join(
  __dirname,
  '..',
  'node_modules',
  'react-native-track-player',
  'android',
  'src',
  'main',
  'java',
  'com',
  'doublesymmetry',
  'trackplayer',
  'module',
  'MusicModule.kt'
)

if (!fs.existsSync(target)) {
  console.log('[patch-rntp] MusicModule.kt not found, skipping')
  process.exit(0)
}

let src = fs.readFileSync(target, 'utf8')
const orig = src

if (!src.includes('import android.os.Bundle')) {
  src = src.replace('import android.os.Build', 'import android.os.Build\nimport android.os.Bundle')
}

// Kotlin 2.0 null-safety: Arguments.fromBundle expects non-null Bundle
src = src.replace(
  /Arguments\.fromBundle\(\s*([\s\S]*?\.originalItem)\s*\)/g,
  (match, expr) => {
    if (expr.includes('?:')) return match
    return `Arguments.fromBundle(${expr.trim()} ?: Bundle())`
  }
)

if (src !== orig) {
  fs.writeFileSync(target, src, 'utf8')
  console.log('[patch-rntp] patched MusicModule.kt for Kotlin 2.0 null-safety')
} else {
  console.log('[patch-rntp] already patched')
}

// --- Sound modes on Android: the player has to give its audio session id (for the system equalizer)
// and to change pitch together with speed (slowed / sped up). The library has neither.
const servicePath = path.join(path.dirname(target), '..', 'service', 'MusicService.kt')
if (fs.existsSync(servicePath)) {
  let svc = fs.readFileSync(servicePath, 'utf8')
  const anchor = '    fun getDurationInSeconds(): Double = player.duration.toSeconds()'
  if (!svc.includes('soundhubExo') && svc.includes(anchor)) {
    svc = svc.replace(
      anchor,
      `${anchor}

    // soundhub: the ExoPlayer inside the library (a protected field there)
    private fun soundhubExo(): com.google.android.exoplayer2.ExoPlayer? {
        var c: Class<*>? = player.javaClass
        while (c != null) {
            try {
                val f = c.getDeclaredField("exoPlayer")
                f.isAccessible = true
                return f.get(player) as? com.google.android.exoplayer2.ExoPlayer
            } catch (e: NoSuchFieldException) {
                c = c.superclass
            }
        }
        return null
    }

    @MainThread
    fun getAudioSessionId(): Int = soundhubExo()?.audioSessionId ?: 0

    @MainThread
    fun setSpeedAndPitch(speed: Float, pitch: Float) {
        soundhubExo()?.playbackParameters = com.google.android.exoplayer2.PlaybackParameters(speed, pitch)
    }`
    )
    fs.writeFileSync(servicePath, svc, 'utf8')
    console.log('[patch-rntp] MusicService.kt: audio session id and pitch')
  }
  let mod = fs.readFileSync(target, 'utf8')
  const modAnchor = '    @ReactMethod\n    fun getDuration(callback: Promise)'
  const modAnchorCrlf = modAnchor.replace('\n', '\r\n')
  const found = mod.includes(modAnchor) ? modAnchor : mod.includes(modAnchorCrlf) ? modAnchorCrlf : null
  if (!mod.includes('fun getAudioSessionId') && found) {
    mod = mod.replace(
      found,
      `    @ReactMethod
    fun getAudioSessionId(callback: Promise) = scope.launch {
        if (verifyServiceBoundOrReject(callback)) return@launch
        try { callback.resolve(musicService.getAudioSessionId()) } catch (e: Exception) { callback.resolve(0) }
    }

    @ReactMethod
    fun setSpeedAndPitch(speed: Float, pitch: Float, callback: Promise) = scope.launch {
        if (verifyServiceBoundOrReject(callback)) return@launch
        try {
            musicService.setSpeedAndPitch(speed, pitch)
            callback.resolve(true)
        } catch (e: Exception) {
            callback.resolve(false)
        }
    }

${found}`
    )
    fs.writeFileSync(target, mod, 'utf8')
    console.log('[patch-rntp] MusicModule.kt: getAudioSessionId, setSpeedAndPitch')
  }
}

// --- Android 12+: crash while the app is off the screen. After Android closes the app it brings the
// music service back by itself (START_STICKY), the library then asks for the "playing now" status at
// once, Android refuses it to an app in the background and nobody caught that refusal.
// Nothing can be played after such a restart anyway (the queue lives in JS), so: no restart, and no crash
// if the status is refused for any other reason.
if (fs.existsSync(servicePath)) {
  let svc = fs.readFileSync(servicePath, 'utf8')
  if (!svc.includes('soundhub: refused in the background')) {
    const start = /^( *)startForeground\(EMPTY_NOTIFICATION_ID, notification\)(\r?)$/m
    const sticky = /startAndStopEmptyNotificationToAvoidANR\(\)(\r?\n\s*)return START_STICKY/
    // fail the install rather than ship a build that still crashes
    if (!start.test(svc) || !sticky.test(svc)) throw new Error('[patch-rntp] MusicService.kt: background start lines not found')
    svc = svc
      .replace(start, '$1try { startForeground(EMPTY_NOTIFICATION_ID, notification) } catch (e: Exception) { return } // soundhub: refused in the background$2')
      .replace(sticky, 'startAndStopEmptyNotificationToAvoidANR()$1return START_NOT_STICKY')
    fs.writeFileSync(servicePath, svc, 'utf8')
    console.log('[patch-rntp] MusicService.kt: no crash on a background start')
  }
}

// --- The "playing now" status was dropped in the middle of a song change. The library drops it N seconds
// after every pause or song end without looking at what happened since: a timer from an old pause fired
// while the next song was loading, and Android does not give the status back to an app off the screen.
// Now only the latest timer counts, and any song that starts playing cancels the ones before it:
// the status goes only after N seconds with nothing playing.
if (fs.existsSync(servicePath)) {
  let svc = fs.readFileSync(servicePath, 'utf8')
  if (!svc.includes('soundhubStopToken')) {
    const decl = /^( *)var stopForegroundWhenNotOngoing = false(\r?)$/m
    const flags = /^( *)removeNotificationWhenNotOngoing = stopForegroundWhenNotOngoing && it in REMOVABLE_STATES(\r?)$/m
    const timer = /scope\.launch \{(\r?\n\s*delay\(stopForegroundGracePeriod\.toLong\(\) \* 1000\)\r?\n\s*)if \(shouldStopForeground\(\)\) \{/
    if (!decl.test(svc) || !flags.test(svc) || !timer.test(svc)) throw new Error('[patch-rntp] MusicService.kt: foreground timer lines not found')
    svc = svc
      .replace(decl, '$1var stopForegroundWhenNotOngoing = false$2\n$1var soundhubStopToken = 0$2')
      .replace(flags, '$1removeNotificationWhenNotOngoing = stopForegroundWhenNotOngoing && it in REMOVABLE_STATES$2\n$1if (!stopForegroundWhenNotOngoing) soundhubStopToken++$2')
      .replace(timer, 'val soundhubToken = ++soundhubStopToken; scope.launch {$1if (soundhubToken == soundhubStopToken && shouldStopForeground()) {')
    fs.writeFileSync(servicePath, svc, 'utf8')
    console.log('[patch-rntp] MusicService.kt: foreground status is kept through a song change')
  }
}
