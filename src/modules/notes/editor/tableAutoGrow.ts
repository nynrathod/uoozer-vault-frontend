
import type { Editor } from '@tiptap/core'
import type { Node as PMNode } from '@tiptap/pm/model'

/* ============================================================================
 * TABLE AUTO-GROW — the caret column widens ONLY when a word physically
 * cannot fit and the table has room to give.
 *
 * Why: typing must NEVER move a column (the old `table-layout: auto` on
 * phones re-weighed content on every keystroke — the focused column crept
 * wider as the user typed "nating", stealing width from its neighbours).
 * The fixed layout keeps every keystroke layout-stable. The ONE legitimate
 * widening left is Notion's: content whose longest unbreakable word
 * (a long token, a URL) does not fit its column grows that column — once,
 * by the deficit, and only when other columns can give up space without
 * dropping under the floor. When there is no room, the word wraps instead
 * (overflow-wrap) — content is never pushed out of the page.
 * ==========================================================================*/

/* One shared offscreen measurer: text width with the cell's own font, so
   the deficit is measured with the exact pixels the word will occupy. */
let measurer: HTMLSpanElement | null = null

const FONT_PROPS = [
  'fontFamily',
  'fontSize',
  'fontWeight',
  'fontStyle',
  'letterSpacing',
  'textTransform',
] as const

function ensureMeasurer(): HTMLSpanElement | null {
  if (typeof document === 'undefined') return null
  if (measurer) return measurer
  const span = document.createElement('span')
  span.setAttribute('aria-hidden', 'true')
  span.style.position = 'absolute'
  span.style.top = '-9999px'
  span.style.left = '-9999px'
  span.style.whiteSpace = 'pre'
  span.style.visibility = 'hidden'
  span.style.pointerEvents = 'none'
  document.body.appendChild(span)
  measurer = span
  return span
}

/** Widest whitespace-separated token in `text`, measured in the font of
 * `styleSource`. Rounded up to whole pixels. */
export function longestWordWidth(text: string, styleSource: HTMLElement): number {
  const span = ensureMeasurer()
  if (!span) return 0
  const cs = window.getComputedStyle(styleSource)
  for (const prop of FONT_PROPS) {
    span.style[prop] = cs[prop]
  }
  let widest = 0
  for (const token of text.split(/\s+/)) {
    if (!token) continue
    span.textContent = token
    const width = span.getBoundingClientRect().width
    if (Number.isFinite(width) && width > widest) widest = width
  }
  return Math.ceil(widest)
}

/** The row/column of the caret when it sits INSIDE the table at `tablePos`
 * (text selection — grip selections are skipped). Depth walk: doc(0) >
 * table(d) > row(d+1) > cell(d+2); `$from.index(d)` is the child index at
 * each level, which is exactly the row index then the cell index. */
export function caretCellInTable(editor: Editor, tablePos: number): { row: number; col: number } | null {
  const { $from } = editor.state.selection
  if ($from.depth < 2) return null
  for (let depth = $from.depth; depth >= 1; depth -= 1) {
    if ($from.node(depth).type.name !== 'table') continue
    if ($from.before(depth) !== tablePos) return null // a different table
    const rowDepth = depth + 1
    if (rowDepth > $from.depth) return null
    if ($from.node(rowDepth).type.name !== 'tableRow') return null
    return { row: $from.index(depth), col: $from.index(rowDepth) }
  }
  return null
}

/** First-row cell widths in px, read from the LIVE grid (attrs may still
 * be unpinned; the DOM is the truth for a drag/commit decision). */
export function measureColumnPixels(tableEl: HTMLTableElement): number[] {
  const row = tableEl.querySelector(':scope > tbody > tr, :scope > tr') ??
    tableEl.querySelectorAll('tr')[0] ??
    null
  if (!row) return []
  return Array.from(row.children).map((cell) => cell.getBoundingClientRect().width)
}

/** Normalizes pixel column widths to percents that sum to exactly 100. */
export function pixelsToPercents(pixels: number[]): number[] {
  const total = pixels.reduce((sum, width) => sum + Math.max(0, width), 0)
  if (total <= 0) return pixels.map(() => 0)
  const raw = pixels.map((width) => (Math.max(0, width) / total) * 100)
  const rounded = raw.map((value) => Math.round(value * 100) / 100)
  const drift = Math.round((100 - rounded.reduce((sum, value) => sum + value, 0)) * 100) / 100
  if (drift !== 0 && rounded.length > 0) {
    let widest = 0
    for (let index = 1; index < rounded.length; index += 1) {
      if (rounded[index] > rounded[widest]) widest = index
    }
    rounded[widest] = Math.round((rounded[widest] + drift) * 100) / 100
  }
  return rounded
}

/** The table node's own cell-content width of `col`: useful for floors. */
export function cellOfGrid(tableEl: HTMLTableElement, row: number, col: number): HTMLElement | null {
  const rows = tableEl.querySelectorAll(':scope > tbody > tr, :scope > tr')
  const rowEl = rows[row] ?? null
  if (!rowEl) return null
  const cell = rowEl.children[col] ?? null
  return cell instanceof HTMLElement ? cell : null
}

/** True when `node` is our table shape (used by callers for guards). */
export function isTableNode(node: PMNode): boolean {
  return node.type.name === 'table'
}
