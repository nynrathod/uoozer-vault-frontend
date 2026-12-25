import type { Editor } from '@tiptap/core'
import type { Node as PMNode } from '@tiptap/pm/model'

/* Pure ProseMirror transactions for the table block. No React here so
   the commands stay unit-testable and reusable by menus and keyboard
   handlers alike. */

/* ── table-scoped transaction helpers ───────────────────────────────────── */

/* Width floors shared with SimpleTable's resize drag and auto-grow pass:
   a resized/shricken column never collapses below the percent floor. The
   8% absolute bound keeps narrow phones usable; SimpleTable raises the
   floor when its canvas is wide enough to afford 40 physical pixels. */
export const MIN_COL_PERCENT = 8

export function tableAt(editor: Editor, pos: number): PMNode | null {
  try {
    const node = editor.state.doc.nodeAt(pos)
    return node && node.type.name === 'table' ? node : null
  } catch {
    return null
  }
}

/** Builds one empty cell matching `model`'s SHAPE but always untinted:
 * new cells never inherit a row/column color. `keepType` keeps
 * the source cell type (header column preserved); `bodyType` forces a
 * plain body cell (new rows below a header row). The cell KEEPS the
 * model's colwidth, so adding a column or row never re-flows the table —
 * every existing column stays exactly the size the user set. */
function blankCellLike(model: PMNode, editor: Editor, keepType: boolean): PMNode | null {
  const paragraph = editor.state.schema.nodes.paragraph
  if (!paragraph) return null
  const type = keepType ? model.type : editor.state.schema.nodes.tableCell
  if (!type) return null
  return type.create({ ...model.attrs, background: null }, [paragraph.create()])
}

/** Sets a cell bg SHADE on every cell of one row / column / the whole table.
 * The shade name is stored in `background`; notes.css maps it to the
 * theme token (`--note-cellbg-*`). `null` clears the tint. */
export function setCellsBackground(
  editor: Editor,
  pos: number,
  scope: 'table' | { row: number } | { col: number },
  color: string | null
): boolean {
  const table = tableAt(editor, pos)
  if (!table) return false
  const tr = editor.state.tr
  let offset = pos + 1
  table.forEach((row, rowOffset, rowIndex) => {
    row.forEach((cell, cellOffset, colIndex) => {
      const match =
        scope === 'table' ||
        ('row' in scope && scope.row === rowIndex) ||
        ('col' in scope && scope.col === colIndex)
      if (!match) return
      tr.setNodeMarkup(offset + rowOffset + cellOffset + 1, undefined, {
        ...cell.attrs,
        background: color,
      })
    })
  })
  editor.view.dispatch(tr)
  return true
}

export function isHeaderRow(table: PMNode): boolean {
  return table.childCount > 0 && table.child(0).firstChild?.type.name === 'tableHeader'
}

/** Header COLUMN: the first cell of EVERY row is a header cell. */
export function isHeaderColumn(table: PMNode): boolean {
  if (table.childCount === 0) return false
  let all = true
  table.forEach((row) => {
    if (row.firstChild?.type.name !== 'tableHeader') all = false
  })
  return all
}

/** Header ↔ body for the whole first row. */
export function toggleHeaderRow(editor: Editor, pos: number): boolean {
  const table = tableAt(editor, pos)
  const rowType = editor.state.schema.nodes.tableRow
  const bodyType = editor.state.schema.nodes.tableCell
  const headType = editor.state.schema.nodes.tableHeader
  if (!table || !rowType || !bodyType || !headType || table.childCount === 0) return false
  const firstRow = table.child(0)
  const toHeader = !isHeaderRow(table)
  const cells: PMNode[] = []
  firstRow.forEach((cell) => {
    const type = toHeader ? headType : bodyType
    cells.push(type.create({ ...cell.attrs, colspan: 1, rowspan: 1 }, cell.content))
  })
  const nextRow = rowType.create(firstRow.attrs, cells)
  editor.view.dispatch(editor.state.tr.replaceWith(pos + 1, pos + 1 + firstRow.nodeSize, nextRow))
  return true
}

