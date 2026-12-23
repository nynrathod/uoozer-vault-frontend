import { useState, useEffect, useRef, useMemo } from 'react'
import { useNavigate, generatePath, useLocation } from 'react-router-dom'
import {
  Search,
  File,
  Folder as FolderIcon,
  Loader2,
  Clock,
  Lock,
  Moon,
  Plus,
  StickyNote,
} from 'lucide-react'
import { useQueryClient } from '@tanstack/react-query'
import { useUIStore } from '@/stores/uiStore'
import { usePreviewStore } from '@/stores/previewStore'
import { useTheme } from '@/hooks/useTheme'
import { useVaultLock } from '@/modules/auth/hooks/useVaultLock'
import { modCombo } from '@/lib/platform'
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
import { formatNoteTime } from '../../utils/formatNoteTime'

/**
 * The ⌘K dialog — ONE centred popup, TWO scopes. "Files" is the app's
 * vault search carried over 1:1; "Notes" searches titles, headings and
 * body content with the query highlighted. Enter opens the pick, ↑↓ walk
 * the list, Esc closes. The empty state carries the three actions people
 * reach for most: new note, theme flip, lock.
 */

type Scope = 'files' | 'notes'

type Row =
  | { kind: 'file'; item: VaultSearchItem }
  | { kind: 'note'; hit: NoteSearchHit }
  | { kind: 'action'; id: string; label: string; icon: typeof Plus; kbd?: string; run: () => void }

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
     the dialog opens on Files exactly as before. */
  const notesScope = pathname.startsWith(ROUTES.NOTES)
  const [scope, setScope] = useState<Scope>(notesScope ? 'notes' : 'files')
  const open = useUIStore((s) => s.searchOpen)
  const setOpen = useUIStore((s) => s.setSearchOpen)
  const navigate = useNavigate()
  const openPreview = usePreviewStore((s) => s.open)
  const queryClient = useQueryClient()
  const inputRef = useRef<HTMLInputElement>(null)
  const containerRef = useRef<HTMLDivElement>(null)
  const { resolvedTheme, setScheme } = useTheme()
  const lockVault = useVaultLock()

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
    const onBackdrop = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false)
      }
    }
    document.addEventListener('mousedown', onBackdrop)
    return () => document.removeEventListener('mousedown', onBackdrop)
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

  const createNote = () => {
    setOpen(false)
    useNotesStore.getState().createNote()
    navigate(ROUTES.NOTES)
  }

  const actions: Extract<Row, { kind: 'action' }>[] = useMemo(() => {
    if (scope !== 'notes' || query.trim()) return []
    return [
      {
        kind: 'action',
        id: 'new-note',
        label: 'New note',
        icon: Plus,
        run: createNote,
      },
      {
        kind: 'action',
        id: 'toggle-theme',
        label: resolvedTheme === 'dark' ? 'Switch to light' : 'Switch to dark',
        icon: Moon,
        run: () => setScheme(resolvedTheme === 'dark' ? 'light' : 'dark'),
      },
      {
        kind: 'action',
        id: 'lock',
        label: 'Lock vault',
        icon: Lock,
        kbd: modCombo('⇧L'),
        run: () => {
          setOpen(false)
          void lockVault()
        },
      },
    ]
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scope, query, resolvedTheme, lockVault])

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
    return [
      ...actions,
      ...hits.map((hit) => ({ kind: 'note' as const, hit })),
    ]
  }, [scope, filteredFiles, noteHits, recentNotes, actions])

  const handleSelectRow = (row: Row) => {
    if (row.kind === 'file') handleSelectFile(row.item)
    else if (row.kind === 'note') openNote(row.hit)
    else row.run()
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
          'flex h-10 w-full items-center gap-2.5 rounded-lg px-2.5 text-left text-[13.5px] transition-colors',
          itemIndex === activeIndex ? 'bg-active-surface' : 'hover:bg-active-surface'
        )}
        onClick={() => handleSelectFile(item)}
        onMouseEnter={() => setActiveIndex(itemIndex)}
      >
        {item.type === 'folder' ? (
          <FolderIcon className="h-4 w-4 shrink-0 text-blue-500" strokeWidth={1.75} />
        ) : (
          <File className="text-ghost h-4 w-4 shrink-0" strokeWidth={1.75} />
        )}
        <p className="text-ink min-w-0 flex-1 truncate font-medium">{item.name}</p>
        <span className="text-muted-foreground shrink-0 text-[12px] tabular-nums">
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
        'flex h-10 w-full items-center gap-2.5 rounded-lg px-2.5 text-left text-[13.5px] transition-colors',
        index === activeIndex ? 'bg-active-surface' : 'hover:bg-active-surface'
      )}
      onClick={() => openNote(hit)}
      onMouseEnter={() => setActiveIndex(index)}
    >
      <StickyNote className="text-ghost h-4 w-4 shrink-0" strokeWidth={1.75} aria-hidden="true" />
      <div className="min-w-0 flex-1">
        <p className="text-ink truncate font-medium">
          <Highlight text={hit.title || 'Untitled'} tokens={tokens} />
        </p>
        {hit.snippet && (
          <p className="text-muted-foreground truncate text-[11.5px]">
            <Highlight text={hit.snippet} tokens={tokens} />
          </p>
        )}
      </div>
      <span className="text-muted-foreground shrink-0 text-[12px]">
        {formatNoteTime(recencyOf(hit.noteId, notes))}
      </span>
    </button>
  )

  const renderActionRow = (
    row: Extract<Row, { kind: 'action' }>,
    index: number
  ) => {
    const Icon = row.icon
    return (
      <button
        key={row.id}
        ref={(el) => {
          itemRefs.current[index] = el
        }}
        className={cn(
          'flex h-10 w-full items-center gap-2.5 rounded-lg px-2.5 text-left text-[13.5px] transition-colors',
          index === activeIndex ? 'bg-active-surface' : 'hover:bg-active-surface'
        )}
        onClick={row.run}
        onMouseEnter={() => setActiveIndex(index)}
      >
        <Icon className="text-ghost h-4 w-4 shrink-0" strokeWidth={1.6} />
        <span className="text-ink flex-1 font-medium">{row.label}</span>
        {row.kbd && <span className="text-muted-foreground text-[12px] tabular-nums">{row.kbd}</span>}
      </button>
    )
  }

  return (
    <div className="bg-black/25 fixed inset-0 z-50 flex items-start justify-center pt-[8vh] backdrop-blur-[2px]">
      <div
        ref={containerRef}
        className="bg-popover text-popover-foreground animate-scale-in shadow-menu flex w-[min(512px,92vw)] flex-col overflow-hidden rounded-xl"
        role="dialog"
        aria-label="Search"
      >
        <div className="border-border/60 flex h-11 shrink-0 items-center gap-2.5 border-b px-3.5">
          <Search className="text-muted-foreground h-4 w-4 shrink-0" strokeWidth={1.75} />
          <input
            ref={inputRef}
            onKeyDown={handleKeyDown}
            placeholder="Search or run a command…"
            className="text-ink placeholder:text-muted-foreground flex-1 bg-transparent text-[14px] outline-none"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
          <span className="text-muted-foreground shrink-0 text-[12px]">Esc</span>
        </div>

        {/* Scope switch — the preselected scope follows the page. */}
        <div className="flex shrink-0 gap-1 px-3 pt-2 pb-1 text-[13px]">
          {(
            [
              ['notes', 'Notes'],
              ['files', 'Files'],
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
                'rounded-md px-2.5 py-1 font-medium transition-colors',
                scope === value
                  ? 'bg-active-surface text-ink'
                  : 'text-muted-foreground hover:text-ink'
              )}
            >
              {label}
            </button>
          ))}
        </div>

        <div ref={listRef} className="max-h-[52vh] overflow-y-auto p-1.5">
          {scope === 'files' ? (
            isLoading ? (
              <div className="text-muted-foreground flex items-center justify-center gap-2 py-8 text-[13px]">
                <Loader2 className="h-4 w-4 animate-spin" />
                Indexing your vault...
              </div>
            ) : rows.length === 0 ? (
              <div className="text-muted-foreground py-8 text-center text-[13px]">
                {isSuggestionMode && allItems.length === 0
                  ? 'Your vault is empty — upload files to get started'
                  : isSuggestionMode
                    ? 'Start typing to search your vault'
                    : `No results found for "${query}"`}
              </div>
            ) : (
              <>
                {isSuggestionMode && suggestions.label && (
                  <div className="text-muted-foreground flex items-center gap-1.5 px-3 py-1.5 text-[11.5px] font-medium">
                    <HeaderIcon className="h-3.5 w-3.5" />
                    {suggestions.label}
                  </div>
                )}
                {filteredFolders.length > 0 && !isSuggestionMode && (
                  <div className="text-muted-foreground px-3 py-1.5 text-[11.5px] font-medium">
                    Folders
                  </div>
                )}
                {filteredFolders.map((item) => renderFileRow(item))}
                {filteredPlainFiles.length > 0 && !isSuggestionMode && (
                  <div className="text-muted-foreground px-3 py-1.5 text-[11.5px] font-medium">
                    Files
                  </div>
                )}
                {filteredPlainFiles.map((item) => renderFileRow(item))}
              </>
            )
          ) : rows.length === 0 ? (
            <div className="text-muted-foreground py-8 text-center text-[13px]">
              {isSuggestionMode
                ? notes.filter((note) => !note.trashed).length === 0
                  ? 'No notes yet — create one to get started'
                  : 'Start typing to search your notes'
                : `No notes match "${query}"`}
            </div>
          ) : (
            <>
              {actions.length > 0 && (
                <div className="text-muted-foreground px-3 py-1.5 text-[11.5px] font-medium">
                  Actions
                </div>
              )}
              {actions.map((row, index) => renderActionRow(row, index))}
              {rows.some((row) => row.kind === 'note') && (
                <div className="text-muted-foreground px-3 py-1.5 text-[11.5px] font-medium">
                  {isSuggestionMode ? 'Recent' : 'Notes'}
                </div>
              )}
              {rows.map((row, index) =>
                row.kind === 'note'
                  ? renderNoteRow(row.hit, index)
                  : null
              )}
            </>
          )}
        </div>

        <div className="border-border/60 text-muted-foreground flex items-center gap-4 border-t px-4 py-2 text-[12px]">
          <span>↑↓ move</span>
          <span>↵ open</span>
          <span className="ml-auto">Esc close</span>
        </div>
      </div>
    </div>
  )
}

function recencyOf(noteId: string, notes: { id: string; updatedAt: string }[]): string {
  return notes.find((note) => note.id === noteId)?.updatedAt ?? ''
}
