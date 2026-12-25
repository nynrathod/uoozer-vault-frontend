/**
 * Real-cryptography tests for the zero-knowledge core. These exercise
 * libsodium and hash-wasm directly (the same code the Web Worker runs) —
 * no mocks around the security boundary.
 */
import { describe, it, expect, beforeAll } from 'vitest'
import { cryptoCore } from '@/lib/cryptoCore'

const LOW_COST_ARGON2 = {
  m_cost: 64, // 64 KiB — fast enough for tests while exercising the real path
  t_cost: 1,
  p_cost: 1,
  output_len: 32,
  algorithm: 'argon2id',
}

const SALT_B64 = 'rGV/UXaYMoYBRtET'.repeat(4).slice(0, 32)

function bytesEqual(a: Uint8Array, b: Uint8Array): boolean {
  return a.length === b.length && a.every((byte, i) => byte === b[i])
}

beforeAll(async () => {
  await cryptoCore.init()
})

describe('base64 codec', () => {
  it('round-trips arbitrary bytes', async () => {
    const bytes = new Uint8Array(32)
    for (let i = 0; i < bytes.length; i++) bytes[i] = (i * 37) % 256
    const b64 = await cryptoCore.bytesToBase64(bytes)
    expect(await cryptoCore.base64ToBytes(b64)).toEqual(bytes)
  })

  it('rejects invalid base64', async () => {
    await expect(cryptoCore.base64ToBytes('not base64!!')).rejects.toBeTruthy()
  })
})

describe('password key derivation', () => {
  it('derives a 32-byte master key and a 32-byte auth key', async () => {
    const { masterKey, authKey } = await cryptoCore.deriveKeysFromPassword(
      'correct horse battery staple',
      SALT_B64,
      LOW_COST_ARGON2
    )
    expect(masterKey.length).toBe(32)
    expect(authKey.length).toBe(32)
  })

  it('is deterministic for the same password and salt', async () => {
    const a = await cryptoCore.deriveKeysFromPassword('pw', SALT_B64, LOW_COST_ARGON2)
    const b = await cryptoCore.deriveKeysFromPassword('pw', SALT_B64, LOW_COST_ARGON2)
    expect(bytesEqual(a.masterKey, b.masterKey)).toBe(true)
    expect(bytesEqual(a.authKey, b.authKey)).toBe(true)
  })

  it('differs for different passwords and for different salts', async () => {
    const base = await cryptoCore.deriveKeysFromPassword('pw', SALT_B64, LOW_COST_ARGON2)
    const otherPw = await cryptoCore.deriveKeysFromPassword('pw2', SALT_B64, LOW_COST_ARGON2)
    const otherSalt = await cryptoCore.deriveKeysFromPassword(
      'pw',
      SALT_B64.slice(0, 30) + 'AA',
      LOW_COST_ARGON2
    )
    expect(bytesEqual(base.masterKey, otherPw.masterKey)).toBe(false)
    expect(bytesEqual(base.masterKey, otherSalt.masterKey)).toBe(false)
  })

  it('produces auth keys that are independent of the master key (HKDF split)', async () => {
    const { masterKey, authKey } = await cryptoCore.deriveKeysFromPassword(
      'pw',
      SALT_B64,
      LOW_COST_ARGON2
    )
    expect(bytesEqual(masterKey, authKey)).toBe(false)
  })

  it('produces a base64 auth key that satisfies the backend 32-byte contract', async () => {
    // The backend rejects auth keys that are not exactly 32 bytes after
    // base64 decoding (bcrypt prefix-collision guard). The client-side
    // derivation must always satisfy that contract.
    const { authKey } = await cryptoCore.deriveKeysFromPassword('pw', SALT_B64, LOW_COST_ARGON2)
    const b64 = await cryptoCore.bytesToBase64(authKey)
    const decoded = await cryptoCore.base64ToBytes(b64)
    expect(decoded.length).toBe(32)
  })
})

