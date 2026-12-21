import { useEditorState } from '@tiptap/react'
import { useNoteEditor } from '../../editor/NoteEditorProvider'
import { chooseImage } from '../../editor/commands'
import { countWords } from '../../utils/document'
import { useNotesStore } from '../../store/notesStore'
import { closeNotePopups } from '../../bus'
import { normalizeLinkHref } from '../../utils/linkUrl'
import type { NoteRecord } from '../../types'
import type { ReactNode } from 'react'
import { useState } from 'react'
import {
  Bold,
  Highlighter,
  Image as ImageIcon,
  Italic,
  Link2,
  List,
  ListTodo,
  Maximize2,
  Palette,
  Pencil,
  Star,
} from 'lucide-react'

/* ── Writer (Note-C) ─────────────────────────────────────────────────────── */

/** The writer's own top-right corner (the lite header is hidden in this
 *  mode). TWO quiet buttons, nothing else: the page-style palette and the
 *  SAME focus/fullscreen toggle every other mode has in its header. There
 *  is no “exit” here — changing the page's look happens in the style
 *  sheet, and leaving focus mode never resets the kind. */
export function WriterTopStrip({ onOpenStyle }: { onOpenStyle?: () => void }) {
  const setFocusMode = useNotesStore((state) => state.setFocusMode)
  return (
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
      <button
        type="button"
        className="note-writer-stylebtn"
        aria-label="Focus mode"
        title="Focus mode"
        onClick={() => setFocusMode(true)}
      >
        <Maximize2 className="h-[15px] w-[15px]" strokeWidth={1.6} aria-hidden="true" />
      </button>
    </div>
  )
}

/** The writer's bottom dock (desktop only — phones keep the default
 *  accessory bar). It sits IN FLOW at the end of the writer column, and
 *  the column wraps it in a STICKY frame (note-writer-dockwrap): while
 *  the note scrolls, the words + pill ride pinned at the viewport's
 *  bottom, and they settle back into flow at the page's end — nothing
 *  ever covers the last lines (the editor's trailing page space keeps
 *  them clear). Every button reflects the LIVE editor state, every press
 *  closes any open popup first, and the link opens a real input — Apply
 *  sets the URL, an empty field removes the link, Escape dismisses. */
export function WriterDock({ note }: { note: NoteRecord }) {
  const editor = useNoteEditor()
  const words = countWords(note.plainText)
  const [linkOpen, setLinkOpen] = useState(false)
  const [linkValue, setLinkValue] = useState('')

  const flags = useEditorState({
    editor,
    selector: ({ editor: current }) =>
      current
        ? {
            bold: current.isActive('bold'),
            italic: current.isActive('italic'),
            h1: current.isActive('heading', { level: 1 }),
            bullet: current.isActive('bulletList'),
            task: current.isActive('taskList'),
            link: current.isActive('link'),
          }
        : null,
  })

  const dockButton = (
    aria: string,
    run: () => void,
    icon?: ReactNode,
    className?: string,
    label?: string,
    active?: boolean
  ) => (
    <button
      key={aria}
      type="button"
      aria-label={aria}
      title={aria}
      aria-pressed={active}
      className={active ? `${className ?? ''} is-active`.trim() : className}
      onPointerDown={(event) => {
        event.preventDefault()
        closeNotePopups()
        setLinkOpen(false)
        run()
      }}
    >
      {icon ?? label}
    </button>
  )

  const applyLink = () => {
    setLinkOpen(false)
    try {
      const href = normalizeLinkHref(linkValue)
      if (!href) editor?.chain().focus().unsetLink().run()
      else editor?.chain().focus().extendMarkRange('link').setLink({ href }).run()
    } catch {
      // Editor recreating on note switch.
    }
  }

  return (
    <div className="note-writer-dockwrap">
      <span className="note-writer-words">{words.words} words</span>
      <div className="note-writer-dock">
        {linkOpen && (
          <form
            className="note-writer-linkpop"
            onSubmit={(event) => {
              event.preventDefault()
              applyLink()
            }}
          >
            <input
              autoFocus
              value={linkValue}
              onChange={(event) => setLinkValue(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Escape') setLinkOpen(false)
              }}
              placeholder="Paste or type a link…"
              aria-label="Link URL"
              inputMode="url"
              spellCheck={false}
            />
            <button type="submit">Apply</button>
          </form>
        )}
        <div className="note-writer-dock-bar">
          {dockButton(
            'Bold',
            () => editor?.chain().focus().toggleBold().run(),
            <Bold className="h-4 w-4" strokeWidth={2.25} aria-hidden="true" />,
            undefined,
            undefined,
            flags?.bold
          )}
          {dockButton(
            'Italic',
            () => editor?.chain().focus().toggleItalic().run(),
            <Italic className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />,
            undefined,
            undefined,
            flags?.italic
          )}
          {dockButton(
            'Heading',
            () => editor?.chain().focus().toggleHeading({ level: 1 }).run(),
            undefined,
            'is-h1',
            'H1',
            flags?.h1
          )}
          {dockButton(
            'Bulleted list',
            () => editor?.chain().focus().toggleBulletList().run(),
            <List className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />,
            undefined,
            undefined,
            flags?.bullet
          )}
          {dockButton(
            'Checklist',
            () => editor?.chain().focus().toggleTaskList().run(),
            <ListTodo className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />,
            undefined,
            undefined,
            flags?.task
          )}
          <button
            type="button"
            aria-label={flags?.link ? 'Remove link' : 'Link'}
            title={flags?.link ? 'Remove link' : 'Link'}
            aria-pressed={linkOpen || Boolean(flags?.link)}
            className={linkOpen || flags?.link ? 'is-active' : undefined}
            onPointerDown={(event) => {
              event.preventDefault()
              closeNotePopups()
              if (flags?.link) {
                editor?.chain().focus().unsetLink().run()
                return
              }
              try {
                setLinkValue(String(editor?.getAttributes('link').href ?? ''))
              } catch {
                setLinkValue('')
              }
              setLinkOpen((open) => !open)
            }}
          >
            <Link2 className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
          </button>
          {editor
            ? dockButton(
                'Add image or file',
                () => chooseImage(editor),
                <ImageIcon className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
              )
            : null}
        </div>
      </div>
    </div>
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

/** The playful dock carries its own word count (every kind has a visible,
 *  always-at-the-bottom counter now) and rides the same sticky frame as
 *  the writer's: pinned to the viewport bottom while scrolling, settled
 *  into flow at the page's end. */
export function PlayfulDock({ note }: { note: NoteRecord }) {
  const editor = useNoteEditor()
  const words = countWords(note.plainText)
  return (
    <div className="note-playful-dock">
      <span className="note-playful-words">{words.words} words</span>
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
