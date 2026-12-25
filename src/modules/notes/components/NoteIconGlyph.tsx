import { parseIconGlyph } from '../editor/iconTints'
import { IconGlyphView } from '../editor/iconGlyph'

/**
 * Renders a note's icon value everywhere a note is presented: emoji
 * characters render as text, glyph references (`icn:…`) as their Lucide
 * icon. The icon catalog is a few kilobytes of data over icons the notes
 * chunk already carries, so every icon renders synchronously wherever a
 * note is presented — no load step, no fallback gap.
 */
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
  return <IconGlyphView name={glyph.name} tint={glyph.tint} size={size} className={className} />
}
