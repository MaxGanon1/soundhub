import React from 'react'
import { StyleSheet, Text, TextInput } from 'react-native'

export const FONTS = {
  Onest_400: require('@expo-google-fonts/onest/400Regular/Onest_400Regular.ttf'),
  Onest_500: require('@expo-google-fonts/onest/500Medium/Onest_500Medium.ttf'),
  Onest_600: require('@expo-google-fonts/onest/600SemiBold/Onest_600SemiBold.ttf'),
  Onest_700: require('@expo-google-fonts/onest/700Bold/Onest_700Bold.ttf'),
  Unbounded_800: require('@expo-google-fonts/unbounded/800ExtraBold/Unbounded_800ExtraBold.ttf')
}

/** Big display numbers on covers and dates. */
export const DISPLAY = 'Unbounded_800'

const FAMILY: Record<string, string> = {
  '500': 'Onest_500',
  '600': 'Onest_600',
  '700': 'Onest_600',
  '800': 'Onest_600',
  '900': 'Onest_700',
  bold: 'Onest_600'
}

type Rendered = { render: (props: { style?: unknown }, ref: unknown) => React.ReactElement; patched?: boolean }

/** Every Text and TextInput uses Onest; the weight picks the font file. */
export function applyAppFont(): void {
  for (const target of [Text, TextInput] as unknown as Rendered[]) {
    if (target.patched || typeof target.render !== 'function') continue
    const original = target.render
    target.patched = true
    target.render = (props, ref) => {
      const flat = (StyleSheet.flatten(props.style as never) ?? {}) as { fontFamily?: string; fontWeight?: string }
      if (flat.fontFamily) return original(props, ref)
      const fontFamily = FAMILY[String(flat.fontWeight ?? '400')] ?? 'Onest_400'
      return original({ ...props, style: [props.style, { fontFamily, fontWeight: 'normal' }] }, ref)
    }
  }
}
