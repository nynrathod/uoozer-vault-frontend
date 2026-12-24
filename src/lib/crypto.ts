
/**
 * Zero-Knowledge Cryptography Module (Main Thread Wrapper)
 *
 * All heavy cryptographic operations (Argon2id, XChaCha20, HKDF, key
 * generation, BLAKE hashing) run inside a dedicated Web Worker via Comlink
 * to keep the UI thread responsive. The cryptography itself lives in
 * `lib/cryptoCore.ts`; the worker is a transport shell and this module is
 * the main-thread facade.
 *
 * ## Zero-Knowledge Key Derivation Flow
 *
 * 1. **Argon2id** hashes the user password with a server-provided salt,
 *    producing the master key.
 * 2. **HKDF** (`crypto_kdf_derive_from_key`, context `UoozerAu`) derives a
 *    second independent 32-byte key from that master key:
 *    - **Master Key** — never leaves the device; used to wrap/unwrap the
 *      per-account Data Encryption Key (DEK).
 *    - **Auth Key** — sent to the server (over TLS) to verify identity
 *      without ever revealing the password.
 * 3. The **DEK** is the symmetric key that actually encrypts/decrypts vault
 *    contents. It is wrapped (XChaCha20-Poly1305) with the Master Key
 *    before being stored on the server, ensuring the server never sees
 *    plaintext data.
 * 4. A **Recovery Key** follows the same pattern, producing a separate
 *    recovery DEK wrap, so password reset is possible without the server
 *    learning any secrets.
 *
 * The server stores only wrapped keys and auth-key hashes — it can never
 * read user data.
 */

import * as Comlink from 'comlink'
import type {
  Argon2Params,
  CryptoApi,
  SignupCryptoBundle,
  WrappedKey,
  EncryptedMetadata,
  EncryptedChunkResult,
  EncryptedFileHeader,
} from './crypto-types'
import { decodeJwt, isJwtExpired, getJwtExpiry, type JwtPayload } from './jwt'

export { decodeJwt, isJwtExpired, getJwtExpiry }
export type { JwtPayload }

let _worker: Worker | null = null
let _cryptoApi: Comlink.Remote<CryptoApi> | null = null

/**
 * The worker is created lazily on first use instead of at module import:
 * module-import side effects make the whole import graph untestable in
 * non-browser environments and would construct a worker even when no
 * crypto call is ever made. One worker is created and reused for the
 * lifetime of the module.
 */
function api(): Comlink.Remote<CryptoApi> {
  if (!_cryptoApi) {
    _worker = new Worker(new URL('../workers/crypto.worker.ts', import.meta.url), {
      type: 'module',
    })
    _cryptoApi = Comlink.wrap<CryptoApi>(_worker)
  }
  return _cryptoApi
}

// ── Crypto Re-exports ────────────────────────────────────────

export const initCrypto = () => api().init()
export const bytesToBase64 = (b: Uint8Array) => api().bytesToBase64(b)
export const base64ToBytes = (b: string) => api().base64ToBytes(b)
export const deriveKeysFromPassword = (p: string, s: string, params: Argon2Params) =>
  api().deriveKeysFromPassword(p, s, params)
export const generateDek = () => api().generateDek()
export const wrapDek = (d: Uint8Array, k: Uint8Array) => api().wrapDek(d, k)
export const unwrapDek = (w: WrappedKey, k: Uint8Array) => api().unwrapDek(w, k)
export const generateKeyPair = () => api().generateKeyPair()
export const zeroize = (...arrays: (Uint8Array | null | undefined)[]) => api().zeroize(arrays)
export const generateSignupBundle = (p: string, s: string, params: Argon2Params) =>
  api().generateSignupBundle(p, s, params)
export const bundleForSignupRequest = (bundle: SignupCryptoBundle, deviceName: string) =>
  api().bundleForSignupRequest(bundle, deviceName)
export const deriveRecoveryAuthKey = (recoveryKey: Uint8Array) =>
  api().deriveRecoveryAuthKey(recoveryKey)

// ── BLAKE3 ──────────────────────────────────────────────────

export const blake3Hash = (d: Uint8Array) => api().blake3Hash(d)
export const blake3HashBytes = (d: Uint8Array) => api().blake3HashBytes(d)

