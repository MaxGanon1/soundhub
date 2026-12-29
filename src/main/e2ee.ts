import { randomBytes, webcrypto } from 'crypto'
import type { SharedTrackPayload } from '../shared/types'

const subtle = webcrypto.subtle
const encoder = new TextEncoder()
const decoder = new TextDecoder()

export interface IdentityKeyPair {
  publicKeyJwk: JsonWebKey
  privateKeyJwk: JsonWebKey
}

export interface DirectPayload {
  text?: string
  track?: SharedTrackPayload
  /** Id of the message this one answers. Older app versions drop the field and show a plain message. */
  replyTo?: string
}

export interface EncryptedDirectPayload {
  ciphertext: string
  iv: string
}

export interface EncryptedKeyBackup {
  encryptedJwk: string
  iv: string
  salt: string
  iterations: number
}

const CROCKFORD = '0123456789ABCDEFGHJKMNPQRSTVWXYZ'
const DEFAULT_PBKDF2_ITERATIONS = 310000

function toBase64(bytes: Uint8Array | ArrayBuffer): string {
  const buf = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes)
  return Buffer.from(buf).toString('base64')
}

function fromBase64(b64: string): Uint8Array {
  return new Uint8Array(Buffer.from(b64, 'base64'))
}

function stripPublicJwk(jwk: JsonWebKey): JsonWebKey {
  return {
    kty: jwk.kty,
    crv: jwk.crv,
    x: jwk.x,
    y: jwk.y
  }
}

export function normalizeRecoveryCode(raw: string): string {
  return raw.toUpperCase().replace(/[^0-9A-Z]/g, '')
}

export function generateRecoveryCode(): string {
  const bytes = randomBytes(24)
  let out = ''
  for (let i = 0; i < 24; i++) {
    out += CROCKFORD[bytes[i] % CROCKFORD.length]
  }
  return out.match(/.{1,4}/g)?.join('-') ?? out
}

export async function generateIdentityKeyPair(): Promise<IdentityKeyPair> {
  const pair = await subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits'])
  const [publicKeyJwk, privateKeyJwk] = await Promise.all([
    subtle.exportKey('jwk', pair.publicKey),
    subtle.exportKey('jwk', pair.privateKey)
  ])
  return {
    publicKeyJwk: stripPublicJwk(publicKeyJwk),
    privateKeyJwk
  }
}

async function deriveSharedKey(myPrivateJwk: JsonWebKey, peerPublicJwk: JsonWebKey): Promise<CryptoKey> {
  const [privKey, pubKey] = await Promise.all([
    subtle.importKey('jwk', myPrivateJwk, { name: 'ECDH', namedCurve: 'P-256' }, false, ['deriveBits']),
    subtle.importKey('jwk', stripPublicJwk(peerPublicJwk), { name: 'ECDH', namedCurve: 'P-256' }, false, [])
  ])
  const sharedBits = await subtle.deriveBits({ name: 'ECDH', public: pubKey }, privKey, 256)
  const myX = myPrivateJwk.x ?? ''
  const peerX = peerPublicJwk.x ?? ''
  const sortedX = [myX, peerX].sort().join(':')
  const saltBytes = new Uint8Array(await subtle.digest('SHA-256', encoder.encode(`soundhub-salt:${sortedX}`)))

  const hkdfKey = await subtle.importKey('raw', sharedBits, { name: 'HKDF' }, false, ['deriveKey'])
  return subtle.deriveKey(
    {
      name: 'HKDF',
      hash: 'SHA-256',
      salt: saltBytes,
      info: encoder.encode('soundhub-e2ee-v1')
    },
    hkdfKey,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt']
  )
}

