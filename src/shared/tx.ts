// Shared code cannot import the window's language store, so the window plugs its translator in here.
export type Tx = (ruText: string, enText: string, ...args: unknown[]) => string

let impl: Tx = (_ru, en, ...args) => en.replace(/\{(\d+)\}/g, (_: string, i: string) => String(args[Number(i)] ?? ''))
let tag = (): string => 'en-US'

export function setTx(f: Tx, localeTag: () => string): void {
  impl = f
  tag = localeTag
}
export const tx: Tx = (ruText, enText, ...args) => impl(ruText, enText, ...args)
/** For dates and numbers: ru-RU, uk-UA... */
export const localeTag = (): string => tag()
