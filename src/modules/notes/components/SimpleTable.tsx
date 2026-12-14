import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { Table } from '@tiptap/extension-table'
import { TableCell } from '@tiptap/extension-table-cell'
import { TableHeader } from '@tiptap/extension-table-header'
import { TableRow } from '@tiptap/extension-table-row'
import {
  columnIsEmpty,
  deleteColumn,
  deleteColumnsRange,
  deleteRow,
  deleteRowsRange,
  duplicateColumn,
  duplicateRow,
  fitColumnsToWidth,
  insertColumnNear,
  insertRowNear,
  isHeaderColumn,
  isHeaderRow,
  moveColumn,
  moveRow,
  rowIsEmpty,
  setCellsBackground,
  setColumnWidth,
  tableAt,
  toggleHeaderColumn,
  toggleHeaderRow,
} from '../editor/tableCommands'
import {
  NodeViewWrapper,
  NodeViewContent,
  ReactNodeViewRenderer,
  type NodeViewProps,
} from '@tiptap/react'
import { Plugin, PluginKey } from '@tiptap/pm/state'

type CellShade =
  | 'default' | 'gray' | 'brown' | 'orange' | 'yellow' | 'green' | 'blue' | 'purple' | 'pink' | 'red'

const CELL_COLORS: { name: string; shade: CellShade }[] = [
  { name: 'Default', shade: 'default' },
  { name: 'Gray', shade: 'gray' },
  { name: 'Brown', shade: 'brown' },
  { name: 'Orange', shade: 'orange' },
  { name: 'Yellow', shade: 'yellow' },
  { name: 'Green', shade: 'green' },
  { name: 'Blue', shade: 'blue' },
  { name: 'Purple', shade: 'purple' },
  { name: 'Pink', shade: 'pink' },
  { name: 'Red', shade: 'red' },
]

const DRAG_ROW_STEP = 28 // px of bottom-bar drag per row
const DRAG_COL_STEP = 44 // px of right-strip drag per column
const GRIP_MOVE_THRESHOLD = 4 // px before a grip press becomes a drag
const HOVER_GRACE_MS = 180 // grace after leaving the wrapper before chrome hides
const REVEAL_GRACE_MS = 140 // grace after leaving a zone before its buttons hide

/* ── gutter geometry ──────────────────────────────────────────────────────
   The wrapper carries its OWN gutter padding with matching negative
   margins (notes.css): every control — row/column zones, the corner
   handle, the add-column strip — lives INSIDE the wrapper's hit box, so
   the pointer can never leave the block on its way to a control. That is
   the structural end of "the grip hides while I move to it". */
const GUTTER_TOP = 22 // headroom for the column zone + corner handle
const GUTTER_LEFT = 24 // room for the row zone (line + grip on the border)
const GUTTER_RIGHT = 34 // room for the add-column strip
const ZONE_BAND = 28 // zone hit width: gutter + a 6px overhang onto the grid

/* The zone grip: a small HORIZONTAL pill (⋮⋮, three dots up three down)
   that straddles the table border where the tiny line sat. */
const GRIP_W = 22
const GRIP_H = 16

const MIN_COL_WIDTH = 40 // px floor for scaled/resized columns
const MAX_COL_WIDTH = 1200 // px ceiling for a hand-widened column

/** Where a popover anchors: viewport coords. `bottom` is where the popover
 * opens (anchor bottom + 6px); `top` lets it flip ABOVE when out of room. */
interface MenuAnchor {
  x: number
  top: number
  bottom: number
}

/** One row of a grip / table popover menu — or a separator. */
type MenuItem =
  | { key: string; sep: true }
  | {
      key: string
      label: string
      icon: ReactNode
      /** Header toggles render their active state with a checkmark. */
      toggle?: boolean
      /** Opens the color palette instead of dismissing the popover. */
      sub?: boolean
      danger?: boolean
      disabled?: boolean
      run: () => boolean | void
    }

/** Which popover is open (null = none). The anchor is viewport-space;
 * grips/touch buttons anchor via openMenuAt, and the color hand-off
 * reuses the parent popover's anchor so the palette opens in place. */
type MenuState =
  | null
  | { kind: 'table'; anchor: MenuAnchor }
  | { kind: 'row'; index: number; anchor: MenuAnchor }
  | { kind: 'col'; index: number; anchor: MenuAnchor }
  | { kind: 'color'; scope: 'table' | { row: number } | { col: number }; anchor: MenuAnchor }

/* ── glyphs: a minimal icon set (all 1.5px strokes, 12px box) ────── */
/* The grip is HORIZONTAL — three dots up, three dots down — and reads as
   one small pill wherever the reference UI shows its ⋮⋮ handle. */
function GripGlyph() {
  return (
    <svg width="13" height="9" viewBox="0 0 15 10" fill="currentColor" aria-hidden="true">
      <circle cx="2.5" cy="2.5" r="1.35" />
      <circle cx="7.5" cy="2.5" r="1.35" />
      <circle cx="12.5" cy="2.5" r="1.35" />
      <circle cx="2.5" cy="7.5" r="1.35" />
      <circle cx="7.5" cy="7.5" r="1.35" />
      <circle cx="12.5" cy="7.5" r="1.35" />
    </svg>
  )
}

function PlusGlyph() {
  return (
    <svg
      width="11"
      height="11"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      aria-hidden="true"
    >
      <path d="M12 5v14M5 12h14" />
    </svg>
  )
}

/* Menu config icons — every row of every table menu has one. */
const MENU_ICON_ATTRS = {
  width: 13,
  height: 13,
  viewBox: '0 0 24 24',
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 1.7,
  strokeLinecap: 'round' as const,
  strokeLinejoin: 'round' as const,
  'aria-hidden': true,
}
function IconRowAbove() {
  return (
    <svg {...MENU_ICON_ATTRS}>
      <path d="M12 17V7M7 12l5-5 5 5" />
    </svg>
  )
}
function IconRowBelow() {
  return (
    <svg {...MENU_ICON_ATTRS}>
      <path d="M12 7v10M7 12l5 5 5-5" />
    </svg>
  )
}
function IconColLeft() {
  return (
    <svg {...MENU_ICON_ATTRS}>
      <path d="M17 12H7M12 7l-5 5 5 5" />
    </svg>
  )
}
function IconColRight() {
  return (
    <svg {...MENU_ICON_ATTRS}>
      <path d="M7 12h10M12 7l5 5-5 5" />
    </svg>
  )
}
function IconDuplicate() {
  return (
    <svg {...MENU_ICON_ATTRS}>
      <rect x="9" y="9" width="11" height="11" rx="2" />
      <path d="M5 15V6a2 2 0 0 1 2-2h9" />
    </svg>
  )
}
function IconPalette() {
  return (
    <svg {...MENU_ICON_ATTRS}>
      <circle cx="12" cy="12" r="8.5" />
      <path d="M12 3.5v17" />
    </svg>
  )
}
function IconTrash() {
  return (
    <svg {...MENU_ICON_ATTRS}>
      <path d="M4 7h16M9 7V5a1.5 1.5 0 0 1 1.5-1.5h3A1.5 1.5 0 0 1 15 5v2M6.5 7l1 12a1.5 1.5 0 0 0 1.5 1.4h6a1.5 1.5 0 0 0 1.5-1.4l1-12" />
    </svg>
  )
}
function IconHeaderRow() {
  return (
    <svg {...MENU_ICON_ATTRS}>
      <rect x="4" y="5" width="16" height="14" rx="2" />
      <path d="M4 10h16" />
    </svg>
  )
}
function IconHeaderCol() {
  return (
    <svg {...MENU_ICON_ATTRS}>
      <rect x="4" y="5" width="16" height="14" rx="2" />
      <path d="M10 5v14" />
    </svg>
  )
}
function IconCheck({ className }: { className?: string }) {
  return (
    <svg {...MENU_ICON_ATTRS} strokeWidth={2.2} className={className}>
      <path d="M5 12.5 10 17.5 19 6.5" />
    </svg>
  )
}
/* Move arrows — reorder without the drag (the only way on touch). */
function IconMoveUp() {
  return (
    <svg {...MENU_ICON_ATTRS}>
      <path d="M12 19V5" />
      <path d="m6 11 6-6 6 6" />
    </svg>
  )
}
function IconMoveDown() {
  return (
    <svg {...MENU_ICON_ATTRS}>
      <path d="M12 5v14" />
      <path d="m6 13 6 6 6-6" />
    </svg>
  )
}
function IconMoveLeft() {
  return (
    <svg {...MENU_ICON_ATTRS}>
      <path d="M19 12H5" />
      <path d="m11 6-6 6 6 6" />
    </svg>
  )
}
function IconMoveRight() {
  return (
    <svg {...MENU_ICON_ATTRS}>
      <path d="M5 12h14" />
      <path d="m13 6 6 6-6 6" />
    </svg>
  )
}

/* ── the popover ───────────────────────────────────────────────────────────
   Portaled to document.body: fixed-position popovers inside a transformed
   or overflow-clipped ancestor (focus-mode panes, animated panels) render
   in the wrong place or get clipped — a portal escapes both. Clamped to
   the viewport in a layout effect (before paint), flipping above the
   anchor when there is no room below. */
