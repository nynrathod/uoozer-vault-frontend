
import { Fragment, type Node as PMNode } from '@tiptap/pm/model'
import {
  NodeViewContent,
  NodeViewWrapper,
  ReactNodeViewRenderer,
  type NodeViewProps,
} from '@tiptap/react'
import {
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type PointerEvent as ReactPointerEvent,
} from 'react'
import { Trash2 } from 'lucide-react'
import { useTouchUI } from '../touchUI'

const COUNT_CHOICES = [2, 3, 4, 5]
const MIN_COLUMN_WIDTH = 20
const WIDTHS_TOTAL = 100
const HOVER_GRACE_MS = 160 // grace after leaving the wrapper before chrome hides

/* ── Width math (pure) ──────────────────────────────────────────────────── */

/** Equal percent split of `count` tracks; remainder lands on the last ones. */
export function equalWidths(count: number): number[] {
  const n = Math.max(1, Math.floor(count))
  const base = Math.floor(WIDTHS_TOTAL / n)
  const remainder = WIDTHS_TOTAL - base * n
  return Array.from({ length: n }, (_, index) => base + (index >= n - remainder ? 1 : 0))
}

/**
 * Migration: stored widths only count when there is one per column and the
 * sum still lands near 100 — otherwise fall back to an equal split of the
 * actual child count.
 */
export function normalizeWidths(raw: unknown, count: number): number[] {
  if (count <= 0) return []
  const list = Array.isArray(raw) ? raw : []
  const widths: number[] = []
  for (const item of list) {
    if (typeof item === 'number' && Number.isFinite(item) && item > 0) widths.push(item)
  }
  if (widths.length === count) {
    const total = widths.reduce((sum, value) => sum + value, 0)
    if (Math.abs(total - WIDTHS_TOTAL) <= 2) return widths
  }
  return equalWidths(count)
}

/** Parses `data-widths="28,44,28"`; anything malformed migrates instead. */
export function parseWidthsAttribute(raw: string | null): number[] | null {
  if (!raw) return null
  const widths: number[] = []
  for (const part of raw.split(',')) {
    const value = Number(part.trim())
    if (!Number.isFinite(value) || value <= 0 || value > 100) return null
    widths.push(Math.round(value))
  }
  return widths.length > 0 ? widths : null
}

/** Real column count of a parsed `div[data-type="columns"]` element. */
export function columnsChildCountFromElement(element: Element): number {
  const direct = element.querySelectorAll(':scope > [data-type="column"]').length
  if (direct > 0) return direct
  const parsed = Number(element.getAttribute('data-count'))
  return parsed >= 2 && parsed <= 5 ? parsed : 2
}

/** Live drag state: move the pair beside `rule`, clamped to the 20% minimum. */
function withPair(base: number[], rule: number, left: number, right: number): number[] {
  const out = base.slice()
  out[rule] = left
  out[rule + 1] = right
  return out
}

/** Cumulative boundary percents — one per rule (n−1 rules for n columns). */
function cumulativeBoundaries(widths: number[]): number[] {
  const out: number[] = []
  let acc = 0
  for (let index = 0; index < widths.length - 1; index += 1) {
    acc += widths[index]
    out.push(acc)
  }
  return out
}

/** Rounds to integers and forces the sum back to exactly 100. */
function intFitTo100(widths: number[]): number[] {
  const n = widths.length
  if (n === 0) return widths
  const min = Math.min(MIN_COLUMN_WIDTH, Math.floor(WIDTHS_TOTAL / n))
  const out = widths.map((value) => Math.max(min, Math.round(value)))
  let total = out.reduce((sum, value) => sum + value, 0)
  let guard = 0
  while (total !== WIDTHS_TOTAL && guard < 400) {
    guard += 1
    let widest = 0
    for (let index = 1; index < n; index += 1) if (out[index] > out[widest]) widest = index
    if (total > WIDTHS_TOTAL) {
      if (out[widest] <= min) break
      out[widest] -= 1
      total -= 1
    } else {
      out[widest] += 1
      total += 1
    }
  }
  return out
}

