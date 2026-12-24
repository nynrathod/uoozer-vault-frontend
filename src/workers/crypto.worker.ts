
/// <reference lib="webworker" />

import * as Comlink from 'comlink'
import { cryptoCore } from '../lib/cryptoCore'

import type { CryptoApi } from '../lib/crypto-types'

/**
 * Transport shell: exposes the pure cryptographic core
 * (`lib/cryptoCore.ts`) to the main thread over Comlink. No cryptography
 * lives here — only buffer transfers across the worker boundary.
 */
function transfer<T extends object>(value: T, buffers: ArrayBufferLike[]): T {
  return Comlink.transfer(value, buffers as ArrayBuffer[])
}

const api: CryptoApi = {
  init: () => cryptoCore.init(),

  bytesToBase64: (bytes) => cryptoCore.bytesToBase64(bytes),
  base64ToBytes: (b64) => cryptoCore.base64ToBytes(b64),

  deriveKeysFromPassword: (password, saltB64, params) =>
    cryptoCore.deriveKeysFromPassword(password, saltB64, params),
  deriveRecoveryAuthKey: (recoveryKey) => cryptoCore.deriveRecoveryAuthKey(recoveryKey),

  generateDek: () => cryptoCore.generateDek(),
  wrapDek: (dek, key) => cryptoCore.wrapDek(dek, key),
  unwrapDek: (wrapped, key) => cryptoCore.unwrapDek(wrapped, key),

  generateKeyPair: () => cryptoCore.generateKeyPair(),

  encryptMetadata: async (plaintext, key) => {
    const { ciphertext, nonce } = await cryptoCore.encryptMetadata(plaintext, key)
    return transfer({ ciphertext, nonce }, [ciphertext.buffer, nonce.buffer])
  },

  decryptMetadata: async (ciphertext, nonce, key) => {
    const plaintext = await cryptoCore.decryptMetadata(ciphertext, nonce, key)
    if (!plaintext) return null
    return transfer(plaintext, [plaintext.buffer])
  },

  initFileEncryption: async (key) => {
    const { header, streamId } = await cryptoCore.initFileEncryption(key)
    return transfer({ header, streamId }, [header.buffer])
  },

  encryptFileChunk: async (streamId, plaintext, isFinal) => {
    const { ciphertext, blake3Hash } = await cryptoCore.encryptFileChunk(
      streamId,
      plaintext,
      isFinal
    )

    const cipherCopy = new Uint8Array(ciphertext.length)
    cipherCopy.set(ciphertext)

    const hashCopy = new Uint8Array(blake3Hash.length)
    hashCopy.set(blake3Hash)

    return transfer({ ciphertext: cipherCopy, blake3Hash: hashCopy }, [
      cipherCopy.buffer,
      hashCopy.buffer,
    ])
  },

  initFileDecryption: (header, key) => cryptoCore.initFileDecryption(header, key),

  decryptFileChunk: async (streamId, ciphertext) => {
    const plaintext = await cryptoCore.decryptFileChunk(streamId, ciphertext)
    const copy = new Uint8Array(plaintext.length)
    copy.set(plaintext)
    return transfer(copy, [copy.buffer])
  },

  finalizeFileDecryption: (streamId) => cryptoCore.finalizeFileDecryption(streamId),

  cleanupFileStream: (streamId) => cryptoCore.cleanupFileStream(streamId),

  blake3Hash: (data) => cryptoCore.blake3Hash(data),
  blake3HashBytes: (data) => cryptoCore.blake3HashBytes(data),

  zeroize: (arrays) => cryptoCore.zeroize(arrays),

  generateRecoveryKey: () => cryptoCore.generateRecoveryKey(),

  generateSignupBundle: (password, saltB64, params) =>
    cryptoCore.generateSignupBundle(password, saltB64, params),
  bundleForSignupRequest: (bundle, deviceName) =>
    cryptoCore.bundleForSignupRequest(bundle, deviceName),
}

Comlink.expose(api)
