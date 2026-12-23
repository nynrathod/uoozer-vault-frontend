import { useEffect, useRef } from 'react'
import { createPortal } from 'react-dom'
import { useNotesStore } from '../../store/notesStore'
import {
  kindLocksFont,
  kindLocksTypography,
  NOTE_KIND_OPTIONS,
  PAGE_BACKGROUND_OPTIONS,
} from '../../data/pageStyles'
import { DEFAULT_PAGE_STYLE } from '../../types'
import type { NoteKind, PageBackground } from '../../types'

/**
 * Page style — the one quiet sheet the ⋯ menu opens. The mode row keeps the
 * three writing surfaces (Paper, Writer, Notepad) reachable; background,
 * font, text size and width follow. Width is the resize control: Normal ·
 * Stretch · Full. Reset appears only once something
 * actually deviates from the default style. Escape and an outside click
 * dismiss it.
 */
export function NotePageStyleMenu({
  noteId,
  open,
  onClose,
}: {
  noteId: string
  open: boolean
  onClose: () => void
}) {
  const note = useNotesStore((state) => state.notes.find((item) => item.id === noteId) ?? null)
  const setPageStyle = useNotesStore((state) => state.setPageStyle)
  const setNoteKind = useNotesStore((state) => state.setNoteKind)
  const rootRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!open) return
    const close = (event: MouseEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) onClose()
    }
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose()
    }
    window.addEventListener('mousedown', close)
    window.addEventListener('keydown', onKey)
    return () => {
      window.removeEventListener('mousedown', close)
      window.removeEventListener('keydown', onKey)
    }
  }, [open, onClose])

  if (!open || !note) return null
  const style = note.pageStyle
  const fontLocked = kindLocksFont(style.kind)
  const typeLocked = kindLocksTypography(style.kind)
  const changed = !sameStyle(style, DEFAULT_PAGE_STYLE)

  return createPortal(
    <div
      ref={rootRef}
      className="note-menu-sheet note-style-panel"
      role="dialog"
      aria-label="Page style"
    >
      <p className="note-style-label">Mode</p>
      <div className="note-style-seg note-style-seg--wide">
        {NOTE_KIND_OPTIONS.map((option) => (
          <button
            key={option.id}
            type="button"
            role="radio"
            aria-checked={style.kind === option.id}
            title={option.description}
            className={`note-style-seg-btn${style.kind === option.id ? ' is-active' : ''}`}
            onClick={() => setNoteKind(note.id, option.id as NoteKind)}
          >
            {option.label}
          </button>
        ))}
      </div>

      <p className="note-style-label">Background</p>
      <div className="note-style-swatches">
        {PAGE_BACKGROUND_OPTIONS.map((background) => (
          <button
            key={background.id}
            type="button"
            title={background.label}
            aria-label={`${background.label} background`}
            aria-pressed={style.background === background.id}
            className={`note-style-swatch note-style-swatch-${background.id}${
              style.background === background.id ? ' is-active' : ''
            }`}
            onClick={() => setPageStyle(note.id, { background: background.id as PageBackground })}
          />
        ))}
      </div>

      <p className="note-style-label">Font</p>
      <div className={`note-style-seg${fontLocked ? ' is-locked' : ''}`}>
        {(
          [
            ['sans', 'Sans'],
            ['serif', 'Serif'],
            ['mono', 'Mono'],
          ] as const
        ).map(([value, label]) => (
          <button
            key={value}
            type="button"
            role="radio"
            aria-checked={style.font === value}
            disabled={fontLocked}
            aria-disabled={fontLocked}
            title={
              fontLocked
                ? style.kind === 'writer'
                  ? 'The writer keeps its serif voice'
                  : 'Notepad lines must stay on the ruled grid'
                : label
            }
            className={`note-style-seg-btn${style.font === value ? ' is-active' : ''}`}
            onClick={() => setPageStyle(note.id, { font: value })}
          >
            {label}
          </button>
        ))}
      </div>

      <p className="note-style-label">Text size</p>
      <div className={`note-style-seg${typeLocked ? ' is-locked' : ''}`}>
        {(
          [
            ['small', 'Small'],
            ['default', 'Default'],
            ['large', 'Large'],
          ] as const
        ).map(([value, label]) => (
          <button
            key={value}
            type="button"
            role="radio"
            aria-checked={style.textSize === value}
            disabled={typeLocked}
            aria-disabled={typeLocked}
            title={typeLocked ? 'Notepad lines must stay on the ruled grid' : label}
            className={`note-style-seg-btn${style.textSize === value ? ' is-active' : ''}`}
            onClick={() => setPageStyle(note.id, { textSize: value })}
          >
            {label}
          </button>
        ))}
      </div>

      <p className="note-style-label">Width</p>
      <div className="note-style-seg">
        {(
          [
            ['normal', 'Normal'],
            ['medium', 'Stretch'],
            ['full', 'Full'],
          ] as const
        ).map(([value, label]) => (
          <button
            key={value}
            type="button"
            role="radio"
            aria-checked={style.width === value}
            title={
              value === 'normal'
                ? 'The classic 700px column'
                : value === 'medium'
                  ? 'Responsive — larger than Normal, never the whole canvas'
                  : 'Use the whole canvas width'
            }
            className={`note-style-seg-btn${style.width === value ? ' is-active' : ''}`}
            onClick={() => setPageStyle(note.id, { width: value })}
          >
            {label}
          </button>
        ))}
      </div>

      {changed && (
        <>
          <span className="note-menu-sep" />
          <button
            type="button"
            className="note-menu-row is-muted"
            onClick={() => setPageStyle(note.id, { ...DEFAULT_PAGE_STYLE, kind: style.kind })}
          >
            Reset to default
          </button>
        </>
      )}
    </div>,
    document.body
  )
}

/** Style equality for the Reset affordance — kind identity is excluded on
 * purpose: resetting the look never silently rewrites the page's surface. */
function sameStyle(
  a: { background: string; font: string; textSize: string; width: string },
  b: { background: string; font: string; textSize: string; width: string }
): boolean {
  return (
    a.background === b.background &&
    a.font === b.font &&
    a.textSize === b.textSize &&
    a.width === b.width
  )
}
