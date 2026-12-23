import { useEffect, useRef } from 'react'
import { createPortal } from 'react-dom'
import { useNotesStore } from '../../store/notesStore'
import { kindLocksTypography, NOTE_KIND_OPTIONS, PAGE_BACKGROUND_OPTIONS } from '../../data/pageStyles'
import { DEFAULT_PAGE_STYLE } from '../../types'
import type { NoteKind, PageBackground } from '../../types'

/**
 * Page style — one quiet column, opened only from the ⋯ menu. Background,
 * font, text size and full width; the mode row keeps the three writing
 * surfaces (Paper, Writer, Notepad) reachable without the old card grid.
 * Escape and an outside click dismiss it; Reset appears only once
 * something actually deviates from the default style.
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
  const typeLocked = kindLocksTypography(style.kind)
  const changed = !sameStyle(style, DEFAULT_PAGE_STYLE)

  return createPortal(
    <div ref={rootRef} className="note-style-panel" role="dialog" aria-label="Page style">
      <div className="note-style-body">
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

        <p className="note-style-label">
          Font
          {typeLocked && <span className="note-style-fixed">Locked for the ruled grid</span>}
        </p>
        <div className={`note-style-seg${typeLocked ? ' is-locked' : ''}`}>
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
              disabled={typeLocked}
              aria-disabled={typeLocked}
              title={typeLocked ? 'Notepad lines must stay on the ruled grid' : label}
              className={`note-style-seg-btn${style.font === value ? ' is-active' : ''}`}
              onClick={() => setPageStyle(note.id, { font: value })}
            >
              {label}
            </button>
          ))}
        </div>

        <p className="note-style-label">
          Text size
          {typeLocked && <span className="note-style-fixed">Locked for the ruled grid</span>}
        </p>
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

        <span className="note-pop-sep" />

        <button
          type="button"
          role="switch"
          aria-checked={style.width === 'full'}
          className="note-style-rowline"
          onClick={() => setPageStyle(note.id, { width: style.width === 'full' ? 'normal' : 'full' })}
        >
          Full width
          <span className={`note-style-switch${style.width === 'full' ? ' is-on' : ''}`}>
            <span className="note-style-switch-knob" />
          </span>
        </button>
      </div>

      {changed && (
        <div className="note-style-foot">
          <button
            type="button"
            className="note-style-reset"
            onClick={() => setPageStyle(note.id, { ...DEFAULT_PAGE_STYLE, kind: style.kind })}
          >
            Reset to default
          </button>
        </div>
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
