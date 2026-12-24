
import { describe, expect, it } from 'vitest'
import { columnsForWidth } from './FileGrid'

describe('columnsForWidth', () => {
  it('matches the CSS grid breakpoints the cards render at', () => {
    expect(columnsForWidth(320)).toBe(2)
    expect(columnsForWidth(390)).toBe(2)
    expect(columnsForWidth(639)).toBe(2)
    expect(columnsForWidth(640)).toBe(3)
    expect(columnsForWidth(767)).toBe(3)
    expect(columnsForWidth(768)).toBe(4)
    expect(columnsForWidth(1023)).toBe(4)
    expect(columnsForWidth(1024)).toBe(5)
    expect(columnsForWidth(1279)).toBe(5)
    expect(columnsForWidth(1280)).toBe(6)
    expect(columnsForWidth(1920)).toBe(6)
  })
})