function sanitizeDirectPayload(raw: unknown): DirectPayload | null {
  if (!raw || typeof raw !== 'object') return null
  const obj = raw as Record<string, unknown>
  const out: DirectPayload = {}

  if (typeof obj.text === 'string') {
    const trimmed = obj.text.trim()
    if (trimmed.length > 0 && trimmed.length <= 2000) out.text = trimmed
  }

  if (obj.track && typeof obj.track === 'object') {
    const tr = obj.track as Record<string, unknown>
    const src = tr.source
    if (
      typeof tr.id === 'string' &&
      tr.id.length > 0 &&
      tr.id.length <= 120 &&
      (src === 'youtube' || src === 'soundcloud' || src === 'spotify') &&
      typeof tr.title === 'string' &&
      tr.title.trim().length > 0 &&
      typeof tr.artist === 'string'
    ) {
      const cover =
        typeof tr.cover === 'string' && /^https:\/\//i.test(tr.cover) && tr.cover.length <= 500
          ? tr.cover
          : undefined
      const sourceUrl =
        typeof tr.sourceUrl === 'string' && /^https:\/\//i.test(tr.sourceUrl) && tr.sourceUrl.length <= 500
          ? tr.sourceUrl
          : undefined
      out.track = {
        id: tr.id,
        source: src,
        title: tr.title.slice(0, 160),
        artist: tr.artist.slice(0, 160),
        cover,
        sourceUrl,
        duration: typeof tr.duration === 'number' && Number.isFinite(tr.duration) ? Math.max(0, Math.round(tr.duration)) : 0
      }
    }
  }

  if (!out.text && !out.track) return null
  if (typeof obj.replyTo === 'string' && /^[0-9a-f-]{36}$/i.test(obj.replyTo)) out.replyTo = obj.replyTo
  return out
}

export async function encryptDirectPayload(
  myPrivateJwk: JsonWebKey,
  peerPublicJwk: JsonWebKey,
  payload: DirectPayload
): Promise<EncryptedDirectPayload> {
  const clean = sanitizeDirectPayload(payload)
  if (!clean) throw new Error('Message payload is empty or invalid')
  const key = await deriveSharedKey(myPrivateJwk, peerPublicJwk)
  const iv = randomBytes(12)
  const plaintext = encoder.encode(JSON.stringify(clean))
  const cipher = await subtle.encrypt({ name: 'AES-GCM', iv }, key, plaintext)
  return {
    ciphertext: toBase64(cipher),
    iv: toBase64(iv)
  }
}

export async function decryptDirectPayload(
  myPrivateJwk: JsonWebKey,
  peerPublicJwk: JsonWebKey,
  ciphertextB64: string,
  ivB64: string
): Promise<DirectPayload | null> {
  try {
    const key = await deriveSharedKey(myPrivateJwk, peerPublicJwk)
    const iv = fromBase64(ivB64)
    const cipher = fromBase64(ciphertextB64)
    if (iv.byteLength < 12 || cipher.byteLength < 16) return null
    const plain = await subtle.decrypt({ name: 'AES-GCM', iv }, key, cipher)
    return sanitizeDirectPayload(JSON.parse(decoder.decode(plain)))
  } catch {
    return null
  }
}

async function deriveBackupKey(secret: string, salt: Uint8Array, iterations: number): Promise<CryptoKey> {
  const baseKey = await subtle.importKey('raw', encoder.encode(secret), { name: 'PBKDF2' }, false, ['deriveKey'])
  return subtle.deriveKey(
    { name: 'PBKDF2', salt, iterations, hash: 'SHA-256' },
    baseKey,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt']
  )
}

export async function encryptPrivateKeyBackup(
  privateKeyJwk: JsonWebKey,
  secret: string,
  iterations = DEFAULT_PBKDF2_ITERATIONS
): Promise<EncryptedKeyBackup> {
  const salt = randomBytes(16)
  const iv = randomBytes(12)
  const key = await deriveBackupKey(secret, salt, iterations)
  const cipher = await subtle.encrypt({ name: 'AES-GCM', iv }, key, encoder.encode(JSON.stringify(privateKeyJwk)))
  return {
    encryptedJwk: toBase64(cipher),
    iv: toBase64(iv),
    salt: toBase64(salt),
    iterations
  }
}

