import type { ReactNode } from 'react'
import { create } from 'zustand'

export interface DialogButton {
  text: string
  onPress?: () => void
  style?: 'default' | 'cancel' | 'destructive'
}

interface Dialog {
  title: string
  text?: string
  buttons: DialogButton[]
  /** Shown big above the title */
  picture?: ReactNode
}

export const useDialog = create<{ dialog: Dialog | null }>()(() => ({ dialog: null }))

/** Message or question in the app's own look. Same arguments as Alert.alert, plus a picture. */
export function appAlert(title: string, text?: string, buttons?: DialogButton[], picture?: ReactNode): void {
  useDialog.setState({ dialog: { title, text, buttons: buttons?.length ? buttons : [{ text: 'OK' }], picture } })
}

/** Closes first, so that a button may open the next one. */
export function answerDialog(b?: DialogButton): void {
  useDialog.setState({ dialog: null })
  b?.onPress?.()
}