/** Header ↔ body for the whole first column. */
export function toggleHeaderColumn(editor: Editor, pos: number): boolean {
  const table = tableAt(editor, pos)
  const bodyType = editor.state.schema.nodes.tableCell
  const headType = editor.state.schema.nodes.tableHeader
  if (!table || !bodyType || !headType || table.childCount === 0) return false
  const toHeader = !isHeaderColumn(table)
  const tr = editor.state.tr
  let offset = pos + 1
  table.forEach((row, rowOffset) => {
    row.forEach((cell, cellOffset, colIndex) => {
      if (colIndex === 0) {
        const type = toHeader ? headType : bodyType
        tr.setNodeMarkup(offset + rowOffset + cellOffset + 1, type, {
          ...cell.attrs,
          colspan: 1,
          rowspan: 1,
        })
      }
    })
  })
  editor.view.dispatch(tr)
  return true
}

/** A new row: same column structure, always UNTINTED cells, and when it is
 * inserted next to the header row it is a plain body row (Notion keeps
 * exactly one header row at the top). Rows are appended at the BOTTOM by
 * the ＋ bar; the row grip's ＋ inserts directly below its own row. */
export function insertRowNear(
  editor: Editor,
  pos: number,
  rowIndex: number,
  below: boolean
): boolean {
  const table = tableAt(editor, pos)
  if (!table || table.childCount === 0) return false
  const index = Math.min(Math.max(rowIndex, 0), table.childCount - 1)
  const model = table.child(index)
  const rowType = editor.state.schema.nodes.tableRow
  if (!rowType) return false
  const sourceIsHeader = isHeaderRow(table) && index === 0
  const cells: PMNode[] = []
  model.forEach((cell) => {
    const made = blankCellLike(cell, editor, !sourceIsHeader)
    if (made) cells.push(made)
  })
  const made = rowType.create(model.attrs, cells)
  if (!made) return false
  let insertAt = pos + 1
  const before = below ? index + 1 : index
  for (let i = 0; i < before; i += 1) insertAt += table.child(i).nodeSize
  editor.view.dispatch(editor.state.tr.insert(insertAt, made))
  return true
}

/** Duplicate — structure, tint AND content. */
export function duplicateRow(editor: Editor, pos: number, rowIndex: number): boolean {
  const table = tableAt(editor, pos)
  if (!table || rowIndex < 0 || rowIndex >= table.childCount) return false
  const source = table.child(rowIndex)
  const rowType = editor.state.schema.nodes.tableRow
  if (!rowType) return false
  const cells: PMNode[] = []
  source.forEach((cell) => {
    cells.push(cell.type.create({ ...cell.attrs }, cell.content))
  })
  const copy = rowType.create(source.attrs, cells)
  let insertAt = pos + 1
  for (let i = 0; i <= rowIndex; i += 1) insertAt += table.child(i).nodeSize
  editor.view.dispatch(editor.state.tr.insert(insertAt, copy))
  return true
}

export function deleteRow(editor: Editor, pos: number, rowIndex: number): boolean {
  const table = tableAt(editor, pos)
  if (!table || table.childCount <= 1) return false
  if (rowIndex < 0 || rowIndex >= table.childCount) return false
  const target = table.child(rowIndex)
  editor.view.dispatch(editor.state.tr.delete(pos + 1, pos + 1 + target.nodeSize))
  return true
}

export function moveRow(editor: Editor, pos: number, from: number, to: number): boolean {
  const table = tableAt(editor, pos)
  if (!table || from === to) return false
  const count = table.childCount
  if (from < 0 || from >= count || to < 0 || to > count) return false
  const rows: PMNode[] = []
  table.forEach((row) => rows.push(row))
  const [moved] = rows.splice(from, 1)
  if (!moved) return false
  rows.splice(to > from ? to - 1 : to, 0, moved)
  const fragment = table.type.create(table.attrs, rows).content
  editor.view.dispatch(editor.state.tr.replaceWith(pos + 1, pos + 1 + table.content.size, fragment))
  return true
}

/** A new column: one untinted cell per row (header column stays header).
 * Each new cell COPIES the anchor cell's colwidth, so the table stays a
 * fixed layout and every existing column keeps its exact size — the new
 * column just joins on the right. Rows are processed LAST→FIRST: each
 * insert shifts the positions of everything after it, so ascending order
 * would misalign the new cells (some rows even picked up another row's
 * tint through the shift). */
