/** JWT decode helpers — the claims accounting used for session expiry. */
import { describe, it, expect } from 'vitest'
import { decodeJwt, isJwtExpired, getJwtExpiry } from '@/lib/jwt'

function b64url(payload: Record<string, unknown>): string {
  const json = JSON.stringify(payload)
  return btoa(json).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

function token(payload: Record<string, unknown>): string {
  return `header.${b64url(payload)}.signature`
}

describe('decodeJwt', () => {
  it('reads the payload claims', () => {
    const jwt = token({ sub: 'user-1', sid: 'session-9', did: 'device-2', exp: 9999999999, iat: 1, iss: 'uoozer-vault', typ: 'access' })
    const claims = decodeJwt(jwt)
    expect(claims.sub).toBe('user-1')
    expect(claims.sid).toBe('session-9')
    expect(claims.did).toBe('device-2')
    expect(claims.typ).toBe('access')
  })

  it('rejects a malformed token', () => {
    expect(() => decodeJwt('not-a-jwt')).toThrow(/Invalid JWT format/)
  })
})

describe('isJwtExpired', () => {
  it('treats a future expiry as valid', () => {
    const future = Math.floor(Date.now() / 1000) + 3600
    expect(isJwtExpired(token({ exp: future }))).toBe(false)
  })

  it('treats a past expiry as expired', () => {
    const past = Math.floor(Date.now() / 1000) - 3600
    expect(isJwtExpired(token({ exp: past }))).toBe(true)
  })

  it('expires slightly before the actual expiry (refresh margin)', () => {
    // The 5-second margin: a token valid for 3 more seconds is expired.
    const soon = Math.floor(Date.now() / 1000) + 3
    expect(isJwtExpired(token({ exp: soon }))).toBe(true)
  })

  it('treats unparseable tokens as expired (fail closed)', () => {
    expect(isJwtExpired('garbage')).toBe(true)
  })
})

describe('getJwtExpiry', () => {
  it('returns the expiry in milliseconds', () => {
    const exp = Math.floor(Date.now() / 1000) + 60
    expect(getJwtExpiry(token({ exp }))).toBe(exp * 1000)
  })

  it('returns 0 for unparseable tokens', () => {
    expect(getJwtExpiry('garbage')).toBe(0)
  })
})