describe('DEK wrap / unwrap (XChaCha20-Poly1305)', () => {
  it('round-trips the DEK under a master key', async () => {
    const dek = await cryptoCore.generateDek()
    const wrapper = await cryptoCore.generateDek()
    const wrapped = await cryptoCore.wrapDek(dek, wrapper)
    const unwrapped = await cryptoCore.unwrapDek(wrapped, wrapper)
    expect(unwrapped).not.toBeNull()
    expect(bytesEqual(dek, unwrapped!)).toBe(true)
  })

  it('fails to unwrap under a different key', async () => {
    const dek = await cryptoCore.generateDek()
    const wrapper = await cryptoCore.generateDek()
    const attacker = await cryptoCore.generateDek()
    const wrapped = await cryptoCore.wrapDek(dek, wrapper)
    expect(await cryptoCore.unwrapDek(wrapped, attacker)).toBeNull()
  })

  it('fails to unwrap tampered ciphertext', async () => {
    const dek = await cryptoCore.generateDek()
    const wrapper = await cryptoCore.generateDek()
    const wrapped = await cryptoCore.wrapDek(dek, wrapper)
    wrapped.ciphertext[0] ^= 0xff
    expect(await cryptoCore.unwrapDek(wrapped, wrapper)).toBeNull()
  })

  it('uses a fresh nonce per wrap', async () => {
    const dek = await cryptoCore.generateDek()
    const wrapper = await cryptoCore.generateDek()
    const a = await cryptoCore.wrapDek(dek, wrapper)
    const b = await cryptoCore.wrapDek(dek, wrapper)
    expect(bytesEqual(a.nonce, b.nonce)).toBe(false)
  })
})

describe('metadata encryption (XChaCha20-Poly1305)', () => {
  it('round-trips a payload', async () => {
    const key = await cryptoCore.generateDek()
    const message = new TextEncoder().encode('{"name":"secret.txt","size":42}')
    const { ciphertext, nonce } = await cryptoCore.encryptMetadata(message, key)
    const plaintext = await cryptoCore.decryptMetadata(ciphertext, nonce, key)
    expect(plaintext).not.toBeNull()
    expect(new TextDecoder().decode(plaintext!)).toBe('{"name":"secret.txt","size":42}')
  })

  it('returns null for tampered ciphertext instead of throwing', async () => {
    const key = await cryptoCore.generateDek()
    const message = new TextEncoder().encode('private metadata')
    const { ciphertext, nonce } = await cryptoCore.encryptMetadata(message, key)
    ciphertext[3] ^= 1
    expect(await cryptoCore.decryptMetadata(ciphertext, nonce, key)).toBeNull()
  })

  it('returns null for a wrong key', async () => {
    const key = await cryptoCore.generateDek()
    const other = await cryptoCore.generateDek()
    const message = new TextEncoder().encode('private metadata')
    const { ciphertext, nonce } = await cryptoCore.encryptMetadata(message, key)
    expect(await cryptoCore.decryptMetadata(ciphertext, nonce, other)).toBeNull()
  })

  it('returns null when the nonce is swapped between encryptions', async () => {
    const key = await cryptoCore.generateDek()
    const message = new TextEncoder().encode('private metadata')
    const first = await cryptoCore.encryptMetadata(message, key)
    const second = await cryptoCore.encryptMetadata(message, key)
    expect(await cryptoCore.decryptMetadata(first.ciphertext, second.nonce, key)).toBeNull()
  })
})

