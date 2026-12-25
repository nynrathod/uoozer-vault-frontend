
import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react'
import { createPortal } from 'react-dom'
import { useNavigate } from 'react-router-dom'
import {
  Check,
  ChevronDown,
  ChevronRight,
  Copy,
  FileText,
  Layers,
  MoreHorizontal,
  PencilLine,
  Pin,
  Plus,
  RefreshCw,
  Search,
  Star,
  StickyNote,
  Trash2,
} from 'lucide-react'
import { cn } from '@/lib/utils'
import { ROUTES } from '@/lib/constants'
import { MobileMenuButton } from '@/app/layouts/MobileMenuButton'
import { useUIStore } from '@/stores/uiStore'
import { useNotesView } from '../hooks/useNotesView'
import { buildNoteTree, readExpanded, writeExpanded, type NoteTreeNode } from '../utils/noteTree'
import { noteCounts } from '../utils/document'
import { formatNoteTime } from '../utils/formatNoteTime'
import { useNotesStore } from '../store/notesStore'
import { NoteIconGlyph } from './NoteIconGlyph'
import type { NoteKind, NoteRecord, NoteView } from '../types'

interface ViewOption {
  id: Exclude<NoteView, 'trash'>
  label: string
  icon: typeof Star
}

const VIEW_OPTIONS: ViewOption[] = [
  { id: 'all', label: 'All notes', icon: Layers },
  { id: 'starred', label: 'Starred', icon: Star },
  { id: 'pinned', label: 'Pinned', icon: Pin },
]

const KIND_ICON: Partial<Record<NoteKind, typeof FileText>> = {
  writer: RefreshCw,
  notepad: StickyNote,
}

interface RowMenuState {
  note: NoteRecord
  x: number
  y: number
}

function RowIcon({ note, size = 18 }: { note: NoteRecord; size?: number }) {
  const Icon = KIND_ICON[note.pageStyle.kind] ?? FileText
  return note.icon ? (
    <span className="flex-none leading-none" aria-hidden="true">
      <NoteIconGlyph value={note.icon} size={Math.max(13, size - 3)} />
    </span>
  ) : (
    <Icon style={{ width: size, height: size, strokeWidth: 1.6 }} aria-hidden="true" />
  )
}

