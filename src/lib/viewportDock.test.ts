
import { describe, expect, it } from 'vitest'
import { visualViewportDock } from './viewportDock'

describe('visualViewportDock', () => {
  it('disengages without a visual viewport', () => {
    expect(visualViewportDock(null, 844)).toEqual({
      height: null,
      offsetY: 0,
      engaged: false,
    })
  })

  it('stays disengaged while no keyboard is open', () => {
    expect(
      visualViewportDock({ height: 842, offsetTop: 0 }, 844).engaged
    ).toBe(false)
  })

  it('ignores browser-chrome shifts that are smaller than a keyboard', () => {
    expect(visualViewportDock({ height: 750, offsetTop: 0 }, 844).engaged).toBe(false)
  })

  it('engages once the keyboard covers real space', () => {
    const dock = visualViewportDock({ height: 430, offsetTop: 0 }, 844)
    expect(dock.engaged).toBe(true)
    expect(dock.height).toBe(430)
    expect(dock.offsetY).toBe(0)
  })

  it('keeps the shell pinned to the visual viewport top when scrolled', () => {
    const dock = visualViewportDock({ height: 430, offsetTop: 96 }, 844)
    expect(dock.engaged).toBe(true)
    expect(dock.height).toBe(430)
    expect(dock.offsetY).toBe(96)
  })

  it('releases when the keyboard closes again', () => {
    expect(visualViewportDock({ height: 843, offsetTop: 1 }, 844).engaged).toBe(false)
  })
})