function TablePopover({
  anchor,
  children,
}: {
  anchor: MenuAnchor
  children: ReactNode
}) {
  const ref = useRef<HTMLDivElement | null>(null)
  const [pos, setPos] = useState({ left: anchor.x, top: anchor.bottom })
  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    const rect = el.getBoundingClientRect()
    const margin = 8
    const vw = window.innerWidth
    const vh = window.innerHeight
    let left = anchor.x
    if (left + rect.width > vw - margin) left = Math.max(margin, vw - margin - rect.width)
    let top = anchor.bottom
    if (top + rect.height > vh - margin) top = Math.max(margin, anchor.top - margin - rect.height)
    setPos((prev) => (prev.left === left && prev.top === top ? prev : { left, top }))
  }, [anchor])
  return createPortal(
    <div ref={ref} className="note-table-pop" style={{ left: pos.left, top: pos.top }} role="menu">
      {children}
    </div>,
    document.body
  )
}

/** The row/column range selected as a GROUP (⋮⋮ grip click; ⇧click extends).
 * `from..to` is inclusive — a single row/column is from === to. */
type GroupSelection = { axis: 'row' | 'col'; from: number; to: number } | null

/** Grip click → single; ⇧click on another grip of the SAME axis extends
 * the range (min/max union). A ⇧click on a fresh selection starts single. */
function extendGroupSelection(
  current: GroupSelection,
  axis: 'row' | 'col',
  index: number,
  extend: boolean
): GroupSelection {
  if (extend && current && current.axis === axis) {
    return { axis, from: Math.min(current.from, index), to: Math.max(current.to, index) }
  }
  return { axis, from: index, to: index }
}

/** Touch devices get no HOVER chrome: zones, the resize handle and the
 * corner dots are pointer affordances. Touch gets its own set instead —
 * tap-a-cell toolbar, always-visible ＋ strips — so tables are fully
 * operable on mobile. Guarded for environments without matchMedia (SSR,
 * old jsdom harnesses): absence of the API means no reliable hover signal
 * — desktop default. */
function isTouchUI(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false
  return (
    window.matchMedia('(hover: none)').matches || window.matchMedia('(pointer: coarse)').matches
  )
}


