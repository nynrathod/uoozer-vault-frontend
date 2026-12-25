
export interface SheetPlacement {
  top: number
  maxHeight: number
}

const VIEWPORT_MARGIN = 8
const SHEET_GAP = 4
const MIN_SHEET_HEIGHT = 120
const DEFAULT_MAX_HEIGHT = 320

/**
 * Viewport-space placement for a fixed sheet that belongs directly under an
 * anchor element: it opens flush below the anchor whenever the room allows,
 * flips above it when the anchor sits near the bottom edge, and is always
 * clamped inside the visible viewport (keyboard-resized included, via
 * visualViewport when the browser exposes it).
 */
export function sheetBelow(anchor: HTMLElement | null, maxHeight = DEFAULT_MAX_HEIGHT): SheetPlacement {
  const viewportHeight = window.visualViewport?.height ?? window.innerHeight
  const rect = anchor?.getBoundingClientRect() ?? null

  const belowTop = rect ? rect.bottom + SHEET_GAP : VIEWPORT_MARGIN
  const roomBelow = viewportHeight - VIEWPORT_MARGIN - belowTop

  if (roomBelow >= MIN_SHEET_HEIGHT) {
    return {
      top: Math.round(belowTop),
      maxHeight: Math.round(Math.min(maxHeight, roomBelow)),
    }
  }

  if (rect) {
    const aboveHeight = Math.min(maxHeight, rect.top - SHEET_GAP - VIEWPORT_MARGIN)
    if (aboveHeight >= MIN_SHEET_HEIGHT) {
      return {
        top: Math.round(rect.top - SHEET_GAP - aboveHeight),
        maxHeight: Math.round(aboveHeight),
      }
    }
  }

  const fullHeight = Math.max(MIN_SHEET_HEIGHT, viewportHeight - VIEWPORT_MARGIN * 2)
  return {
    top: VIEWPORT_MARGIN,
    maxHeight: Math.round(Math.min(maxHeight, fullHeight)),
  }
}
