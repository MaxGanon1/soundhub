import { Music2 } from 'lucide-react-native'
import React, { useState } from 'react'
import { Image, type ImageStyle, type StyleProp, View, type ViewStyle } from 'react-native'
import { useColors } from '../store/theme'

/** Artwork with a quiet placeholder when there is no picture or it fails to load. */
export function Cover({ uri, size, radius = 6, style }: { uri?: string; size?: number; radius?: number; style?: StyleProp<ViewStyle> }): JSX.Element {
  const c = useColors()
  const [failed, setFailed] = useState<string | null>(null)
  const box = [{ width: size, height: size, borderRadius: radius, backgroundColor: c.surface2 }, style]
  if (uri && failed !== uri) {
    return <Image source={{ uri }} onError={() => setFailed(uri)} style={box as StyleProp<ImageStyle>} resizeMode="cover" />
  }
  return (
    <View style={[box, { alignItems: 'center', justifyContent: 'center' }]}>
      <Music2 size={Math.min(40, Math.round((size ?? 60) * 0.36))} color={c.muted} />
    </View>
  )
}
