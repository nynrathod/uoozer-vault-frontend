/** Platform helpers for shortcut labels: ⌘ on macOS, Ctrl elsewhere. */
const IS_MAC =
  typeof navigator !== 'undefined' && /Mac|iPod|iPhone|iPad/.test(navigator.platform || '')

export const modKey = IS_MAC ? '⌘' : 'Ctrl'

/** e.g. modCombo('⇧L') → "⌘⇧L" / "Ctrl⇧L" */
export function modCombo(suffix: string): string {
  return `${modKey}${suffix}`
}
