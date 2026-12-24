
/**
 * RFC 4122 version 4 UUID generation that works in every browser context.
 *
 * `crypto.randomUUID()` is only exposed in secure contexts (HTTPS or
 * localhost). When the app is served over plain HTTP — for example LAN
 * previews opened on a phone — the global `crypto` object still provides
 * `getRandomValues()`, backed by the same CSPRNG, so the fallback derives
 * an equally strong v4 UUID from it. `Math.random()` is never used: these
 * ids are opaque handles for notes, files and upload streams, and must
 * stay unguessable.
 */
export function randomUUID(): string {
  const cryptoApi: Crypto | undefined = globalThis.crypto
  if (typeof cryptoApi?.randomUUID === 'function') return cryptoApi.randomUUID()
  return uuidFromRandomValues(cryptoApi)
}

function uuidFromRandomValues(cryptoApi: Crypto | undefined): string {
  if (!cryptoApi || typeof cryptoApi.getRandomValues !== 'function') {
    throw new Error('No cryptographic random source is available in this environment.')
  }

  const bytes = new Uint8Array(16)
  cryptoApi.getRandomValues(bytes)
  // Version 4 (random) and RFC 4122 variant (10x) bits.
  bytes[6] = (bytes[6] & 0x0f) | 0x40
  bytes[8] = (bytes[8] & 0x3f) | 0x80

  const hex = Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('')
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`
}