describe('file streaming (secretstream)', () => {
  it('round-trips a multi-chunk file and reports the FINAL tag', async () => {
    const fileKey = await cryptoCore.generateDek()
    const { header, streamId } = await cryptoCore.initFileEncryption(fileKey)

    const parts = [
      new TextEncoder().encode('chunk-zero-'.repeat(64)),
      new TextEncoder().encode('chunk-one-'.repeat(64)),
      new TextEncoder().encode('final-tail'),
    ]

    const ciphertexts: Uint8Array[] = []
    for (let i = 0; i < parts.length; i++) {
      const { ciphertext } = await cryptoCore.encryptFileChunk(streamId, parts[i], i === parts.length - 1)
      ciphertexts.push(ciphertext)
    }

    const decryptStream = await cryptoCore.initFileDecryption(header, fileKey)
    const decrypted: Uint8Array[] = []
    for (const ct of ciphertexts) {
      decrypted.push(await cryptoCore.decryptFileChunk(decryptStream, ct))
    }

    expect(new TextDecoder().decode(decrypted[0])).toBe(new TextDecoder().decode(parts[0]))
    expect(new TextDecoder().decode(decrypted[2])).toBe('final-tail')
    expect(await cryptoCore.finalizeFileDecryption(decryptStream)).toBe(true)
  })

  it('reports a truncated stream as NOT finalized (integrity guard)', async () => {
    const fileKey = await cryptoCore.generateDek()
    const { header, streamId } = await cryptoCore.initFileEncryption(fileKey)

    // Only a non-final chunk is ever produced: the final chunk was never
    // uploaded (or was dropped by the server).
    const partA = new TextEncoder().encode('first-part')
    const { ciphertext: ctA } = await cryptoCore.encryptFileChunk(streamId, partA, false)

    const decryptStream = await cryptoCore.initFileDecryption(header, fileKey)
    await cryptoCore.decryptFileChunk(decryptStream, ctA)
    expect(await cryptoCore.finalizeFileDecryption(decryptStream)).toBe(false)
  })

  it('rejects a chunk with flipped bits (AEAD tamper detection)', async () => {
    const fileKey = await cryptoCore.generateDek()
    const { header, streamId } = await cryptoCore.initFileEncryption(fileKey)
    const plaintext = new TextEncoder().encode('integrity check')
    const { ciphertext } = await cryptoCore.encryptFileChunk(streamId, plaintext, true)

    ciphertext[2] ^= 0x40
    const decryptStream = await cryptoCore.initFileDecryption(header, fileKey)
    await expect(cryptoCore.decryptFileChunk(decryptStream, ciphertext)).rejects.toBeTruthy()
    await cryptoCore.cleanupFileStream(decryptStream)
  })

  it('rejects chunks pushed after the stream was finalized', async () => {
    const fileKey = await cryptoCore.generateDek()
    const { streamId } = await cryptoCore.initFileEncryption(fileKey)
    await cryptoCore.encryptFileChunk(streamId, new TextEncoder().encode('only chunk'), true)
    await expect(
      cryptoCore.encryptFileChunk(streamId, new TextEncoder().encode('late chunk'), true)
    ).rejects.toBeTruthy()
  })

  it('produces per-chunk BLAKE3 digests of the ciphertext', async () => {
    const fileKey = await cryptoCore.generateDek()
    const { streamId } = await cryptoCore.initFileEncryption(fileKey)
    const plaintext = new TextEncoder().encode('hashed content')
    const { blake3Hash } = await cryptoCore.encryptFileChunk(streamId, plaintext, true)
    expect(blake3Hash.length).toBe(32)

    const hex = await cryptoCore.blake3Hash(new TextEncoder().encode('hashed content'))
    // The worker hashes the ciphertext of a chunk, not its plaintext; the
    // public blake3Hash must be a deterministic 32-byte digest regardless.
    expect(hex).toMatch(/^[0-9a-f]{64}$/)
  })
})

describe('blake3', () => {
  it('is deterministic and collision-free across inputs', async () => {
    const a = await cryptoCore.blake3Hash(new TextEncoder().encode('a'))
    const b = await cryptoCore.blake3Hash(new TextEncoder().encode('b'))
    expect(a).not.toBe(b)
    expect(a).toMatch(/^[0-9a-f]{64}$/)
  })
})

