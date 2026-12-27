import AsyncStorage from '@react-native-async-storage/async-storage'

/**
 * Android cannot read back a stored value over 2 MB, about 3000 tracks. Long values are kept in parts:
 * the key itself then holds "parts:N". Short values are stored as before.
 */
const PART = 500_000 // up to 3 bytes per character
const MARK = /^parts:(\d+)$/

export function split(value: string, size = PART): string[] {
  const out: string[] = []
  for (let from = 0; from < value.length; ) {
    let to = Math.min(from + size, value.length)
    // do not cut an emoji in half: each half alone would be lost
    if (to < value.length && /[\uD800-\uDBFF]/.test(value[to - 1])) to--
    out.push(value.slice(from, to))
    from = to
  }
  return out
}

export const bigStorage = {
  async getItem(key: string): Promise<string | null> {
    const value = await AsyncStorage.getItem(key)
    const count = Number(MARK.exec(value ?? '')?.[1] ?? 0)
    if (!count) return value
    const parts = await Promise.all(Array.from({ length: count }, (_, i) => AsyncStorage.getItem(`${key}:${i}`)))
    if (parts.some((p) => p === null)) throw new Error('stored value is incomplete')
    return parts.join('')
  },
  async setItem(key: string, value: string): Promise<void> {
    if (value.length <= PART) return AsyncStorage.setItem(key, value)
    const parts = split(value)
    // multiSet is one transaction: either everything is saved or nothing
    await AsyncStorage.multiSet([[key, `parts:${parts.length}`], ...parts.map((p, i): [string, string] => [`${key}:${i}`, p])])
  },
  removeItem: (key: string): Promise<void> => AsyncStorage.removeItem(key)
}
