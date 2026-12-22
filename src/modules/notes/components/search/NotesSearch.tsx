import { useState, useEffect, useRef, useMemo } from 'react'
import { useNavigate, generatePath, useLocation } from 'react-router-dom'
import {
  Search,
  File,
  Folder as FolderIcon,
  Loader2,
  Clock,
  StickyNote,
} from 'lucide-react'
import { useQueryClient } from '@tanstack/react-query'
import { useUIStore } from '@/stores/uiStore'
import { usePreviewStore } from '@/stores/previewStore'
import {
  useVaultSearch,
  seedStoreFromSearchItem,
  breadcrumbFromIndex,
  recordRecentItem,
  getRecentItems,
  type VaultSearchItem,
} from '@/modules/files/hooks/useVaultSearch'
import { useKeyboardNavigation } from '../../hooks/useKeyboardNavigation'
import { cn, formatBytes } from '@/lib/utils'
import { ROUTES } from '@/lib/constants'
import { useNotesStore } from '../../store/notesStore'
import { notesUrlFor } from '../../hooks/useNotesView'
import { searchNotes, type NoteSearchHit } from '../../utils/searchNotes'

/**
 * Header search — ONE overlay, TWO scopes, the exact SearchCommand UX.
 *
 * · "Files" is the app's existing vault search, carried over 1:1 (same
 *   hooks, same recents/suggested flow, same rows, same shortcuts) so the
 *   100%-working file search keeps working exactly as before.
 * · "Notes" searches note TITLES, HEADINGS and BODY CONTENT via the
 *   module's searchNotes util, with the query highlighted in both the
 *   title and the content snippet. Enter opens the note.
 * The component replaces nothing outside the header's search slot and
 * never touches the vault search's own data flow.
 */

type Scope = 'files' | 'notes'

type Row =
  | { kind: 'file'; item: VaultSearchItem }
  | { kind: 'note'; hit: NoteSearchHit }

function escapeRegex(value: string) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

/** Renders `text` with every query token wrapped in a soft highlight. */
function Highlight({ text, tokens }: { text: string; tokens: string[] }) {
  const clean = tokens.filter(Boolean)
  if (clean.length === 0) return <>{text}</>
  const pattern = new RegExp(`(${clean.map(escapeRegex).join('|')})`, 'gi')
  const parts = text.split(pattern)
  return (
    <>
      {parts.map((part, index) =>
        clean.some((token) => part.toLowerCase().includes(token)) ? (
          <mark key={index} className="notesn-hl">
            {part}
          </mark>
        ) : (
          <span key={index}>{part}</span>
        )
      )}
    </>
  )
}

