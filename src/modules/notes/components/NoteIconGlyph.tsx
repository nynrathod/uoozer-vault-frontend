import { lazy, Suspense } from 'react'
import { parseIconGlyph } from '../editor/iconTints'

/**
 * Renders a note's icon value everywhere a note is presented: emoji
 * characters render as text, glyph references (`icn:…`) as their Lucide
 * icon. The icon catalog is a lazy chunk, so pages never carry it until a
 * glyph actually appears — then it is cached for every later use.
 */
const IconGlyphView = lazy(() =>
  import('../editor/iconGlyph').then((mod) => ({ default: mod.IconGlyphView }))
)

export function NoteIconGlyph({
  value,
  size = 16,
  className,
}: {
  value: string
  size?: number
  className?: string
}) {
  const glyph = parseIconGlyph(value)
  if (!glyph) {
    return (
      <span className={className} style={{ fontSize: size, lineHeight: 1 }} aria-hidden="true">
        {value}
      </span>
    )
  }
  return (
    <Suspense fallback={<span style={{ display: 'inline-block', width: size, height: size }} />}>
      <IconGlyphView name={glyph.name} tint={glyph.tint} size={size} className={className} />
    </Suspense>
  )
}
