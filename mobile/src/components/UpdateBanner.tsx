import { Download, Sparkles, X } from 'lucide-react-native'
import React from 'react'
import { Platform, StyleSheet, Text, TouchableOpacity, View } from 'react-native'
import { useColors, useTheme } from '../store/theme'
import { useUpdater } from '../store/updater'

export function UpdateBanner(): JSX.Element | null {
  const c = useColors()
  const ru = useTheme((s) => s.lang) === 'ru'
  const status = useUpdater((s) => s.status)
  const latestVersion = useUpdater((s) => s.latestVersion)
  const progress = useUpdater((s) => s.progress)
  const dismissed = useUpdater((s) => s.dismissed)

  if (dismissed || !latestVersion) return null
  if (status !== 'available' && status !== 'downloading' && status !== 'ready') return null

  const isAndroid = Platform.OS === 'android'
  const bg = c.isLight ? '#ffffff' : c.surface2

  const title =
    status === 'downloading'
      ? ru
        ? `Загрузка v${latestVersion}… ${progress}%`
        : `Downloading v${latestVersion}… ${progress}%`
      : status === 'ready'
        ? ru
          ? `Обновление v${latestVersion} готово`
          : `Update v${latestVersion} ready`
        : ru
          ? `Доступна v${latestVersion}`
          : `Update v${latestVersion} available`

  const btnLabel =
    status === 'ready'
      ? ru
        ? 'Установить'
        : 'Install'
      : isAndroid
        ? ru
          ? 'Скачать'
          : 'Download'
        : ru
          ? 'Обновить'
          : 'Update'

  const onAction = (): void => {
    if (status === 'ready' || !isAndroid) {
      void useUpdater.getState().installUpdate()
    } else {
      void useUpdater.getState().downloadUpdate()
    }
  }

  return (
    <View style={[styles.wrap, { backgroundColor: bg, borderColor: `${c.accent}55` }]}>
      <View style={styles.row}>
        <View style={[styles.iconBox, { backgroundColor: `${c.accent}22` }]}>
          {status === 'ready' ? (
            <Sparkles size={15} color={c.accent} />
          ) : (
            <Download size={15} color={c.accent} />
          )}
        </View>
        <Text numberOfLines={1} style={[styles.title, { color: c.fg }]}>
          {title}
        </Text>
        {status !== 'downloading' && (
          <TouchableOpacity
            onPress={onAction}
            style={[styles.btn, { backgroundColor: c.accent }]}
          >
            <Text style={[styles.btnText, { color: c.onAccent }]}>{btnLabel}</Text>
          </TouchableOpacity>
        )}
        <TouchableOpacity
          onPress={() => useUpdater.getState().dismiss()}
          hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
          style={styles.close}
        >
          <X size={15} color={c.muted} />
        </TouchableOpacity>
      </View>

      {status === 'downloading' && (
        <View style={[styles.progBg, { backgroundColor: c.surface2 }]}>
          <View style={[styles.progFill, { width: `${progress}%`, backgroundColor: c.accent }]} />
        </View>
      )}
    </View>
  )
}

const styles = StyleSheet.create({
  wrap: {
    marginHorizontal: 10,
    marginBottom: 6,
    borderRadius: 8,
    borderWidth: 1,
    overflow: 'hidden'
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 10,
    paddingVertical: 8,
    gap: 8
  },
  iconBox: {
    width: 28,
    height: 28,
    borderRadius: 9,
    alignItems: 'center',
    justifyContent: 'center'
  },
  title: {
    flex: 1,
    fontSize: 12.5,
    fontWeight: '700'
  },
  btn: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 99
  },
  btnText: {
    fontSize: 12,
    fontWeight: '800'
  },
  close: {
    padding: 2
  },
  progBg: {
    height: 3,
    width: '100%'
  },
  progFill: {
    height: 3
  }
})
