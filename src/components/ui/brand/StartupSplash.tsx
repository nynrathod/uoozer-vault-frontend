import { useEffect, useRef, useState } from 'react'
import { cn } from '@/lib/utils'
import { BrandMark } from './BrandMark'

export interface StartupSplashProps {
  /** Mark size in px. */
  size?: number
  /** Fired once the animation has fully finished (and the fade completed). */
  onComplete?: () => void
  className?: string
}

/* The PWA start-up animation — "Workspace · dot settles in": the U draws
   itself and the dot pops in, 1.2s in the app (4.5s was the review-sheet
   duration), then the whole splash fades. Plays exactly once at launch.
   Reduced motion: the finished mark is shown briefly, nothing animates.
   The tile rides --brand, so the splash already wears the user's theme. */
export function StartupSplash({ size = 76, onComplete, className }: StartupSplashProps) {
  const [fading, setFading] = useState(false)
  const [gone, setGone] = useState(false)

  // Keep the latest callback without re-arming the timers on every render.
  const onCompleteRef = useRef(onComplete)
  onCompleteRef.current = onComplete

  useEffect(() => {
    const reduced =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches
    const hold = reduced ? 500 : 1200 // 1.2s draw + settle, per the sheet
    const fade = 240

    const fadeTimer = window.setTimeout(() => setFading(true), hold)
    const doneTimer = window.setTimeout(() => {
      setGone(true)
      onCompleteRef.current?.()
    }, hold + fade)

    return () => {
      window.clearTimeout(fadeTimer)
      window.clearTimeout(doneTimer)
    }
  }, [])

  if (gone) return null

  return (
    <div
      aria-hidden="true"
      className={cn(
        'bg-background pointer-events-none fixed inset-0 z-[701] flex items-center justify-center',
        'brand-splash',
        fading && 'brand-splash-out',
        className
      )}
    >
      <BrandMark size={size} glyph="dot" animated />
    </div>
  )
}
