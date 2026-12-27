import React, { useEffect, useRef } from 'react'
import { Animated, BackHandler, StyleSheet, Text, TouchableOpacity, View } from 'react-native'
import { answerDialog, useDialog } from '../store/dialog'
import { useColors } from '../store/theme'

/** Shows appAlert(). A system window (Modal) covers the app, so one that asks questions needs its own host inside. */
export function DialogHost(): JSX.Element | null {
  const c = useColors()
  const dialog = useDialog((s) => s.dialog)
  const show = useRef(new Animated.Value(0)).current

  useEffect(() => {
    if (!dialog) return
    show.setValue(0)
    Animated.spring(show, { toValue: 1, damping: 18, stiffness: 260, mass: 0.8, useNativeDriver: true }).start()
    const back = BackHandler.addEventListener('hardwareBackPress', () => {
      answerDialog(dialog.buttons.find((b) => b.style === 'cancel'))
      return true
    })
    return () => back.remove()
  }, [dialog, show])

  if (!dialog) return null
  const { title, text, buttons, picture } = dialog
  const main = buttons.filter((b) => b.style !== 'cancel')
  const cancel = buttons.filter((b) => b.style === 'cancel')
  return (
    <Animated.View accessibilityViewIsModal style={[styles.root, { opacity: show }]}>
      <TouchableOpacity activeOpacity={1} accessible={false} style={StyleSheet.absoluteFill} onPress={() => answerDialog(cancel[0])} />
      <Animated.View
        accessibilityRole="alert"
        style={[styles.card, { backgroundColor: c.surface, borderColor: c.border, transform: [{ scale: show.interpolate({ inputRange: [0, 1], outputRange: [0.92, 1] }) }] }]}
      >
        {picture ? <View style={{ marginBottom: 16 }}>{picture}</View> : null}
        <Text style={{ color: c.fg, fontSize: 20, fontWeight: '800', textAlign: 'center' }}>{title}</Text>
        {text ? <Text style={{ color: c.muted, fontSize: 15, lineHeight: 21, textAlign: 'center', marginTop: 8 }}>{text}</Text> : null}
        <View style={{ alignSelf: 'stretch', gap: 8, marginTop: 22 }}>
          {[...main, ...cancel].map((b) => {
            const quiet = b.style === 'cancel' && main.length > 0
            const danger = b.style === 'destructive'
            return (
              <TouchableOpacity
                key={b.text}
                accessibilityRole="button"
                activeOpacity={0.8}
                onPress={() => answerDialog(b)}
                style={[styles.button, { backgroundColor: danger ? '#dc2626' : quiet ? c.surface2 : c.accent }]}
              >
                <Text style={{ color: danger ? '#fff' : quiet ? c.fg : c.onAccent, fontSize: 16, fontWeight: '700' }}>{b.text}</Text>
              </TouchableOpacity>
            )
          })}
        </View>
      </Animated.View>
    </Animated.View>
  )
}

const styles = StyleSheet.create({
  root: { ...StyleSheet.absoluteFillObject, zIndex: 300, elevation: 90, shadowColor: 'transparent', backgroundColor: 'rgba(0,0,0,0.66)', alignItems: 'center', justifyContent: 'center', padding: 28 },
  card: { width: '100%', maxWidth: 360, borderRadius: 22, borderWidth: 1, paddingHorizontal: 22, paddingTop: 26, paddingBottom: 20, alignItems: 'center' },
  button: { height: 48, borderRadius: 24, alignItems: 'center', justifyContent: 'center' }
})
