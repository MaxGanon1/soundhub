import { safeStorage } from 'electron'
import fs from 'fs'
import { dataPath } from './store'

export interface SocialVaultData {
  accessToken: string
  refreshToken: string
  expiresAt?: number
  userId: string
  email?: string
  privateKeyJwk?: JsonWebKey
  publicKeyJwk?: JsonWebKey
}

const VAULT_FILE = (): string => dataPath('social-vault.bin')
let memoryFallback: SocialVaultData | null = null

export function loadVault(): SocialVaultData | null {
  if (memoryFallback) return memoryFallback
  const file = VAULT_FILE()
  if (!fs.existsSync(file)) return null
  if (!safeStorage.isEncryptionAvailable()) return null
  try {
    const encrypted = fs.readFileSync(file)
    const json = safeStorage.decryptString(encrypted)
    const data = JSON.parse(json) as SocialVaultData
    if (!data?.accessToken || !data.refreshToken || !data.userId) return null
    return data
  } catch {
    return null
  }
}

export function saveVault(data: SocialVaultData): void {
  if (!safeStorage.isEncryptionAvailable()) {
    // Never write plaintext tokens or private keys to disk
    memoryFallback = data
    return
  }
  memoryFallback = null
  const encrypted = safeStorage.encryptString(JSON.stringify(data))
  fs.writeFileSync(VAULT_FILE(), encrypted)
}

export function clearVault(): void {
  memoryFallback = null
  try {
    fs.rmSync(VAULT_FILE(), { force: true })
  } catch {
    /* ignore */
  }
}