function SimpleTableView({ node, editor, deleteNode, getPos }: NodeViewProps) {
  const wrapperRef = useRef<HTMLDivElement | null>(null)
  const [hoverRow, setHoverRow] = useState<number | null>(null)
  const [hoverCol, setHoverCol] = useState<number | null>(null)
  const [menu, setMenu] = useState<MenuState>(null)
  const [selected, setSelected] = useState<GroupSelection>(null)
  const [dragLine, setDragLine] = useState<{
    axis: 'row' | 'col'
    from: number
    pos: number
  } | null>(null)
  const dragRef = useRef<{ axis: 'row' | 'col'; from: number; to: number | null } | null>(null)
  const [hovered, setHovered] = useState(false)
  const leaveTimer = useRef<number | null>(null)
  /* The reveal model (the reference UI): hovering the grid shows ONLY a tiny
   * line centered ON the hovered row's LEFT border / the hovered column's
   * TOP border; hovering THAT line's zone swaps it for the ⋮⋮ grip in
   * place. A short grace keeps the grip alive when the pointer crosses
   * from zone to grid. */
  const [rowReveal, setRowReveal] = useState<number | null>(null)
  const [colReveal, setColReveal] = useState<number | null>(null)
  const revealTimer = useRef<number | null>(null)
  /* Touch: the tapped cell (ring + Row/Col/Table toolbar anchor). */
  const [touchCell, setTouchCell] = useState<{
    row: number
    col: number
    box: { top: number; left: number; width: number; height: number }
  } | null>(null)
  const [addRowsLive, setAddRowsLive] = useState(0)
  const [addColsLive, setAddColsLive] = useState(0)
  /* Own column-resize drag (replaces prosemirror-tables' plugin drag so it
     can be CLAMPED to the page: a drag changes only its column and can
     never push the grid outside the page or the panel). The ref carries
     the drag truth for the commit; the state mirrors it for rendering. */
  const resizeRef = useRef<{
    col: number
    startX: number
    startWidth: number
    width: number
    max: number
    otherTotal: number
    originLeft: number
  } | null>(null)
  const [resize, setResize] = useState<{
    col: number
    width: number
    originLeft: number
  } | null>(null)
  /* A real drag release also fires a click on the grip — this flag stops
     that click from re-selecting the ORIGINAL index over the landed one
     (and lets ⇧click extend instead of the pointerup single-select winning
     the race). */
  const suppressNextGripClick = useRef(false)
  /* Once the user hand-widens a column the table OWNS its widths: no auto
     re-fit ever shrinks it back — window/panel changes and column additions
     keep the user's large table and let it scroll instead. The flag lives
     on the table node (`handFit` attr), so it SURVIVES reloads and undo
     restores it together with the widths it belongs to. */
  const handWidened = node.attrs.handFit === true
  const touchUI = useRef(isTouchUI()).current

  const pos = typeof getPos === 'function' ? getPos() : null
  const tablePos = typeof pos === 'number' ? pos : null
  const rowCount = node.childCount
  const colCount = rowCount > 0 ? node.child(0).childCount : 0
  const headerRow = isHeaderRow(node)
  const headerCol = isHeaderColumn(node)

  /* The contentDOM <table>: NodeViewContent does not forward refs, so the
     element is looked up through the wrapper on demand. */
  const contentTable = useCallback((): HTMLTableElement | null => {
    const el = wrapperRef.current?.querySelector('[data-node-view-content]')
    return el instanceof HTMLTableElement ? el : null
  }, [])
  const bodyRows = useCallback((): HTMLElement[] => {
    const table = contentTable()
    if (!table) return []
    // Rows live in the renderer-appended tbody; fall back to any direct tr.
    const viaTbody = table.querySelectorAll(':scope > tbody > tr')
    if (viaTbody.length > 0) return Array.from(viaTbody) as HTMLElement[]
    return Array.from(table.querySelectorAll(':scope > tr')) as HTMLElement[]
  }, [contentTable])

  /* ── pin column widths on first hover ───────────────────────────────
     While any column lacks an explicit colwidth, the table renders at 100%
     width and the BROWSER redistributes space across ALL columns when one
     changes. Once every column is pinned (its measured width stored in
     the cell attrs), the own resize drag changes ONLY the dragged column.
     Pinning once is also what makes "add a column → keep sizes" hold:
     the new cells copy the anchor colwidth, the rest never move (and the
     fit pass below keeps the whole grid inside the page). */
  const ensureFixedWidths = useCallback(() => {
    if (typeof tablePos !== 'number') return
    const fresh = tableAt(editor, tablePos)
    if (!fresh || fresh.childCount === 0) return
    let unpinned = false
    fresh.child(0).forEach((cell) => {
      const colwidth = cell.attrs.colwidth
      if (!Array.isArray(colwidth) || !colwidth[0]) unpinned = true
    })
    if (!unpinned) return
    const rows = bodyRows()
    const cells = rows[0] ? (Array.from(rows[0].children) as HTMLElement[]) : []
    if (cells.length !== fresh.child(0).childCount) return
    const widths = cells.map((cell) => Math.round(cell.getBoundingClientRect().width))
    // No layout (hidden table, jsdom): keep the graceful 100% behaviour.
    if (widths.some((width) => !width || width < 1)) return
    const tr = editor.state.tr
    let offset = tablePos + 1
    fresh.forEach((row, rowOffset) => {
      row.forEach((cell, cellOffset, colIndex) => {
        const width = widths[colIndex]
        if (!width) return
        tr.setNodeMarkup(offset + rowOffset + cellOffset + 1, undefined, {
          ...cell.attrs,
          colwidth: [width],
        })
      })
    })
    if (tr.docChanged) editor.view.dispatch(tr)
  }, [editor, tablePos, bodyRows])

  /* ── the <colgroup> — THE resize fix ────────────────────────────────────
     prosemirror-tables' columnResizing reaches the colgroup through
     `tableEl.firstChild`. The renderer appends its <tbody> (the contentDOM)
     into our <table>, so without this view's colgroup the plugin would
     treat the tbody as the colgroup — deleting rows while "resizing" and
     never applying a width. We own the colgroup; the plugin patches it in
     place during drags, and we re-sync it from the committed colwidth
     attrs whenever the node changes. */
  const syncColgroup = useCallback(() => {
    const table = contentTable()
    if (!table) return
    let colgroup = table.querySelector(':scope > colgroup')
    if (!colgroup) {
      colgroup = document.createElement('colgroup')
      const first = table.firstElementChild
      if (first) table.insertBefore(colgroup, first)
      else table.appendChild(colgroup)
    }
    const firstRowNode = rowCount > 0 ? node.child(0) : null
    const cols = firstRowNode?.childCount ?? 0
    while (colgroup.children.length < cols) colgroup.appendChild(document.createElement('col'))
    while (colgroup.children.length > cols) colgroup.lastElementChild?.remove()
    if (!firstRowNode) return
    let total = 0
    let fixed = true
    for (let index = 0; index < cols; index += 1) {
      const cell = firstRowNode.child(index)
      const colwidth = Array.isArray(cell.attrs.colwidth) ? (cell.attrs.colwidth as number[]) : null
      let width = 0
      for (let span = 0; span < cell.attrs.colspan; span += 1) {
        width = colwidth?.[span] ?? 0
        if (width) break
      }
      const col = colgroup.children[index] as HTMLTableColElement | undefined
      if (!col) continue
      col.style.width = width ? `${width}px` : ''
      total += width
      if (!width) fixed = false
    }
    if (fixed && total > 0) {
      table.style.width = `${total}px`
      table.style.minWidth = ''
    } else {
      table.style.width = ''
      table.style.minWidth = ''
    }
  }, [contentTable, node, rowCount])
  useLayoutEffect(() => {
    syncColgroup()
  }, [syncColgroup])

  /* ── the page-fit pass ──────────────────────────────────────────────────
     The wrapper IS the page: its client width is the room the grid may
     occupy. While the user has not hand-widened the table, every column
     addition re-runs fitColumnsToWidth — the grid re-fits into the page
     and stays 100% responsive with no scrollbar. Once a column is
     hand-widened (the `handFit` attr) the table KEEPS those widths: a
     wider grid scrolls inside the block (it can never render outside the
     page), so the fit pass deliberately does nothing — user width wins. */
  const fitToPage = useCallback(() => {
    if (handWidened) return // hand-widened: scroll, never shrink
    const wrap = wrapperRef.current
    if (!wrap || typeof tablePos !== 'number') return
    fitColumnsToWidth(editor, tablePos, wrap.clientWidth)
  }, [editor, tablePos, handWidened])

  /* A ResizeObserver keeps LEGACY wide tables (never hand-widened) inside
     the page when the panel shrinks — old wide docs fold back instead of
     overflowing. A hand-widened table is skipped: it scrolls instead of
     being shrunk (user width wins over auto-fit). */
  useEffect(() => {
    const wrap = wrapperRef.current
    if (!wrap || typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(() => {
      // Never fight an active drag; the drag clamps itself.
      if (resizeRef.current) return
      fitToPage()
    })
    observer.observe(wrap)
    return () => observer.disconnect()
  }, [fitToPage])

  /* Column additions funnel through here so EVERY path (right strip click
     and drag, grip ＋, menu insert/duplicate) re-fits the grid to the
     page in the same tick it grows. */
  const addColumnRightOf = useCallback(
    (colIndex: number): boolean => {
      if (typeof tablePos !== 'number') return false
      if (!insertColumnNear(editor, tablePos, colIndex, true)) return false
      fitToPage()
      return true
    },
    [editor, tablePos, fitToPage]
  )
  const addColumnLeftOf = useCallback(
    (colIndex: number): boolean => {
      if (typeof tablePos !== 'number') return false
      if (!insertColumnNear(editor, tablePos, colIndex, false)) return false
      fitToPage()
      return true
    },
    [editor, tablePos, fitToPage]
  )
  const duplicateColAt = useCallback(
    (colIndex: number): boolean => {
      if (typeof tablePos !== 'number') return false
      if (!duplicateColumn(editor, tablePos, colIndex)) return false
      fitToPage()
      return true
    },
    [editor, tablePos, fitToPage]
  )

  /* Close the menu on outside interaction. */
  useEffect(() => {
    if (!menu) return
    const onDown = (event: MouseEvent) => {
      const target = event.target as Element
      if (target.closest('.note-table-pop')) return
      setMenu(null)
    }
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setMenu(null)
    }
    window.addEventListener('mousedown', onDown, true)
    window.addEventListener('keydown', onKey)
    return () => {
      window.removeEventListener('mousedown', onDown, true)
      window.removeEventListener('keydown', onKey)
    }
  }, [menu])

  /* Group selection keyboard behaviour: Delete/Backspace removes ALL rows
     or columns in the selected range, Escape deselects. The band is
     unambiguous — and any click OUTSIDE the grid (a paragraph, another
     block) clears it first (listener below), so a Delete can never fire
     against a stale band. The ProseMirror root is ONE contenteditable for
     the whole editor, so the DOM event target can never tell where the
     caret sits — the visible band is the source of truth, exactly like
     Notion: row selected → Delete deletes the row. */
  useEffect(() => {
    if (!selected) return
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setSelected(null)
        return
      }
      if ((event.key === 'Delete' || event.key === 'Backspace') && typeof tablePos === 'number') {
        const target = event.target as Element | null
        const targetEl = target instanceof HTMLElement ? target : null
        if (targetEl && (targetEl.tagName === 'INPUT' || targetEl.tagName === 'TEXTAREA')) {
          // A real text field (rename, search…) is editing: never eat the key.
          return
        }
        event.preventDefault()
        if (selected.axis === 'row') {
          deleteRowsRange(editor, tablePos, selected.from, selected.to)
        } else {
          deleteColumnsRange(editor, tablePos, selected.from, selected.to)
        }
        setSelected(null)
      }
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [selected, tablePos, editor])

  /* A click on any editable surface OUTSIDE this grid clears the band —
     a caret that moved into a paragraph must never inherit the group's
     Delete. Inputs/fields and chrome own their own clicks. */
  useEffect(() => {
    if (!selected) return
    const onDown = (event: MouseEvent) => {
      const target = event.target as Element | null
      if (!target) return
      if (wrapperRef.current?.contains(target)) return // cells clear via onGridMouseDown
      if (target.closest('.note-table-pop')) return // our own menu
      const editable = target.closest('[contenteditable="true"], input, textarea')
      if (editable) setSelected(null)
    }
    document.addEventListener('mousedown', onDown, true)
    return () => document.removeEventListener('mousedown', onDown, true)
  }, [selected])

  /* Clear transient chrome when the grid changes under us. */
  useEffect(() => {
    setHoverRow((current) => (current !== null && current >= rowCount ? null : current))
    setHoverCol((current) => (current !== null && current >= colCount ? null : current))
    setRowReveal((current) => (current !== null && current >= rowCount ? null : current))
    setColReveal((current) => (current !== null && current >= colCount ? null : current))
    setTouchCell((current) =>
      current && (current.row >= rowCount || current.col >= colCount) ? null : current
    )
    setSelected((current) => {
      if (current === null) return current
      const count = current.axis === 'row' ? rowCount : colCount
      if (current.from >= count) return null
      return { ...current, from: current.from, to: Math.min(current.to, count - 1) }
    })
  }, [rowCount, colCount])

  /* ── hover model ──────────────────────────────────────────────────────
     The wrapper's gutter padding keeps every control inside its hit box,
     so a plain enter/leave pair is enough: leave starts ONE grace timer
     that clears all hover state; enter cancels it. Zones run their own
     shorter grace so a stray pass fades the buttons quickly. */
  const onWrapperEnter = () => {
    if (leaveTimer.current !== null) window.clearTimeout(leaveTimer.current)
    setHovered(true)
    ensureFixedWidths()
  }
  const onWrapperLeave = () => {
    if (leaveTimer.current !== null) window.clearTimeout(leaveTimer.current)
    leaveTimer.current = window.setTimeout(() => {
      setHovered(false)
      setHoverRow(null)
      setHoverCol(null)
      setRowReveal(null)
      setColReveal(null)
    }, HOVER_GRACE_MS)
  }
  useEffect(
    () => () => {
      if (leaveTimer.current !== null) window.clearTimeout(leaveTimer.current)
      if (revealTimer.current !== null) window.clearTimeout(revealTimer.current)
    },
    []
  )
  const keepReveal = () => {
    if (revealTimer.current !== null) {
      window.clearTimeout(revealTimer.current)
      revealTimer.current = null
    }
  }
  const scheduleRevealClear = () => {
    keepReveal()
    revealTimer.current = window.setTimeout(() => {
      revealTimer.current = null
      setRowReveal(null)
      setColReveal(null)
    }, REVEAL_GRACE_MS)
  }

  /* Hover bookkeeping (delegated — rows are PM-owned DOM). Any cell hover
     names its row AND its column, so the tiny lines follow the pointer.
     Pressing inside the grid clears a group selection (click = editing). */
  const onOver = (event: React.MouseEvent) => {
    const target = event.target as Element
    const rows = bodyRows()
    const tr = target.closest('tr')
    if (tr) {
      const index = rows.indexOf(tr as HTMLElement)
      if (index >= 0) setHoverRow(index)
    }
    const cell = target.closest('th, td')
    if (cell && cell.parentElement) {
      const colIndex = Array.from(cell.parentElement.children).indexOf(cell as HTMLElement)
      if (colIndex >= 0 && colIndex < colCount) setHoverCol(colIndex)
    }
  }
  const onGridMouseDown = (event: React.MouseEvent) => {
    const target = event.target as Element
    if (target.closest('th, td') && selected) setSelected(null)
  }

  /* ── grips: click → menu + group select · drag → reorder ──────────────── */

  const rowGripDown = (index: number, event: React.PointerEvent<HTMLButtonElement>) => {
    if (event.button !== 0) return
    event.preventDefault()
    event.stopPropagation()
    const startY = event.clientY
    let moved = false
    const rows = bodyRows()

    const onMove = (move: PointerEvent) => {
      if (!moved && Math.abs(move.clientY - startY) < GRIP_MOVE_THRESHOLD) return
      moved = true
      const wrap = wrapperRef.current
      if (!wrap) return
      const wrapRect = wrap.getBoundingClientRect()
      let target: number | null = null
      rows.forEach((row, i) => {
        const rect = row.getBoundingClientRect()
        if (move.clientY >= rect.top && move.clientY <= rect.bottom) {
          target = move.clientY > rect.top + rect.height / 2 ? i + 1 : i
        }
      })
      const firstTop = rows[0]?.getBoundingClientRect().top ?? 0
      const to = target ?? (move.clientY < firstTop ? 0 : rowCount)
      // Insertion line: the top of the target row, or the bottom of the last.
      const at =
        to < rows.length
          ? rows[to].getBoundingClientRect().top
          : rows[rows.length - 1]?.getBoundingClientRect().bottom
      if (at === undefined) return
      dragRef.current = { axis: 'row', from: index, to }
      setDragLine({ axis: 'row', from: index, pos: at - wrapRect.top })
    }
    const onUp = () => {
      document.removeEventListener('pointermove', onMove)
      document.removeEventListener('pointerup', onUp)
      document.body.classList.remove('note-table-dragging')
      const drag = dragRef.current
      dragRef.current = null
      setDragLine(null)
      if (!moved || !drag || typeof tablePos !== 'number') {
        // A plain click: the grip's onClick owns selection (it knows about
        // ⇧) — pointerup deliberately does NOT touch it.
        return
      }
      if (drag.to === null || drag.to === drag.from || drag.to === drag.from + 1) {
        // No real reorder — same as a plain click: let onClick decide.
        return
      }
      suppressNextGripClick.current = true
      moveRow(editor, tablePos, drag.from, drag.to)
      const landed = drag.to > drag.from ? drag.to - 1 : drag.to
      setSelected({ axis: 'row', from: landed, to: landed })
    }
    document.addEventListener('pointermove', onMove)
    document.addEventListener('pointerup', onUp)
    document.body.classList.add('note-table-dragging')
  }

  const colGripDown = (index: number, event: React.PointerEvent<HTMLButtonElement>) => {
    if (event.button !== 0) return
    event.preventDefault()
    event.stopPropagation()
    const startX = event.clientX
    let moved = false
    const cells = (
      bodyRows()[0]?.children ? Array.from(bodyRows()[0].children) : []
    ) as HTMLElement[]

    const onMove = (move: PointerEvent) => {
      if (!moved && Math.abs(move.clientX - startX) < GRIP_MOVE_THRESHOLD) return
      moved = true
      const wrap = wrapperRef.current
      if (!wrap) return
      const wrapRect = wrap.getBoundingClientRect()
      let target: number | null = null
      cells.forEach((cell, i) => {
        const rect = cell.getBoundingClientRect()
        if (move.clientX >= rect.left && move.clientX <= rect.right) {
          target = move.clientX > rect.left + rect.width / 2 ? i + 1 : i
        }
      })
      const firstLeft = cells[0]?.getBoundingClientRect().left ?? 0
      const to = target ?? (move.clientX < firstLeft ? 0 : colCount)
      const at =
        to < cells.length
          ? cells[to].getBoundingClientRect().left
          : cells[cells.length - 1]?.getBoundingClientRect().right
      if (at === undefined) return
      dragRef.current = { axis: 'col', from: index, to }
      setDragLine({ axis: 'col', from: index, pos: at - wrapRect.left })
    }
    const onUp = () => {
      document.removeEventListener('pointermove', onMove)
      document.removeEventListener('pointerup', onUp)
      document.body.classList.remove('note-table-dragging')
      const drag = dragRef.current
      dragRef.current = null
      setDragLine(null)
      if (!moved || !drag || typeof tablePos !== 'number') {
        // A plain click: onClick owns selection (⇧-aware).
        return
      }
      if (drag.to === null || drag.to === drag.from || drag.to === drag.from + 1) {
        return
      }
      suppressNextGripClick.current = true
      moveColumn(editor, tablePos, drag.from, drag.to)
      const landed = drag.to > drag.from ? drag.to - 1 : drag.to
      setSelected({ axis: 'col', from: landed, to: landed })
    }
    document.addEventListener('pointermove', onMove)
    document.addEventListener('pointerup', onUp)
    document.body.classList.add('note-table-dragging')
  }

  /* ── right strip: click adds one column · drag right adds many · drag
     LEFT removes trailing EMPTY columns (a column with any written cell
     stops the shrink — content is never deleted by a drag). `committed`
     is the net delta already applied; the pointer sets the target, so the
     drag is fully reversible while it is held. */
  const onAddColPointerDown = (event: React.PointerEvent<HTMLDivElement>) => {
    if (event.button !== 0) return
    event.preventDefault()
    const state = { startX: event.clientX, committed: 0 }
    const onMove = (move: PointerEvent) => {
      if (typeof tablePos !== 'number') return
      const target = Math.floor((move.clientX - state.startX) / DRAG_COL_STEP)
      while (state.committed < target) {
        const fresh = tableAt(editor, tablePos)
        if (!fresh || fresh.childCount === 0) return
        if (!addColumnRightOf(fresh.child(0).childCount - 1)) return
        state.committed += 1
        setAddColsLive(state.committed)
      }
      while (state.committed > target) {
        const fresh = tableAt(editor, tablePos)
        if (!fresh || fresh.childCount === 0) break
        const last = fresh.child(0).childCount - 1
        if (last < 1) break // one column always stays
        if (!columnIsEmpty(fresh, last)) break // written column: stop here
        if (!deleteColumn(editor, tablePos, last)) break
        state.committed -= 1
        setAddColsLive(state.committed)
      }
    }
    const onUp = () => {
      document.removeEventListener('pointermove', onMove)
      document.removeEventListener('pointerup', onUp)
      if (state.committed === 0) {
        // A plain click: exactly one new column, on the right.
        if (typeof tablePos === 'number') {
          const fresh = tableAt(editor, tablePos)
          if (fresh && fresh.childCount > 0) {
            addColumnRightOf(fresh.child(0).childCount - 1)
          }
        }
      }
      setAddColsLive(0)
    }
    document.addEventListener('pointermove', onMove)
    document.addEventListener('pointerup', onUp)
  }

  /* ── bottom bar: click adds one row at the bottom · drag down adds many
     · drag UP removes trailing EMPTY rows (a row with any written cell
     stops the shrink — content is never deleted by a drag). Same net-delta
     model as the column strip: fully reversible while the pointer is held. */
  const onAddPointerDown = (event: React.PointerEvent<HTMLDivElement>) => {
    if (event.button !== 0) return
    event.preventDefault()
    const state = { startY: event.clientY, committed: 0 }
    const onMove = (move: PointerEvent) => {
      if (typeof tablePos !== 'number') return
      const target = Math.floor((move.clientY - state.startY) / DRAG_ROW_STEP)
      while (state.committed < target) {
        const fresh = tableAt(editor, tablePos)
        if (!fresh) return
        if (!insertRowNear(editor, tablePos, fresh.childCount - 1, true)) return
        state.committed += 1
        setAddRowsLive(state.committed)
      }
      while (state.committed > target) {
        const fresh = tableAt(editor, tablePos)
        if (!fresh || fresh.childCount <= 1) break // one row always stays
        const last = fresh.childCount - 1
        if (!rowIsEmpty(fresh, last)) break // written row: stop here
        if (!deleteRow(editor, tablePos, last)) break
        state.committed -= 1
        setAddRowsLive(state.committed)
      }
    }
    const onUp = () => {
      document.removeEventListener('pointermove', onMove)
      document.removeEventListener('pointerup', onUp)
      if (state.committed === 0) {
        // A plain click: exactly one new row, at the bottom.
        if (typeof tablePos === 'number') {
          const fresh = tableAt(editor, tablePos)
          if (fresh) insertRowNear(editor, tablePos, fresh.childCount - 1, true)
        }
      }
      setAddRowsLive(0)
    }
    document.addEventListener('pointermove', onMove)
    document.addEventListener('pointerup', onUp)
  }


  /* Pixel positions measured from the real DOM (hover + group selection).
     This effect MUST be idempotent: it re-runs on hover/selection changes
     and whenever the node re-renders (typing, resize, row/column changes),
     and every setState below keeps the previous object when the measurement
     is unchanged (React's Object.is bail-out). Without the dependency array
     plus that guard, each pass wrote a fresh object literal → re-render →
     re-run → … and React killed the page with
     "Maximum update depth exceeded". */
  const [rowBox, setRowBox] = useState<{ top: number; height: number } | null>(null)
  const [colBox, setColBox] = useState<{ left: number; width: number } | null>(null)
  const [selRowBox, setSelRowBox] = useState<{ top: number; height: number } | null>(null)
  const [selColBox, setSelColBox] = useState<{ left: number; width: number } | null>(null)
  /* The GRID's box (left + width included): the right ＋ strip, the bottom
     ＋ bar and the selection bands all anchor to the TABLE's edges — after
     a column add the strip must ride to the NEW right edge, never stay on
     the old column. `wrapW` is the wrapper's full (gutter-padded) width:
     while a wide (hand-widened) grid is scrolled, the strips/bands/handle
     PARK at the panel edge instead of rendering outside the block. */
  const [gridBox, setGridBox] = useState<{
    top: number
    height: number
    left: number
    width: number
    wrapW: number
  } | null>(null)

  /* Which row/column owns the zone right now: the revealed one first
     (hover on the zone, an open menu, a live drag), else the hovered one
     (the tiny-line state). 0 is a valid index — ?? keeps it. */
  const rowZoneIndex =
    rowReveal ??
    (menu !== null && menu.kind === 'row' ? menu.index : null) ??
    (selected !== null && selected.axis === 'row' ? selected.from : null) ??
    (dragLine !== null && dragLine.axis === 'row' ? dragLine.from : null)
  const colZoneIndex =
    colReveal ??
    (menu !== null && menu.kind === 'col' ? menu.index : null) ??
    (selected !== null && selected.axis === 'col' ? selected.from : null) ??
    (dragLine !== null && dragLine.axis === 'col' ? dragLine.from : null)
  const activeRow = rowZoneIndex ?? hoverRow
  const activeCol = colZoneIndex ?? hoverCol

  const measureChrome = useCallback(() => {
    const wrap = wrapperRef.current
    if (!wrap) return
    const wrapRect = wrap.getBoundingClientRect()
    const measureRow = (el: HTMLElement) => {
      const rect = el.getBoundingClientRect()
      return { top: rect.top - wrapRect.top, height: rect.height }
    }
    const measureCol = (el: HTMLElement) => {
      const rect = el.getBoundingClientRect()
      return { left: rect.left - wrapRect.left, width: rect.width }
    }
    const rows = bodyRows()
    const nextRow =
      activeRow !== null ? (rows[activeRow] ? measureRow(rows[activeRow]) : null) : null
    const nextCol =
      activeCol !== null
        ? (rows[0]?.children[activeCol] as HTMLElement | undefined)
          ? measureCol(rows[0].children[activeCol] as HTMLElement)
          : null
        : null
    const nextSelRow =
      selected?.axis === 'row' && rows[selected.from] && rows[selected.to]
        ? {
            top: rows[selected.from].getBoundingClientRect().top - wrapRect.top,
            height:
              rows[selected.to].getBoundingClientRect().bottom -
              rows[selected.from].getBoundingClientRect().top,
          }
        : null
    const nextSelCol =
      selected?.axis === 'col' &&
      (rows[0]?.children[selected.from] as HTMLElement | undefined) &&
      (rows[0]?.children[selected.to] as HTMLElement | undefined)
        ? {
            left: rows[0].children[selected.from].getBoundingClientRect().left - wrapRect.left,
            width:
              rows[0].children[selected.to].getBoundingClientRect().right -
              rows[0].children[selected.from].getBoundingClientRect().left,
          }
        : null
    const gridEl = contentTable()
    const nextGrid = gridEl
      ? (() => {
          const rect = gridEl.getBoundingClientRect()
          return {
            top: rect.top - wrapRect.top,
            height: rect.height,
            left: rect.left - wrapRect.left,
            width: rect.width,
            wrapW: wrapRect.width,
          }
        })()
      : null
    setRowBox((prev) =>
      prev !== null &&
      nextRow !== null &&
      prev.top === nextRow.top &&
      prev.height === nextRow.height
        ? prev
        : nextRow
    )
    setColBox((prev) =>
      prev !== null &&
      nextCol !== null &&
      prev.left === nextCol.left &&
      prev.width === nextCol.width
        ? prev
        : nextCol
    )
    setSelRowBox((prev) =>
      prev !== null &&
      nextSelRow !== null &&
      prev.top === nextSelRow.top &&
      prev.height === nextSelRow.height
        ? prev
        : nextSelRow
    )
    setSelColBox((prev) =>
      prev !== null &&
      nextSelCol !== null &&
      prev.left === nextSelCol.left &&
      prev.width === nextSelCol.width
        ? prev
        : nextSelCol
    )
    setGridBox((prev) =>
      prev !== null &&
      nextGrid !== null &&
      prev.top === nextGrid.top &&
      prev.height === nextGrid.height &&
      prev.left === nextGrid.left &&
      prev.width === nextGrid.width &&
      prev.wrapW === nextGrid.wrapW
        ? prev
        : nextGrid
    )
    /* deps deliberately exclude the setters — they are stable. */
  }, [activeRow, activeCol, selected, node, bodyRows, contentTable, colCount])
  useLayoutEffect(() => {
    measureChrome()
  }, [measureChrome])
  /* Scrolling a hand-widened grid and resizing the panel both move the
     table under the chrome — re-measure so bands/zones/strips stay glued
     to the VISIBLE table edges. The tapped-cell ring is a one-shot
     measurement, so a scroll or resize clears it instead of letting it
     drift off its cell. */
  useEffect(() => {
    const onResize = () => {
      measureChrome()
      setTouchCell(null)
    }
    window.addEventListener('resize', onResize)
    return () => window.removeEventListener('resize', onResize)
  }, [measureChrome])

  const rowLine = dragLine?.axis === 'row' ? dragLine.pos : null
  const colLine = dragLine?.axis === 'col' ? dragLine.pos : null

  const openMenuAt = (state: NonNullable<MenuState>, anchor: HTMLElement) => {
    const rect = anchor.getBoundingClientRect()
    setMenu({
      ...state,
      anchor: {
        x: Math.min(rect.left, Math.max(8, window.innerWidth - 200)),
        top: rect.top,
        bottom: rect.bottom + 6,
      },
    })
  }

  const menuItems: MenuItem[] | null = useMemo(() => {
    if (!menu || menu.kind === 'color') return null
    if (menu.kind === 'table') {
      return [
        {
          key: 'hrow',
          label: 'Header row',
          icon: <IconHeaderRow />,
          toggle: headerRow,
          run: () => typeof tablePos === 'number' && toggleHeaderRow(editor, tablePos),
        },
        {
          key: 'hcol',
          label: 'Header column',
          icon: <IconHeaderCol />,
          toggle: headerCol,
          run: () => typeof tablePos === 'number' && toggleHeaderColumn(editor, tablePos),
        },
        { key: 'sep-1', sep: true },
        {
          key: 'color',
          label: 'Color',
          icon: <IconPalette />,
          sub: true,
          run: () => setMenu({ kind: 'color', scope: 'table', anchor: menu.anchor }),
        },
        { key: 'sep-2', sep: true },
        {
          key: 'del',
          label: 'Delete table',
          icon: <IconTrash />,
          danger: true,
          run: () => deleteNode(),
        },
      ]
    }
    if (menu.kind === 'row') {
      return [
        {
          key: 'above',
          label: 'Insert above',
          icon: <IconRowAbove />,
          run: () =>
            typeof tablePos === 'number' && insertRowNear(editor, tablePos, menu.index, false),
        },
        {
          key: 'below',
          label: 'Insert below',
          icon: <IconRowBelow />,
          run: () =>
            typeof tablePos === 'number' && insertRowNear(editor, tablePos, menu.index, true),
        },
        { key: 'sep-1', sep: true },
        {
          key: 'dup',
          label: 'Duplicate row',
          icon: <IconDuplicate />,
          run: () => typeof tablePos === 'number' && duplicateRow(editor, tablePos, menu.index),
        },
        {
          key: 'mup',
          label: 'Move up',
          icon: <IconMoveUp />,
          disabled: menu.index === 0,
          run: () =>
            typeof tablePos === 'number' && moveRow(editor, tablePos, menu.index, menu.index - 1),
        },
        {
          key: 'mdown',
          label: 'Move down',
          icon: <IconMoveDown />,
          disabled: menu.index >= rowCount - 1,
          run: () =>
            typeof tablePos === 'number' && moveRow(editor, tablePos, menu.index, menu.index + 2),
        },
        { key: 'sep-2', sep: true },
        {
          key: 'color',
          label: 'Color',
          icon: <IconPalette />,
          sub: true,
          run: () => setMenu({ kind: 'color', scope: { row: menu.index }, anchor: menu.anchor }),
        },
        { key: 'sep-3', sep: true },
        {
          key: 'del',
          label: 'Delete row',
          icon: <IconTrash />,
          danger: true,
          disabled: rowCount <= 1,
          run: () => typeof tablePos === 'number' && deleteRow(editor, tablePos, menu.index),
        },
      ]
    }
    return [
      {
        key: 'left',
        label: 'Insert left',
        icon: <IconColLeft />,
        run: () => addColumnLeftOf(menu.index),
      },
      {
        key: 'right',
        label: 'Insert right',
        icon: <IconColRight />,
        run: () => addColumnRightOf(menu.index),
      },
      { key: 'sep-1', sep: true },
      {
        key: 'dup',
        label: 'Duplicate column',
        icon: <IconDuplicate />,
        run: () => duplicateColAt(menu.index),
      },
      {
        key: 'mleft',
        label: 'Move left',
        icon: <IconMoveLeft />,
        disabled: menu.index === 0,
        run: () =>
          typeof tablePos === 'number' &&
          moveColumn(editor, tablePos, menu.index, menu.index - 1),
      },
      {
        key: 'mright',
        label: 'Move right',
        icon: <IconMoveRight />,
        disabled: menu.index >= colCount - 1,
        run: () =>
          typeof tablePos === 'number' && moveColumn(editor, tablePos, menu.index, menu.index + 2),
      },
      { key: 'sep-2', sep: true },
      {
        key: 'color',
        label: 'Color',
        icon: <IconPalette />,
        sub: true,
        run: () => setMenu({ kind: 'color', scope: { col: menu.index }, anchor: menu.anchor }),
      },
      { key: 'sep-3', sep: true },
      {
        key: 'del',
        label: 'Delete column',
        icon: <IconTrash />,
        danger: true,
        disabled: colCount <= 1,
        run: () => typeof tablePos === 'number' && deleteColumn(editor, tablePos, menu.index),
      },
    ]
  }, [
    menu,
    headerRow,
    headerCol,
    tablePos,
    editor,
    deleteNode,
    rowCount,
    colCount,
    addColumnLeftOf,
    addColumnRightOf,
    duplicateColAt,
  ])

  const applyColor = (shade: CellShade | null) => {
    if (typeof tablePos !== 'number' || !menu || menu.kind !== 'color') return
    setCellsBackground(editor, tablePos, menu.scope, shade)
    setMenu(null)
  }


  /* ── OWN column-resize drag ────────────────────────────────────────────
     prosemirror-tables' plugin drag is replaced by this view-owned drag:
     the dragged column follows the pointer between MIN_COL_WIDTH and
     MAX_COL_WIDTH — it MAY grow the table far past the panel on purpose
     (large tables are allowed) and the block's horizontal scroll keeps
     everything inside the page. No other column ever moves. Live feedback
     patches the <colgroup> we own; release commits one width to every
     cell of the column and marks the table hand-widened (`handFit`). */
  const colHandleDown = (
    index: number,
    originLeft: number,
    event: React.PointerEvent<HTMLDivElement>
  ) => {
    if (event.button !== 0) return
    event.preventDefault()
    event.stopPropagation()
    if (typeof tablePos !== 'number') return
    const wrap = wrapperRef.current
    const table = contentTable()
    if (!wrap || !table) return
    const colgroup = table.querySelector(':scope > colgroup')
    const colEls = colgroup ? (Array.from(colgroup.children) as HTMLElement[]) : []
    const widths = colEls.map((col) => parseFloat(col.style.width) || 0)
    const startWidth = widths[index] ?? 0
    if (!startWidth) return // unpinned — ensureFixedWidths runs on the next hover
    const otherTotal = widths.reduce((sum, width) => sum + width, 0) - startWidth
    // Large tables are ALLOWED: the column may grow past the panel — the
    // block's horizontal scroll keeps the grid inside the page.
    const max = Math.max(wrap.clientWidth, MAX_COL_WIDTH)
    const startX = event.clientX
    const drag = { col: index, startX, startWidth, width: startWidth, max, otherTotal, originLeft }
    resizeRef.current = drag
    setResize({ col: index, width: startWidth, originLeft })
    document.body.classList.add('note-table-resizing')

    const onMove = (move: PointerEvent) => {
      const live = resizeRef.current
      if (!live) return
      const raw = live.startWidth + (move.clientX - live.startX)
      const width = Math.min(Math.max(raw, MIN_COL_WIDTH), live.max)
      live.width = width
      setResize((current) => (current ? { ...current, width } : current))
      // Live feedback: patch OUR colgroup + the table box; nothing else moves.
      const liveTable = contentTable()
      const liveGroup = liveTable?.querySelector(':scope > colgroup')
      const colEl = liveGroup?.children[live.col] as HTMLElement | undefined
      if (colEl) colEl.style.width = `${width}px`
      if (liveTable) liveTable.style.width = `${live.otherTotal + width}px`
    }
    const onUp = () => {
      document.removeEventListener('pointermove', onMove)
      document.removeEventListener('pointerup', onUp)
      document.body.classList.remove('note-table-resizing')
      const done = resizeRef.current
      resizeRef.current = null
      setResize(null)
      if (done && typeof tablePos === 'number' && done.width !== done.startWidth) {
        // The user owns the widths now (`handFit` persists across reloads):
        // no auto re-fit shrinks this table — a wider grid scrolls instead.
        setColumnWidth(editor, tablePos, done.col, done.width, true)
      }
    }
    document.addEventListener('pointermove', onMove)
    document.addEventListener('pointerup', onUp)
  }

  /* The resize handle rides the ACTIVE column's right border; while a
     drag is live it stays on the dragged column at the CURRENT width. */
  const handleCol = resize ? resize.col : hoverCol
  const handleLeft = resize
    ? resize.originLeft + resize.width - 5
    : colBox
      ? colBox.left + colBox.width - 5
      : null

  /* ── visible-area clamps for a hand-widened (scrollable) grid ─────────
     Chrome that anchors to the TABLE's edges must PARK at the panel edge
     or HIDE when its anchor scrolls out of view — nothing may render
     outside the block, even though the wrapper itself does not clip. */
  const wrapW = gridBox?.wrapW ?? null
  const visibleSpan = (left: number, width: number): { left: number; width: number } => {
    if (wrapW === null) return { left, width }
    const from = Math.max(0, left)
    const to = Math.min(wrapW, left + width)
    return { left: from, width: Math.max(0, to - from) }
  }
  const selRowBand =
    selected?.axis === 'row' && selRowBox && gridBox
      ? {
          ...visibleSpan(gridBox.left, gridBox.width),
          top: selRowBox.top,
          height: selRowBox.height,
        }
      : null
  const selColBand =
    selected?.axis === 'col' && selColBox ? visibleSpan(selColBox.left, selColBox.width) : null
  const colLineVisible = colLine !== null && (wrapW === null || (colLine >= 0 && colLine <= wrapW))
  const colLineClamped =
    colLine !== null && gridBox
      ? Math.min(Math.max(colLine, 0), Math.max(0, gridBox.wrapW - 2))
      : colLine
  const handleLeftClamped =
    handleLeft !== null && gridBox
      ? Math.min(handleLeft, Math.max(0, gridBox.wrapW - 12))
      : handleLeft
  /* While a wide grid is scrolled, the hovered column may be out of view —
     the handle hides with it (a live drag always keeps the handle). */
  const handleColVisible =
    resize !== null || (colBox !== null && visibleSpan(colBox.left, colBox.width).width > 4)
  /* The add-column strip rides the table's real right edge; a scrolled
     wide grid parks it inside the wrapper's right gutter. */
  const addColLeft = gridBox
    ? Math.min(gridBox.left + gridBox.width + 6, Math.max(2, gridBox.wrapW - 30))
    : null
  /* The New-row bar spans the table's VISIBLE width, flush with the
     table's left edge (gridBox.left is wrapper-relative; the bar is in
     flow inside the padded wrapper, so the gutter padding is its zero). */
  const addRowLeft = gridBox ? Math.max(0, gridBox.left - GUTTER_LEFT) : null
  const addRowWidth = gridBox
    ? Math.max(
        0,
        Math.min(gridBox.width, gridBox.wrapW - GUTTER_RIGHT - Math.max(0, gridBox.left))
      )
    : null

  /* ── zone geometry (the tiny-line → ⋮⋮ reveal) ─────────────────────
     The zone is the HIT strip (gutter + a small overhang onto the grid,
     so cells stay clickable); its idle state is ONE tiny line and hovering
     it swaps the line for the grip IN PLACE. The line and the grip sit
     CENTERED ON the table's border itself — the row line on the table's
     LEFT border, the column line ON the top border (never floating above
     or beside the grid): the marker IS the border it belongs to. */
  const rowZoneBox =
    rowBox && gridBox
      ? (() => {
          const height = Math.max(rowBox.height, 44)
          const top = rowBox.top + (rowBox.height - height) / 2
          const left = Math.max(2, gridBox.left - GUTTER_LEFT + 2)
          return { top, left, height, borderX: gridBox.left }
        })()
      : null
  const colZoneBox =
    colBox && gridBox
      ? (() => {
          const width = Math.max(colBox.width, 44)
          const center = colBox.left + colBox.width / 2
          let left = center - width / 2
          const minLeft = 24 // never crowd the corner handle's gutter
          const maxLeft = Math.max(minLeft, gridBox.wrapW - GUTTER_RIGHT - width + 10)
          left = Math.min(Math.max(left, minLeft), maxLeft)
          const top = Math.max(0, gridBox.top - GUTTER_TOP + 2)
          return { top, left, width, borderY: gridBox.top }
        })()
      : null
  const rowZone =
    !touchUI &&
    resize === null &&
    rowZoneBox !== null &&
    activeRow !== null &&
    (hoverRow !== null || rowZoneIndex !== null)
      ? { index: activeRow, box: rowZoneBox, open: rowZoneIndex !== null }
      : null
  const colZone =
    !touchUI &&
    resize === null &&
    colZoneBox !== null &&
    activeCol !== null &&
    (hoverCol !== null || colZoneIndex !== null)
      ? { index: activeCol, box: colZoneBox, open: colZoneIndex !== null }
      : null
  /* Block-level affordances (corner dots, faint ＋ glyphs) show while the
     pointer is anywhere on the block, or a menu keeps it warm. */
  const blockHot = hovered || menu !== null

  /* Touch: a cell tap marks the ACTIVE cell (ring) and floats the
     Row/Column/Table toolbar — mobile's answer to the hover grips. */
  const onGridClick = (event: React.MouseEvent) => {
    if (!touchUI) return
    const target = event.target as Element
    const cell = target.closest('th, td')
    const tr = target.closest('tr')
    const wrap = wrapperRef.current
    if (!cell || !tr || !wrap) return
    const rows = bodyRows()
    const rowIndex = rows.indexOf(tr as HTMLElement)
    const colIndex = cell.parentElement
      ? Array.from(cell.parentElement.children).indexOf(cell as HTMLElement)
      : -1
    if (rowIndex < 0 || colIndex < 0 || colIndex >= colCount) return
    const wrapRect = wrap.getBoundingClientRect()
    const rect = cell.getBoundingClientRect()
    setTouchCell({
      row: rowIndex,
      col: colIndex,
      box: {
        top: rect.top - wrapRect.top,
        left: rect.left - wrapRect.left,
        width: rect.width,
        height: rect.height,
      },
    })
  }
  /* Tapping outside the block (or opening the menu) drops the active-cell
     ring; the menu itself is portaled to body, so it is excluded. */
  useEffect(() => {
    if (!touchCell) return
    const onDown = (event: PointerEvent) => {
      const target = event.target as Element | null
      if (!target) return
      if (wrapperRef.current?.contains(target)) return
      if (target.closest('.note-table-pop')) return
      setTouchCell(null)
    }
    document.addEventListener('pointerdown', onDown, true)
    return () => document.removeEventListener('pointerdown', onDown, true)
  }, [touchCell])

  return (
    <NodeViewWrapper
      ref={wrapperRef}
      className={`note-table-block${touchUI ? ' is-touch' : ''}`}
      onMouseEnter={onWrapperEnter}
      onMouseLeave={onWrapperLeave}
      onMouseOver={onOver}
      onMouseDown={onGridMouseDown}
    >
      {/* ── corner handle → the table menu. Faint six-dots while the block
          is hot (no button look, no shadow — quiet), a real button on its
          own hover. Touch skips it: the cell toolbar carries the menu. */}
      {!touchUI && blockHot && (
        <button
          type="button"
          className="note-table-tgrip"
          contentEditable={false}
          aria-label="Table menu"
          title="Table options"
          onPointerDown={(event) => event.stopPropagation()}
          onClick={(event) => openMenuAt({ kind: 'table' }, event.currentTarget)}
        >
          <GripGlyph />
        </button>
      )}

      {/* Horizontal scroll containment — a hand-widened grid scrolls
          INSIDE the block, so it can never render outside the page or the
          panel. The hover chrome lives OUTSIDE this scroller (node-view
          children of the wrapper) and keeps its exact behaviour on
          fitting tables. The scrollbar itself is hidden (notes.css):
          wide grids scroll by wheel/trackpad/touch, and no dead scrollbar
          strip can wedge itself between the grid and the New-row bar. */}
      <div
        className="note-table-scroller"
        onScroll={() => {
          measureChrome()
          setTouchCell(null)
        }}
        onClick={onGridClick}
      >
        <NodeViewContent<'table'>
          as="table"
          className="note-table-grid"
          style={{ whiteSpace: 'normal' }}
        />
      </div>

      {/* ── ROW zone — the hit strip hugging the table's LEFT edge.
          Idle: ONE tiny vertical line centered exactly ON the table's left
          border, vertically centered on the hovered row (that is ALL a
          plain grid hover ever shows). Hover the strip and the line swaps
          IN PLACE for the ⋮⋮ grip — the grip straddles the border where the
          line was: no jump, no travel. The zone is inside the wrapper's own
          padding, so the pointer never leaves the block and the grip can
          not flicker away. Drag: reorder · click: select the row (menu) ·
          ⇧click: extend. */}
      {rowZone && (
        <div
          className={`note-table-zone is-row${rowZone.open ? ' is-open' : ''}`}
          contentEditable={false}
          style={{
            top: rowZone.box.top,
            left: rowZone.box.left,
            height: rowZone.box.height,
            width: ZONE_BAND,
          }}
          onMouseEnter={() => {
            keepReveal()
            setRowReveal(rowZone.index)
          }}
          onMouseLeave={scheduleRevealClear}
        >
          <span
            className="note-table-zoneline is-row"
            aria-hidden="true"
            style={{ left: rowZone.box.borderX - rowZone.box.left - 1.5 }}
          />
          <button
            type="button"
            className="note-table-grip is-row"
            contentEditable={false}
            aria-label="Row options"
            title="Drag to move · Click for row options"
            style={{ left: rowZone.box.borderX - rowZone.box.left - GRIP_W / 2 }}
            onPointerDown={(event) => rowGripDown(rowZone.index, event)}
            onClick={(event) => {
              if (suppressNextGripClick.current) {
                suppressNextGripClick.current = false
                return
              }
              setSelected((current) =>
                extendGroupSelection(current, 'row', rowZone.index, event.shiftKey)
              )
              openMenuAt({ kind: 'row', index: rowZone.index }, event.currentTarget)
            }}
          >
            <GripGlyph />
          </button>
        </div>
      )}

      {/* ── COLUMN zone — the hit strip hugging the table's TOP edge,
          centered on the hovered column. Idle: ONE tiny horizontal line
          sitting exactly ON the table's top border. Hover the strip and it
          swaps IN PLACE for the ⋮⋮ grip, straddling the border. */}
      {colZone && (
        <div
          className={`note-table-zone is-col${colZone.open ? ' is-open' : ''}`}
          contentEditable={false}
          style={{ top: colZone.box.top, left: colZone.box.left, width: colZone.box.width, height: ZONE_BAND }}
          onMouseEnter={() => {
            keepReveal()
            setColReveal(colZone.index)
          }}
          onMouseLeave={scheduleRevealClear}
        >
          <span
            className="note-table-zoneline is-col"
            aria-hidden="true"
            style={{ top: colZone.box.borderY - colZone.box.top - 1.5 }}
          />
          <button
            type="button"
            className="note-table-grip is-col"
            contentEditable={false}
            aria-label="Column options"
            title="Drag to move · Click for column options"
            style={{ top: colZone.box.borderY - colZone.box.top - GRIP_H / 2 }}
            onPointerDown={(event) => colGripDown(colZone.index, event)}
            onClick={(event) => {
              if (suppressNextGripClick.current) {
                suppressNextGripClick.current = false
                return
              }
              setSelected((current) =>
                extendGroupSelection(current, 'col', colZone.index, event.shiftKey)
              )
              openMenuAt({ kind: 'col', index: colZone.index }, event.currentTarget)
            }}
          >
            <GripGlyph />
          </button>
        </div>
      )}

      {/* ── column-resize handle — a 10px band riding the ACTIVE column's
          right border. Quiet by design: NOTHING shows on a plain column
          hover; the pill and the blue guide line light only when the
          pointer is ON the border itself (or mid-drag). Dragging moves
          ONLY that column and may grow it far past the panel — the scroll
          keeps it inside the page; the handle parks at the panel edge
          while the border runs past it. */}
      {(hovered || resize !== null) &&
        handleCol !== null &&
        handleLeft !== null &&
        handleColVisible &&
        gridBox &&
        !touchUI && (
          <div
            className={`note-table-colhandle${resize ? 'is-resizing' : ''}`}
            contentEditable={false}
            style={{ left: handleLeftClamped ?? 0, top: gridBox.top, height: gridBox.height }}
            onPointerDown={(event) =>
              colHandleDown(handleCol, resize ? resize.originLeft : (colBox?.left ?? 0), event)
            }
          />
        )}

      {/* Group selection bands — ONE light-blue band + one group border
          across the whole row / column RANGE (never per-cell highlights);
          they hug the TABLE's edges, and while a wide grid is scrolled
          they clamp to the visible panel instead of spilling outside. */}
      {selRowBand && selRowBand.width > 2 && (
        <div
          className="note-table-band is-row"
          style={{
            top: selRowBand.top,
            height: selRowBand.height,
            left: selRowBand.left,
            width: selRowBand.width,
          }}
          contentEditable={false}
          aria-hidden="true"
        />
      )}
      {selColBand && selColBand.width > 2 && (
        <div
          className="note-table-band is-col"
          style={{
            left: selColBand.left,
            width: selColBand.width,
            ...(gridBox ? { top: gridBox.top, height: gridBox.height } : {}),
          }}
          contentEditable={false}
          aria-hidden="true"
        />
      )}

      {/* ── right ＋ strip — one more column. ANCHORED TO the table's real
          right edge (measured), parked inside the wrapper's right gutter
          while a wide grid is scrolled. Ghost glyph: invisible until the
          block is hovered, full on strip hover. Click: one column · drag
          right: many. On touch it is always visible — a tap target. */}
      {gridBox && addColLeft !== null && (
        <div
          className="note-table-addcol"
          contentEditable={false}
          style={{ top: gridBox.top, height: gridBox.height, left: addColLeft }}
          role="button"
          aria-label="Add column"
          title="Click: add a column · Drag right: add more · Drag left: remove empty columns"
          onPointerDown={onAddColPointerDown}
        >
          <span className="note-table-addcol-plus">
            <PlusGlyph />
          </span>
          {addColsLive !== 0 && (
            <span className="note-table-addcol-count">
              {addColsLive > 0 ? `+${addColsLive}` : `−${-addColsLive}`}
            </span>
          )}
        </div>
      )}

      {/* ── the New-row bar — the quiet centered “＋ New row” affordance:
          the 28px line under the grid is ALWAYS reserved (hover never
          shifts the page below the table); the ＋ pill and the hint fade in
          on hover, the wash arrives on the bar's own hover. Click: one row
          at the bottom · drag down: many · drag up: remove empty trailing
          rows. Always rendered — on touch it is the always-visible add
          affordance. */}
      <div
        className="note-table-addrow"
        contentEditable={false}
        onPointerDown={onAddPointerDown}
        role="button"
        aria-label="Add row"
        title="Click: add a row · Drag down: add more · Drag up: remove empty rows"
        style={
          gridBox && addRowWidth !== null && addRowLeft !== null
            ? { width: addRowWidth, marginLeft: addRowLeft }
            : undefined
        }
      >
        <span className="note-table-addrow-plus">
          <PlusGlyph />
        </span>
        <span className="note-table-addrow-hint">New row</span>
        {addRowsLive !== 0 && (
          <span className="note-table-addrow-count">
            {addRowsLive > 0 ? `+${addRowsLive}` : `−${-addRowsLive}`}
          </span>
        )}
      </div>

      {/* Drag insertion line (row/col reorder) — smooth, rounded, halo. */}
      {rowLine !== null && (
        <div
          className="note-table-dragline is-row"
          style={{ top: rowLine }}
          contentEditable={false}
        />
      )}
      {colLineVisible && colLineClamped !== null && (
        <div
          className="note-table-dragline is-col"
          style={{ left: colLineClamped }}
          contentEditable={false}
        />
      )}

      {/* ── touch chrome: the tapped cell's ring + the Row/Column/Table
          toolbar. This is the full mobile story — every menu the desktop
          grips open, sized for a thumb. */}
      {touchUI && touchCell && (
        <>
          <div
            className="note-table-cellring"
            style={{
              top: touchCell.box.top,
              left: touchCell.box.left,
              width: touchCell.box.width,
              height: touchCell.box.height,
            }}
            contentEditable={false}
            aria-hidden="true"
          />
          <div className="note-table-touchbar" contentEditable={false} role="toolbar" aria-label="Table tools">
            <button
              type="button"
              onClick={(event) => openMenuAt({ kind: 'row', index: touchCell.row }, event.currentTarget)}
            >
              Row
            </button>
            <button
              type="button"
              onClick={(event) => openMenuAt({ kind: 'col', index: touchCell.col }, event.currentTarget)}
            >
              Column
            </button>
            <button
              type="button"
              aria-label="Table options"
              onClick={(event) => openMenuAt({ kind: 'table' }, event.currentTarget)}
            >
              <svg width="13" height="13" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                <circle cx="5" cy="12" r="1.7" />
                <circle cx="12" cy="12" r="1.7" />
                <circle cx="19" cy="12" r="1.7" />
              </svg>
            </button>
          </div>
        </>
      )}

      {/* ── popovers — portaled to <body>, clamped to the viewport. */}
      {menu && menu.kind !== 'color' && menuItems && (
        <TablePopover anchor={menu.anchor}>
          {menuItems.map((item) =>
            'sep' in item ? (
              <div key={item.key} className="note-table-pop-sep" role="separator" />
            ) : (
              <button
                key={item.key}
                type="button"
                role="menuitem"
                className={`note-table-pop-row${item.danger ? ' is-danger' : ''}${item.toggle ? ' is-active' : ''}`}
                disabled={item.disabled}
                onClick={() => {
                  item.run()
                  if (!item.sub) setMenu(null)
                }}
              >
                <span className="note-table-pop-icon">{item.icon}</span>
                <span className="note-table-pop-label">{item.label}</span>
                {item.toggle && <IconCheck className="note-table-pop-check" />}
              </button>
            )
          )}
        </TablePopover>
      )}
      {menu && menu.kind === 'color' && (
        <TablePopover anchor={menu.anchor}>
          {CELL_COLORS.map((color) => (
            <button
              key={color.name}
              type="button"
              role="menuitem"
              className="note-table-pop-row is-color"
              onClick={() => applyColor(color.shade === 'default' ? null : color.shade)}
            >
              {color.shade !== 'default' ? (
                <span className="note-table-pop-swatch" data-shade={color.shade} />
              ) : (
                <span className="note-table-pop-swatch is-clear">
                  <svg
                    width="10"
                    height="10"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth={2.4}
                    strokeLinecap="round"
                    aria-hidden="true"
                  >
                    <path d="M5 12h14" />
                  </svg>
                </span>
              )}
              <span className="note-table-pop-label">{color.name}</span>
            </button>
          ))}
        </TablePopover>
      )}
    </NodeViewWrapper>
  )
}

