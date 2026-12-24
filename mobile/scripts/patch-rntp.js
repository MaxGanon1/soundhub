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
