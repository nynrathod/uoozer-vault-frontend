import { useEffect, useRef, useState, type ReactNode } from 'react'
import { ChevronRight, Maximize2, Palette, Trash2 } from 'lucide-react'
import { modCombo } from '@/lib/platform'
import { useNotesStore } from '../../store/notesStore'
import { countWords } from '../../utils/document'
import type { NoteRecord, NoteView } from '../../types'

/** The ⋯ dropdown — the note's one overflow menu. Page style and Focus
 * mode live here (never as loose header buttons), Move to trash is the
 * only destructive row, and the footer answers the two questions people
 * actually ask: how much is on the page, and is it private. */
export function NoteActionsMenu({
  note,
  view = 'all',
  onOpenStyle,
  className,
  label = 'More actions',
  children,
}: {
  note: NoteRecord
  view?: NoteView
  onOpenStyle: () => void
  /** Override the trigger's class (mobile header uses its own chip look). */
  className?: string
  /** Accessibility label for the trigger. */
  label?: string
  /** Custom trigger content (defaults to the ⋯ glyph). */
  children?: ReactNode
}) {
  const [open, setOpen] = useState(false)
  const rootRef = useRef<HTMLDivElement>(null)
  const setFocusMode = useNotesStore((state) => state.setFocusMode)
  const trashNote = useNotesStore((state) => state.trashNote)

  useEffect(() => {
    if (!open) return
    const close = (event: MouseEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false)
    }
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false)
    }
    window.addEventListener('mousedown', close)
    window.addEventListener('keydown', onKey)
    return () => {
      window.removeEventListener('mousedown', close)
      window.removeEventListener('keydown', onKey)
    }
  }, [open])

  const words = countWords(note.plainText).words

  return (
    <div className="relative" ref={rootRef}>
      <button
        type="button"
        className={className ?? 'note-editor-hbtn is-more'}
        aria-label={label}
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen((current) => !current)}
      >
        {children ?? <MoreGlyph />}
      </button>

      {open && (
        <div className="note-pop note-more-menu right-0" role="menu" aria-label="Note actions">
          <button
            type="button"
            className="note-pop-item"
            role="menuitem"
            onClick={() => {
              onOpenStyle()
              setOpen(false)
            }}
          >
            <Palette className="h-4 w-4" strokeWidth={1.6} />
            <span className="flex-1 text-left">Page style</span>
            <ChevronRight className="text-muted-foreground h-3.5 w-3.5" strokeWidth={1.8} />
          </button>
          <button
            type="button"
            className="note-pop-item"
            role="menuitem"
            onClick={() => {
              setFocusMode(true)
              setOpen(false)
            }}
          >
            <Maximize2 className="h-4 w-4" strokeWidth={1.6} />
            <span className="flex-1 text-left">Focus mode</span>
            <span className="note-pop-kbd">{modCombo('⇧F')}</span>
          </button>
          <span className="note-pop-sep" />
          <button
            type="button"
            className="note-pop-item note-pop-danger"
            role="menuitem"
            onClick={() => {
              trashNote(note.id, view)
              setOpen(false)
              window.dispatchEvent(new CustomEvent('note:trashed'))
            }}
          >
            <Trash2 className="h-4 w-4" strokeWidth={1.6} /> Move to trash
          </button>
          <span className="note-pop-sep" />
          <div className="note-more-info">
            <span>
              {words} {words === 1 ? 'word' : 'words'} · edited {relativeStamp(note.updatedAt)}
            </span>
            <span>End-to-end encrypted</span>
          </div>
        </div>
      )}
    </div>
  )
}

function MoreGlyph() {
  return (
    <svg
      width="18"
      height="18"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2.6}
      strokeLinecap="round"
      aria-hidden="true"
    >
      <path d="M5 12h.01M12 12h.01M19 12h.01" />
    </svg>
  )
}

/** Compact "edited" label: just now · 5m ago · 2h ago · days fall back to a date. */
function relativeStamp(iso: string): string {
  const then = new Date(iso).getTime()
  if (!Number.isFinite(then)) return 'recently'
  const minutes = Math.round((Date.now() - then) / 60_000)
  if (minutes < 1) return 'just now'
  if (minutes < 60) return `${minutes}m ago`
  const hours = Math.round(minutes / 60)
  if (hours < 24) return `${hours}h ago`
  return new Date(then).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })
}
