import { gcm } from '@noble/ciphers/aes'
import { p256 } from '@noble/curves/p256'
import { hkdf } from '@noble/hashes/hkdf'
import { pbkdf2Async } from '@noble/hashes/pbkdf2'
import { sha256 } from '@noble/hashes/sha256'
import type { SharedTrackPayload } from '../types'

export interface JwkKey {
  kty: string
  crv: string
  x: string
  y: string
  d?: string
}

export interface IdentityKeyPair {
  publicKeyJwk: JwkKey
  privateKeyJwk: JwkKey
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

const B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/'
const CROCKFORD = '0123456789ABCDEFGHJKMNPQRSTVWXYZ'
export const MOBILE_PBKDF2_ITERATIONS = 100000

const textEncoder = new TextEncoder()
const textDecoder = new TextDecoder()

function bytesToBase64(bytes: Uint8Array): string {
  let out = ''
  for (let i = 0; i < bytes.length; i += 3) {
    const b0 = bytes[i]
    const b1 = i + 1 < bytes.length ? bytes[i + 1] : 0
    const b2 = i + 2 < bytes.length ? bytes[i + 2] : 0
    const triple = (b0 << 16) | (b1 << 8) | b2
    out += B64[(triple >> 18) & 63]
    out += B64[(triple >> 12) & 63]
    out += i + 1 < bytes.length ? B64[(triple >> 6) & 63] : '='
    out += i + 2 < bytes.length ? B64[triple & 63] : '='
  }
  return out
}

function base64ToBytes(b64: string): Uint8Array {
  const clean = b64.replace(/[\r\n\s]/g, '').replace(/-/g, '+').replace(/_/g, '/')
  const padded = clean.padEnd(clean.length + ((4 - (clean.length % 4)) % 4), '=')
  const len = (padded.length / 4) * 3 - (padded.endsWith('==') ? 2 : padded.endsWith('=') ? 1 : 0)
  const out = new Uint8Array(len)
  let o = 0
  for (let i = 0; i < padded.length; i += 4) {
    const c0 = B64.indexOf(padded[i])
    const c1 = B64.indexOf(padded[i + 1])
    const c2 = padded[i + 2] === '=' ? 0 : B64.indexOf(padded[i + 2])
    const c3 = padded[i + 3] === '=' ? 0 : B64.indexOf(padded[i + 3])
    const triple = (c0 << 18) | (c1 << 12) | (c2 << 6) | c3
    if (o < len) out[o++] = (triple >> 16) & 255
    if (o < len) out[o++] = (triple >> 8) & 255
    if (o < len) out[o++] = triple & 255
  }
  return out
}

function bytesToBase64Url(bytes: Uint8Array): string {
  return bytesToBase64(bytes).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '')
}

function randomBytes(length: number): Uint8Array {
  const g = globalThis as unknown as {
    crypto?: { getRandomValues?: (arr: Uint8Array) => Uint8Array }
  }
  if (g.crypto?.getRandomValues) {
    return g.crypto.getRandomValues(new Uint8Array(length))
  }
  try {
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const ExpoCrypto = require('expo-crypto') as { getRandomBytes: (n: number) => Uint8Array }
    return ExpoCrypto.getRandomBytes(length)
  } catch {
    throw new Error('No secure random byte generator available')
  }
}

function stripPublicJwk(jwk: JwkKey): JwkKey {
  return { kty: 'EC', crv: 'P-256', x: jwk.x, y: jwk.y }
}

function jwkPubToUncompressed(jwk: JwkKey): Uint8Array {
  const x = base64ToBytes(jwk.x)
  const y = base64ToBytes(jwk.y)
  if (x.length !== 32 || y.length !== 32) throw new Error('Invalid P-256 public JWK coordinates')
  const out = new Uint8Array(65)
  out[0] = 0x04
  out.set(x, 1)
  out.set(y, 33)
  return out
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
  let priv = randomBytes(32)
  for (let i = 0; i < 16 && !p256.utils.isValidPrivateKey(priv); i++) {
    priv = randomBytes(32)
  }
  if (!p256.utils.isValidPrivateKey(priv)) {
    throw new Error('Could not generate valid P-256 private key')
  }
  const pub = p256.getPublicKey(priv, false) // 0x04 || x(32) || y(32)
  const x = bytesToBase64Url(pub.slice(1, 33))
  const y = bytesToBase64Url(pub.slice(33, 65))
  const d = bytesToBase64Url(priv)
  return {
    publicKeyJwk: { kty: 'EC', crv: 'P-256', x, y },
    privateKeyJwk: { kty: 'EC', crv: 'P-256', x, y, d }
  }
}