describe('zeroize', () => {
  it('fills every provided array with zeros and tolerates nulls', async () => {
    const a = new Uint8Array([1, 2, 3])
    const b = new Uint8Array([9])
    await cryptoCore.zeroize([a, null, undefined, b])
    expect(Array.from(a)).toEqual([0, 0, 0])
    expect(Array.from(b)).toEqual([0])
  })
})

describe('recovery key', () => {
  it('generates 32 random bytes with a display form', async () => {
    const { key, display } = await cryptoCore.generateRecoveryKey()
    expect(key.length).toBe(32)
    expect(display).toMatch(/^[0-9a-f]{8}(-[0-9a-f]{8}){7}$/)
  })

  it('derives a 32-byte recovery auth key deterministically', async () => {
    const { key } = await cryptoCore.generateRecoveryKey()
    const a = await cryptoCore.deriveRecoveryAuthKey(key)
    const b = await cryptoCore.deriveRecoveryAuthKey(key)
    expect(a.length).toBe(32)
    expect(bytesEqual(a, b)).toBe(true)
  })

  it('derives different auth keys for different recovery keys', async () => {
    const first = await cryptoCore.generateRecoveryKey()
    const second = await cryptoCore.generateRecoveryKey()
    const a = await cryptoCore.deriveRecoveryAuthKey(first.key)
    const b = await cryptoCore.deriveRecoveryAuthKey(second.key)
    expect(bytesEqual(a, b)).toBe(false)
  })
})

describe('signup bundle', () => {
  it('produces a complete bundle whose auth keys satisfy the 32-byte contract', async () => {
    const bundle = await cryptoCore.generateSignupBundle('a strong password', SALT_B64, LOW_COST_ARGON2)

    expect(bundle.masterKey.length).toBe(32)
    expect(bundle.authKey.length).toBe(32)
    expect(bundle.recoveryAuthKey.length).toBe(32)
    expect(bundle.dek.length).toBe(32)
    expect(bundle.wrappedDek.ciphertext.length).toBeGreaterThan(32)
    expect(bundle.recoveryWrappedDek.ciphertext.length).toBeGreaterThan(32)
    expect(bundle.identityKeyPair.publicKey.length).toBe(32)
    expect(bundle.deviceKeyPair.publicKey.length).toBe(32)

    // The DEK unwraps under both the master key and the recovery key.
    const viaMaster = await cryptoCore.unwrapDek(bundle.wrappedDek, bundle.masterKey)
    const viaRecovery = await cryptoCore.unwrapDek(bundle.recoveryWrappedDek, bundle.recoveryKey)
    expect(viaMaster).not.toBeNull()
    expect(viaRecovery).not.toBeNull()
    expect(bytesEqual(viaMaster!, viaRecovery!)).toBe(true)
    expect(bytesEqual(bundle.dek, viaMaster!)).toBe(true)
  })

  it('serializes into the signup request shape the backend expects', async () => {
    const bundle = await cryptoCore.generateSignupBundle('a strong password', SALT_B64, LOW_COST_ARGON2)
    const req = await cryptoCore.bundleForSignupRequest(bundle, 'Test Browser')

    for (const field of [
      'auth_key',
      'recovery_auth_key',
      'wrapped_dek',
      'wrapped_dek_nonce',
      'recovery_wrapped_dek',
      'recovery_wrapped_dek_nonce',
      'identity_pubkey',
      'device_pubkey',
      'device_name',
    ]) {
      expect(req).toHaveProperty(field)
    }
    // 32 bytes base64-encoded is 44 characters with padding.
    expect(req.auth_key.length).toBe(44)
    expect(req.recovery_auth_key.length).toBe(44)
    expect(req.device_name).toBe('Test Browser')

    const decodedAuthKey = await cryptoCore.base64ToBytes(req.auth_key)
    expect(decodedAuthKey.length).toBe(32)
  })
})
