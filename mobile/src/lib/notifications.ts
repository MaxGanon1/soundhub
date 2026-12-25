import * as Notifications from 'expo-notifications'
import { Platform } from 'react-native'
import { useTheme } from '../store/theme'

let configured = false

export async function initNotifications(): Promise<void> {
  if (configured) return
  configured = true
  try {
    Notifications.setNotificationHandler({
      handleNotification: async () => ({
        shouldShowAlert: true,
        shouldPlaySound: true,
        shouldSetBadge: true
      })
    })
    if (Platform.OS === 'android') {
      await Notifications.setNotificationChannelAsync('friends', {
        name: 'Friends & Messages',
        importance: Notifications.AndroidImportance.HIGH,
        vibrationPattern: [0, 180, 120, 180],
        lightColor: '#a855f7'
      })
    }
    const { status: existing } = await Notifications.getPermissionsAsync()
    if (existing !== 'granted') {
      await Notifications.requestPermissionsAsync()
    }
  } catch {
    /* ignore permission errors */
  }
}

export async function notifyFriendMessage(
  senderName: string,
  preview: string,
  peerId: string
): Promise<void> {
  if (!useTheme.getState().friendNotifications) return
  try {
    await Notifications.scheduleNotificationAsync({
      content: {
        title: senderName,
        body: preview,
        data: { kind: 'message', peerId }
      },
      trigger: null
    })
  } catch {
    /* ignore */
  }
}

export async function notifyFriendRequest(displayName: string, username: string): Promise<void> {
  if (!useTheme.getState().friendNotifications) return
  try {
    await Notifications.scheduleNotificationAsync({
      content: {
        title: 'Новая заявка в друзья',
        body: `${displayName} (@${username}) хочет добавить тебя в друзья`,
        data: { kind: 'request' }
      },
      trigger: null
    })
  } catch {
    /* ignore */
  }
}

export async function notifySupportMessage(
  title: string,
  body: string,
  isAdmin: boolean
): Promise<void> {
  if (!useTheme.getState().friendNotifications) return
  try {
    await Notifications.scheduleNotificationAsync({
      content: {
        title,
        body,
        data: { kind: isAdmin ? 'support-admin' : 'support' }
      },
      trigger: null
    })
  } catch {
    /* ignore */
  }
}

export function subscribeNotificationTap(
  cb: (data: { kind?: string; peerId?: string }) => void
): () => void {
  const sub = Notifications.addNotificationResponseReceivedListener((resp) => {
    const data = (resp.notification.request.content.data ?? {}) as {
      kind?: string
      peerId?: string
    }
    cb(data)
  })
  return () => sub.remove()
}
