
import { afterEach, describe, expect, it, vi } from 'vitest'
import nodeWebcrypto from 'node:crypto'
import { randomUUID } from './uuid'

const UUID_V4 =
  /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('randomUUID', () => {
  it('delegates to the platform crypto.randomUUID when available', () => {
    const native = vi.fn(() => '9d6c0f34-1a2b-4c3d-8e9f-0a1b2c3d4e5f')
    vi.stubGlobal('crypto', { randomUUID: native })

    expect(randomUUID()).toBe('9d6c0f34-1a2b-4c3d-8e9f-0a1b2c3d4e5f')
    expect(native).toHaveBeenCalledOnce()
  })

  it('falls back to getRandomValues when randomUUID is unavailable', () => {
    const getRandomValues = nodeWebcrypto.webcrypto.getRandomValues.bind(
      nodeWebcrypto.webcrypto
    )
    vi.stubGlobal('crypto', { getRandomValues })

    expect(randomUUID()).toMatch(UUID_V4)
  })

  it('sets the v4 version and RFC 4122 variant bits in the fallback', () => {
    const getRandomValues = nodeWebcrypto.webcrypto.getRandomValues.bind(
      nodeWebcrypto.webcrypto
    )
    vi.stubGlobal('crypto', { getRandomValues })

    for (let i = 0; i < 500; i++) {
      const id = randomUUID()
      expect(id[14]).toBe('4')
      expect(['8', '9', 'a', 'b']).toContain(id[19])
    }
  })

  it('produces unique ids across a large sample on the fallback path', () => {
    const getRandomValues = nodeWebcrypto.webcrypto.getRandomValues.bind(
      nodeWebcrypto.webcrypto
    )
    vi.stubGlobal('crypto', { getRandomValues })

    const ids = new Set(Array.from({ length: 10_000 }, () => randomUUID()))
    expect(ids.size).toBe(10_000)
  })

  it('throws a clear error when no cryptographic source exists', () => {
    vi.stubGlobal('crypto', undefined)

    expect(() => randomUUID()).toThrow(/random source/)
  })
})
