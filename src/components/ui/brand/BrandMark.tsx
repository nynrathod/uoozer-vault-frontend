import { cn } from '@/lib/utils'

/** Which glyph sits inside the U. One family: the mark never changes. */
export type BrandGlyph = 'dot' | 'file' | 'note'

export interface BrandMarkProps {
  /** Rendered width/height in px. The mark is square; 48 is the native grid. */
  size?: number
  /** Inner glyph — workspace dot (default), Files tile, or Notes line. */
  glyph?: BrandGlyph
  /**
   * Play the "dot settles in" draw-in once (sign-in, unlock, first load).
   * Reduced-motion users get the finished mark instantly.
   */
  animated?: boolean
  className?: string
  /** Accessible label; omit for decorative uses. */
  'aria-label'?: string
}

/* The mark, 1:1 from the brand sheets — 48×48 grid, tile radius 12/48,
   U stroke 4 round, dot r 3.4. The tile fill rides the theme's --brand
   token so the logo recolors with the user's theme; the U and its glyph
   stay white ("never recolour the U"). All glyph styling lives in
   brand.css — this component owns geometry only. */
export function BrandMark({
  size = 24,
  glyph = 'dot',
  animated = false,
  className,
  ...aria
}: BrandMarkProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 48 48"
      role="img"
      aria-hidden={aria['aria-label'] ? undefined : true}
      aria-label={aria['aria-label']}
      className={cn('brand-mark shrink-0', animated && 'brand-mark-anim', className)}
    >
      {/* Tile — the user's theme accent */}
      <rect width="48" height="48" rx="12" fill="hsl(var(--brand))" />
      {/* The U */}
      <path className="u-path" d="M14 11v15a10 10 0 0 0 20 0V11" />
      {/* What the U holds */}
      {glyph === 'dot' && <circle className="u-dot" cx="24" cy="23" r="3.4" />}
      {glyph === 'file' && <rect className="u-file" x="20.5" y="19" width="7" height="8" rx="1.6" />}
      {glyph === 'note' && <path className="u-note" d="M19 23h10" />}
    </svg>
  )
}
