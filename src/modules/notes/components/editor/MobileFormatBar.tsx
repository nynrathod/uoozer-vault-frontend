
import {
  AlignCenter,
  AlignLeft,
  AlignRight,
  ArrowDown,
  ArrowUp,
  Bold,
  Code,
  Highlighter,
  Italic,
  Link2,
  List,
  ListOrdered,
  ListTodo,
  Palette,
  Plus,
  Quote,
  RemoveFormatting,
  Strikethrough,
  Underline,
  X,
} from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { useEditorState } from '@tiptap/react'
import { cn } from '@/lib/utils'
import { useNoteEditor } from '../../editor/NoteEditorProvider'
import { NOTE_SHADES } from '../../editor/colors'
import { currentBlockIndex, moveCurrentBlock } from './BlockHandle'
import { normalizeLinkHref } from '../../utils/linkUrl'

export function MobileFormatBar() {
  const editor = useNoteEditor()
  const [paletteOpen, setPaletteOpen] = useState(false)
  const [linkOpen, setLinkOpen] = useState(false)
  const [linkValue, setLinkValue] = useState('')
  const paletteSheetRef = useRef<HTMLDivElement | null>(null)
  const linkFormRef = useRef<HTMLFormElement | null>(null)
  const paletteToggleRef = useRef<HTMLButtonElement | null>(null)
  const linkToggleRef = useRef<HTMLButtonElement | null>(null)

  /* Reorder: the caret's block position, live, so the up/down buttons can
     disable at the document's edges. The left-side drag handle is a desktop
     affordance — on phones these two buttons are how modules move. Declared
     BEFORE the early return so the hook order never changes. */
  const caret = useEditorState({
    editor,
    selector: ({ editor: current }) =>
      current
        ? {
            // ProseMirror's Node has no `version` field (TS2339). The doc's
            // content size changes with every edit, so it is an equivalent
            // — and cheap — change signal for the reorder edge checks.
            docSize: current.state.doc.content.size,
            from: current.state.selection.from,
            childCount: current.state.doc.childCount,
          }
        : null,
  })

  /* The live text-color / highlight shades at the caret, so the palette
     can mark the active swatch while the user compares colors. */
  const shades = useEditorState({
    editor,
    selector: ({ editor: current }) =>
      current
        ? {
            text: String(current.getAttributes('noteTextColor').shade ?? '') || null,
            bg: String(current.getAttributes('noteTextBg').shade ?? '') || null,
          }
        : null,
  })

  /* Any press outside the palette (or the link form) closes it — except on
     the toggle buttons themselves, which own their open/close. Swatches keep
     the sheet open so colors can be compared one after another. */
  useEffect(() => {
    if (!paletteOpen && !linkOpen) return
    const onDown = (event: PointerEvent) => {
      const target = event.target as Node | null
      if (!target) return
      if (paletteSheetRef.current?.contains(target)) return
      if (linkFormRef.current?.contains(target)) return
      if (
        paletteToggleRef.current?.contains(target) ||
        linkToggleRef.current?.contains(target)
      )
        return
      setPaletteOpen(false)
      setLinkOpen(false)
    }
    document.addEventListener('pointerdown', onDown, true)
    return () => document.removeEventListener('pointerdown', onDown, true)
  }, [paletteOpen, linkOpen])

  if (!editor) return null

  /* Inside a TABLE the cells are text-only: the insert “+”, the block
     buttons (headings, lists, quote) and the reorder arrows hide — marks,
     link, color, highlight and alignment stay. */
  const inTable = editor.isActive('table')
  const blockIndex = caret ? currentBlockIndex(editor) : -1
  const canReorder = !inTable && blockIndex >= 0
  const canMoveUp = canReorder && blockIndex > 0
  const canMoveDown = canReorder && blockIndex < (caret?.childCount ?? 0) - 1

  const reorder = (direction: 'up' | 'down') => () => {
    try {
      moveCurrentBlock(editor, direction)
    } catch {
      // Editor recreating on note switch.
    }
  }

  const mark = (toggle: () => void) => () => {
    try {
      toggle()
    } catch {
      // Editor recreating on note switch.
    }
  }

  /* The + inserts ON THIS LINE: split the caret's block at the caret and
     drop the "/" opener in the new block — the slash menu opens exactly
     where the user was typing. */
  const addBlockOnLine = () => {
    try {
      const { from } = editor.state.selection
      editor
        .chain()
        .focus()
        .insertContentAt(from, { type: 'paragraph', content: [{ type: 'text', text: '/' }] })
        .run()
    } catch {
      // Editor recreating on note switch.
    }
  }

  const setShade = (kind: 'text' | 'bg', shade: string | null) => () => {
    try {
      if (kind === 'text') editor.chain().focus().setNoteTextColor(shade).run()
      else editor.chain().focus().setNoteTextBg(shade).run()
    } catch {
      // Editor recreating on note switch.
    }
  }

  return (
    <div className="note-accessory" role="toolbar" aria-label="Formatting">
      {!inTable && (
        <button
          type="button"
          className="note-accessory-add"
          aria-label="Insert block here"
          title="Insert block here"
          onClick={addBlockOnLine}
        >
          <Plus className="h-[18px] w-[18px]" strokeWidth={2.25} />
        </button>
      )}
      <span className="note-accessory-split" aria-hidden="true" />
      <button
        type="button"
        aria-label="Bold"
        onClick={mark(() => editor.chain().focus().toggleBold().run())}
      >
        <Bold className="h-[18px] w-[18px]" strokeWidth={2.25} />
      </button>
      <button
        type="button"
        aria-label="Italic"
        onClick={mark(() => editor.chain().focus().toggleItalic().run())}
      >
        <Italic className="h-[18px] w-[18px]" strokeWidth={2.25} />
      </button>
      <button
        type="button"
        aria-label="Underline"
        onClick={mark(() => editor.chain().focus().toggleUnderline().run())}
      >
        <Underline className="h-[18px] w-[18px]" strokeWidth={2} />
      </button>
      <button
        type="button"
        aria-label="Strikethrough"
        onClick={mark(() => editor.chain().focus().toggleStrike().run())}
      >
        <Strikethrough className="h-[18px] w-[18px]" strokeWidth={2} />
      </button>
      <button
        type="button"
        aria-label="Code"
        onClick={mark(() => editor.chain().focus().toggleCode().run())}
      >
        <Code className="h-[18px] w-[18px]" strokeWidth={2} />
      </button>
      <button
        type="button"
        aria-label="Link"
        ref={linkToggleRef}
        onClick={() => {
          try {
            setLinkValue(String(editor.getAttributes('link').href ?? ''))
          } catch {
            setLinkValue('')
          }
          setPaletteOpen(false)
          setLinkOpen((open) => !open)
        }}
      >
        <Link2 className="h-[18px] w-[18px]" strokeWidth={2} />
      </button>
      <span className="note-accessory-split" aria-hidden="true" />
      {!inTable && (
        <>
          <button
            type="button"
            aria-label="Heading 1"
            onClick={mark(() => editor.chain().focus().toggleHeading({ level: 1 }).run())}
          >
            <span className="text-[13px] font-bold">H1</span>
          </button>
          <button
            type="button"
            aria-label="Heading 2"
            onClick={mark(() => editor.chain().focus().toggleHeading({ level: 2 }).run())}
          >
            <span className="text-[13px] font-bold">H2</span>
          </button>
          <button
            type="button"
            aria-label="Heading 3"
            onClick={mark(() => editor.chain().focus().toggleHeading({ level: 3 }).run())}
          >
            <span className="text-[13px] font-bold">H3</span>
          </button>
          <button
            type="button"
            aria-label="Bulleted list"
            onClick={mark(() => editor.chain().focus().toggleBulletList().run())}
          >
            <List className="h-[18px] w-[18px]" strokeWidth={2} />
          </button>
          <button
            type="button"
            aria-label="Numbered list"
            onClick={mark(() => editor.chain().focus().toggleOrderedList().run())}
          >
            <ListOrdered className="h-[18px] w-[18px]" strokeWidth={2} />
          </button>
          <button
            type="button"
            aria-label="Checklist"
            onClick={mark(() => editor.chain().focus().toggleTaskList().run())}
          >
            <ListTodo className="h-[18px] w-[18px]" strokeWidth={2} />
          </button>
          <button
            type="button"
            aria-label="Quote"
            onClick={mark(() => editor.chain().focus().toggleBlockquote().run())}
          >
            <Quote className="h-[18px] w-[18px]" strokeWidth={2} />
          </button>
        </>
      )}
      <span className="note-accessory-split" aria-hidden="true" />
      <button
        type="button"
        aria-label="Text color and highlight"
        ref={paletteToggleRef}
        onClick={() => {
          setLinkOpen(false)
          setPaletteOpen((open) => !open)
        }}
      >
        <Palette className="h-[18px] w-[18px]" strokeWidth={2} />
      </button>
      <button type="button" aria-label="Highlight" onClick={setShade('bg', 'yellow')}>
        <Highlighter className="h-[18px] w-[18px]" strokeWidth={2} />
      </button>
      <button
        type="button"
        aria-label="Align left"
        onClick={mark(() => editor.chain().focus().setTextAlign('left').run())}
      >
        <AlignLeft className="h-[18px] w-[18px]" strokeWidth={2} />
      </button>
      <button
        type="button"
        aria-label="Align center"
        onClick={mark(() => editor.chain().focus().setTextAlign('center').run())}
      >
        <AlignCenter className="h-[18px] w-[18px]" strokeWidth={2} />
      </button>
      <button
        type="button"
        aria-label="Align right"
        onClick={mark(() => editor.chain().focus().setTextAlign('right').run())}
      >
        <AlignRight className="h-[18px] w-[18px]" strokeWidth={2} />
      </button>
      <button
        type="button"
        aria-label="Clear formatting"
        onClick={mark(() =>
          editor
            .chain()
            .focus()
            .clearNodes()
            .unsetAllMarks()
            .setNoteTextColor(null)
            .setNoteTextBg(null)
            .run()
        )}
      >
        <RemoveFormatting className="h-[18px] w-[18px]" strokeWidth={2} />
      </button>

      {/* Reorder — the mobile replacement for the hidden left-side drag
          handle: move the caret's module one slot up/down the page. Like
          the other block buttons, it steps aside inside tables (cells are
          text-only). */}
      {canReorder && (
        <>
          <span className="note-accessory-split" aria-hidden="true" />
          <button
            type="button"
            aria-label="Move block up"
            title="Move block up"
            disabled={!canMoveUp}
            onClick={reorder('up')}
          >
            <ArrowUp className="h-[18px] w-[18px]" strokeWidth={2} />
          </button>
          <button
            type="button"
            aria-label="Move block down"
            title="Move block down"
            disabled={!canMoveDown}
            onClick={reorder('down')}
          >
            <ArrowDown className="h-[18px] w-[18px]" strokeWidth={2} />
          </button>
        </>
      )}

      {linkOpen && (
        <form
          className="note-accessory-palette"
          ref={linkFormRef}
          role="menu"
          aria-label="Link"
          onSubmit={(event) => {
            event.preventDefault()
            setLinkOpen(false)
            try {
              const href = normalizeLinkHref(linkValue)
              if (!href) editor.chain().focus().unsetLink().run()
              else editor.chain().focus().extendMarkRange('link').setLink({ href }).run()
            } catch {
              // Editor recreating on note switch.
            }
          }}
        >
          <input
            autoFocus
            value={linkValue}
            onChange={(event) => setLinkValue(event.target.value)}
            placeholder="https://"
            aria-label="Link URL"
            inputMode="url"
            spellCheck={false}
          />
          <button type="submit" className="note-accessory-apply">
            Apply
          </button>
        </form>
      )}

      {paletteOpen && (
        <div className="note-accessory-palette" ref={paletteSheetRef} role="menu" aria-label="Colors">
          <div className="note-accessory-sheethead">
            <p className="text-muted-foreground text-[11px] font-semibold">Text color &amp; highlight</p>
            <button
              type="button"
              className="note-accessory-sheetclose"
              aria-label="Close colors"
              onClick={() => setPaletteOpen(false)}
            >
              <X className="h-4 w-4" strokeWidth={2} />
            </button>
          </div>
          <p className="text-muted-foreground px-1 pb-1 text-[11px] font-semibold">Text color</p>
          <div className="note-accessory-shades">
            <button
              type="button"
              className={cn('note-accessory-shade', !shades?.text && 'is-active')}
              onClick={setShade('text', null)}
              title="Default"
              aria-pressed={!shades?.text}
            >
              <span className="note-accessory-shade-dot is-clear" aria-hidden="true" />
            </button>
            {NOTE_SHADES.map((shade) => (
              <button
                key={shade.name}
                type="button"
                className={cn('note-accessory-shade', shades?.text === shade.name && 'is-active')}
                title={shade.label}
                aria-pressed={shades?.text === shade.name}
                onClick={setShade('text', shade.name)}
              >
                <span
                  className="note-accessory-shade-dot"
                  style={{ background: `var(--note-fg-${shade.name})` }}
                  aria-hidden="true"
                />
              </button>
            ))}
          </div>
          <p className="text-muted-foreground px-1 pb-1 text-[11px] font-semibold">Highlight</p>
          <div className="note-accessory-shades">
            <button
              type="button"
              className={cn('note-accessory-shade', !shades?.bg && 'is-active')}
              onClick={setShade('bg', null)}
              title="No highlight"
              aria-pressed={!shades?.bg}
            >
              <span className="note-accessory-shade-dot is-clear" aria-hidden="true" />
            </button>
            {NOTE_SHADES.map((shade) => (
              <button
                key={shade.name}
                type="button"
                className={cn('note-accessory-shade', shades?.bg === shade.name && 'is-active')}
                title={shade.label}
                aria-pressed={shades?.bg === shade.name}
                onClick={setShade('bg', shade.name)}
              >
                <span
                  className="note-accessory-shade-dot"
                  style={{ background: `var(--note-bg-${shade.name})` }}
                  aria-hidden="true"
                />
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}