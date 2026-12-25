
import { useEffect, useMemo, useState } from 'react'
import { ChevronRight, Lock, MoreHorizontal, PanelLeft, Pin, Plus, Search, X } from 'lucide-react'
import { cn } from '@/lib/utils'
import { flushNotes, useNotesStore } from '../../store/notesStore'
import { NoteActionsMenu } from './NoteActionsMenu'
import type { NoteRecord } from '../../types'

/** The note header — the one bar above the editor.
 *
 * Always visible: the encryption lock, the breadcrumb, the save state,
 * the pin and the ⋯ menu. When the tree sidebar is collapsed the three
 * navigation buttons (sidebar, search, new note) take the left edge. The
 * save state degrades honestly: Saving…, Not saved · Retry (clickable),
 * and Offline · kept on this device while the browser is offline.
 *
 * On phones the header is the child-screen bar: the back control returns to
 * the notes list, and a parent page renders as a follow-on breadcrumb
 * step that opens on tap. Focus mode keeps an exit control — Esc alone is
 * not reachable from a touch keyboard. */
export function NoteHeader({
  note,
  focusMode,
  isMobile,
  onExitMobileEditor,
  onOpenStyle,
  onExpandSidebar,
  onSearch,
  onCreateNote,
  onOpenNote,
}: {
  note: NoteRecord
  focusMode: boolean
  isMobile: boolean
  onExitMobileEditor: () => void
  onOpenStyle: () => void
  /** Shown when the tree sidebar is collapsed. */
  onExpandSidebar?: () => void
  /** Opens the ⌘K search dialog (collapsed-sidebar variant). */
  onSearch: () => void
  /** Creates a note (collapsed-sidebar variant). */
  onCreateNote: () => void
  /** Opens another note (breadcrumb steps). */
  onOpenNote: (id: string) => void
}) {
  const saveStatus = useNotesStore((state) => state.saveStatus)
  const notes = useNotesStore((state) => state.notes)
  const setFocusMode = useNotesStore((state) => state.setFocusMode)
  const [offline, setOffline] = useState(!navigator.onLine)

  useEffect(() => {
    const sync = () => setOffline(!navigator.onLine)
    window.addEventListener('online', sync)
    window.addEventListener('offline', sync)
    return () => {
      window.removeEventListener('online', sync)
      window.removeEventListener('offline', sync)
    }
  }, [])

  const parent = useMemo(
    () => (note.parentNoteId ? notes.find((item) => item.id === note.parentNoteId) : undefined),
    [note.parentNoteId, notes]
  )
  const crumbs = useMemo(() => noteCrumbs(note, notes), [note, notes])

  if (focusMode) {
    return (
      <header className="text-ghost note-focus-head">
        <span className="hidden min-[481px]:inline">Header and sidebar hidden · Esc to exit</span>
        <button type="button" className="note-focus-exit" onClick={() => setFocusMode(false)}>
          <X className="h-4 w-4" strokeWidth={2} aria-hidden="true" />
          Exit focus
        </button>
      </header>
    )
  }

  if (isMobile) {
    return (
      <header className="note-mobile-edithead">
        <button type="button" className="note-mobile-back" onClick={onExitMobileEditor}>
          <MobileChevron />
          Notes
        </button>
        {parent && (
          <>
            <ChevronRight className="text-ghost h-3.5 w-3.5 shrink-0" strokeWidth={2} aria-hidden="true" />
            <button
              type="button"
              className="note-mobile-crumb"
              onClick={() => onOpenNote(parent.id)}
              aria-label={`Open ${parent.title || 'Untitled'}`}
            >
              {parent.title || 'Untitled'}
            </button>
          </>
        )}
        <SaveState saveStatus={saveStatus} offline={offline} />
        <NoteActionsMenu
          note={note}
          onOpenStyle={onOpenStyle}
          className="note-mobile-more"
          label="More actions"
        >
          <MoreHorizontal className="h-5 w-5" strokeWidth={2} />
        </NoteActionsMenu>
      </header>
    )
  }

  return (
    <header className="note-desktop-head flex h-12 flex-none items-center gap-1.5 px-3.5 text-[13.5px]">
      {onExpandSidebar ? (
        <>
          <HeaderButton label="Open sidebar" onClick={onExpandSidebar}>
            <PanelLeft className="h-4 w-4" strokeWidth={1.6} />
          </HeaderButton>
          <HeaderButton label="Search" onClick={onSearch}>
            <Search className="h-4 w-4" strokeWidth={1.6} />
          </HeaderButton>
          <HeaderButton label="New note" onClick={onCreateNote}>
            <Plus className="h-4 w-4" strokeWidth={1.6} />
          </HeaderButton>
        </>
      ) : (
        <span className="text-success mr-0.5 flex flex-none" title="End-to-end encrypted">
          <Lock className="h-3.5 w-3.5" strokeWidth={1.6} aria-hidden="true" />
        </span>
      )}

      <nav className="text-muted-foreground flex min-w-0 items-center gap-1.5 overflow-hidden" aria-label="Note path">
        {crumbs.map((crumb) => (
          <span key={crumb.id} className="inline-flex items-center gap-1.5 truncate">
            {crumb.id === 'ellipsis' ? (
              <span className="text-ghost truncate">{crumb.label}</span>
            ) : (
              <button
                type="button"
                className="hover:text-foreground truncate transition-colors"
                aria-label={`Open ${crumb.label}`}
                onClick={() => onOpenNote(crumb.id)}
              >
                {crumb.label}
              </button>
            )}
            <span className="text-ghost" aria-hidden="true">
              /
            </span>
          </span>
        ))}
        <span className="text-foreground truncate font-medium">{note.title || 'Untitled'}</span>
      </nav>

      <SaveState saveStatus={saveStatus} offline={offline} />

      <PinButton noteId={note.id} />

      <NoteActionsMenu note={note} onOpenStyle={onOpenStyle} />
    </header>
  )
}

