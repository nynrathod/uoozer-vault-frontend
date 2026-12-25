
import { describe, expect, it, vi, beforeEach } from 'vitest'
import { sheetBelow } from './popupPosition'

function stubViewport(height: number) {
  Object.defineProperty(window, 'visualViewport', { value: { height }, configurable: true })
  vi.spyOn(window, 'innerHeight', 'get').mockReturnValue(height)
}

function stubAnchor(bottom: number, top: number) {
  return {
    getBoundingClientRect: () => ({ top, bottom, left: 0, right: 100, width: 100, height: bottom - top }),
  } as unknown as HTMLElement
}

describe('sheetBelow', () => {
  beforeEach(() => {
    stubViewport(800)
  })

  it('opens flush below the anchor when there is room', () => {
    const placement = sheetBelow(stubAnchor(300, 250))
    expect(placement.top).toBe(304)
    expect(placement.maxHeight).toBe(320)
  })

  it('caps the sheet to the room below the anchor', () => {
    const placement = sheetBelow(stubAnchor(600, 550))
    expect(placement.top).toBe(604)
    expect(placement.maxHeight).toBeLessThanOrEqual(800 - 8 - 604)
  })

  it('flips above an anchor near the bottom edge', () => {
    const placement = sheetBelow(stubAnchor(780, 740))
    expect(placement.top).toBeLessThan(740)
    expect(placement.top + placement.maxHeight).toBeLessThanOrEqual(740)
  })

  it('fills the viewport when neither side has room', () => {
    const placement = sheetBelow(stubAnchor(790, 20))
    expect(placement.top).toBe(8)
    expect(placement.maxHeight).toBeGreaterThan(120)
  })

  it('uses the keyboard-resized visual viewport height', () => {
    stubViewport(400)
    const placement = sheetBelow(stubAnchor(200, 150))
    expect(placement.top).toBe(204)
    expect(placement.maxHeight).toBeLessThanOrEqual(400 - 8 - 204)
  })

  it('falls back to the viewport frame without an anchor', () => {
    const placement = sheetBelow(null)
    expect(placement.top).toBe(8)
    expect(placement.maxHeight).toBeGreaterThan(120)
  })
})
