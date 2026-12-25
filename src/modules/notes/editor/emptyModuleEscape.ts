
import { Extension } from '@tiptap/core'
import { Plugin, PluginKey, TextSelection } from '@tiptap/pm/state'
import type { EditorState } from '@tiptap/pm/state'
import type { EditorView } from '@tiptap/pm/view'
import type { Node as PMNode, ResolvedPos } from '@tiptap/pm/model'

const CONTAINER_TYPES = new Set(['callout', 'toggleBlock', 'column', 'tableCell', 'tableHeader'])

interface ContainerHit {
  node: PMNode
  depth: number
  /** The owning table for cells, so an emptied table can leave with them. */
  table?: { node: PMNode; depth: number }
}

function findContainer($from: ResolvedPos): ContainerHit | null {
  for (let depth = $from.depth - 1; depth >= 1; depth -= 1) {
    const node = $from.node(depth)
    if (!CONTAINER_TYPES.has(node.type.name)) continue
    const hit: ContainerHit = { node, depth }
    if (node.type.name === 'tableCell' || node.type.name === 'tableHeader') {
      const tableDepth = depth - 2
      const table = tableDepth >= 0 ? $from.node(tableDepth) : null
      if (table && table.type.name === 'table') hit.table = { node: table, depth: tableDepth }
    }
    return hit
  }
  return null
}

function moduleIsEmpty(node: PMNode): boolean {
  return node.textContent.trim() === ''
}

function exitForward(state: EditorState, view: EditorView, moduleFrom: number, moduleTo: number) {
  const tr = state.tr
  if (state.doc.childCount <= 1) {
    tr.replaceWith(moduleFrom, moduleTo, state.schema.nodes.paragraph.create())
    tr.setSelection(TextSelection.near(tr.doc.resolve(moduleFrom), 1))
  } else {
    tr.delete(moduleFrom, moduleTo)
    const after = Math.min(moduleFrom, tr.doc.content.size)
    tr.setSelection(TextSelection.near(tr.doc.resolve(after), 1))
  }
  view.dispatch(tr)
}

function exitBackward(state: EditorState, view: EditorView, moduleFrom: number, moduleTo: number) {
  const tr = state.tr
  if (state.doc.childCount <= 1) {
    tr.replaceWith(moduleFrom, moduleTo, state.schema.nodes.paragraph.create())
    tr.setSelection(TextSelection.near(tr.doc.resolve(moduleFrom), 1))
    view.dispatch(tr)
    return
  }
  tr.delete(moduleFrom, moduleTo)
  const anchor = moduleFrom > 0 ? Math.min(moduleFrom - 1, tr.doc.content.size) : 0
  tr.setSelection(TextSelection.near(tr.doc.resolve(anchor), moduleFrom > 0 ? -1 : 1))
  view.dispatch(tr)
}

function moveToNeighbourLine(state: EditorState, view: EditorView, moduleFrom: number, moduleTo: number, backward: boolean) {
  const tr = state.tr
  const anchor = backward
    ? moduleFrom > 0
      ? Math.min(moduleFrom - 1, state.doc.content.size)
      : Math.min(moduleTo, state.doc.content.size)
    : Math.min(moduleTo, state.doc.content.size)
  if (anchor >= state.doc.content.size && backward && moduleFrom === 0) return false
  tr.setSelection(TextSelection.near(state.doc.resolve(anchor), backward ? -1 : 1))
  view.dispatch(tr)
  return true
}

/**
 * Backspace / Delete at the start (or end) of an EMPTY line inside a module
 * container — callouts, toggles, columns and table cells — moves the caret
 * to the neighbouring line instead of stranding it, and a container whose
 * entire content has been cleared leaves the document on the next press.
 */
export const EmptyModuleEscape = Extension.create({
  name: 'emptyModuleEscape',

  addProseMirrorPlugins() {
    return [
      new Plugin({
        key: new PluginKey('emptyModuleEscape'),
        props: {
          handleKeyDown: (view, event) => {
            if (event.key !== 'Backspace' && event.key !== 'Delete') return false
            const { state } = view
            const { selection } = state
            if (!selection.empty) return false
            const { $from } = selection
            const parent = $from.parent
            if (!parent.isTextblock || parent.content.size > 0) return false
            if (event.key === 'Backspace' && $from.parentOffset > 0) return false
            if (event.key === 'Delete' && $from.parentOffset < parent.content.size) return false

            const container = findContainer($from)
            if (!container) return false

            const backward = event.key === 'Backspace'
            const module = container.table ? container.table.node : container.node
            const depth = container.table ? container.table.depth : container.depth
            const moduleFrom = $from.before(depth)
            const moduleTo = moduleFrom + module.nodeSize

            if (moduleIsEmpty(module)) {
              if (backward) exitBackward(state, view, moduleFrom, moduleTo)
              else exitForward(state, view, moduleFrom, moduleTo)
              return true
            }
            return moveToNeighbourLine(state, view, moduleFrom, moduleTo, backward)
          },
        },
      }),
    ]
  },
})
