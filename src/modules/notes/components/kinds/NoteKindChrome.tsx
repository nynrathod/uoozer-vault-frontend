import { useEditorState } from '@tiptap/react'
import { useNoteEditor } from '../../editor/NoteEditorProvider'
import { chooseImage } from '../../editor/commands'
import { countWords } from '../../utils/document'
import { useNotesStore } from '../../store/notesStore'
import { closeNotePopups } from '../../bus'
import type { NoteRecord } from '../../types'
import type { ReactNode } from 'react'
import {
  Bold,
  Highlighter,
  Image as ImageIcon,
  Italic,
  Link2,
  List,
  ListTodo,
  Lock,
  Palette,
  Pencil,
  Star,
} from 'lucide-react'

/* ── Writer (Note-C) ─────────────────────────────────────────────────────── */

export function WriterTopStrip({
  onExit,
  onOpenStyle,
}: {
  onExit: () => void
  /** Opens the page-style sheet from the writer's own top-right corner —
      the lite header is hidden in this mode, so without it the style
      menu (full width, background…) would be unreachable here. */
  onOpenStyle?: () => void
}) {
  return (
    <>
      <div className="note-writer-top">
        <Lock className="h-[13px] w-[13px]" aria-hidden="true" />
        Private note · saved on this device
      </div>
      <div className="note-writer-corner">
        {onOpenStyle && (
          <button
            type="button"
            className="note-writer-stylebtn"
            aria-label="Page style"
            title="Page style"
            onClick={onOpenStyle}
          >
            <Palette className="h-[15px] w-[15px]" strokeWidth={1.6} aria-hidden="true" />
          </button>
        )}
        <button type="button" className="note-writer-exit" onClick={onExit}>
          Exit focus
          <span className="note-kbd-esc">esc</span>
        </button>
      </div>
    </>
  )
}

export function WriterDock({ note }: { note: NoteRecord }) {
  const editor = useNoteEditor()
  const words = countWords(note.plainText)
  const dockButton = (
    aria: string,
    run: () => void,
    icon?: ReactNode,
    className?: string,
    label?: string
  ) => (
    <button
      key={aria}
      type="button"
      aria-label={aria}
      title={aria}
      className={className}
      onPointerDown={(event) => {
        event.preventDefault()
        closeNotePopups()
        run()
      }}
    >
      {icon ?? label}
    </button>
  )

  return (
    <>
      <span className="note-writer-words">{words.words} words</span>
      <div className="note-writer-dock">
        <div className="note-writer-dock-bar">
          {dockButton(
            'Bold',
            () => editor?.chain().focus().toggleBold().run(),
            <Bold className="h-4 w-4" strokeWidth={2.25} aria-hidden="true" />
          )}
          {dockButton(
            'Italic',
            () => editor?.chain().focus().toggleItalic().run(),
            <Italic className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
          )}
          {dockButton(
            'Heading',
            () => editor?.chain().focus().toggleHeading({ level: 1 }).run(),
            undefined,
            'is-h1',
            'H1'
          )}
          {dockButton(
            'Bulleted list',
            () => editor?.chain().focus().toggleBulletList().run(),
            <List className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
          )}
          {dockButton(
            'Checklist',
            () => editor?.chain().focus().toggleTaskList().run(),
            <ListTodo className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
          )}
          {dockButton(
            'Link',
            () => editor?.chain().focus().toggleLink({ href: '' }).run(),
            <Link2 className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
          )}
          {editor
            ? dockButton(
                'Add image or file',
                () => chooseImage(editor),
                <ImageIcon className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
              )
            : null}
          <span className="note-writer-dock-split" />
          <span className="note-writer-locks">
            <Lock className="h-3.5 w-3.5" aria-hidden="true" />
            Private
          </span>
        </div>
      </div>
    </>
  )
}

/* ── Notepad (Note-D) ────────────────────────────────────────────────────── */

/** The pad's floating pen tray. Every button reflects the LIVE editor
 *  state (the highlighter lights up when a highlight is active — the
 *  pen only when the selection is plain), every tap closes any open
 *  popup first, and each action keeps the caret in the pad. */