export function insertColumnNear(
  editor: Editor,
  pos: number,
  colIndex: number,
  right: boolean
): boolean {
  const table = tableAt(editor, pos)
  if (!table || table.childCount === 0) return false
  const cols = table.child(0).childCount
  if (cols === 0) return false
  const anchor = Math.min(Math.max(right ? colIndex : colIndex - 1, 0), cols - 1)
  const tr = editor.state.tr
  const inserts: Array<{ at: number; cell: PMNode }> = []
  let offset = pos + 1
  table.forEach((row, rowOffset) => {
    row.forEach((cell, cellOffset, colI) => {
      if (colI === anchor) {
        const made = blankCellLike(cell, editor, true)
        if (made)
          inserts.push({ at: offset + rowOffset + cellOffset + 1 + cell.nodeSize, cell: made })
      }
    })
  })
  inserts.sort((a, b) => b.at - a.at).forEach((item) => tr.insert(item.at, item.cell))
  editor.view.dispatch(tr)
  return true
}

export function duplicateColumn(editor: Editor, pos: number, colIndex: number): boolean {
  const table = tableAt(editor, pos)
  if (!table) return false
  const tr = editor.state.tr
  const inserts: Array<{ at: number; cell: PMNode }> = []
  let offset = pos + 1
  table.forEach((row, rowOffset) => {
    row.forEach((cell, cellOffset, colI) => {
      if (colI === colIndex) {
        const copy = cell.type.create({ ...cell.attrs }, cell.content)
        inserts.push({ at: offset + rowOffset + cellOffset + 1 + cell.nodeSize, cell: copy })
      }
    })
  })
  // Last row first, so each insert cannot shift the positions still to come.
  inserts.sort((a, b) => b.at - a.at).forEach((item) => tr.insert(item.at, item.cell))
  editor.view.dispatch(tr)
  return true
}

export function deleteColumn(editor: Editor, pos: number, colIndex: number): boolean {
  const table = tableAt(editor, pos)
  if (!table || table.childCount === 0) return false
  if (table.child(0).childCount <= 1) return false
  const spans: Array<{ from: number; to: number }> = []
  let offset = pos + 1
  table.forEach((row, rowOffset) => {
    row.forEach((cell, cellOffset, colI) => {
      if (colI === colIndex) {
        const from = offset + rowOffset + cellOffset + 1
        spans.push({ from, to: from + cell.nodeSize })
      }
    })
  })
  // Delete from the end so earlier positions stay valid.
  const tr = editor.state.tr
  spans.sort((a, b) => b.from - a.from).forEach((span) => tr.delete(span.from, span.to))
  editor.view.dispatch(tr)
  return true
}

export function moveColumn(editor: Editor, pos: number, from: number, to: number): boolean {
  const table = tableAt(editor, pos)
  if (!table || from === to) return false
  const cols = table.child(0).childCount
  if (from < 0 || from >= cols || to < 0 || to > cols) return false
  const tr = editor.state.tr
  let offset = pos + 1
  table.forEach((row, rowOffset) => {
    const cells: PMNode[] = []
    row.forEach((cell) => cells.push(cell))
    const [moved] = cells.splice(from, 1)
    if (!moved) return
    cells.splice(to > from ? to - 1 : to, 0, moved)
    const rowNode = row.type.create(row.attrs, cells)
    tr.replaceWith(
      offset + rowOffset + 1,
      offset + rowOffset + 1 + row.content.size,
      rowNode.content
    )
  })
  editor.view.dispatch(tr)
  return true
}

/* ── emptiness checks (the shrink-drag guard) ────────────────────────────── */

/** A cell counts as empty when it holds no written text — marks, tints or a
 * stray empty paragraph (a pressed Enter) do NOT count as content. */
function cellHasText(cell: PMNode): boolean {
  return cell.textContent.trim().length > 0
}

/** True when NO cell of the row has any written text. The bottom bar's
 * shrink-drag may remove such rows one by one, from the END only. */
export function rowIsEmpty(table: PMNode, rowIndex: number): boolean {
  if (rowIndex < 0 || rowIndex >= table.childCount) return false
  let empty = true
  table.child(rowIndex).forEach((cell) => {
    if (cellHasText(cell)) empty = false
  })
  return empty
}