export function NotesSearch() {
  const { pathname } = useLocation()
  const [query, setQuery] = useState('')
  /* The scope follows the page: on the notes pages the Notes tab is
     ALWAYS the preselected scope (files stay one tap away); anywhere else
     the overlay opens on Files exactly as before. */
  const notesScope = pathname.startsWith(ROUTES.NOTES)
  const [scope, setScope] = useState<Scope>(notesScope ? 'notes' : 'files')
  const open = useUIStore((s) => s.searchOpen)
  const setOpen = useUIStore((s) => s.setSearchOpen)
  const navigate = useNavigate()
  const openPreview = usePreviewStore((s) => s.open)
  const queryClient = useQueryClient()
  const inputRef = useRef<HTMLInputElement>(null)
  const containerRef = useRef<HTMLDivElement>(null)

  const { items: allItems, isLoading } = useVaultSearch()
  const notes = useNotesStore((state) => state.notes)

  useEffect(() => {
    if (open) {
      setQuery('')
      setScope(pathname.startsWith(ROUTES.NOTES) ? 'notes' : 'files')
      setTimeout(() => inputRef.current?.focus(), 50)
    }
  }, [open, pathname])

  useEffect(() => {
    if (!open) return
    const handleClickOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false)
      }
    }
    document.addEventListener('mousedown', handleClickOutside)
    return () => document.removeEventListener('mousedown', handleClickOutside)
  }, [open, setOpen])

  const openCount = useRef(0)
  useEffect(() => {
    if (open) openCount.current += 1
  }, [open])

  /* ── Files scope: the original SearchCommand flow, verbatim ────────── */
  const suggestions = useMemo<{
    items: VaultSearchItem[]
    label: string
    icon: 'recent' | 'suggested'
  }>(() => {
    const recents = getRecentItems(allItems)
    if (recents.length > 0) return { items: recents, label: 'Recent', icon: 'recent' }
    if (allItems.length === 0) return { items: [] as VaultSearchItem[], label: '', icon: 'recent' }
    const seed = openCount.current
    const shuffled = [...allItems]
      .map((item, i) => ({ item, k: ((i + 1) * (seed + 7) * 2654435761) % 100003 }))
      .sort((a, b) => a.k - b.k)
      .map((x) => x.item)
      .slice(0, 6)
    return { items: shuffled, label: 'Suggested', icon: 'suggested' }
  }, [allItems, open])

  const filteredFiles = useMemo(() => {
    if (scope !== 'files') return []
    if (!query.trim()) return suggestions.items
    const q = query.toLowerCase()
    return allItems.filter((item) => item.name.toLowerCase().includes(q)).slice(0, 50)
  }, [scope, query, allItems, suggestions])

  const handleSelectFile = (item: VaultSearchItem) => {
    setOpen(false)
    recordRecentItem(item)
    if (item.type === 'folder') {
      seedStoreFromSearchItem(item)
      const chain = breadcrumbFromIndex(allItems, item.id)
      if (chain.length > 0) {
        queryClient.setQueryData(
          ['breadcrumb', item.id],
          chain.map((c) => ({
            id: c.id,
            uid: c.id,
            parentId: null,
            name: c.name,
            encryptedMetadata: '',
            metadataNonce: '',
            createdAt: new Date().toISOString(),
            updatedAt: new Date().toISOString(),
          }))
        )
      }
      navigate(generatePath(ROUTES.VAULT_FOLDER, { folderId: item.id }))
    } else {
      seedStoreFromSearchItem(item)
      openPreview(item.id)
    }
  }

  /* ── Notes scope: title + heading + body content, highlighted ──────── */
  const tokens = useMemo(() => query.trim().toLowerCase().split(/\s+/).filter(Boolean), [query])

  /* Folder/file grouping — exactly the original overlay's list anatomy. */
  const filteredFolders = useMemo(
    () => filteredFiles.filter((item) => item.type === 'folder'),
    [filteredFiles]
  )
  const filteredPlainFiles = useMemo(
    () => filteredFiles.filter((item) => item.type === 'file'),
    [filteredFiles]
  )
  const noteHits = useMemo(() => {
    if (scope !== 'notes' || !query.trim()) return []
    return searchNotes(query, notes, { limit: 20 })
  }, [scope, query, notes])

  const recentNotes = useMemo(() => {
    if (query.trim()) return []
    return notes
      .filter((note) => !note.trashed)
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
      .slice(0, 6)
  }, [notes, query])

  const openNote = (hit: NoteSearchHit) => {
    setOpen(false)
    useNotesStore.getState().setActive(hit.noteId)
    // Straight to the note: the active note's id rides in the URL, so the
    // address bar always names exactly what opened.
    navigate(notesUrlFor(hit.noteId))
  }

  /* One keyboard rail for both scopes. */
  const rows: Row[] = useMemo(() => {
    if (scope === 'files') {
      return filteredFiles.map((item) => ({ kind: 'file' as const, item }))
    }
    const hits: NoteSearchHit[] = noteHits.length
      ? noteHits
      : recentNotes.map((note) => ({
          noteId: note.id,
          title: note.title || 'Untitled',
          matchedIn: 'title' as const,
          snippet: note.plainText.slice(0, 96),
          score: 0,
        }))
    return hits.map((hit) => ({ kind: 'note' as const, hit }))
  }, [scope, filteredFiles, noteHits, recentNotes])

  const handleSelectRow = (row: Row) => {
    if (row.kind === 'file') handleSelectFile(row.item)
    else openNote(row.hit)
  }

  const { activeIndex, setActiveIndex, itemRefs, listRef, handleKeyDown } = useKeyboardNavigation({
    items: rows,
    onSelect: handleSelectRow,
    open,
    setOpen,
  })

  if (!open) return null

  const isSuggestionMode = !query.trim()
  const HeaderIcon = suggestions.icon === 'recent' ? Clock : StickyNote

  const renderFileRow = (item: VaultSearchItem) => {
    const itemIndex = rows.findIndex((row) => row.kind === 'file' && row.item === item)
    return (
      <button
        key={item.id}
        ref={(el) => {
          itemRefs.current[itemIndex] = el
        }}
        className={cn(
          'flex w-full items-center gap-3 rounded-lg px-3 py-2 text-left transition-colors',
          itemIndex === activeIndex ? 'bg-accent/60' : 'hover:bg-accent/60'
        )}
        onClick={() => handleSelectFile(item)}
        onMouseEnter={() => setActiveIndex(itemIndex)}
      >
        {item.type === 'folder' ? (
          <FolderIcon className="h-[18px] w-[18px] shrink-0 text-blue-500" strokeWidth={1.75} />
        ) : (
          <File className="text-muted-foreground/50 h-[18px] w-[18px] shrink-0" strokeWidth={1.75} />
        )}
        <div className="min-w-0 flex-1">
          <p className="truncate text-[13px] font-medium">{item.name}</p>
        </div>
        <span className="text-muted-foreground/50 text-[11px] tabular-nums">
          {formatBytes(item.size ?? 0)}
        </span>
      </button>
    )
  }

  const renderNoteRow = (hit: NoteSearchHit, index: number) => (
    <button
      key={hit.noteId}
      ref={(el) => {
        itemRefs.current[index] = el
      }}
      className={cn(
        'flex w-full items-center gap-3 rounded-lg px-3 py-2 text-left transition-colors',
        index === activeIndex ? 'bg-accent/60' : 'hover:bg-accent/60'
      )}
      onClick={() => openNote(hit)}
      onMouseEnter={() => setActiveIndex(index)}
    >
      <StickyNote
        className="text-muted-foreground/50 h-[18px] w-[18px] shrink-0"
        strokeWidth={1.75}
        aria-hidden="true"
      />
      <div className="min-w-0 flex-1">
        <p className="truncate text-[13px] font-medium">
          <Highlight text={hit.title || 'Untitled'} tokens={tokens} />
        </p>
        {hit.snippet && (
          <p className="text-muted-foreground/70 truncate text-[11.5px]">
            <Highlight text={hit.snippet} tokens={tokens} />
          </p>
        )}
      </div>
      <span className="bg-secondary text-muted-foreground hidden h-5 shrink-0 items-center rounded px-1.5 text-[10px] font-medium capitalize sm:inline-flex">
        {hit.matchedIn}
      </span>
    </button>
  )

  return (
    <div ref={containerRef} className="absolute inset-0 z-50">
      <div className="bg-card border-border/60 absolute top-0 right-0 left-0 z-50 flex flex-col overflow-hidden rounded-lg border shadow-xl">
        <div className="border-border/60 flex h-10 shrink-0 items-center gap-2.5 border-b px-3.5">
          <Search className="text-muted-foreground/60 h-4 w-4 shrink-0" />
          <input
            ref={inputRef}
            onKeyDown={handleKeyDown}
            placeholder={
              scope === 'files'
                ? 'Search files and folders...'
                : 'Search note titles and content...'
            }
            className="text-foreground placeholder:text-muted-foreground/70 flex-1 bg-transparent text-sm outline-none"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
          <kbd className="border-border/70 bg-muted text-muted-foreground/50 hidden h-[22px] items-center rounded border px-1.5 text-[11px] font-medium shadow-sm sm:inline-flex">
            ESC
          </kbd>
        </div>

        {/* Scope switch — Files keeps its exact behavior; Notes searches
            note content. Same pill language as the rest of the app. */}
        <div className="border-border/60 flex shrink-0 items-center gap-1 border-b px-2.5 py-1.5">
          {(
            [
              ['files', 'Files'],
              ['notes', 'Notes'],
            ] as const
          ).map(([value, label]) => (
            <button
              key={value}
              type="button"
              aria-pressed={scope === value}
              onClick={() => {
                setScope(value)
                setActiveIndex(0)
              }}
              className={cn(
                'flex h-7 items-center rounded-md px-2.5 text-[12px] font-medium transition-colors',
                scope === value
                  ? 'bg-accent/60 text-foreground'
                  : 'text-muted-foreground/70 hover:text-foreground'
              )}
            >
              {label}
            </button>
          ))}
        </div>

        <div ref={listRef} className="max-h-[320px] overflow-y-auto p-1.5">
          {scope === 'files' ? (
            isLoading ? (
              <div className="text-muted-foreground/60 flex items-center justify-center gap-2 py-8 text-[13px]">
                <Loader2 className="h-4 w-4 animate-spin" />
                Indexing your vault...
              </div>
            ) : rows.length === 0 ? (
              <div className="text-muted-foreground/70 py-8 text-center text-[13px]">
                {isSuggestionMode && allItems.length === 0
                  ? 'Your vault is empty — upload files to get started'
                  : isSuggestionMode
                    ? 'Start typing to search your vault'
                    : `No results found for "${query}"`}
              </div>
            ) : (
              <>
                {isSuggestionMode && suggestions.label && (
                  <div className="text-muted-foreground/50 flex items-center gap-1.5 px-3 py-1.5 text-[10px] font-semibold tracking-wider uppercase">
                    <HeaderIcon className="h-3 w-3" />
                    {suggestions.label}
                  </div>
                )}
                {filteredFolders.length > 0 && !isSuggestionMode && (
                  <div className="text-muted-foreground/50 px-3 py-1.5 text-[10px] font-semibold tracking-wider uppercase">
                    Folders
                  </div>
                )}
                {filteredFolders.map((item) => renderFileRow(item))}
                {filteredFolders.length > 0 && filteredPlainFiles.length > 0 && !isSuggestionMode && (
                  <div className="bg-border/60 my-1.5 h-px" />
                )}
                {filteredPlainFiles.length > 0 && !isSuggestionMode && (
                  <div className="text-muted-foreground/50 px-3 py-1.5 text-[10px] font-semibold tracking-wider uppercase">
                    Files
                  </div>
                )}
                {filteredPlainFiles.map((item) => renderFileRow(item))}
              </>
            )
          ) : rows.length === 0 ? (
            <div className="text-muted-foreground/70 py-8 text-center text-[13px]">
              {isSuggestionMode
                ? notes.filter((note) => !note.trashed).length === 0
                  ? 'No notes yet — create one to get started'
                  : 'Start typing to search your notes'
                : `No notes match "${query}"`}
            </div>
          ) : (
            <>
              <div className="text-muted-foreground/50 px-3 py-1.5 text-[10px] font-semibold tracking-wider uppercase">
                {isSuggestionMode ? 'Recent notes' : 'Notes'}
              </div>
              {rows.map((row, index) =>
                row.kind === 'note' ? renderNoteRow(row.hit, index) : null
              )}
            </>
          )}
        </div>

        <div className="border-border/60 text-muted-foreground/60 flex items-center gap-4 border-t px-4 py-2 text-[11px]">
          <span className="flex items-center gap-1">
            <kbd className="border-border/60 bg-muted rounded border px-1 text-[10px]">↑↓</kbd>
            Navigate
          </span>
          <span className="flex items-center gap-1">
            <kbd className="border-border/60 bg-muted rounded border px-1 text-[10px]">↵</kbd>
            Open
          </span>
          <span className="ml-auto flex items-center gap-1">
            <kbd className="border-border/60 bg-muted rounded border px-1 text-[10px]">Esc</kbd>
            Close
          </span>
        </div>
      </div>
    </div>
  )
}
