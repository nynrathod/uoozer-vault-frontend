/**
 * Zero-knowledge cryptographic core (pure module, no worker plumbing).
 *
 * Every primitive here is an established, reviewed construction from
 * libsodium and hash-wasm:
 *
 * - Argon2id (RFC 9106) for password-based key derivation.
 * - `crypto_kdf_derive_from_key` (HKDF-SHA256) for the auth-key split.
 * - XChaCha20-Poly1305 AEAD for key wrapping and metadata encryption.
 * - `crypto_secretstream_xchacha20poly1305` for streaming file encryption.
 * - BLAKE3 for content digests.
 *
 * The Web Worker (`workers/crypto.worker.ts`) is a thin transport over this
 * module; tests import this module directly and exercise the real
 * cryptography.
 */

import * as _sodiumModule from 'libsodium-wrappers'
import { argon2id, createBLAKE3 } from 'hash-wasm'
import { randomUUID } from './uuid'

import type {
  Argon2Params,
  DerivedKeys,
  KeyPair,
  SignupCryptoBundle,
  WrappedKey,
  EncryptedMetadata,
  EncryptedChunkResult,
  EncryptedFileHeader,
} from './crypto-types'

/** KDF context binding the auth-key derivation to this application. */
const AUTH_KEY_KDF_CONTEXT = 'UoozerAu'

/**
 * Returns the input as a Uint8Array of this module's realm. Typed arrays
 * that originate from another realm (a jsdom test double, an iframe) fail
 * libsodium's instanceof validation even though their bytes are perfectly
 * usable; copying only in that case keeps the normal path allocation-free.
 */
function owned(bytes: Uint8Array): Uint8Array {
  return bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes)
}

let sodium: any = null
let _initialized = false
let _blake3Instance: any = null

const _encryptStates = new Map<string, any>()
const _decryptStates = new Map<string, any>()
/** Decryption streams for which the secretstream FINAL tag was seen. */
const _finalSeen = new Set<string>()

async function initCrypto(): Promise<void> {
  if (_initialized) return
  await _sodiumModule.ready
  sodium = (_sodiumModule as any).default || _sodiumModule
  _blake3Instance = await createBLAKE3()
  _initialized = true
}

function assertReady(): void {
  if (!_initialized || !sodium || !_blake3Instance) {
    throw new Error('Crypto not initialized. Call initCrypto() first.')
  }
}

/** True when the tag value returned by a secretstream pull is TAG_FINAL. */
function isTagFinal(tag: unknown): boolean {
  const finalTag = sodium.crypto_secretstream_xchacha20poly1305_TAG_FINAL
  if (tag === finalTag) return true
  if (
    tag instanceof Uint8Array &&
    finalTag instanceof Uint8Array &&
    tag.length === finalTag.length &&
    tag.every((byte: number, i: number) => byte === finalTag[i])
  ) {
    return true
  }
  return false
}

