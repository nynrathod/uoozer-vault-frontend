import type { AnyExtension, Editor } from '@tiptap/core'
import type { LucideIcon } from 'lucide-react'

export type SlashCategory = 'basic' | 'links' | 'media' | 'advanced' | 'secure'

export interface SlashCommand {
  id: string
  label: string
  description: string
  category: SlashCategory
  keywords: string[]
  icon: LucideIcon
  /** Markdown alias shown on the right of the menu (e.g. `#`, `[]`, ``` ```). */
  shortcut?: string
  /**
   * Top/most-used modules show up front in the slash menu before anything
   * is typed. Everything else stays reachable by typing to search.
   */
  featured?: boolean
  /** Green lock line rendered under the preview description. */
  hint?: string
  run: (editor: Editor) => void
}

export interface EditorModule {
  id: string
  /** The TipTap schema this module contributes. Command-only modules may
   * omit it. */
  extensions?: AnyExtension[]
  commands?: SlashCommand[]
}

const modules: EditorModule[] = []

export function registerEditorModule(module: EditorModule) {
  const index = modules.findIndex((item) => item.id === module.id)
  if (index >= 0) modules[index] = module
  else modules.push(module)
}

export function getEditorExtensions(): AnyExtension[] {
  return modules.flatMap((module) => module.extensions ?? [])
}

export function getSlashCommands(): SlashCommand[] {
  return modules.flatMap((module) => module.commands ?? [])
}

/** Category display order (Slash menu v2 groups). */
export const SLASH_CATEGORY_ORDER: SlashCategory[] = [
  'basic',
  'links',
  'media',
  'advanced',
  'secure',
]

export const SLASH_CATEGORY_LABEL: Record<SlashCategory, string> = {
  basic: 'Basic',
  links: 'Links',
  media: 'Media',
  advanced: 'Advanced',
  secure: 'Secure',
}

/**
 * Top-level nodes the editor treats as a MODULE: Ctrl+A inside one selects
 * the whole block instead of the whole page, and a mouse drag that crosses
 * one selects it whole (so deleting removes the module, not just its text).
 * Everything except plain text blocks counts — widgets, nested structures
 * and code. Lives HERE (not in a component file) because schema-level
 * plugins and UI chrome (BlockHandle, BlockSelection) share the same set:
 * one list, one meaning.
 */
export const MODULE_NODE_TYPES: ReadonlySet<string> = new Set([
  'bulletList',
  'orderedList',
  'taskList',
  'toggleBlock',
  'blockquote',
  'callout',
  'codeBlock',
  'columns',
  'table',
  'secret',
  'mediaImage',
  'mediaVideo',
  'audioBlock',
  'fileBlock',
  'bookmark',
  'embed',
  'noteLink',
  'childPage',
  'divider',
])
