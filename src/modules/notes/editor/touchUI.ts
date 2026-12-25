
import { useSyncExternalStore } from 'react'

/* ============================================================================
 * Touch-UI decision — a session store, NOT a frozen ref.
 *
 * The node views used to compute "am I on touch?" ONCE at mount from
 * `(hover: none) || (pointer: coarse)`. That missed real devices whose
 * pointer metadata lies — phones browsing in "Desktop site" mode report
 * `pointer: fine` + `hover: hover`, and every hover-driven affordance
 * (grips, zones, resize handles, the tap-a-cell toolbar) then never
 * appears: no Row / Column / ⋮ toolbar, no Resize column, no chrome.
 *
 * Three signals now, in order:
 *   1. the pointer/hover media queries (phones, tablets)
 *   2. a phone-width viewport (≤768px — the same fallback BlockHandle
 *      already uses: "phone-width viewports are ALWAYS touch here")
 *   3. the FIRST real `pointerdown` with `pointerType: 'touch'` upgrades
 *      the whole session mid-flight and notifies subscribers, so views
 *      that mounted before the first touch re-render with their touch
 *      chrome — no reload needed.
 * Desktop pointers on wide viewports keep the hover UI untouched.
 * ==========================================================================*/

const WIDTH_QUERY = '(max-width: 768px)'

function detectTouchUI(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false
  if (window.matchMedia('(hover: none)').matches) return true
  if (window.matchMedia('(pointer: coarse)').matches) return true
  if (window.matchMedia(WIDTH_QUERY).matches) return true
  return false
}

let touchUI = detectTouchUI()
const listeners = new Set<() => void>()

if (typeof window !== 'undefined') {
  /* Capture-phase and passive: a pure observation, never a preventDefault. */
  window.addEventListener(
    'pointerdown',
    (event) => {
      if (event.pointerType !== 'touch') return
      if (touchUI) return
      touchUI = true
      listeners.forEach((notify) => notify())
    },
    { capture: true, passive: true }
  )
}

export function isTouchUI(): boolean {
  return touchUI
}

export function subscribeTouchUI(listener: () => void): () => void {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

/** Reactive `touchUI` for node views and components: re-renders the moment
 * the session upgrades from desktop to touch. */
export function useTouchUI(): boolean {
  return useSyncExternalStore(subscribeTouchUI, isTouchUI, isTouchUI)
}