/**
 * Matches Desktop src/main/e2ee.ts byte-for-byte:
 * - ECDH P-256 raw X-coordinate shared secret (32 bytes)
 * - HKDF-SHA256 with salt = SHA-256("soundhub-salt:" + [myX, peerX].sort().join(':'))
 * - info = "soundhub-e2ee-v1"
 * - AES-256-GCM (32-byte key, 12-byte IV, 16-byte tag appended)
 */
function deriveSharedAesKey(myPrivateJwk: JwkKey, peerPublicJwk: JwkKey): Uint8Array {
  if (!myPrivateJwk.d) throw new Error('Private key JWK is missing "d"')
  const privBytes = base64ToBytes(myPrivateJwk.d)
  const peerUncompressed = jwkPubToUncompressed(peerPublicJwk)
  const sharedPoint = p256.getSharedSecret(privBytes, peerUncompressed, false)
  const sharedBits = sharedPoint.slice(1, 33) // identical to WebCrypto deriveBits(256)

  const sortedX = [myPrivateJwk.x, peerPublicJwk.x].sort().join(':')
  const saltBytes = sha256(textEncoder.encode(`soundhub-salt:${sortedX}`))
  const infoBytes = textEncoder.encode('soundhub-e2ee-v1')
  return hkdf(sha256, sharedBits, saltBytes, infoBytes, 32)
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
        duration:
          typeof tr.duration === 'number' && Number.isFinite(tr.duration)
            ? Math.max(0, Math.round(tr.duration))
            : 0
      }
    }
  }

  if (!out.text && !out.track) return null
  if (typeof obj.replyTo === 'string' && /^[0-9a-f-]{36}$/i.test(obj.replyTo)) out.replyTo = obj.replyTo
  return out
}

export async function encryptDirectPayload(
  myPrivateJwk: JwkKey,
  peerPublicJwk: JwkKey,
  payload: DirectPayload
): Promise<EncryptedDirectPayload> {
  const clean = sanitizeDirectPayload(payload)
  if (!clean) throw new Error('Message payload is empty or invalid')
  const key = deriveSharedAesKey(myPrivateJwk, stripPublicJwk(peerPublicJwk))
  const iv = randomBytes(12)
  const cipher = gcm(key, iv).encrypt(textEncoder.encode(JSON.stringify(clean)))
  return {
    ciphertext: bytesToBase64(cipher),
    iv: bytesToBase64(iv)
  }
}

export async function decryptDirectPayload(
  myPrivateJwk: JwkKey,
  peerPublicJwk: JwkKey,
  ciphertextB64: string,
  ivB64: string
): Promise<DirectPayload | null> {
  try {
    const key = deriveSharedAesKey(myPrivateJwk, stripPublicJwk(peerPublicJwk))
    const iv = base64ToBytes(ivB64)
    const cipher = base64ToBytes(ciphertextB64)
    if (iv.byteLength < 12 || cipher.byteLength < 16) return null
    const plain = gcm(key, iv).decrypt(cipher)
    return sanitizeDirectPayload(JSON.parse(textDecoder.decode(plain)))
  } catch {
    return null
  }
}

export async function encryptPrivateKeyBackup(
  privateKeyJwk: JwkKey,
  secret: string,
  iterations = MOBILE_PBKDF2_ITERATIONS
): Promise<EncryptedKeyBackup> {
  const salt = randomBytes(16)
  const iv = randomBytes(12)
  const key = await pbkdf2Async(sha256, textEncoder.encode(secret), salt, {
    c: iterations,
    dkLen: 32,
    asyncTick: 8
  })
  const cipher = gcm(key, iv).encrypt(textEncoder.encode(JSON.stringify(privateKeyJwk)))
  return {
    encryptedJwk: bytesToBase64(cipher),
    iv: bytesToBase64(iv),
    salt: bytesToBase64(salt),
    iterations
  }
}

export async function decryptPrivateKeyBackup(
  backup: EncryptedKeyBackup,
  secret: string
): Promise<JwkKey | null> {
  try {
    const salt = base64ToBytes(backup.salt)
    const iv = base64ToBytes(backup.iv)
    const cipher = base64ToBytes(backup.encryptedJwk)
    const key = await pbkdf2Async(sha256, textEncoder.encode(secret), salt, {
      c: backup.iterations || MOBILE_PBKDF2_ITERATIONS,
      dkLen: 32,
      asyncTick: 8
    })
    const plain = gcm(key, iv).decrypt(cipher)
    const parsed = JSON.parse(textDecoder.decode(plain)) as JwkKey
    if (parsed?.kty !== 'EC' || parsed.crv !== 'P-256' || !parsed.d) return null
    return parsed
  } catch {
    return null
  }
}
