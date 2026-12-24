import * as Haptics from 'expo-haptics'
import { useTheme } from '../store/theme'

export function hapticLight(): void {
  if (!useTheme.getState().hapticsEnabled) return
  void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => undefined)
}

export function hapticMedium(): void {
  if (!useTheme.getState().hapticsEnabled) return
  void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => undefined)
}

export function hapticSuccess(): void {
  if (!useTheme.getState().hapticsEnabled) return
  void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => undefined)
}
