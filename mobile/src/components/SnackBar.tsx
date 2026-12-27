import React from 'react'
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native'
import { hideSnack, useSnack } from '../store/snack'
import { useColors } from '../store/theme'

export function SnackBar({ bottom = 8 }: { bottom?: number }): JSX.Element | null {
  const c = useColors()
  const snack = useSnack((s) => s.snack)
  if (!snack) return null
  return (
    <View pointerEvents="box-none" style={[styles.wrap, { bottom }]}>
      <View accessibilityLiveRegion="polite" style={[styles.bar, { backgroundColor: c.fg }]}>
        <Text numberOfLines={2} style={{ color: c.bg, fontSize: 14, fontWeight: '600', flexShrink: 1 }}>{snack.text}</Text>
        {snack.action && (
          <TouchableOpacity
            accessibilityRole="button"
            hitSlop={{ top: 14, bottom: 14, left: 14, right: 14 }}
            onPress={() => {
              snack.action?.run()
              hideSnack()
            }}
          >
            <Text style={{ color: c.bg, fontSize: 14, fontWeight: '900', textDecorationLine: 'underline' }}>{snack.action.label}</Text>
          </TouchableOpacity>
        )}
      </View>
    </View>
  )
}

const styles = StyleSheet.create({
  wrap: { position: 'absolute', left: 12, right: 12, zIndex: 30, alignItems: 'center' },
  bar: { minHeight: 46, maxWidth: 480, borderRadius: 12, paddingHorizontal: 16, paddingVertical: 12, flexDirection: 'row', alignItems: 'center', gap: 18, elevation: 6, shadowColor: '#000', shadowOpacity: 0.3, shadowRadius: 10, shadowOffset: { width: 0, height: 4 } }
})
