import type { NoteKind, NoteTemplate, PageBackground, PageStyle } from '../types'
import { DEFAULT_PAGE_STYLE } from '../types'

/** The six page backgrounds offered in the style panel. */
export const PAGE_BACKGROUND_OPTIONS: {
  id: PageBackground
  label: string
}[] = [
  { id: 'default', label: 'Default' },
  { id: 'sand', label: 'Cream' },
  { id: 'rose', label: 'Rose' },
  { id: 'mint', label: 'Green' },
  { id: 'sky', label: 'Blue' },
  { id: 'lilac', label: 'Lavender' },
]

/* ── Note kinds (the screens) ───────────────────────────────────────────── */

export interface NoteKindSpec {
  id: NoteKind
  label: string
  description: string
  /** Defaults applied when the kind is chosen (still editable after). */
  defaults: Partial<PageStyle>
  /** Tint used by the picker preview card. */
  previewTint: PageBackground
  /** Font family is fixed by the kind (the Font segment renders disabled). */
  fontLocked: boolean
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
    fontLocked: false,
    typographyLocked: false,
  },
  {
    id: 'writer',
    label: 'Writer',
    description: 'Serif focus column with a date eyebrow',
    defaults: { font: 'serif' },
    previewTint: 'default',
    // The writer's serif voice is its identity: title and body always
    // share Newsreader, so the font family is fixed (text size is not).
    fontLocked: true,
    typographyLocked: false,
  },
  {
    id: 'notepad',
    label: 'Notepad',
    description: 'Cozy desk, pen tray, ruled pad',
    defaults: {},
    previewTint: 'sand',
    // Every module must keep landing on the ruled 36px grid, so font
    // family and size changes are disabled here by design.
    fontLocked: true,
    typographyLocked: true,
  },
]

/** Base style for a kind (kind defaults over the module default). */
export function kindBaseStyle(kind: NoteKind): PageStyle {
  const spec = NOTE_KIND_OPTIONS.find((option) => option.id === kind)
  return { ...DEFAULT_PAGE_STYLE, ...(spec?.defaults), kind }
}

/** True when the kind fixes its own font/size (controls render disabled). */
export function kindLocksTypography(kind: NoteKind): boolean {
  return NOTE_KIND_OPTIONS.find((option) => option.id === kind)?.typographyLocked ?? false
}

/** True when the kind fixes its own font family (Font renders disabled). */
export function kindLocksFont(kind: NoteKind): boolean {
  const spec = NOTE_KIND_OPTIONS.find((option) => option.id === kind)
  return spec ? spec.typographyLocked || spec.fontLocked : false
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
    id: 'writer',
    label: 'Writer',
    description: 'Serif focus column',
    pageStyle: { ...kindBaseStyle('writer') },
    starter: 'blank',
  },
  {
    id: 'meeting',
    label: 'Meeting',
    description: 'Agenda, notes, actions',
    pageStyle: { ...DEFAULT_PAGE_STYLE, background: 'sky' },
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
] as const

/** Template lookup by id (unknown → Blank). */
export function templateById(id: string): NoteTemplate {
  return NOTE_TEMPLATES.find((template) => template.id === id) ?? NOTE_TEMPLATES[0]
}
