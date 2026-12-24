
export interface VisualViewportLike {
  height: number
  offsetTop: number
}

export interface ViewportDock {
  /** Shrink the layout viewport to the visual viewport height. */
  height: number | null
  /** Move the shell down to the visual viewport's top edge. */
  offsetY: number
  /** True once the on-screen keyboard takes real space. */
  engaged: boolean
}

const KEYBOARD_THRESHOLD = 120

export function visualViewportDock(
  viewport: VisualViewportLike | null,
  innerHeight: number
): ViewportDock {
  if (!viewport) return { height: null, offsetY: 0, engaged: false }

  const keyboardHeight = innerHeight - viewport.height - viewport.offsetTop

  if (keyboardHeight <= KEYBOARD_THRESHOLD) {
    return { height: null, offsetY: 0, engaged: false }
  }

  return { height: viewport.height, offsetY: viewport.offsetTop, engaged: true }
}
