import type { JSONContent } from '@tiptap/core'

/**
 * Envelope for a note encrypted on this device. The ciphertext and nonce are
 * base64 and the algorithm tag travels with the blob so future ciphers can
 * coexist with old data. The note id is bound INTO the plaintext before
 * sealing, which makes a swapped blob fail to open.
 */
export interface SealedNoteBlob {
  version: 1
  algorithm: 'xchacha20-poly1305'
  ciphertext: string
  nonce: string
}

/** Background tints. Values live in notes.css (§1) as --page-bg-<id>. */
export type PageBackground =
  'default' | 'sand' | 'mist' | 'rose' | 'mint' | 'sky' | 'lilac' | 'night'

export type PageFont = 'sans' | 'serif' | 'mono'
export type PageTextSize = 'small' | 'default' | 'large'

/**
 * The content width — the resize control in the style panel. Three levels,
 * and the SAME measure for every kind: Normal is the classic 700px column,
 * Stretch is a responsive medium that grows with the viewport (larger than
 * Normal, never the whole canvas), Full lets the writing span the canvas.
 */
export type PageWidth = 'normal' | 'medium' | 'full'

/**
 * Page modes. Journal, safe and capsule were removed; any stored record
 * still carrying one of those kinds migrates back to `paper` on load
 * (see coercePageStyle in validation.ts), so old notes keep opening.
 */
export type NoteKind = 'paper' | 'writer' | 'notepad' | 'playful'

export interface PageStyle {
  /** Which note screen this page presents (paper is the default editor). */
  kind: NoteKind
  background: PageBackground
  font: PageFont
  textSize: PageTextSize
  /** Content measure shared by every kind — Normal / Stretch / Full. */
  width: PageWidth
  /** Cover above the title — a preset id (data/covers.ts), a hex band, or
   *  an uploaded image stored as `custom:<data-url>`. */
  cover: string | null
}

export const DEFAULT_PAGE_STYLE: PageStyle = {
  kind: 'paper',
  background: 'default',
  font: 'sans',
  textSize: 'default',
  width: 'normal',
  cover: null,
}

/**
 * Legacy per-note tints (Keep-style) kept ONLY to read old records; the
 * repository migrates them into `pageStyle.background` on load.
 */
export type NoteTint = 'gray' | 'amber' | 'green' | 'blue' | 'purple' | 'pink' | 'red'

/** Maps a legacy tint onto the closest page-style background. */
const TINT_TO_BACKGROUND: Record<NoteTint, PageBackground> = {
  gray: 'mist',
  amber: 'sand',
  green: 'mint',
  blue: 'sky',
  purple: 'lilac',
  pink: 'rose',
  red: 'rose',
}

export function migrateTint(tint: NoteTint | null | undefined): PageBackground {
  return tint ? (TINT_TO_BACKGROUND[tint] ?? 'default') : 'default'
}

/**
 * Shape of records written before page styles existed: the tint lived on the
 * note itself and every other field was optional. Repositories read raw JSON
 * through this type, then migrate it into a full NoteRecord.
 */
export type LegacyNoteRecord = Partial<NoteRecord> & { tint?: unknown }

/* ── The note record ──────────────────────────────────────────────────────── */

/**
 * One note. `folderId` is reserved for a future link into the vault.
 * `order` is a stable list position (smaller floats to the top); new and
 * restored notes take the top slot. Pinned notes always render above the
 * rest. `revision` increments on every persisted change and doubles as the
 * optimistic-concurrency token for the API adapter. `sealed` holds the
 * encrypted envelope once the notes cipher is active. `pageStyle` paints
 * the note canvas (kind · tint · font · size · width · cover).
 */
export interface NoteRecord {
  id: string
  title: string
  tags: string[]
  starred: boolean
  pinned: boolean
  trashed: boolean
  /** Parent note when this note is a child page (sidebar tree + breadcrumb). */
  parentNoteId: string | null
  /** Page icon — an emoji glyph shown in the sidebar and above the title. */
  icon: string | null
  folderId: string | null
  order: number
  content: JSONContent
  plainText: string
  createdAt: string
  updatedAt: string
  revision: number
  sealed: SealedNoteBlob | null
  pageStyle: PageStyle
}

/* ── Views, save states, assistant ────────────────────────────────────────── */

export type NoteView = 'all' | 'starred' | 'pinned' | 'trash'
export type SaveStatus = 'saved' | 'saving' | 'error'
export type AssistantScope = 'note' | 'selection'

export interface AssistantState {
  open: boolean
  prompt: string
  scope: AssistantScope
  sourceText: string
  bullets: string[] | null
  error: string | null
  status: 'idle' | 'running' | 'ready' | 'error'
  spin: number
}

/* ── Templates (Notes-Home-Empty sheet) ──────────────────────────────────── */

export interface NoteTemplate {
  id: string
  label: string
  description: string
  /** Page style the template starts from. */
  pageStyle: PageStyle
  /** First block written into the new note's document. */
  starter: 'blank' | 'todo' | 'meeting' | 'project'
}
