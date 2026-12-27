import { requireOptionalNativeModule } from 'expo'
import * as FileSystem from 'expo-file-system'
import { Platform } from 'react-native'

const native = requireOptionalNativeModule<{
  hasInstagram: () => Promise<boolean>
  instagram: (uri: string, appId: string) => Promise<void>
}>('StoryShare')

/** Meta wants the number of an app registered with them. It is public and kept on the site, so it can be set without a new build. */
export async function instagramAppId(): Promise<string | null> {
  try {
    if (!native || !(await native.hasInstagram())) return null
    const r = await fetch('https://soundhubapp.com/app-config.json')
    const id = r.ok ? String(((await r.json()) as { instagramAppId?: unknown }).instagramAppId ?? '') : ''
    return /^\d{6,}$/.test(id) ? id : null
  } catch {
    return null
  }
}

export async function openInstagramStory(file: string, appId: string): Promise<void> {
  await native?.instagram(Platform.OS === 'android' ? await FileSystem.getContentUriAsync(file) : file, appId)
}
