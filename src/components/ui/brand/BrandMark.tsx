import { cn } from '@/lib/utils'

export type BrandGlyph = 'dot' | 'file' | 'note'

export interface BrandMarkProps {
  size?: number
  glyph?: BrandGlyph
  animated?: boolean
  className?: string
  'aria-label'?: string
}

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
      <rect width="48" height="48" rx="12" fill="hsl(var(--brand))" />
      <path className="u-path" d="M14 11v15a10 10 0 0 0 20 0V11" />
      {glyph === 'dot' && <circle className="u-dot" cx="24" cy="23" r="3.4" />}
      {glyph === 'file' && <rect className="u-file" x="20.5" y="19" width="7" height="8" rx="1.6" />}
      {glyph === 'note' && <path className="u-note" d="M19 23h10" />}
    </svg>
  )
}