/* ── schema ───────────────────────────────────────────────────────────────
   Cells are TEXT-ONLY: paragraphs carrying any inline marks (bold,
   italic, underline, strike, link, code, text color, highlight) and text
   alignment. NO block module can live inside a table — the schema refuses
   it, so “turn into” options no-op and pasted blocks degrade to text.
   The normalizer plugin below is the safety net for paths that skip
   validation (input rules, old documents). */
const CELL_CONTENT = 'paragraph+'

const cellBackgroundAttribute = {
  background: {
    // Shade NAME ("gray", "blue"…) — notes.css maps it to --note-cellbg-*.
    // Legacy docs may carry a hex; it keeps rendering via the inline style.
    default: null,
    parseHTML: (element: HTMLElement) => {
      const raw = element.getAttribute('data-cell-bg')
      if (!raw) return null
      return /^#[0-9a-f]{3,8}$/i.test(raw) ? raw : raw.toLowerCase()
    },
    renderHTML: (attributes: Record<string, unknown>) => {
      if (!attributes.background) return {}
      const value = String(attributes.background)
      if (/^#[0-9a-f]{3,8}$/i.test(value)) {
        return {
          'data-cell-bg': value,
          style: `background-color: ${value}`,
        }
      }
      return { 'data-cell-bg': value.toLowerCase() }
    },
  },
}

