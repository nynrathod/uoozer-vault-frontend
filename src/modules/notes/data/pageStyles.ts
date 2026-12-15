import type { NoteKind, NoteTemplate, PageBackground, PageStyle } from '../types'
import { DEFAULT_PAGE_STYLE } from '../types'
export const PAGE_BACKGROUND_OPTIONS: {
  id: PageBackground
  label: string
}[] = [
  { id: 'default', label: 'Default' },
  { id: 'sand', label: 'Sand' },
  { id: 'mist', label: 'Mist' },
  { id: 'rose', label: 'Rose' },
  { id: 'mint', label: 'Mint' },
  { id: 'sky', label: 'Sky' },
  { id: 'lilac', label: 'Lilac' },
  { id: 'night', label: 'Night' },
]

/** Suggested pairing shown under each style card ("Defaults by kind"). */
export const PAGE_BACKGROUND_KINDS: Record<PageBackground, string> = {
  default: 'Everything else',
  sand: 'Jotting, drafting',
  mist: 'Meeting',
  rose: 'Personal',
  mint: 'Health, habits',
  sky: 'Ideas, projects',
  lilac: 'Playful',
  night: 'Late-night writing',
}

/* ── Note kinds (the screens) ───────────────────────────────────────────── */

export interface NoteKindSpec {
  id: NoteKind
  label: string
  description: string
  /** Defaults applied when the kind is chosen (still editable after). */
  defaults: Partial<PageStyle>
  /** Tint used by the picker preview card. */
  previewTint: PageBackground
  /**
   * Font and text size are editable in every kind EXCEPT the notepad —
   * its ruled 36px grid depends on fixed line heights, so the controls
   * render disabled there (by design, not by omission).
   */
  typographyLocked: boolean
}

export const NOTE_KIND_OPTIONS: readonly NoteKindSpec[] = [
  {
    id: 'paper',
    label: 'Paper',
    description: 'The classic editor',
    defaults: {},
    previewTint: 'default',
    typographyLocked: false,
  },
  {
    id: 'writer',
    label: 'Writer',
    description: 'Focus column, date, bottom dock',
    defaults: { font: 'serif' },
    previewTint: 'default',
    // Font + text size ARE editable in writer (the user's pick overrides
    // the editorial serif via the guarded data-font rules in notes.css).
    typographyLocked: false,
  },
  {
    id: 'notepad',
    label: 'Notepad',
    description: 'Cozy desk, pen tray, ruled pad',
    defaults: {},
    previewTint: 'sand',
    // The ONLY locked kind: every module must keep landing on the ruled
    // 36px grid, so font size/family changes are disabled here by design.
    typographyLocked: true,
  },
  {
    id: 'playful',
    label: 'Playful',
    description: 'Cover, big icon, sticky colors',
    defaults: { background: 'lilac', cover: 'waves' },
    previewTint: 'lilac',
    typographyLocked: false,
  },
]

/** Base style for a kind (kind defaults over the module default). */
export function kindBaseStyle(kind: NoteKind): PageStyle {
  const spec = NOTE_KIND_OPTIONS.find((option) => option.id === kind)
  return { ...DEFAULT_PAGE_STYLE, ...(spec?.defaults ?? {}), kind }
}

/** True when the kind fixes its own font/size (controls render disabled). */
export function kindLocksTypography(kind: NoteKind): boolean {
  return NOTE_KIND_OPTIONS.find((option) => option.id === kind)?.typographyLocked ?? false
}

/* ── New-note templates ── */

export const NOTE_TEMPLATES: readonly NoteTemplate[] = [
  {
    id: 'blank',
    label: 'Blank',
    description: 'Start from an empty page',
    pageStyle: { ...DEFAULT_PAGE_STYLE },
    starter: 'blank',
  },
  {
    id: 'meeting',
    label: 'Meeting',
    description: 'Agenda, notes, actions',
    pageStyle: { ...DEFAULT_PAGE_STYLE, background: 'mist' },
    starter: 'meeting',
  },
  {
    id: 'todo',
    label: 'To-do',
    description: 'A checklist that tracks itself',
    pageStyle: { ...DEFAULT_PAGE_STYLE },
    starter: 'todo',
  },
  {
    id: 'project',
    label: 'Project',
    description: 'Roadmap with sub-pages',
    pageStyle: { ...DEFAULT_PAGE_STYLE, background: 'sky' },
    starter: 'project',
  },
  {
    id: 'notepad',
    label: 'Notepad',
    description: 'Cozy pad on a desk',
    pageStyle: { ...kindBaseStyle('notepad') },
    starter: 'blank',
  },
  {
    id: 'playful',
    label: 'Playful',
    description: 'Cover, icon and color',
    pageStyle: { ...kindBaseStyle('playful') },
    starter: 'blank',
  },
] as const

/** Template lookup by id (unknown → Blank). */
export function templateById(id: string): NoteTemplate {
  return NOTE_TEMPLATES.find((template) => template.id === id) ?? NOTE_TEMPLATES[0]
}
