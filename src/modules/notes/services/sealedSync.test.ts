/** Sealed-sync transport guards: conflict detection and offline mirror. */
import { describe, it, expect, beforeEach } from 'vitest'
import { createSealedSyncClient, writeSealedMirror } from '@/modules/notes/services/sealedSync'

const MIRROR_KEY = 'test.notes.mirror'

beforeEach(() => {
  localStorage.clear()
})

describe('writeSealedMirror / readMirror', () => {
  it('round-trips sealed envelopes through localStorage', () => {
    const client = createSealedSyncClient({ resourcePath: 'notes', mirrorKey: MIRROR_KEY })
    const items = [{ id: 'n1', sealed: null, createdAt: '2024-01-01', updatedAt: '2024-01-01', revision: 1 }]
    writeSealedMirror(MIRROR_KEY, items)
    expect(client.readMirror()).toEqual(items)
  })

  it('returns an empty list for a corrupted mirror', () => {
    localStorage.setItem(MIRROR_KEY, '{not json')
    const client = createSealedSyncClient({ resourcePath: 'notes', mirrorKey: MIRROR_KEY })
    expect(client.readMirror()).toEqual([])
  })

  it('returns an empty list when no mirror exists', () => {
    const client = createSealedSyncClient({ resourcePath: 'notes', mirrorKey: MIRROR_KEY })
    expect(client.readMirror()).toEqual([])
  })

  it('ignores quota failures (the mirror is an optimization)', () => {
    const failing = { ...localStorage }
    const original = localStorage.setItem.bind(localStorage)
    localStorage.setItem = () => {
      throw new DOMException('quota exceeded', 'QuotaExceededError')
    }
    expect(() => writeSealedMirror(MIRROR_KEY, [{ id: 'x' }])).not.toThrow()
    localStorage.setItem = original
    void failing
  })
})
