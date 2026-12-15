import type { JSONContent } from '@tiptap/core'
import type { NoteTemplate } from '../types'

/* ============================================================================
 * TEMPLATE STARTERS — the first document a fresh note opens with.
 * The old demo workspace (mock notes seeded into localStorage on first run)
 * was removed entirely: a new device now starts EMPTY and the sidebar shows
 * a loading skeleton until real notes arrive. Only the tiny block builders
 * the template starters need remain.
 * ==========================================================================*/

function text(value: string, marks?: JSONContent['marks']): JSONContent {
  return marks ? { type: 'text', text: value, marks } : { type: 'text', text: value }
}

function paragraph(content: JSONContent[]): JSONContent {
  return { type: 'paragraph', content }
}

function heading(level: number, value: string): JSONContent {
  return { type: 'heading', attrs: { level }, content: [text(value)] }
}

function task(label: string, checked: boolean): JSONContent {
  return {
    type: 'taskItem',
    attrs: { checked },
    content: [paragraph([text(label)])],
  }
}

/** Document each template writes into a fresh note. */
export function templateStarterDocument(template: NoteTemplate): JSONContent {
  switch (template.starter) {
    case 'todo':
      return {
        type: 'doc',
        content: [
          {
            type: 'taskList',
            content: [task('', false)],
          },
        ],
      }
    case 'meeting':
      return {
        type: 'doc',
        content: [
          heading(2, 'Agenda'),
          { type: 'bulletList', content: [{ type: 'listItem', content: [{ type: 'paragraph' }] }] },
          heading(2, 'Actions'),
          {
            type: 'taskList',
            content: [task('', false)],
          },
        ],
      }
    case 'project':
      return {
        type: 'doc',
        content: [
          heading(2, 'Roadmap'),
          {
            type: 'columns',
            attrs: { count: 2, widths: [50, 50] },
            content: [
              { type: 'column', content: [paragraph([text('Now')])] },
              { type: 'column', content: [paragraph([text('Next')])] },
            ],
          },
        ],
      }
    case 'blank':
    default:
      return { type: 'doc', content: [{ type: 'paragraph' }] }
  }
}
