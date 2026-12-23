import { Mark, mergeAttributes, type Command } from '@tiptap/core'

export interface NoteShade {
  name: string
  label: string
}

export const NOTE_SHADES: NoteShade[] = [
  { name: 'gray', label: 'Gray' },
  { name: 'brown', label: 'Brown' },
  { name: 'orange', label: 'Orange' },
  { name: 'yellow', label: 'Yellow' },
  { name: 'green', label: 'Green' },
  { name: 'blue', label: 'Blue' },
  { name: 'purple', label: 'Purple' },
  { name: 'pink', label: 'Pink' },
  { name: 'red', label: 'Red' },
]

export function shadeLabel(name: string | null | undefined): string {
  return NOTE_SHADES.find((shade) => shade.name === name)?.label ?? 'Default'
}

/**
 * Builds a theme-aware shade mark: the stored attribute is the shade NAME,
 * rendering is a class + data attribute, and notes.css maps the class to
 * the right value per theme. Passing null to the setter clears the mark.
 *
 * keepOnSplit: false — the shade NEVER travels into a new block: press
 * Enter at the end of colored text (or create any new module from colored
 * text) and the new module starts UNCOLORED. Tiptap keeps the mark in the
 * “splittableMarks” list only while keepOnSplit is true, and its splitBlock
 * command re-applies splittable marks as stored marks in the new block —
 * that re-apply was exactly the “colors inherit into every new module”
 * risk. Bold/italic etc. are unaffected (their keepOnSplit stays true).
 */
function createShadeMark(markName: string, className: string, dataAttr: string) {
  return Mark.create({
    name: markName,
    keepOnSplit: false,
    addAttributes() {
      return {
        shade: {
          default: null,
          parseHTML: (element) => element.getAttribute(dataAttr),
          renderHTML: (attributes) =>
            attributes.shade
              ? { [dataAttr]: String(attributes.shade), class: `${className}-${attributes.shade}` }
              : {},
        },
      }
    },
    parseHTML() {
      return [{ tag: `span[${dataAttr}]` }]
    },
    renderHTML({ HTMLAttributes }) {
      return ['span', mergeAttributes(HTMLAttributes), 0]
    },
    addCommands() {
      return {
        [`set${markName.charAt(0).toUpperCase()}${markName.slice(1)}`]:
          (shade: string | null): Command =>
          ({ commands }) =>
            shade === null ? commands.unsetMark(markName) : commands.setMark(markName, { shade }),
      }
    },
  })
}

/** Inline text color, e.g. editor.chain().focus().setNoteTextColor('blue').run() */
export const NoteTextColor = createShadeMark('noteTextColor', 'note-c', 'data-note-color')

/** Inline text background (highlight), e.g. editor.chain().focus().setNoteTextBg('yellow').run() */
export const NoteTextBg = createShadeMark('noteTextBg', 'note-bg', 'data-note-bg')

declare module '@tiptap/core' {
  interface Commands<ReturnType> {
    noteShades: {
      setNoteTextColor: (shade: string | null) => ReturnType
      setNoteTextBg: (shade: string | null) => ReturnType
    }
  }
}