/** The phone-sized notes screen: every page in one thumb-friendly list. */
export function NotesMobileList() {
  const navigate = useNavigate()
  const view = useNotesView()
  const notes = useNotesStore((state) => state.notes)
  const activeNoteId = useNotesStore((state) => state.activeNoteId)
  const hydrated = useNotesStore((state) => state.hydrated)

  const [expanded, setExpanded] = useState<Record<string, boolean>>(readExpanded)
  const [viewMenuOpen, setViewMenuOpen] = useState(false)
  const [rowMenu, setRowMenu] = useState<RowMenuState | null>(null)
  const [renamingId, setRenamingId] = useState<string | null>(null)
  const [renameValue, setRenameValue] = useState('')

  const counts = useMemo(() => noteCounts(notes), [notes])
  const tree = useMemo(() => buildNoteTree(notes), [notes])
  const pinned = useMemo(
    () => notes.filter((note) => note.pinned && !note.trashed).slice(0, 3),
    [notes]
  )

  const visibleTree = useMemo(() => {
    const keepNode = (node: NoteTreeNode): boolean => {
      if (view === 'all' || view === 'trash') return true
      return view === 'starred' ? node.note.starred : node.note.pinned
    }
    const walk = (nodes: NoteTreeNode[]): NoteTreeNode[] =>
      nodes
        .map((node) => ({ ...node, children: walk(node.children) }))
        .filter((node) => keepNode(node) || node.children.length > 0)
    return walk(tree)
  }, [tree, view])

  const isOpen = (node: NoteTreeNode): boolean => expanded[node.note.id] ?? node.children.length > 0

  const toggleExpanded = (id: string) => {
    setExpanded((state) => {
      const next = { ...state, [id]: !(state[id] ?? true) }
      writeExpanded(next)
      return next
    })
  }

  const openNote = (id: string) => {
    useNotesStore.getState().setActive(id)
    useUIStore.getState().setMobileNotesListOpen(false)
  }

  const createRootNote = () => {
    useNotesStore.getState().createNote()
    useNotesStore.getState().setTagFilter(null)
    navigate(ROUTES.NOTES)
    useUIStore.getState().setMobileNotesListOpen(false)
  }

  const createChild = (parentId: string) => {
    useNotesStore.getState().createChildNote(parentId)
    useNotesStore.getState().setTagFilter(null)
    navigate(ROUTES.NOTES)
    useUIStore.getState().setMobileNotesListOpen(false)
  }

  const gotoView = (next: Exclude<NoteView, 'trash'>) => {
    useNotesStore.getState().setTagFilter(null)
    navigate(
      next === 'starred'
        ? ROUTES.NOTES_STARRED
        : next === 'pinned'
          ? ROUTES.NOTES_PINNED
          : ROUTES.NOTES
    )
    setViewMenuOpen(false)
  }

  const commitRename = () => {
    if (renamingId) {
      const title = renameValue.trim()
      if (title) useNotesStore.getState().setTitle(renamingId, title)
    }
    setRenamingId(null)
  }

  /* Escape / outside press close the view popover and the row menu. */
  const viewMenuRef = useRef<HTMLDivElement | null>(null)
  const rowMenuRef = useRef<HTMLDivElement | null>(null)
  useEffect(() => {
    if (!viewMenuOpen && !rowMenu) return
    const close = () => {
      setViewMenuOpen(false)
      setRowMenu(null)
    }
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') close()
    }
    const onDown = (event: PointerEvent) => {
      const target = event.target
      if (
        target instanceof Node &&
        (viewMenuRef.current?.contains(target) || rowMenuRef.current?.contains(target))
      )
        return
      close()
    }
    window.addEventListener('pointerdown', onDown, true)
    window.addEventListener('keydown', onKey)
    return () => {
      window.removeEventListener('pointerdown', onDown, true)
      window.removeEventListener('keydown', onKey)
    }
  }, [viewMenuOpen, rowMenu])

  const renderRow = (node: NoteTreeNode, depth: number) => {
    const { note, children } = node
    const hasKids = children.length > 0
    const expandedNow = isOpen(node)
    const isActive = note.id === activeNoteId
    return (
      <div key={note.id}>
        {renamingId === note.id ? (
          <div className="nml-row" style={{ paddingLeft: 8 + depth * 18 }}>
            <RowIcon note={note} />
            <input
              autoFocus
              value={renameValue}
              aria-label="Rename note"
              onChange={(event) => setRenameValue(event.target.value)}
              onBlur={commitRename}
              onKeyDown={(event) => {
                event.stopPropagation()
                if (event.key === 'Enter') commitRename()
                if (event.key === 'Escape') setRenamingId(null)
              }}
              className="min-w-0 flex-1 bg-transparent text-[14px] outline-none"
            />
          </div>
        ) : (
          <div
            className={cn('nml-row', isActive && 'is-active')}
            style={{ paddingLeft: 8 + depth * 18 } as CSSProperties}
          >
            {hasKids && (
              <button
                type="button"
                aria-label={expandedNow ? 'Collapse' : 'Expand'}
                className="nml-twist"
                onClick={(event) => {
                  event.stopPropagation()
                  toggleExpanded(note.id)
                }}
              >
                <ChevronRight
                  className={cn('h-4 w-4 transition-transform', expandedNow && 'rotate-90')}
                  strokeWidth={1.75}
                  aria-hidden="true"
                />
              </button>
            )}
            <button type="button" className="nml-open" onClick={() => openNote(note.id)}>
              <RowIcon note={note} />
              <span className="nml-title">{note.title || 'Untitled'}</span>
              <span className="nml-time">{formatNoteTime(note.updatedAt)}</span>
            </button>
            <button
              type="button"
              aria-label="Note actions"
              className="nml-more"
              onClick={(event) => {
                const rect = event.currentTarget.getBoundingClientRect()
                setRowMenu({ note, x: rect.left, y: rect.bottom + 4 })
              }}
            >
              <MoreHorizontal className="h-4 w-4" strokeWidth={2.2} aria-hidden="true" />
            </button>
          </div>
        )}
        {expandedNow && children.map((child) => renderRow(child, depth + 1))}
      </div>
    )
  }

  const renderRowMenu = () => {
    if (!rowMenu) return null
    const { note, x, y } = rowMenu
    const item =
      'hover:bg-hover-surface text-ink flex w-full items-center gap-2.5 rounded-lg px-3 py-2.5 text-left text-[13.5px] transition-colors'
    return createPortal(
      <div
        ref={rowMenuRef}
        className="bg-card border-border/70 shadow-menu w-[216px] rounded-xl border p-1.5"
        style={{
          position: 'fixed',
          left: Math.min(x, Math.max(8, window.innerWidth - 224)),
          top: Math.min(y, Math.max(8, window.innerHeight - 264)),
          zIndex: 70,
        }}
        role="menu"
        aria-label="Note actions"
      >
        <button
          type="button"
          className={item}
          onClick={() => {
            openNote(note.id)
            setRowMenu(null)
          }}
        >
          <FileText className="h-4 w-4" strokeWidth={1.6} /> Open
        </button>
        <button
          type="button"
          className={item}
          onClick={() => {
            setRenamingId(note.id)
            setRenameValue(note.title)
            setRowMenu(null)
          }}
        >
          <PencilLine className="h-4 w-4" strokeWidth={1.6} /> Rename
        </button>
        <button
          type="button"
          className={item}
          onClick={() => {
            createChild(note.id)
            setRowMenu(null)
          }}
        >
          <Plus className="h-4 w-4" strokeWidth={1.6} /> Add child page
        </button>
        <button
          type="button"
          className={item}
          onClick={() => {
            useNotesStore.getState().duplicateNote(note.id)
            setRowMenu(null)
          }}
        >
          <Copy className="h-4 w-4" strokeWidth={1.6} /> Duplicate
        </button>
        <span className="bg-border/60 my-1 block h-px" />
        <button
          type="button"
          className={cn(item, 'text-destructive hover:bg-destructive/10')}
          onClick={() => {
            useNotesStore.getState().trashNote(note.id, view)
            setRowMenu(null)
          }}
        >
          <Trash2 className="h-4 w-4" strokeWidth={1.6} /> Move to trash
        </button>
      </div>,
      document.body
    )
  }

  const currentView = VIEW_OPTIONS.find((option) => option.id === view) ?? VIEW_OPTIONS[0]!
  const ViewIcon = currentView.icon

  return (
    <div className="nml">
      <header className="nml-head">
        <MobileMenuButton />
        <h1 className="text-ink text-[17px] font-semibold">Notes</h1>
        <div className="min-w-0 flex-1" />
        <button
          type="button"
          className="nml-headbtn"
          aria-label="Search"
          onClick={() => useUIStore.getState().setSearchOpen(true)}
        >
          <Search className="h-[18px] w-[18px]" strokeWidth={1.75} />
        </button>
        <div className="relative">
          <button
            type="button"
            className="nml-headbtn"
            aria-expanded={viewMenuOpen}
            aria-label="Switch notes view"
            onClick={() => setViewMenuOpen((open) => !open)}
          >
            <ViewIcon className="h-[18px] w-[18px]" strokeWidth={1.75} />
            <ChevronDown
              className={cn('h-3 w-3 transition-transform', viewMenuOpen && 'rotate-180')}
              strokeWidth={1.75}
              aria-hidden="true"
            />
          </button>
          {viewMenuOpen && (
            <div ref={viewMenuRef} className="nml-viewmenu" role="menu" aria-label="Notes view">
              {VIEW_OPTIONS.map((option) => {
                const current = view === option.id
                const Icon = option.icon
                return (
                  <button
                    key={option.id}
                    type="button"
                    role="menuitemradio"
                    aria-checked={current}
                    className={cn('nml-viewitem', current && 'is-current')}
                    onClick={() => gotoView(option.id)}
                  >
                    <Icon className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                    <span className="min-w-0 flex-1 text-left">{option.label}</span>
                    <span className="nml-viewcount">{counts[option.id]}</span>
                    {current && <Check className="h-4 w-4" strokeWidth={2.2} aria-hidden="true" />}
                  </button>
                )
              })}
            </div>
          )}
        </div>
        <button
          type="button"
          className="nml-headbtn is-primary"
          aria-label="New note"
          onClick={createRootNote}
        >
          <Plus className="h-[18px] w-[18px]" strokeWidth={2} />
        </button>
      </header>

      <div className="nml-scroll">
        {!hydrated ? (
          <div className="nml-skeleton" aria-label="Loading notes">
            {[86, 62, 74, 54, 90, 68].map((width, index) => (
              <span key={index} className="nml-skeleton-row" style={{ width }} />
            ))}
          </div>
        ) : (
          <>
            {pinned.length > 0 && (
              <>
                <p className="nml-label">Pinned</p>
                {pinned.map((note) => (
                  <div
                    key={note.id}
                    className={cn('nml-row', note.id === activeNoteId && 'is-active')}
                    style={{ paddingLeft: 8 }}
                  >
                    <button
                      type="button"
                      className="nml-open"
                      onClick={() => openNote(note.id)}
                      aria-label={note.title || 'Untitled'}
                    >
                      <RowIcon note={note} />
                      <span className="nml-title">{note.title || 'Untitled'}</span>
                      <span className="nml-time">{formatNoteTime(note.updatedAt)}</span>
                    </button>
                    <button
                      type="button"
                      aria-label="Note actions"
                      className="nml-more"
                      onClick={(event) => {
                        const rect = event.currentTarget.getBoundingClientRect()
                        setRowMenu({ note, x: rect.left, y: rect.bottom + 4 })
                      }}
                    >
                      <MoreHorizontal className="h-4 w-4" strokeWidth={2.2} aria-hidden="true" />
                    </button>
                  </div>
                ))}
              </>
            )}

            <p className="nml-label">All notes</p>
            {visibleTree.map((node) => renderRow(node, 0))}
            {visibleTree.length === 0 && (
              <p className="nml-empty">
                {view === 'starred'
                  ? 'No starred notes yet.'
                  : view === 'pinned'
                    ? 'No pinned notes yet.'
                    : 'No notes yet. Create one with the + button.'}
              </p>
            )}

            <button
              type="button"
              className="nml-trash"
              onClick={() => useNotesStore.getState().setTrashOpen(true)}
            >
              <Trash2 className="h-4 w-4 flex-none" strokeWidth={1.6} aria-hidden="true" />
              <span className="flex-1 text-left">Trash</span>
              {counts.trash > 0 && <span className="nml-viewcount">{counts.trash}</span>}
            </button>
          </>
        )}
      </div>

      {renderRowMenu()}
    </div>
  )
}
