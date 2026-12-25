/**
 * Icon glyphs — the static half of the icon-picker contract. The page-icon
 * field stores either a plain emoji character or a glyph reference
 * `icn:<name>:<tint>`; this module parses and builds those references so
 * every consumer can branch without loading the icon catalog itself.
 */

export interface IconGlyphRef {
  name: string
  tint: string
}

export const ICON_GLYPH_PREFIX = 'icn:'

/** True when the value is a glyph reference rather than an emoji character. */
export function isIconGlyph(value: string | null | undefined): value is string {
  return typeof value === 'string' && value.startsWith(ICON_GLYPH_PREFIX)
}

/** Parses `icn:<name>:<tint>`; unknown shapes fall back to the default tint. */
export function parseIconGlyph(value: string | null | undefined): IconGlyphRef | null {
  if (!isIconGlyph(value)) return null
  const [name = '', tint = 'ink'] = value.slice(ICON_GLYPH_PREFIX.length).split(':')
  if (!name) return null
  return { name, tint: tint || 'ink' }
}

/** Builds the stored form for a glyph pick. */
export function buildIconGlyph(name: string, tint: string): string {
  return `${ICON_GLYPH_PREFIX}${name}:${tint}`
}

/**
 * The tint palette for icon glyphs — Notion's ten-step scale. Values live
 * here once; the picker, the tile and the sidebar rows all read from it.
 */
export const ICON_TINTS: { id: string; label: string; color: string }[] = [
  { id: 'ink', label: 'Default', color: '#374151' },
  { id: 'gray', label: 'Gray', color: '#9B9A97' },
  { id: 'brown', label: 'Brown', color: '#977153' },
  { id: 'orange', label: 'Orange', color: '#D47628' },
  { id: 'yellow', label: 'Yellow', color: '#CB912F' },
  { id: 'green', label: 'Green', color: '#639A5F' },
  { id: 'blue', label: 'Blue', color: '#557EC5' },
  { id: 'purple', label: 'Purple', color: '#9065CE' },
  { id: 'pink', label: 'Pink', color: '#CD5E86' },
  { id: 'red', label: 'Red', color: '#E03E3E' },
]

/** A tint's color by id (unknown ids resolve to the default ink). */
export function iconTintColor(tint: string): string {
  return ICON_TINTS.find((entry) => entry.id === tint)?.color ?? ICON_TINTS[0].color
}