/** True when NO cell of the column (across every row) has written text. */
export function columnIsEmpty(table: PMNode, colIndex: number): boolean {
  if (table.childCount === 0) return false
  if (colIndex < 0 || colIndex >= table.child(0).childCount) return false
  let empty = true
  table.forEach((row) => {
    const cell = row.child(colIndex)
    if (cell && cellHasText(cell)) empty = false
  })
  return empty
}

/* ── RANGE deletes (select rows/columns → Delete removes them all) ──────── */

/** Deletes every row in the inclusive range [from..to]. A range covering
 * ALL rows is clamped so one row always survives (Notion: a table keeps
 * at least one row). One transaction — undo restores everything at once. */
export function deleteRowsRange(editor: Editor, pos: number, from: number, to: number): boolean {
  const table = tableAt(editor, pos)
  if (!table || table.childCount <= 1) return false
  const last = table.childCount - 1
  let lo = Math.max(0, Math.min(from, to))
  let hi = Math.min(last, Math.max(from, to))
  if (lo === 0 && hi === last) hi = last - 1 // never delete the final row
  if (hi < lo) return false
  const spans: Array<{ from: number; to: number }> = []
  let offset = pos + 1
  table.forEach((row, rowOffset, rowIndex) => {
    if (rowIndex >= lo && rowIndex <= hi) {
      spans.push({ from: offset + rowOffset, to: offset + rowOffset + row.nodeSize })
    }
  })
  const tr = editor.state.tr
  spans.sort((a, b) => b.from - a.from).forEach((span) => tr.delete(span.from, span.to))
  editor.view.dispatch(tr)
  return true
}

/** Deletes every column in the inclusive range [from..to]. A range covering
 * ALL columns is clamped so one column always survives. */
export function deleteColumnsRange(editor: Editor, pos: number, from: number, to: number): boolean {
  const table = tableAt(editor, pos)
  if (!table || table.childCount === 0) return false
  const last = table.child(0).childCount - 1
  if (last < 1) return false
  let lo = Math.max(0, Math.min(from, to))
  let hi = Math.min(last, Math.max(from, to))
  if (lo === 0 && hi === last) hi = last - 1 // never delete the final column
  if (hi < lo) return false
  const spans: Array<{ from: number; to: number }> = []
  let offset = pos + 1
  table.forEach((row, rowOffset) => {
    row.forEach((cell, cellOffset, colI) => {
      if (colI >= lo && colI <= hi) {
        const cellFrom = offset + rowOffset + cellOffset + 1
        spans.push({ from: cellFrom, to: cellFrom + cell.nodeSize })
      }
    })
  })
  const tr = editor.state.tr
  spans.sort((a, b) => b.from - a.from).forEach((span) => tr.delete(span.from, span.to))
  editor.view.dispatch(tr)
  return true
}

/* ── WIDTHS ARE PERCENTS ───────────────────────────────────────────────────
   Every colwidth stored in the doc is a PERCENT of the table width (the
   table node carries `pct: true` once written). Percent widths are
   device-independent: a table created (or resized) on a phone renders the
   SAME proportions on a desktop, and the grid is ALWAYS full width — the
   old pixel pinning froze a mobile canvas width into the doc and replayed
   it on every other screen. Unpinned columns (no colwidth) render as
   equal shares under the fixed layout — the default for new tables. */

/** Commits EVERY column's width in one transaction (the resize drag and
 * the auto-grow pass both use it). One transaction = one undo step, and
 * the `pct` marker rides along so the unit is unambiguous forever. */
export function setColumnWidths(editor: Editor, pos: number, pcts: number[]): boolean {
  const table = tableAt(editor, pos)
  if (!table || table.childCount === 0) return false
  const cols = table.child(0).childCount
  if (cols === 0 || pcts.length < cols) return false
  const tr = editor.state.tr
  if (table.attrs.pct !== true) {
    tr.setNodeMarkup(pos, undefined, { ...table.attrs, pct: true })
  }
  let offset = pos + 1
  table.forEach((row, rowOffset) => {
    row.forEach((cell, cellOffset, colI) => {
      const width = pcts[colI]
      if (typeof width !== 'number' || !Number.isFinite(width)) return
      tr.setNodeMarkup(offset + rowOffset + cellOffset + 1, undefined, {
        ...cell.attrs,
        colwidth: [width],
      })
    })
  })
  if (!tr.docChanged) return false
  editor.view.dispatch(tr)
  return true
}

