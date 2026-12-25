import { type CSSProperties } from 'react'
import { cn } from '@/lib/utils'

export interface BrandLoaderProps {
  /** Rendered width/height in px. 64 is the native grid. */
  size?: number
  className?: string
  /** Accessible label override. */
  'aria-label'?: string
}

/* Cipher blocks, 1:1 from the brand sheet ("Brand loader · long waits,
   no tile"). A turn travels the sealed-block U block by block (0.11s
   stagger), then the key block hops. Colors ride the theme tokens
   --brand-loader-block / --brand-loader-key, which every theme variant
   and both light/dark schemes redefine — white backgrounds keep the
   sheet colors, dark backgrounds get the lighter counterpart, and the
   user's chosen theme recolors the blocks with its own accent. */
const BLOCKS: ReadonlyArray<{ d: string; origin: string }> = [
  { d: 'M12.5 4H20.5Q23 4 23 6.5V14.5Q23 17 20.5 17H12.5Q10 17 10 14.5V6.5Q10 4 12.5 4Z', origin: '16.5px 10.5px' },
  { d: 'M12.5 19H20.5Q23 19 23 21.5V29.5Q23 32 20.5 32H12.5Q10 32 10 29.5V21.5Q10 19 12.5 19Z', origin: '16.5px 25.5px' },
  { d: 'M12.5 34H20.5Q23 34 23 36.5V44.5Q23 47 20.5 47H12.5Q10 47 10 44.5V36.5Q10 34 12.5 34Z', origin: '16.5px 40.5px' },
  { d: 'M10 49H23V62A13 13 0 0 1 10 49Z', origin: '16.5px 55.5px' },
  { d: 'M27.5 49H35.5Q38 49 38 51.5V59.5Q38 62 35.5 62H27.5Q25 62 25 59.5V51.5Q25 49 27.5 49Z', origin: '31.5px 55.5px' },
  { d: 'M40 49H53A13 13 0 0 1 40 62Z', origin: '46.5px 55.5px' },
  { d: 'M42.5 34H50.5Q53 34 53 36.5V44.5Q53 47 50.5 47H42.5Q40 47 40 44.5V36.5Q40 34 42.5 34Z', origin: '46.5px 40.5px' },
  { d: 'M42.5 19H50.5Q53 19 53 21.5V29.5Q53 32 50.5 32H42.5Q40 32 40 29.5V21.5Q40 19 42.5 19Z', origin: '46.5px 25.5px' },
]

export function BrandLoader({ size = 32, className, ...aria }: BrandLoaderProps) {
  const label = aria['aria-label'] ?? 'Loading'
  return (
    <div
      className={cn(
        // Self-centering everywhere: fills the container it is dropped into
        // (Suspense fallbacks, preview drawers, boot screens) and centers
        // the mark on both axes — no caller-side centering wrapper needed.
        'flex h-full w-full min-h-0 items-center justify-center',
        className
      )}
      role="status"
      aria-busy="true"
      aria-label={label}
    >
      <svg
        width={size}
        height={size}
        viewBox="0 0 64 64"
        className="brand-loader flex-none"
        style={{ overflow: 'visible' }}
        aria-hidden="true"
        focusable="false"
      >
        {BLOCKS.map((block, i) => (
          <g
            key={i}
            className="bl"
            style={
              {
                transformOrigin: block.origin,
                animationDelay: `${(i * 0.11).toFixed(2)}s`,
              } as CSSProperties
            }
          >
            <path d={block.d} fill="hsl(var(--brand-loader-block))" />
          </g>
        ))}
        {/* The key block you hold */}
        <g className="blk" style={{ transformOrigin: '50px 7.5px' } as CSSProperties}>
          <g transform="translate(43.5 1) rotate(14 6.5 6.5)">
            <path
              d="M2.5 0H10.5Q13 0 13 2.5V10.5Q13 13 10.5 13H2.5Q0 13 0 10.5V2.5Q0 0 2.5 0Z"
              fill="hsl(var(--brand-loader-key))"
            />
          </g>
        </g>
      </svg>
    </div>
  )
}