export async function decryptPrivateKeyBackup(
  backup: EncryptedKeyBackup,
  secret: string
): Promise<JsonWebKey | null> {
  try {
    const salt = fromBase64(backup.salt)
    const iv = fromBase64(backup.iv)
    const cipher = fromBase64(backup.encryptedJwk)
    const key = await deriveBackupKey(secret, salt, backup.iterations || DEFAULT_PBKDF2_ITERATIONS)
    const plain = await subtle.decrypt({ name: 'AES-GCM', iv }, key, cipher)
    const parsed = JSON.parse(decoder.decode(plain)) as JsonWebKey
    if (parsed?.kty !== 'EC' || parsed.crv !== 'P-256' || !parsed.d) return null
    return parsed
  } catch {
    return null
  }
}

export async function runE2eeSelfTest(): Promise<{ ok: boolean; error?: string }> {
  try {
    const [alice, bob, eve] = await Promise.all([
      generateIdentityKeyPair(),
      generateIdentityKeyPair(),
      generateIdentityKeyPair()
    ])
    const sample: DirectPayload = {
      text: 'Привет! Послушай этот трек',
      track: {
        id: 'yt:fruhS6d9xpU',
        source: 'youtube',
        title: '9 2 4 5',
        artist: 'CMH',
        cover: 'https://i.ytimg.com/vi/fruhS6d9xpU/hqdefault.jpg',
        sourceUrl: 'https://www.youtube.com/watch?v=fruhS6d9xpU',
        duration: 102
      }
    }

    const enc = await encryptDirectPayload(alice.privateKeyJwk, bob.publicKeyJwk, sample)
    if (enc.ciphertext.includes('Привет') || enc.ciphertext.includes('CMH') || enc.ciphertext.includes('9 2 4 5')) {
      return { ok: false, error: 'ciphertext leaked plaintext' }
    }

    const decBob = await decryptDirectPayload(bob.privateKeyJwk, alice.publicKeyJwk, enc.ciphertext, enc.iv)
    if (!decBob || decBob.text !== sample.text || decBob.track?.id !== sample.track?.id) {
      return { ok: false, error: 'Bob failed to decrypt Alice message' }
    }

    const decAlice = await decryptDirectPayload(alice.privateKeyJwk, bob.publicKeyJwk, enc.ciphertext, enc.iv)
    if (!decAlice || decAlice.text !== sample.text) {
      return { ok: false, error: 'Alice failed to decrypt own sent message' }
    }

    const decEve = await decryptDirectPayload(eve.privateKeyJwk, alice.publicKeyJwk, enc.ciphertext, enc.iv)
    if (decEve !== null) {
      return { ok: false, error: 'Eve unexpectedly decrypted message!' }
    }

    // Backup & recovery test (use lower iterations only in self-test? No, test real 310000!)
    const recovery = generateRecoveryCode()
    const pwBackup = await encryptPrivateKeyBackup(alice.privateKeyJwk, 'StrongPass123!')
    const recBackup = await encryptPrivateKeyBackup(alice.privateKeyJwk, normalizeRecoveryCode(recovery))

    const restoredPw = await decryptPrivateKeyBackup(pwBackup, 'StrongPass123!')
    const restoredRec = await decryptPrivateKeyBackup(recBackup, normalizeRecoveryCode(recovery))
    const wrongPw = await decryptPrivateKeyBackup(pwBackup, 'WrongPass999!')

    if (!restoredPw || restoredPw.d !== alice.privateKeyJwk.d) {
      return { ok: false, error: 'password backup restore failed' }
    }
    if (!restoredRec || restoredRec.d !== alice.privateKeyJwk.d) {
      return { ok: false, error: 'recovery code backup restore failed' }
    }
    if (wrongPw !== null) {
      return { ok: false, error: 'wrong password unexpectedly decrypted key backup!' }
    }

    return { ok: true }
  } catch (e) {
    return { ok: false, error: (e as Error).message }
  }
}
