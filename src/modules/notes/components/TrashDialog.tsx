import { useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { FileText, RotateCcw, Search, SearchX, Trash2, X } from 'lucide-react'
import { cn } from '@/lib/utils'
import { useNotesStore } from '../store/notesStore'
import { formatNoteTime } from '../utils/formatNoteTime'
import type { NoteRecord } from '../types'

/**
 * Trash — premium, minimal dialog.
 *
 * One calm column: a lead row (tinted icon tile · title · count · close),
 * a search field, the list, and a quiet foot with the destructive action.
 * Escape, the close button and an outside click all dismiss it. Delete
 * stays two-step inline ("Delete" → "Really delete?") with no extra
 * dialogs. No inline styles — the look lives in notes.css.
 */
export function TrashDialog() {
  const open = useNotesStore((state) => state.trashOpen)
  const notes = useNotesStore((state) => state.notes)
  const restoreNote = useNotesStore((state) => state.restoreNote)
  const deleteForever = useNotesStore((state) => state.deleteForever)
  const close = () => useNotesStore.getState().setTrashOpen(false)

  const [query, setQuery] = useState('')
  const [pendingDelete, setPendingDelete] = useState<string | null>(null)
  const [pendingEmpty, setPendingEmpty] = useState(false)

  const trashed = useMemo(
    () =>
      notes
        .filter((note) => note.trashed)
        .filter((note) =>
          (note.title || 'Untitled').toLowerCase().includes(query.trim().toLowerCase())
        ),
    [notes, query]
  )

  /* Fresh state each time it opens. */
  useEffect(() => {
    if (open) {
      setQuery('')
      setPendingDelete(null)
      setPendingEmpty(false)
    }
  }, [open])

  /* Escape closes (matches every other notes overlay). */
  const panelRef = useRef<HTMLDivElement | null>(null)
  useEffect(() => {
    if (!open) return
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') close()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open])

  if (!open) return null

  const confirmForever = (note: NoteRecord) => {
    if (pendingDelete === note.id) {
      deleteForever(note.id)
      setPendingDelete(null)
    } else {
      setPendingDelete(note.id)
      setPendingEmpty(false)
    }
  }

  const emptyTrash = () => {
    if (pendingEmpty) {
      for (const note of trashed) deleteForever(note.id)
      setPendingEmpty(false)
    } else {
      setPendingEmpty(true)
      setPendingDelete(null)
    }
  }

  return createPortal(
    <div
      className="trashd-overlay"
      role="presentation"
      onClick={(event) => {
        if (event.target === event.currentTarget) close()
      }}
    >
      <div
        ref={panelRef}
        className="trashd-panel"
        role="dialog"
        aria-modal="true"
        aria-label="Trash"
        onMouseDown={(event) => event.stopPropagation()}
      >
        {/* Lead row: tile · title · count · close. */}
        <div className="trashd-lead">
          <span className="trashd-tile" aria-hidden="true">
            <Trash2 className="h-4 w-4" strokeWidth={1.8} />
          </span>
          <span className="trashd-title">Trash</span>
          {trashed.length > 0 && <span className="trashd-count">{trashed.length}</span>}
          <button type="button" className="trashd-close" aria-label="Close trash" onClick={close}>
            <X className="h-4 w-4" strokeWidth={2} aria-hidden="true" />
          </button>
        </div>

        <div className="trashd-search">
          <Search aria-hidden="true" />
          <input
            autoFocus
            value={query}
            onChange={(event) => {
              setQuery(event.target.value)
              setPendingDelete(null)
            }}
            onKeyDown={(event) => event.stopPropagation()}
            placeholder="Search trash"
            aria-label="Search trash"
          />
        </div>

        <div className="trashd-list">
          {trashed.length === 0 && (
            <div className="trashd-empty">
              {query ? (
                <>
                  <SearchX className="trashd-empty-icon" strokeWidth={1.75} aria-hidden="true" />
                  No trashed notes match that search.
                </>
              ) : (
                <>
                  <Trash2 className="trashd-empty-icon" strokeWidth={1.5} aria-hidden="true" />
                  Nothing in the trash. Deleted notes rest here until you empty it.
                </>
              )}
            </div>
          )}

          {trashed.map((note) => (
            <div
              key={note.id}
              className={cn('trashd-row', pendingDelete === note.id && 'is-armed')}
            >
              <span className="trashd-ic" aria-hidden="true">
                {note.icon ?? <FileText className="h-4 w-4" strokeWidth={1.6} />}
              </span>
              <span className="trashd-main">
                <span className="trashd-t">{note.title || 'Untitled'}</span>
                <span className="trashd-time">Deleted {formatNoteTime(note.updatedAt)}</span>
              </span>
              <button
                type="button"
                className="trashd-btn"
                aria-label={`Restore ${note.title || 'Untitled'}`}
                onClick={() => {
                  restoreNote(note.id)
                  setPendingDelete(null)
                }}
              >
                <RotateCcw className="h-3.5 w-3.5" strokeWidth={1.7} aria-hidden="true" />
                Restore
              </button>
              <button
                type="button"
                className={cn('trashd-btn is-danger', pendingDelete === note.id && 'is-armed')}
                aria-label={`Delete ${note.title || 'Untitled'} forever`}
                onClick={() => confirmForever(note)}
                onBlur={() => setPendingDelete(null)}
              >
                <Trash2 className="h-3.5 w-3.5" strokeWidth={1.7} aria-hidden="true" />
                {pendingDelete === note.id ? 'Really delete?' : 'Delete'}
              </button>
            </div>
          ))}
        </div>

        {trashed.length > 0 && (
          <div className="trashd-foot">
            <p className="trashd-hint">Notes stay here until you empty the trash.</p>
            <button
              type="button"
              className={cn('trashd-empty-btn', pendingEmpty && 'is-armed')}
              onClick={emptyTrash}
              onMouseLeave={() => setPendingEmpty(false)}
            >
              {pendingEmpty ? 'Delete everything?' : 'Empty trash'}
            </button>
          </div>
        )}
      </div>
    </div>,
    document.body
  )
}
