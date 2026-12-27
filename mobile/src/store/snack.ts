import { create } from 'zustand'

interface Snack {
  id: number
  text: string
  action?: { label: string; run: () => void }
}

let seq = 0
let timer: ReturnType<typeof setTimeout> | undefined

/** Short message above the mini player, with a button when the action can be undone. */
export const useSnack = create<{ snack: Snack | null }>()(() => ({ snack: null }))

export function hideSnack(): void {
  clearTimeout(timer)
  useSnack.setState({ snack: null })
}

export function showSnack(text: string, action?: Snack['action']): void {
  clearTimeout(timer)
  useSnack.setState({ snack: { id: ++seq, text, action } })
  timer = setTimeout(hideSnack, action ? 6000 : 2200)
}