export function NotepadTray({ note }: { note: NoteRecord }) {
  const editor = useNoteEditor()
  const starred = useNotesStore(
    (state) => state.notes.find((item) => item.id === note.id)?.starred ?? note.starred
  )
  const toggleStar = useNotesStore((state) => state.toggleStar)

  const flags = useEditorState({
    editor,
    selector: ({ editor: current }) =>
      current
        ? {
            highlight: current.isActive('highlight'),
            task: current.isActive('taskList'),
          }
        : null,
  })

  const trayButton = (
    aria: string,
    run: () => void,
    icon: ReactNode,
    active?: boolean
  ) => (
    <button
      key={aria}
      type="button"
      aria-label={aria}
      title={aria}
      aria-pressed={active}
      className={active ? 'is-active' : undefined}
      onPointerDown={(event) => {
        event.preventDefault()
        closeNotePopups()
        run()
      }}
    >
      {icon}
    </button>
  )

  return (
    <div className="note-pad-tray">
      {trayButton(
        'Write',
        () => editor?.chain().focus().run(),
        <Pencil className="h-[17px] w-[17px]" strokeWidth={1.6} aria-hidden="true" />,
        !flags?.highlight && !flags?.task
      )}
      {trayButton(
        'Highlighter',
        () => editor?.chain().focus().toggleHighlight().run(),
        <Highlighter className="h-[17px] w-[17px]" strokeWidth={1.6} aria-hidden="true" />,
        flags?.highlight
      )}
      {trayButton(
        'Checklist',
        () => editor?.chain().focus().toggleTaskList().run(),
        <ListTodo className="h-[17px] w-[17px]" strokeWidth={1.6} aria-hidden="true" />,
        flags?.task
      )}
      {editor
        ? trayButton(
            'Add image',
            () => chooseImage(editor),
            <ImageIcon className="h-[17px] w-[17px]" strokeWidth={1.6} aria-hidden="true" />
          )
        : null}
      <span className="note-pad-tray-split" aria-hidden="true" />
      {trayButton(
        starred ? 'Unstar note' : 'Star note',
        () => toggleStar(note.id),
        <Star
          className={`h-[17px] w-[17px] ${starred ? 'is-filled' : ''}`}
          strokeWidth={1.6}
          aria-hidden="true"
        />,
        starred
      )}
    </div>
  )
}

/** The blue squiggle under the handwritten title (Note-D). Absolutely
 *  positioned inside the title's own 72px line box — it decorates the line
 *  WITHOUT adding flow height, so the ruled 36px grid never drifts. */
export function NotepadSquiggle() {
  return (
    <svg
      className="note-pad-squiggle"
      width="230"
      height="12"
      viewBox="0 0 230 12"
      aria-hidden="true"
    >
      <path
        d="M2 7c20-6 36 6 56 0s36-6 56 0 36 6 56 0 36-4 56 0"
        fill="none"
        stroke="#2563EB"
        strokeWidth="3"
        strokeLinecap="round"
      />
    </svg>
  )
}

/* ── Playful (Note-F) ────────────────────────────────────────────────────── */

export function PlayfulDock() {
  const editor = useNoteEditor()
  return (
    <div className="note-playful-dock">
      <div className="note-playful-dock-bar">
        <button
          type="button"
          aria-label="Bold"
          title="Bold"
          onPointerDown={(event) => {
            event.preventDefault()
            closeNotePopups()
            editor?.chain().focus().toggleBold().run()
          }}
          data-tone="blue"
        >
          <Bold className="h-4 w-4" strokeWidth={2.25} aria-hidden="true" />
        </button>
        <button
          type="button"
          aria-label="Highlight"
          title="Highlight"
          onPointerDown={(event) => {
            event.preventDefault()
            closeNotePopups()
            editor?.chain().focus().toggleHighlight().run()
          }}
          data-tone="yellow"
        >
          <Highlighter className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
        </button>
        <button
          type="button"
          aria-label="Checklist"
          title="Checklist"
          onPointerDown={(event) => {
            event.preventDefault()
            closeNotePopups()
            editor?.chain().focus().toggleTaskList().run()
          }}
          data-tone="green"
        >
          <ListTodo className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
        </button>
        {editor && (
          <button
            type="button"
            aria-label="Add image"
            title="Add image"
            onPointerDown={(event) => {
              event.preventDefault()
              closeNotePopups()
              chooseImage(editor)
            }}
            data-tone="pink"
          >
            <ImageIcon className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
          </button>
        )}
      </div>
    </div>
  )
}
