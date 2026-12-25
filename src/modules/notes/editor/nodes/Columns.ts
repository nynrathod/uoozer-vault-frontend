import { Node, mergeAttributes } from '@tiptap/core'
import { Plugin } from '@tiptap/pm/state'
import { Decoration, DecorationSet } from '@tiptap/pm/view'
import {
  columnsChildCountFromElement,
  columnsNodeView,
  equalWidths,
  parseWidthsAttribute,
} from './ColumnsView'

export interface ColumnsOptions {
  HTMLAttributes: Record<string, unknown>
}

/**
 * "Empty column" hint on every empty paragraph inside a columns block.
 *
 * The stock Placeholder extension cannot do this reliably: its
 * decoration values are baked inside the plugin-state apply, where
 * editor.state still points at the PRE-INSERTION doc — resolve(pos)
 * throws for the very paragraphs a fresh "N columns" just created, so
 * the hint read '' until some later keystroke. This plugin computes in
 * the decorations PROP instead, which receives the LIVE state: a newly
 * added column wears its default line the same frame it appears. The
 * hint rides the exact class + attribute the stock placeholder CSS
 * already renders (.is-empty ::before, content: attr(data-placeholder)),
 * and it matches the caret-scoped value in extensions.ts, so the two
 * decorations can overlap on one node without flickering.
 */
const columnPlaceholderPlugin = new Plugin({
  props: {
    decorations(state) {
      const doc = state.doc
      const found: Decoration[] = []
      /* Descend into columns blocks only; inside them, every EMPTY
         paragraph at any depth within a column track wears the hint.
         doc.resolve is safe here — the decorations prop receives the
         LIVE state, never the pre-insertion snapshot that broke the
         stock Placeholder callback. */
      doc.descendants((node, pos) => {
        const name = node.type.name
        /* Descend through the layout and its tracks; every other block
           (and every non-empty paragraph) is skipped whole. */
        if (name !== 'paragraph') return name === 'columns' || name === 'column'
        if (node.content.size > 0) return false
        let insideColumn = false
        try {
          insideColumn = doc.resolve(pos).parent.type.name === 'column'
        } catch {
          insideColumn = false
        }
        if (insideColumn) {
          found.push(
            Decoration.node(pos, pos + node.nodeSize, {
              class: 'is-empty',
              'data-placeholder': 'Empty column',
            })
          )
        }
        return false
      })
      return found.length ? DecorationSet.create(doc, found) : DecorationSet.empty
    },
  },
})

export const Columns = Node.create<ColumnsOptions>({
  name: 'columns',
  group: 'block',
  content: 'column+',
  defining: true,
  /* ISOLATING: the layout is a cell grid, not prose — selection, motion
     keys and spellcheck all stop at its edge instead of bleeding across
     tracks. That is what makes each column its own editing surface (and
     Ctrl+A inside one scope to that column — the UI rule in BlockHandle). */
  isolating: true,

  addOptions() {
    return { HTMLAttributes: {} }
  },

  addAttributes() {
    return {
      count: {
        default: 2,
        parseHTML: (element) => {
          const parsed = Number(element.getAttribute('data-count'))
          return parsed >= 2 && parsed <= 5 ? parsed : 2
        },
        renderHTML: (attributes) => ({ 'data-count': String(Number(attributes.count) || 2) }),
      },
      widths: {
        default: null,
        parseHTML: (element) =>
          parseWidthsAttribute(element.getAttribute('data-widths')) ??
          equalWidths(columnsChildCountFromElement(element)),
        renderHTML: (attributes) => {
          const widths = attributes.widths
          return Array.isArray(widths) ? { 'data-widths': widths.join(',') } : {}
        },
      },
    }
  },

  parseHTML() {
    return [{ tag: 'div[data-type="columns"]' }]
  },

  renderHTML({ HTMLAttributes }) {
    return [
      'div',
      mergeAttributes(this.options.HTMLAttributes, HTMLAttributes, {
        'data-type': 'columns',
        class: 'note-columns',
      }),
      0,
    ]
  },

  addNodeView() {
    return columnsNodeView()
  },

  addProseMirrorPlugins() {
    return [columnPlaceholderPlugin]
  },
})

export const Column = Node.create<ColumnsOptions>({
  name: 'column',
  content: 'block+',
  defining: true,
  /* Same isolation at the track level: a column is its own island. The
     caret cannot walk through the seam into the neighbouring column,
     Backspace at a column's start never pulls content across the seam,
     and writing long lines wraps INSIDE the track instead of pushing the
     layout — widths move only by the manual resize handles. */
  isolating: true,

  addOptions() {
    return { HTMLAttributes: {} }
  },

  parseHTML() {
    return [{ tag: 'div[data-type="column"]' }]
  },

  renderHTML({ HTMLAttributes }) {
    return [
      'div',
      mergeAttributes(this.options.HTMLAttributes, HTMLAttributes, {
        'data-type': 'column',
        class: 'note-column',
      }),
      0,
    ]
  },
})

/** Builds the insertContent payload for an N-column layout (equal widths). */
export function columnsContent(count: number): {
  type: 'columns'
  attrs: { count: number; widths: number[] }
  content: { type: 'column'; content: { type: 'paragraph' }[] }[]
} {
  return {
    type: 'columns',
    attrs: { count, widths: equalWidths(count) },
    content: Array.from({ length: count }, () => ({
      type: 'column',
      content: [{ type: 'paragraph' }],
    })),
  }
}