export const SimpleTable = Table.extend({
  addOptions() {
    return {
      HTMLAttributes: { class: 'note-table' },
      /* The plugin's columnResizing drag is OFF — the node view owns the
         drag so it can ALLOW LARGE tables (wider grids scroll inside the
         block). The colgroup the view keeps as the table's first child is
         still fully ours. */
      resizable: false,
      renderWrapper: false,
      handleWidth: 8,
      cellMinWidth: 25,
      lastColumnResizable: true,
      allowTableNodeSelection: false,
      View: null, // the React node view below owns the DOM
    }
  },

  addAttributes() {
    return {
      ...(this.parent?.() ?? {}),
      /* Set ONCE when the user hand-widens a column: from then on the
         table OWNS its widths — no auto re-fit shrinks the grid back; a
         wider grid scrolls inside the block instead. Lives in the doc
         JSON, so it survives reloads (and undo restores it with the
         widths it belongs to). */
      handFit: {
        default: false,
        parseHTML: (element: HTMLElement) => element.getAttribute('data-hand-fit') === 'true',
        renderHTML: (attributes: Record<string, unknown>) =>
          attributes.handFit ? { 'data-hand-fit': 'true' } : {},
      },
    }
  },

  addNodeView() {
    return ReactNodeViewRenderer(SimpleTableView, { contentDOMElementTag: 'tbody' })
  },

  addProseMirrorPlugins() {
    return [
      ...(this.parent?.() ?? []),
      /* Text-only cells, enforced: any non-paragraph block inside a cell is
         converted to a paragraph with its text on the next transaction.
         Fixes are collected, then applied LAST→FIRST so earlier positions
         stay valid in one pass. */
      new Plugin({
        key: new PluginKey('tableCellTextOnly'),
        appendTransaction: (transactions, _oldState, newState) => {
          if (!transactions.some((tr) => tr.docChanged)) return null
          const paragraphType = newState.schema.nodes.paragraph
          const fixes: Array<{ from: number; to: number; paragraph: ReturnType<typeof paragraphType.create> }> = []
          newState.doc.descendants((node, pos) => {
            if (node.type.name !== 'tableCell' && node.type.name !== 'tableHeader') return
            node.forEach((child, offset) => {
              if (child.type.name === 'paragraph') return
              const text = child.textContent
              fixes.push({
                from: pos + 1 + offset,
                to: pos + 1 + offset + child.nodeSize,
                paragraph: paragraphType.create(
                  null,
                  text ? [newState.schema.text(text)] : undefined
                ),
              })
            })
          })
          if (fixes.length === 0) return null
          const tr = newState.tr
          for (let index = fixes.length - 1; index >= 0; index -= 1) {
            const fix = fixes[index]
            tr.replaceWith(fix.from, fix.to, fix.paragraph)
          }
          return tr
        },
      }),
    ]
  },
})

export const SimpleTableRow = TableRow.extend({
  name: 'tableRow',
})

export const SimpleTableCell = TableCell.extend({
  name: 'tableCell',
  content: CELL_CONTENT,
  addAttributes() {
    return { ...this.parent?.(), ...cellBackgroundAttribute }
  },
})

export const SimpleTableHeader = TableHeader.extend({
  name: 'tableHeader',
  content: CELL_CONTENT,
  addAttributes() {
    return { ...this.parent?.(), ...cellBackgroundAttribute }
  },
})

/** Builds the JSON for an empty simple table (used by seeds/tests). */
export function buildSimpleTableJSON(
  rows: number,
  cols: number
): {
  type: 'table'
  content: unknown[]
} {
  const makeRow = (header: boolean) => ({
    type: 'tableRow',
    content: Array.from({ length: cols }, () => ({
      type: header ? 'tableHeader' : 'tableCell',
      content: [{ type: 'paragraph' }],
    })),
  })
  return {
    type: 'table',
    content: Array.from({ length: Math.max(1, rows) }, (_, index) => makeRow(index === 0)),
  }
}

