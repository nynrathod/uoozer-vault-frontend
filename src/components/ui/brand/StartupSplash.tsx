import { useEffect, useRef, useState } from 'react'
import { cn } from '@/lib/utils'
import { BrandMark } from './BrandMark'

export interface StartupSplashProps {
  size?: number
  onComplete?: () => void
  className?: string
}

export function StartupSplash({ size = 76, onComplete, className }: StartupSplashProps) {
  const [fading, setFading] = useState(false)
  const [gone, setGone] = useState(false)

  const onCompleteRef = useRef(onComplete)
  onCompleteRef.current = onComplete

  useEffect(() => {
    const reduced =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches
    const hold = reduced ? 500 : 1200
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
