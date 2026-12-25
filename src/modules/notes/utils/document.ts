import type { JSONContent } from '@tiptap/core'
import { EMPTY_DOCUMENT } from '../constants'
import type { NoteRecord, NoteView } from '../types'

export function emptyDocument(): JSONContent {
  return structuredClone(EMPTY_DOCUMENT)
}

export function plainTextFromDoc(doc: JSONContent | null | undefined): string {
  const parts: string[] = []
  const walk = (node?: JSONContent) => {
    if (!node) return
    if (node.type === 'text' && node.text) parts.push(node.text)
    const label = node.attrs?.label
    const caption = node.attrs?.caption
    const fileName = node.attrs?.fileName
    const title = node.attrs?.title
    if (typeof label === 'string') parts.push(label)
    if (typeof caption === 'string') parts.push(caption)
    if (typeof fileName === 'string') parts.push(fileName)
    if (typeof title === 'string') parts.push(title)
    node.content?.forEach(walk)
  }
  walk(doc ?? undefined)
  return parts.join(' ').replace(/\s+/g, ' ').trim()
}

export function countWords(text: string): { words: number; minutes: number } {
  const words = text.trim() ? text.trim().split(/\s+/).length : 0
  const minutes = words === 0 ? 0 : Math.max(1, Math.round(words / 200))
  return { words, minutes }
}

/**
 * Single source of truth for list ordering: pinned notes first, then the
 * stable `order` value ascending — new and restored notes take the top slot.
 * Every list and view reads this, so the app can never disagree with itself.
 */
export function compareForDisplay(a: NoteRecord, b: NoteRecord): number {
  if (a.pinned !== b.pinned) return a.pinned ? -1 : 1
  return a.order - b.order
}

export function sortNotesByDisplay(notes: NoteRecord[]): NoteRecord[] {
  return [...notes].sort(compareForDisplay)
}

/**
 * Gives every note a stable order value the first time older saved data
 * (written before `order` existed) is loaded. Falls back to "most recently
 * updated first".
 */
export function withStableOrder(notes: NoteRecord[]): NoteRecord[] {
  if (notes.every((note) => Number.isFinite(note.order))) return notes
  return [...notes]
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
    .map((note, index) => ({ ...note, order: index * 10 }))
}

/** Filter + sort notes for a view, tag and search query. */
export function visibleNotes(
  notes: NoteRecord[],
  view: NoteView,
  tag: string | null,
  query: string
): NoteRecord[] {
  const q = query.trim().toLowerCase()
  return notes
    .filter((note) => {
      if (view === 'trash') {
        if (!note.trashed) return false
      } else if (note.trashed) return false
      if (view === 'starred' && !note.starred) return false
      if (view === 'pinned' && !note.pinned) return false
      if (tag && !note.tags.includes(tag)) return false
      if (!q) return true
      return `${note.title} ${note.plainText} ${note.tags.join(' ')}`.toLowerCase().includes(q)
    })
    .sort(compareForDisplay)
}

/** Counts per view + tag frequency map for the sidebar. */
export function noteCounts(notes: NoteRecord[]) {
  const live = notes.filter((note) => !note.trashed)
  const tags = new Map<string, number>()
  for (const note of live) {
    for (const tag of note.tags) tags.set(tag, (tags.get(tag) ?? 0) + 1)
  }
  return {
    all: live.length,
    starred: live.filter((note) => note.starred).length,
    pinned: live.filter((note) => note.pinned).length,
    trash: notes.length - live.length,
    tags: [...tags.entries()]
      .map(([name, count]) => ({ name, count }))
      .sort((a, b) => a.name.localeCompare(b.name)),
  }
}

/** Route pathname → view. Routes live in @lib/constants.
 *  Segment-based so a trailing note id can ride in the path:
 *  /notes, /notes/<id>, /notes/starred, /notes/starred/<id> … all parse.
 *  (A 32-hex id can never collide with a view name.) */
export function viewFromPath(pathname: string): NoteView {
  for (const segment of pathname.split('/')) {
    if (segment === 'trash') return 'trash'
    if (segment === 'starred') return 'starred'
    if (segment === 'pinned') return 'pinned'
  }
  return 'all'
}

/** Drops session-only video URLs before the document is written to disk. */
export function prepareNotesForStorage(notes: NoteRecord[]): NoteRecord[] {
  const json = JSON.stringify(notes, (key, value) => {
    if (key === 'src' && typeof value === 'string' && value.startsWith('blob:')) return ''
    return value
  })
  return JSON.parse(json) as NoteRecord[]
}

/**
 * BLOCK TYPES REMOVED FROM THE MODULE — they are dropped or degraded
 * when a stored document is loaded so old data can never crash the schema.
 * · 2026-11 cut: mood check, journal prompt, gallery, backlinks, time
 *   capsule (dropped wholesale)
 * · 2026-12 cut: Ask AI + TOC (dropped — pure UI blocks); Equation and
 *   Sticky note degrade to a paragraph with their text; the Sticky board
 *   degrades to one paragraph per sticky so nothing written is lost.
 */
const REMOVED_DROP_TYPES = new Set([
  'moodCheck',
  'journalPrompt',
  'gallery',
  'backlinks',
  'timeCapsule',
  'askAi',
  'tableOfContents',
])