function SaveState({ saveStatus, offline }: { saveStatus: string; offline: boolean }) {
  if (offline) {
    return (
      <span className="note-hsave is-offline">Offline · kept on this device</span>
    )
  }
  if (saveStatus === 'saving') {
    return <span className="note-hsave">Saving…</span>
  }
  if (saveStatus === 'error') {
    return (
      <button type="button" className="note-hsave is-error" onClick={() => void flushNotes()}>
        Not saved · Retry
      </button>
    )
  }
  return <span className="note-hsave">Saved</span>
}

function PinButton({ noteId }: { noteId: string }) {
  const pinned = useNotesStore((state) => state.notes.find((n) => n.id === noteId)?.pinned)
  const togglePin = useNotesStore((state) => state.togglePin)
  return (
    <button
      type="button"
      className={cn('note-editor-hbtn', pinned && 'is-pinned')}
      aria-label={pinned ? 'Unpin note' : 'Pin note'}
      aria-pressed={pinned}
      title={pinned ? 'Unpin note' : 'Pin note'}
      onClick={() => togglePin(noteId)}
    >
      <Pin className={cn('h-4 w-4', pinned && 'fill-current')} strokeWidth={1.8} />
    </button>
  )
}

function HeaderButton({
  label,
  onClick,
  children,
}: {
  label: string
  onClick: () => void
  children: React.ReactNode
}) {
  return (
    <button
      type="button"
      className="note-editor-hbtn"
      aria-label={label}
      title={label}
      onClick={onClick}
    >
      {children}
    </button>
  )
}

function MobileChevron() {
  return (
    <svg
      width="20"
      height="20"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="m15 18-6-6 6-6" />
    </svg>
  )
}

/** Breadcrumb steps above the current note: root … immediate parent.
 * Deep chains compress to `root / … / parent`, shallow ones show every
 * step; the current note itself renders after the steps. */
function noteCrumbs(note: NoteRecord, notes: NoteRecord[]): { id: string; label: string }[] {
  const byId = new Map(notes.map((n) => [n.id, n]))
  const chain: NoteRecord[] = []
  let cursor = note.parentNoteId ? byId.get(note.parentNoteId) : undefined
  while (cursor && chain.length < 8) {
    chain.unshift(cursor)
    cursor = cursor.parentNoteId ? byId.get(cursor.parentNoteId) : undefined
  }
  if (chain.length <= 2) {
    return chain.map((n) => ({ id: n.id, label: n.title || 'Untitled' }))
  }
  const steps = [
    { id: chain[0]!.id, label: chain[0]!.title || 'Untitled' },
    { id: 'ellipsis', label: '…' },
  ]
  const parent = chain[chain.length - 1]!
  steps.push({ id: parent.id, label: parent.title || 'Untitled' })
  return steps
}
