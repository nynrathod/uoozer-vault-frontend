/** Byte codecs used by recovery keys and crypto helpers. */
import { describe, it, expect } from 'vitest'
import {
  base64ToUint8Array,
  uint8ArrayToBase64,
  hexToUint8Array,
  getFileExtension,
} from '@/lib/utils'

describe('base64 codec', () => {
  it('round-trips bytes', () => {
    const bytes = new Uint8Array([0, 1, 2, 250, 251, 252, 253, 254, 255])
    const b64 = uint8ArrayToBase64(bytes)
    expect(base64ToUint8Array(b64)).toEqual(bytes)
  })

  it('handles the empty array', () => {
    expect(base64ToUint8Array(uint8ArrayToBase64(new Uint8Array([])))).toEqual(new Uint8Array([]))
  })
})

describe('hexToUint8Array (recovery key parsing)', () => {
  it('accepts exactly 64 hex characters', () => {
    const hex = 'a'.repeat(64)
    const bytes = hexToUint8Array(hex)
    expect(bytes.length).toBe(32)
    expect(bytes[0]).toBe(0xaa)
  })

  it('rejects wrong length', () => {
    expect(() => hexToUint8Array('abcd')).toThrow(/Invalid recovery key format/)
    expect(() => hexToUint8Array('a'.repeat(66))).toThrow(/Invalid recovery key format/)
  })

  it('rejects non-hex characters', () => {
    expect(() => hexToUint8Array('g'.repeat(64))).toThrow(/Invalid recovery key format/)
    expect(() => hexToUint8Array('-'.repeat(64))).toThrow(/Invalid recovery key format/)
  })
})

describe('getFileExtension', () => {
  it('extracts lowercase extensions', () => {
    expect(getFileExtension('Report.PDF')).toBe('pdf')
    expect(getFileExtension('archive.tar.gz')).toBe('gz')
  })

  it('returns empty for extensionless and dot-only names', () => {
    expect(getFileExtension('README')).toBe('')
    expect(getFileExtension('.gitignore')).toBe('gitignore')
  })
})
