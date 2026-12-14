import type { Editor } from '@tiptap/core'
import type { Node as PMNode } from '@tiptap/pm/model'

/* Pure ProseMirror transactions for the table block. No React here so
   the commands stay unit-testable and reusable by menus and keyboard
   handlers alike. */

/* ── table-scoped transaction helpers ───────────────────────────────────── */

/* Width floor shared with SimpleTable's own resize drag: a scaled or shaved
   column never collapses below this, so cell text stays readable. */
const MIN_COL_WIDTH = 40 // px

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

/** Commits one column's width to EVERY cell of that column (colspan is
 * always 1 in this schema — no merge UI). Used by the own resize drag.
 * `markHandFit` flags the table as HAND-WIDENED: from then on no auto
 * re-fit shrinks the grid back — a wider table scrolls inside the block
 * instead (one transaction, one undo with the width itself). */
export function setColumnWidth(
  editor: Editor,
  pos: number,
  colIndex: number,
  width: number,
  markHandFit = false
): boolean {
  const table = tableAt(editor, pos)
  if (!table || table.childCount === 0) return false
  if (colIndex < 0 || colIndex >= table.child(0).childCount) return false
  const tr = editor.state.tr
  if (markHandFit && table.attrs.handFit !== true) {
    tr.setNodeMarkup(pos, undefined, { ...table.attrs, handFit: true })
  }
  let offset = pos + 1
  table.forEach((row, rowOffset) => {
    row.forEach((cell, cellOffset, colI) => {
      if (colI === colIndex) {
        tr.setNodeMarkup(offset + rowOffset + cellOffset + 1, undefined, {
          ...cell.attrs,
          colwidth: [width],
        })
      }
    })
  })
  if (!tr.docChanged) return false
  editor.view.dispatch(tr)
  return true
}

/** Fits the table INTO `containerWidth`: when the sum of the column widths
 * exceeds the page/panel, every column scales down proportionally (with a
 * small floor) until the grid fits. This is what makes adding a column on
 * ANY side keep the whole table inside the page — the grid never spills
 * out of the screen. Unpinned tables already render at 100% and are left
 * alone. Returns true when a change was dispatched. */
export function fitColumnsToWidth(editor: Editor, pos: number, containerWidth: number): boolean {
  const table = tableAt(editor, pos)
  if (!table || table.childCount === 0 || !containerWidth || containerWidth < 1) return false
  const first = table.child(0)
  const cols = first.childCount
  if (cols === 0) return false
  const widths: number[] = []
  for (let index = 0; index < cols; index += 1) {
    const cell = first.child(index)
    const colwidth = Array.isArray(cell.attrs.colwidth) ? (cell.attrs.colwidth as number[]) : null
    const width = colwidth?.[0] ?? 0
    if (!width) return false // unpinned column — the 100% layout already fits
    widths.push(width)
  }
  const total = widths.reduce((sum, width) => sum + width, 0)
  if (total <= containerWidth) return false
  const factor = containerWidth / total
  const scaled = widths.map((width) => Math.max(MIN_COL_WIDTH, Math.round(width * factor)))
  // The MIN floor can overshoot the container — shave the remainder off
  // the widest columns until it fits (each keeps at least MIN_COL_WIDTH).
  let over = scaled.reduce((sum, width) => sum + width, 0) - containerWidth
  while (over > 0) {
    let widest = -1
    let widestWidth = MIN_COL_WIDTH
    for (let index = 0; index < scaled.length; index += 1) {
      if (scaled[index] > widestWidth) {
        widestWidth = scaled[index]
        widest = index
      }
    }
    if (widest < 0) break
    const shave = Math.min(over, widestWidth - MIN_COL_WIDTH)
    if (shave <= 0) break
    scaled[widest] -= shave
    over -= shave
  }
  const tr = editor.state.tr
  let offset = pos + 1
  table.forEach((row, rowOffset) => {
    row.forEach((cell, cellOffset, colIndex) => {
      const width = scaled[colIndex]
      if (!width) return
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

/* ============================================================================
 * The node view
 * ==========================================================================*/

type MenuState =
  | { kind: 'table'; x?: number; y?: number }
  | { kind: 'row'; index: number; x?: number; y?: number }
  | { kind: 'col'; index: number; x?: number; y?: number }
  | { kind: 'color'; scope: 'table' | { row: number } | { col: number }; x?: number; y?: number }
  | null

interface MenuItem {
  key: string
  label: string
  icon: React.ReactNode
  run: () => void
  danger?: boolean
  toggle?: boolean
  sub?: boolean
  disabled?: boolean
}