/** Marks the table as percent-unit WITHOUT touching widths — the one-time
 * stamp for unpinned (equal-share) tables so legacy detection stays simple. */
export function markPercentUnit(editor: Editor, pos: number): boolean {
  const table = tableAt(editor, pos)
  if (!table || table.attrs.pct === true) return false
  editor.view.dispatch(editor.state.tr.setNodeMarkup(pos, undefined, { ...table.attrs, pct: true }))
  return true
}

/** Reads the first row's column widths as percents (null for unpinned). */
function readColumnPercents(table: PMNode): Array<number | null> {
  const first = table.child(0)
  const out: Array<number | null> = []
  for (let index = 0; index < first.childCount; index += 1) {
    const colwidth = first.child(index).attrs.colwidth
    const value = Array.isArray(colwidth) && colwidth[0] ? colwidth[0] : null
    out.push(typeof value === 'number' && Number.isFinite(value) ? value : null)
  }
  return out
}

/** Re-scales stored percents so they sum to EXACTLY 100: adding a column
 * copies its anchor's share, so the sum overshoots and every column gives
 * up a proportional sliver (floored at MIN_COL_PERCENT) — the grid always
 * spans the full width with no overflow and no dead space. No-op for
 * unpinned tables (equal shares already sum to 100). */
export function normalizeColumnWidths(editor: Editor, pos: number): boolean {
  const table = tableAt(editor, pos)
  if (!table || table.childCount === 0) return false
  const cols = table.child(0).childCount
  if (cols === 0) return false
  const current = readColumnPercents(table)
  const pinnedCount = current.filter((value) => value !== null).length
  if (pinnedCount === 0) return false
  const pinnedSum = current.reduce<number>((sum, value) => sum + (value ?? 0), 0)
  if (pinnedSum <= 0) return false
  // Scale the pinned shares to fill the room left for unpinned columns.
  const free = 100 - (cols - pinnedCount) * MIN_COL_PERCENT
  const scale = free / pinnedSum
  const scaled = current.map((value) => {
    if (value !== null) return Math.max(MIN_COL_PERCENT, Math.round(value * scale * 100) / 100)
    return MIN_COL_PERCENT // unpinned columns take their floor share here
  })
  // Fit the rounding drift onto the widest column so the sum is exact.
  const total = scaled.reduce((sum, value) => sum + value, 0)
  let drift = Math.round((100 - total) * 100) / 100
  let widest = 0
  for (let index = 1; index < cols; index += 1) {
    if (scaled[index] > scaled[widest]) widest = index
  }
  while (Math.abs(drift) >= 0.01) {
    const step = drift > 0 ? 0.01 : -0.01
    const next = scaled[widest] + step
    if (next < MIN_COL_PERCENT) break
    scaled[widest] = Math.round(next * 100) / 100
    drift = Math.round((drift - step) * 100) / 100
  }
  const changed = current.some(
    (value, index) => value === null || Math.abs(value - scaled[index]) > 0.005
  )
  if (!changed) return false
  return setColumnWidths(editor, pos, scaled as number[])
}

/** ONE-TIME migration of legacy pixel widths: old docs stored MEASURED
 * PIXELS (pinned on the device they were edited on — a mobile-created
 * table replayed its phone width on desktop). Percent-of-sum preserves the
 * user's proportions and lets the grid re-flow to any screen. Unpinned
 * legacy tables only get the unit stamp; nothing visual changes. */
export function migrateTableWidths(editor: Editor, pos: number): boolean {
  const table = tableAt(editor, pos)
  if (!table || table.childCount === 0 || table.attrs.pct === true) return false
  const current = readColumnPercents(table)
  if (current.some((value) => value === null)) return markPercentUnit(editor, pos)
  const total = current.reduce<number>((sum, value) => sum + (value ?? 0), 0)
  if (total <= 0) return false
  // Legacy pixel values simply re-read as percents of their own sum.
  const pcts = current.map((value) => Math.round(((value ?? 0) / total) * 10000) / 100)
  return setColumnWidths(editor, pos, pcts)
}

/* ============================================================================
 * The node view
 * ==========================================================================*/

/* MenuState / MenuItem were folded into the component below (round 9):
   the duplicated top-level declarations were never referenced and tripped
   strict unused-locals builds. */