/**
 * Release-time finalize — NO snap targets. Notion resizes columns freely,
 * and the old ±4% magnet meant releasing a small drag inside that dead zone
 * snapped the seam straight back to the split it started from: every small
 * adjustment looked like "the resize did nothing". Now each release commits
 * exactly what the drag moved: integers, the dragged pair keeps its total
 * (the partner absorbs the rounding), and EVERY untouched column keeps its
 * width to the unit — resizes never ripple into other tracks.
 */
export function commitWidths(widths: number[], rule: number): number[] {
  const out = widths.slice()
  if (rule < 0 || rule + 1 >= out.length) return intFitTo100(out)
  const total = out.reduce((sum, value) => sum + value, 0)
  if (Math.abs(total - WIDTHS_TOTAL) > 0.5) return intFitTo100(out)
  const pairTotal = out[rule] + out[rule + 1]
  const min = Math.min(MIN_COLUMN_WIDTH, Math.floor(WIDTHS_TOTAL / out.length))
  const left = Math.max(min, Math.min(Math.round(out[rule]), pairTotal - min))
  out[rule] = left
  out[rule + 1] = pairTotal - left
  return out
}

/* ── The node view ──────────────────────────────────────────────────────── */

function ColumnsViewComponent({
  node,
  editor,
  selected,
  updateAttributes,
  deleteNode,
  getPos,
}: NodeViewProps) {
  const wrapperRef = useRef<HTMLDivElement | null>(null)
  const menuRef = useRef<HTMLDivElement | null>(null)
  const countButtonRef = useRef<HTMLButtonElement | null>(null)
  const dragCleanupRef = useRef<(() => void) | null>(null)
  const [hovered, setHovered] = useState(false)
  const [pinned, setPinned] = useState(false)
  const [menuOpen, setMenuOpen] = useState(false)
  const [dragRule, setDragRule] = useState<number | null>(null)
  const [liveWidths, setLiveWidths] = useState<number[] | null>(null)
  const leaveTimer = useRef<number | null>(null)
  /* Touch is a REACTIVE session store (see touchUI.ts): pointer metadata
     that lies (desktop-mode phones) plus a ≤768px viewport fallback plus a
     first-real-touch upgrade. Guarded for environments without matchMedia
     (SSR, old jsdom harnesses) inside the store itself. */
  const touchUI = useTouchUI()
  /* Tap-to-open chrome on touch: hover never fires on a phone, so a tap
     INSIDE the block lights the toolbar (count menu · distribute · delete)
     and a tap outside closes it — the columns block stays operable on
     mobile instead of owning hidden controls. */
  const [touchOpen, setTouchOpen] = useState(false)
  useEffect(() => {
    if (!touchUI) {
      setTouchOpen(false)
      return
    }
    const onDown = (event: PointerEvent) => {
      const target = event.target as Node | null
      if (!target) return
      setTouchOpen(wrapperRef.current?.contains(target) ?? false)
    }
    document.addEventListener('pointerdown', onDown, true)
    return () => document.removeEventListener('pointerdown', onDown, true)
  }, [touchUI])

  const onWrapperEnter = () => {
    if (leaveTimer.current !== null) window.clearTimeout(leaveTimer.current)
    setHovered(true)
  }
  const onWrapperLeave = () => {
    if (leaveTimer.current !== null) window.clearTimeout(leaveTimer.current)
    leaveTimer.current = window.setTimeout(() => setHovered(false), HOVER_GRACE_MS)
  }
  useEffect(
    () => () => {
      if (leaveTimer.current !== null) window.clearTimeout(leaveTimer.current)
    },
    []
  )

  useEffect(() => {
    return () => {
      dragCleanupRef.current?.()
      document.body.classList.remove('note-col-resizing')
    }
  }, [])

  useEffect(() => {
    if (!menuOpen) return
    const onPointerDown = (event: PointerEvent) => {
      /* Only the menu itself and the count button keep the menu open.
         The old wrapper-wide containment never fired: the popup opened
         upward OVER content above the block, so every "outside" click
         in that covered region landed inside the wrapper — and a click
         into a column was inside too. The menu looked impossible to
         dismiss. Outside now means outside the popup (the count button
         toggles itself through its own onClick). */
      const target = event.target instanceof Node ? event.target : null
      if (!target) return
      if (menuRef.current?.contains(target) || countButtonRef.current?.contains(target)) return
      setMenuOpen(false)
    }
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setMenuOpen(false)
    }
    document.addEventListener('pointerdown', onPointerDown, true)
    document.addEventListener('keydown', onKeyDown)
    return () => {
      document.removeEventListener('pointerdown', onPointerDown, true)
      document.removeEventListener('keydown', onKeyDown)
    }
  }, [menuOpen])

  const childCount = node.childCount
  const widths = normalizeWidths(node.attrs.widths, childCount)
  const shown = liveWidths ?? widths

  /* The track widths live on THIS wrapper as CSS variables — the React-
     owned element React patches in place (never replaces), so the values
     survive every re-render and notes.css maps them onto whatever tracks
     exist right now. */
  const widthVars: CSSProperties = {}
  for (let index = 0; index < Math.max(childCount, 1); index += 1) {
    ;(widthVars as Record<string, string>)[`--note-col-w-${index}`] = String(shown[index] ?? 1)
  }

  const startDrag = (event: ReactPointerEvent<HTMLDivElement>, rule: number) => {
    if (event.button !== 0) return
    const wrapper = wrapperRef.current
    /* Measure the ROW by its own hook class — the tiptap renderer has been
       seen mounting the tracks both directly under .note-col-row and under
       an extra [data-node-view-content-react] box, so querying an
       attribute that may not exist left rowWidth at 0 and the drag dead.
       The class is ours and always there. */
    const row = wrapper?.querySelector('.note-col-row')
    const rowWidth = row instanceof HTMLElement ? row.getBoundingClientRect().width : 0
    if (rowWidth <= 0) return
    const base = shown
    if (rule < 0 || rule + 1 >= base.length) return
    event.preventDefault()
    event.stopPropagation()

    /* A drag from a release the page never saw (pointerup outside the
       window, refused capture, tab blurred mid-drag) can still be holding
       the chrome: frozen width tooltip, is-dragging class, dead seams.
       This press clears it before a new drag arms. */
    dragCleanupRef.current?.()

    const target = event.currentTarget
    const pointerId = event.pointerId
    const startX = event.clientX
    const startLeft = base[rule]
    const startRight = base[rule + 1]
    const pairTotal = startLeft + startRight
    const latest = { left: startLeft, right: startRight }
    let finished = false

    const onMove = (moveEvent: PointerEvent) => {
      if (finished || moveEvent.pointerId !== pointerId) return
      if (pairTotal < MIN_COLUMN_WIDTH * 2) return
      const deltaPct = ((moveEvent.clientX - startX) / rowWidth) * WIDTHS_TOTAL
      const left = Math.min(
        Math.max(startLeft + deltaPct, MIN_COLUMN_WIDTH),
        pairTotal - MIN_COLUMN_WIDTH
      )
      latest.left = left
      latest.right = pairTotal - left
      setLiveWidths(withPair(base, rule, latest.left, latest.right))
    }
    const finish = (commit: boolean) => {
      if (finished) return
      finished = true
      cleanup()
      setDragRule(null)
      setLiveWidths(null)
      document.body.classList.remove('note-col-resizing')
      if (commit) {
        updateAttributes({
          widths: commitWidths(withPair(base, rule, latest.left, latest.right), rule),
          count: base.length,
        })
      }
    }
    const onUp = (upEvent: PointerEvent) => {
      if (upEvent.pointerId !== pointerId) return
      finish(true)
    }
    const onCancel = (cancelEvent: PointerEvent) => {
      if (cancelEvent.pointerId !== pointerId) return
      finish(false)
    }
    /* Any NEW press while this drag is live means the old release was
       lost — a mouse pointerId never changes, so the id cannot tell a
       stuck drag from a fresh grab; whichever pointer presses again, the
       old drag reverts instead of stacking a second one on top
       (capture-phase, so it runs before any React handler). */
    const onNewPress = () => {
      if (finished) return
      finish(false)
    }
    /* Alt-tab / devtools focus loss mid-drag. */
    const onBlur = () => finish(false)
    /* Without pointer capture the browser stops streaming events once the
       pointer leaves the window — a release out there would strand the
       drag, so leaving the window simply reverts it. */
    const onLeaveWindow = () => finish(false)
    const cleanup = () => {
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerup', onUp)
      window.removeEventListener('pointercancel', onCancel)
      document.removeEventListener('pointerdown', onNewPress, true)
      window.removeEventListener('blur', onBlur)
      document.documentElement.removeEventListener('pointerleave', onLeaveWindow)
      dragCleanupRef.current = null
    }

    /* Window listeners own the drag — with capture the events retarget to
       the rule and still bubble to window, without capture they fire on
       whatever is under the pointer and bubble here all the same. */
    window.addEventListener('pointermove', onMove)
    window.addEventListener('pointerup', onUp)
    window.addEventListener('pointercancel', onCancel)
    document.addEventListener('pointerdown', onNewPress, true)
    window.addEventListener('blur', onBlur)

    let captured = false
    try {
      target.setPointerCapture(event.pointerId)
      captured = true
    } catch {
      /* capture is a nicety — the window listeners carry the drag */
    }
    if (!captured) {
      document.documentElement.addEventListener('pointerleave', onLeaveWindow)
    }
    dragCleanupRef.current = cleanup
    setDragRule(rule)
    setLiveWidths(base.slice())
    document.body.classList.add('note-col-resizing')
  }

  const equalize = () => {
    updateAttributes({ widths: equalWidths(childCount), count: childCount })
  }

  /** Re-lays the block to `count` columns: tail columns merge, new ones start empty. */
  const chooseCount = (count: number) => {
    setMenuOpen(false)
    /* Re-picking the count you already have is a NO-OP — a rebuild would
       re-equalize and silently throw away hand-resized widths. The
       distribute button owns "make them equal" now. */
    if (count === childCount) return
    const pos = getPos()
    if (typeof pos !== 'number') return
    const columnType = editor.state.schema.nodes.column
    if (!columnType) return
    const children: PMNode[] = []
    const keep = Math.min(count, childCount)
    for (let index = 0; index < keep; index += 1) children.push(node.child(index))
    if (count < childCount) {
      let merged = Fragment.empty
      for (let index = count - 1; index < childCount; index += 1) {
        merged = merged.append(node.child(index).content)
      }
      const tail =
        merged.childCount > 0 ? columnType.create(null, merged) : columnType.createAndFill()
      if (!tail) return
      children[children.length - 1] = tail
    } else {
      for (let index = childCount; index < count; index += 1) {
        const fresh = columnType.createAndFill()
        if (!fresh) return
        children.push(fresh)
      }
    }
    const next = node.type.create(
      { ...node.attrs, count, widths: equalWidths(count) },
      Fragment.fromArray(children)
    )
    editor.view.dispatch(editor.state.tr.replaceWith(pos, pos + node.nodeSize, next))
  }

  const boundaries = cumulativeBoundaries(shown)
  const chromeVisible = (hovered || selected || pinned || menuOpen || touchOpen) && dragRule === null

  /* Space-separated conditional classes — the block, the dragged seam and
     the active menu row must never concatenate (`note-col-blockis-dragging`)
     so none of the is-* CSS ever applied: mid-drag the dragged seam itself
     went opacity:0 with the rest (line + pill vanished while the tooltip
     stayed), and the menu never marked the current count. */
  return (
    <NodeViewWrapper
      ref={wrapperRef}
      className={`note-columns note-col-block${dragRule !== null ? ' is-dragging' : ''}${
        touchUI && touchOpen ? ' is-touch-open' : ''
      }`}
      style={widthVars}
      data-count={childCount}
      onMouseEnter={onWrapperEnter}
      onMouseLeave={onWrapperLeave}
    >
      {chromeVisible && (
        <div
          className="note-col-toolbar"
          contentEditable={false}
          onMouseEnter={() => setPinned(true)}
          onMouseLeave={() => setPinned(false)}
        >
          <button
            ref={countButtonRef}
            type="button"
            className="note-col-toolbar-count"
            aria-label={`Column layout — ${childCount} columns`}
            title={`${childCount} columns · Change layout`}
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => setMenuOpen((open) => !open)}
          >
            <span className="note-col-toolbar-glyph" aria-hidden="true">
              {Array.from({ length: Math.min(childCount, 5) }, (_, index) => (
                <span key={index} className="note-col-toolbar-bar" />
              ))}
            </span>
            <span className="note-col-toolbar-num">{childCount}</span>
            <svg
              width="8"
              height="8"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth={2.4}
              strokeLinecap="round"
              aria-hidden="true"
            >
              <path d="m6 9 6 6 6-6" />
            </svg>
          </button>
          <button
            type="button"
            className="note-col-toolbar-equal"
            aria-label="Distribute columns evenly"
            title="Distribute columns evenly"
            onMouseDown={(event) => event.preventDefault()}
            onClick={equalize}
          >
            {/* Distribute icon: outer edge bars + a double-headed arrow
                pushing them apart — "make the tracks equal", not a bare
                equals sign the user could read as "align text". */}
            <svg
              className="h-3.5 w-3.5"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth={1.75}
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <path d="M4 5v14" />
              <path d="M20 5v14" />
              <path d="M9.5 12h5" />
              <path d="m12.5 9.5 2.5 2.5-2.5 2.5" />
              <path d="m11.5 9.5-2.5 2.5 2.5 2.5" />
            </svg>
          </button>
          <button
            type="button"
            className="note-col-toolbar-delete"
            aria-label="Delete columns"
            title="Delete columns"
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => deleteNode()}
          >
            <Trash2 className="h-3.5 w-3.5" strokeWidth={1.75} />
          </button>
        </div>
      )}
      {chromeVisible && menuOpen && (
        <div ref={menuRef} className="note-col-menu" contentEditable={false}>
          {COUNT_CHOICES.map((count) => (
            <button
              key={count}
              type="button"
              className={`note-col-menu-item${count === childCount ? ' is-active' : ''}`}
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => chooseCount(count)}
            >
              <span className="note-col-menu-bars" aria-hidden="true">
                {Array.from({ length: count }, (_, index) => (
                  <span key={index} className="note-col-menu-bar" />
                ))}
              </span>
              {count} columns
              <span className="note-col-menu-hint" aria-hidden="true">
                {count === childCount ? '✓' : ''}
              </span>
            </button>
          ))}
        </div>
      )}
      <NodeViewContent className="note-col-row" />
      {dragRule !== null && boundaries[dragRule] !== undefined && (
        <div
          className="note-col-tooltip"
          contentEditable={false}
          style={{
            /* Clamped so a seam near either edge can never push the tooltip
                half-off the canvas. */
            left: `clamp(44px, ${boundaries[dragRule]}%, calc(100% - 44px))`,
          }}
        >
          {shown.map((value) => Math.round(value)).join(' · ')}
        </div>
      )}
      {!touchUI &&
        boundaries.map((boundary, rule) => (
          <div
            key={rule}
            role="separator"
            aria-orientation="vertical"
            className={`note-col-rule${dragRule === rule ? ' is-active' : ''}`}
            style={{ left: `${boundary}%` }}
            contentEditable={false}
            onPointerDown={(event) => startDrag(event, rule)}
          >
            <span className="note-col-handle" aria-hidden="true">
              <svg width="8" height="12" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                <circle cx="9" cy="6" r="2" />
                <circle cx="15" cy="6" r="2" />
                <circle cx="9" cy="12" r="2" />
                <circle cx="15" cy="12" r="2" />
                <circle cx="9" cy="18" r="2" />
                <circle cx="15" cy="18" r="2" />
              </svg>
            </span>
          </div>
        ))}
    </NodeViewWrapper>
  )
}

export const ColumnsView = ColumnsViewComponent

export function columnsNodeView() {
  return ReactNodeViewRenderer(ColumnsViewComponent)
}