export const cryptoCore = {
  async init() {
    await initCrypto()
  },

  // ── Base64 ──────────────────────────────────────────────────

  async bytesToBase64(bytes: Uint8Array): Promise<string> {
    assertReady()
    return sodium.to_base64(bytes, sodium.base64_variants.ORIGINAL)
  },

  async base64ToBytes(b64: string): Promise<Uint8Array> {
    assertReady()
    return sodium.from_base64(b64, sodium.base64_variants.ORIGINAL)
  },

  // ── Key Derivation ──────────────────────────────────────────

  async deriveKeysFromPassword(
    password: string,
    saltB64: string,
    params: Argon2Params
  ): Promise<DerivedKeys> {
    assertReady()
    const salt = await this.base64ToBytes(saltB64)

    const masterKey = await argon2id({
      password,
      salt,
      parallelism: params.p_cost,
      iterations: params.t_cost,
      memorySize: params.m_cost,
      hashLength: params.output_len,
      outputType: 'binary',
    })

    const authKey = sodium.crypto_kdf_derive_from_key(32, 1, AUTH_KEY_KDF_CONTEXT, masterKey)
    return { masterKey, authKey }
  },

  async deriveRecoveryAuthKey(recoveryKey: Uint8Array): Promise<Uint8Array> {
    assertReady()
    return sodium.crypto_generichash(32, owned(recoveryKey), null)
  },

  // ── DEK Operations ──────────────────────────────────────────

  async generateDek(): Promise<Uint8Array> {
    assertReady()
    return sodium.randombytes_buf(32)
  },

  async wrapDek(dek: Uint8Array, key: Uint8Array): Promise<WrappedKey> {
    assertReady()
    const nonce = sodium.randombytes_buf(sodium.crypto_aead_xchacha20poly1305_ietf_NPUBBYTES)
    const ciphertext = sodium.crypto_aead_xchacha20poly1305_ietf_encrypt(
      owned(dek),
      null,
      null,
      nonce,
      owned(key)
    )
    return { ciphertext, nonce }
  },

  async unwrapDek(wrapped: WrappedKey, key: Uint8Array): Promise<Uint8Array | null> {
    assertReady()
    try {
      return sodium.crypto_aead_xchacha20poly1305_ietf_decrypt(
        null,
        owned(wrapped.ciphertext),
        null,
        owned(wrapped.nonce),
        owned(key)
      )
    } catch {
      return null
    }
  },

  // ── Key Pairs ───────────────────────────────────────────────

  async generateKeyPair(): Promise<KeyPair> {
    assertReady()
    return sodium.crypto_sign_keypair()
  },

  // ── Metadata Encryption (XChaCha20-Poly1305) ────────────────

  async encryptMetadata(plaintext: Uint8Array, key: Uint8Array): Promise<EncryptedMetadata> {
    assertReady()
    const nonce = sodium.randombytes_buf(sodium.crypto_aead_xchacha20poly1305_ietf_NPUBBYTES)
    const ciphertext = sodium.crypto_aead_xchacha20poly1305_ietf_encrypt(
      owned(plaintext),
      null,
      null,
      nonce,
      owned(key)
    )
    return { ciphertext, nonce }
  },

  async decryptMetadata(
    ciphertext: Uint8Array,
    nonce: Uint8Array,
    key: Uint8Array
  ): Promise<Uint8Array | null> {
    assertReady()
    try {
      return sodium.crypto_aead_xchacha20poly1305_ietf_decrypt(
        null,
        owned(ciphertext),
        null,
        owned(nonce),
        owned(key)
      )
    } catch {
      return null
    }
  },

  // ── File Streaming Encryption (secretstream) ────────────────

  async initFileEncryption(key: Uint8Array): Promise<EncryptedFileHeader> {
    assertReady()
    const { state, header } = sodium.crypto_secretstream_xchacha20poly1305_init_push(owned(key))
    const streamId = randomUUID()
    _encryptStates.set(streamId, state)
    return { header, streamId }
  },

  async encryptFileChunk(
    streamId: string,
    plaintext: Uint8Array,
    isFinal: boolean
  ): Promise<EncryptedChunkResult> {
    assertReady()
    const state = _encryptStates.get(streamId)
    if (!state) throw new Error('Encryption stream not initialized or already finalized')

    const tag = isFinal
      ? sodium.crypto_secretstream_xchacha20poly1305_TAG_FINAL
      : sodium.crypto_secretstream_xchacha20poly1305_TAG_MESSAGE

    const ciphertext = sodium.crypto_secretstream_xchacha20poly1305_push(
      state,
      owned(plaintext),
      null,
      tag
    )

    _blake3Instance.init()
    _blake3Instance.update(ciphertext)
    const hex = _blake3Instance.digest(32, 'hex')
    if (!hex || hex.length !== 64) throw new Error('BLAKE3 hash failed: invalid hex length')
    const blake3Hash = sodium.from_hex(hex)

    if (isFinal) {
      _encryptStates.delete(streamId)
    }

    return { ciphertext, blake3Hash }
  },

  async initFileDecryption(header: Uint8Array, key: Uint8Array): Promise<string> {
    assertReady()
    const streamId = randomUUID()
    const state = sodium.crypto_secretstream_xchacha20poly1305_init_pull(owned(header), owned(key))
    _decryptStates.set(streamId, state)
    return streamId
  },

  async decryptFileChunk(streamId: string, ciphertext: Uint8Array): Promise<Uint8Array> {
    assertReady()
    const state = _decryptStates.get(streamId)
    if (!state) throw new Error('Decryption stream not initialized or already finalized')

    const { message, tag } = sodium.crypto_secretstream_xchacha20poly1305_pull(
      state,
      owned(ciphertext),
      null
    )
    // libsodium's JS binding reports a failed AEAD authentication as
    // `{ message: undefined }` rather than throwing. Such a chunk is
    // tampered or wrong-keyed: fail loudly instead of leaking an undefined
    // plaintext into the assembled file.
    if (message === undefined || message === null) {
      throw new Error('Chunk failed authentication — the data is corrupted or the key is wrong.')
    }
    if (isTagFinal(tag)) {
      _finalSeen.add(streamId)
      _decryptStates.delete(streamId)
    }

    return message
  },

  /**
   * Ends a decryption stream and reports whether the sender's FINAL tag was
   * observed. A stream that ends without TAG_FINAL was truncated: the
   * plaintext is provably incomplete and must be treated as corrupted
   * rather than delivered.
   */
  async finalizeFileDecryption(streamId: string): Promise<boolean> {
    const finalWasSeen = _finalSeen.has(streamId)
    _finalSeen.delete(streamId)
    _decryptStates.delete(streamId)
    return finalWasSeen
  },

  async cleanupFileStream(streamId?: string): Promise<void> {
    if (streamId) {
      _encryptStates.delete(streamId)
      _decryptStates.delete(streamId)
      _finalSeen.delete(streamId)
    } else {
      _encryptStates.clear()
      _decryptStates.clear()
      _finalSeen.clear()
    }
  },

  // ── BLAKE3 Hashing ──────────────────────────────────────────

  async blake3Hash(data: Uint8Array): Promise<string> {
    assertReady()
    _blake3Instance.init()
    _blake3Instance.update(owned(data))
    return _blake3Instance.digest(32, 'hex')
  },

  async blake3HashBytes(data: Uint8Array): Promise<Uint8Array> {
    assertReady()
    _blake3Instance.init()
    _blake3Instance.update(owned(data))
    const hex = _blake3Instance.digest(32, 'hex')
    if (!hex || hex.length !== 64) throw new Error('BLAKE3 hash failed: invalid hex length')
    return sodium.from_hex(hex)
  },

  // ── Security ────────────────────────────────────────────────

  async zeroize(arrays: (Uint8Array | null | undefined)[]): Promise<void> {
    for (const arr of arrays) {
      if (arr) arr.fill(0)
    }
  },

  // ── Signup Bundle ───────────────────────────────────────────

  async generateSignupBundle(
    password: string,
    saltB64: string,
    params: Argon2Params
  ): Promise<SignupCryptoBundle> {
    assertReady()
    const { masterKey, authKey } = await this.deriveKeysFromPassword(password, saltB64, params)
    const dek = await this.generateDek()
    const { key: recoveryKey, display: recoveryKeyDisplay } = await this.generateRecoveryKey()
    const recoveryAuthKey = await this.deriveRecoveryAuthKey(recoveryKey)
    const wrappedDek = await this.wrapDek(dek, masterKey)
    const recoveryWrappedDek = await this.wrapDek(dek, recoveryKey)
    const identityKeyPair = await this.generateKeyPair()
    const deviceKeyPair = await this.generateKeyPair()

    return {
      masterKey,
      authKey,
      dek,
      recoveryKey,
      recoveryAuthKey,
      wrappedDek,
      recoveryWrappedDek,
      identityKeyPair,
      deviceKeyPair,
      recoveryKeyDisplay,
    }
  },

  async generateRecoveryKey(): Promise<{ key: Uint8Array; display: string }> {
    assertReady()
    const key = sodium.randombytes_buf(32)
    const hex = Array.from(key)
      .map((b) => (b as number).toString(16).padStart(2, '0'))
      .join('')
    const display = hex.match(/.{1,8}/g)?.join('-') ?? hex
    return { key, display }
  },

  async bundleForSignupRequest(bundle: SignupCryptoBundle, deviceName: string) {
    return {
      auth_key: await this.bytesToBase64(bundle.authKey),
      recovery_auth_key: await this.bytesToBase64(bundle.recoveryAuthKey),
      wrapped_dek: await this.bytesToBase64(bundle.wrappedDek.ciphertext),
      wrapped_dek_nonce: await this.bytesToBase64(bundle.wrappedDek.nonce),
      recovery_wrapped_dek: await this.bytesToBase64(bundle.recoveryWrappedDek.ciphertext),
      recovery_wrapped_dek_nonce: await this.bytesToBase64(bundle.recoveryWrappedDek.nonce),
      identity_pubkey: await this.bytesToBase64(bundle.identityKeyPair.publicKey),
      device_pubkey: await this.bytesToBase64(bundle.deviceKeyPair.publicKey),
      device_name: deviceName,
    }
  },
}