/** Removed block types that degrade into a paragraph keeping their text. */
function removedNodeAsParagraph(node: JSONContent): JSONContent | null {
  const attrs = (node.attrs ?? {}) as Record<string, unknown>
  let text = ''
  if (node.type === 'equation' && typeof attrs.formula === 'string') text = attrs.formula
  if (node.type === 'sticky' && typeof attrs.text === 'string') text = attrs.text
  if (node.type === 'stickyBoard' && Array.isArray(attrs.items)) {
    // One paragraph per sticky: the wall's words survive as plain text.
    const texts = attrs.items
      .map(
        (item) =>
          item && typeof item === 'object' && typeof (item as { text?: unknown }).text === 'string'
            ? (item as { text: string }).text.trim()
            : ''
      )
      .filter((item) => item.length > 0)
    if (texts.length === 0) return null
    return {
      type: 'paragraph',
      content: [{ type: 'text', text: texts.join(' · ') }],
    }
  }
  if (!text.trim()) return null
  return { type: 'paragraph', content: [{ type: 'text', text }] }
}

/**
 * Removed block types that degrade into plain text (mention → “@label”,
 * status pill → its label, date chip → its label).
 */
function removedNodeAsText(node: JSONContent): JSONContent | null {
  const label = node.attrs && typeof node.attrs.label === 'string' ? node.attrs.label : ''
  if (!label) return null
  if (node.type === 'noteMention') return { type: 'text', text: `@${label}` }
  return { type: 'text', text: label }
}

/**
 * Table cells are TEXT-ONLY (paragraphs + inline marks). Cells saved by an
 * older schema that still carry a block (a heading, a list…) are folded
 * into paragraphs here, at load time, so the editor never sees a block
 * the current cell schema refuses.
 */
function textOnlyCell(node: JSONContent): JSONContent {
  if (node.type !== 'tableCell' && node.type !== 'tableHeader') return node
  if (!Array.isArray(node.content)) return node
  const next: JSONContent[] = []
  for (const child of node.content) {
    if (child.type === 'paragraph') {
      next.push(child)
      continue
    }
    const inline = (child.content ?? []).filter(
      (part) => part.type === 'text' || part.type === 'hardBreak'
    )
    const text = plainTextFromDoc(child).trim()
    next.push(
      inline.length > 0
        ? { type: 'paragraph', content: inline }
        : text
          ? { type: 'paragraph', content: [{ type: 'text', text }] }
          : { type: 'paragraph' }
    )
  }
  return { ...node, content: next }
}

/**
 * The attrs-driven table node must NEVER carry zero tableRow children:
 * prosemirror-tables' fixTables treats a row-less table as "zero_sized" and
 * deletes it on the next transaction. Documents saved before the holder-row
 * rule (tables with `content: []`) are healed here by inserting one marked
 * seed row, which the node view keeps invisible.
 */
function healTableRowlessTable(node: JSONContent): JSONContent {
  if (node.type !== 'table') return node
  const content = Array.isArray(node.content) ? node.content : []
  const hasRow = content.some((child) => child.type === 'tableRow')
  if (hasRow) return node
  return {
    ...node,
    content: [
      {
        type: 'tableRow',
        attrs: { seed: true },
        content: [
          { type: 'tableCell', content: [{ type: 'paragraph' }] },
          { type: 'tableCell', content: [{ type: 'paragraph' }] },
        ],
      },
    ],
  }
}

/**
 * Normalizes stored document JSON against the CURRENT block set: removed
 * node types are dropped or degraded to text so `setContent` never meets a
 * schema-unknown type (TipTap throws on those). Pure; returns a new tree.
 */
export function sanitizeDocumentContent(doc: JSONContent | null | undefined): JSONContent {
  if (!doc) return doc ?? { type: 'doc', content: [] }
  const walk = (node: JSONContent): JSONContent | null => {
    if (node.type && REMOVED_DROP_TYPES.has(node.type)) return null
    if (node.type === 'equation' || node.type === 'sticky' || node.type === 'stickyBoard') {
      const degraded = removedNodeAsParagraph(node)
      if (degraded) return degraded
      return null
    }
    if (node.type === 'dateChip' || node.type === 'statusPill' || node.type === 'noteMention') {
      return removedNodeAsText(node)
    }
    if (Array.isArray(node.content)) {
      const next: JSONContent[] = []
      for (const child of node.content) {
        const mapped = walk(child)
        if (mapped) next.push(mapped)
      }
      return textOnlyCell(healTableRowlessTable({ ...node, content: next }))
    }
    return textOnlyCell(healTableRowlessTable(node))
  }
  return walk(doc) ?? { type: 'doc', content: [] }
}

/**
 * Collects (level, text) for every heading — the page outline reads this.
 */
export function headingsFromDoc(
  doc: JSONContent | null | undefined
): { level: number; text: string }[] {
  const out: { level: number; text: string }[] = []
  const walk = (node?: JSONContent) => {
    if (!node) return
    if (node.type === 'heading') {
      const level = Number(node.attrs?.level ?? 1)
      out.push({ level, text: plainTextFromDoc(node) })
    }
    node.content?.forEach(walk)
  }
  walk(doc ?? undefined)
  return out.filter((heading) => heading.text.length > 0)
}