// ── Metadata Encryption (XChaCha20-Poly1305) ─────────────────

export const encryptMetadata = (
  plaintext: Uint8Array,
  key: Uint8Array
): Promise<EncryptedMetadata> => api().encryptMetadata(plaintext, key)

export const decryptMetadata = (
  ciphertext: Uint8Array,
  nonce: Uint8Array,
  key: Uint8Array
): Promise<Uint8Array | null> => api().decryptMetadata(ciphertext, nonce, key)

// ── File Streaming Encryption (secretstream) ─────────────────

export const initFileEncryption = (key: Uint8Array): Promise<EncryptedFileHeader> =>
  api().initFileEncryption(key)

export const encryptFileChunk = (
  streamId: string,
  plaintext: Uint8Array,
  isFinal: boolean
): Promise<EncryptedChunkResult> => api().encryptFileChunk(streamId, plaintext, isFinal)

export const initFileDecryption = (header: Uint8Array, key: Uint8Array): Promise<string> =>
  api().initFileDecryption(header, key)

export const decryptFileChunk = (streamId: string, ciphertext: Uint8Array): Promise<Uint8Array> =>
  api().decryptFileChunk(streamId, ciphertext)

/** True when the decryption stream ended with the sender's FINAL tag. */
export const finalizeFileDecryption = (streamId: string): Promise<boolean> =>
  api().finalizeFileDecryption(streamId)

export const cleanupFileStream = (streamId?: string): Promise<void> =>
  api().cleanupFileStream(streamId)

// ── High-level metadata helpers ─────────────────────────────

/** Encrypts a JSON-serializable metadata object and returns base64 strings for the API. */
export async function encryptMetadataObject(
  obj: Record<string, unknown>,
  dek: Uint8Array
): Promise<{ encryptedMetadata: string; metadataNonce: string }> {
  const jsonBytes = new TextEncoder().encode(JSON.stringify(obj))
  const { ciphertext, nonce } = await encryptMetadata(jsonBytes, dek)
  const encryptedMetadata = await bytesToBase64(ciphertext)
  const metadataNonce = await bytesToBase64(nonce)
  return { encryptedMetadata, metadataNonce }
}

/** Decrypts a base64 metadata blob back into a typed object. */
export async function decryptMetadataObject<T = Record<string, unknown>>(
  encryptedMetadataB64: string,
  metadataNonceB64: string,
  dek: Uint8Array
): Promise<T | null> {
  const ciphertext = await base64ToBytes(encryptedMetadataB64)
  const nonce = await base64ToBytes(metadataNonceB64)
  const plaintext = await decryptMetadata(ciphertext, nonce, dek)
  if (!plaintext) return null
  const json = new TextDecoder().decode(plaintext)
  return JSON.parse(json) as T
}

export const VAULT_SEAL_ALGORITHM = 'xchacha20-poly1305' as const

/** Opaque DEK envelope. Files, notes, and later features share this shape. */
export interface VaultSeal {
  version: 1
  algorithm: typeof VAULT_SEAL_ALGORITHM
  ciphertext: string
  nonce: string
}

export function isVaultSeal(value: unknown): value is VaultSeal {
  if (!value || typeof value !== 'object') return false
  const seal = value as Partial<VaultSeal>
  return (
    seal.version === 1 &&
    seal.algorithm === VAULT_SEAL_ALGORITHM &&
    typeof seal.ciphertext === 'string' &&
    typeof seal.nonce === 'string'
  )
}

export async function sealVaultObject(
  value: Record<string, unknown>,
  dek: Uint8Array
): Promise<VaultSeal> {
  const { encryptedMetadata, metadataNonce } = await encryptMetadataObject(value, dek)
  return {
    version: 1,
    algorithm: VAULT_SEAL_ALGORITHM,
    ciphertext: encryptedMetadata,
    nonce: metadataNonce,
  }
}

export async function openVaultObject<T>(seal: VaultSeal, dek: Uint8Array): Promise<T | null> {
  if (!isVaultSeal(seal)) return null
  return decryptMetadataObject<T>(seal.ciphertext, seal.nonce, dek)
}
