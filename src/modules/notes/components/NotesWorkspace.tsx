import { useEffect, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { useNavigate } from 'react-router-dom'
import { Image as ImageIcon, Smile, Tag as TagIcon, X } from 'lucide-react'
import { ROUTES } from '@/lib/constants'
import { useIsMobile } from '@/hooks/useMediaQuery'
import { useUIStore } from '@/stores/uiStore'
import { BrandLoader } from '@/components/ui/brand'
import { templateById } from '../data/pageStyles'
import { useNoteKeyboard } from '../hooks/useNoteKeyboard'
import { useNoteLifecycle } from '../hooks/useNoteLifecycle'
import { useNotesView, noteIdFromPath } from '../hooks/useNotesView'
import { NoteEditorProvider, NoteEditorSurface } from '../editor/NoteEditorProvider'
import { useActiveNote } from '../store/selectors'
import { useNotesStore } from '../store/notesStore'
import { countWords } from '../utils/document'
import { BlockHandle } from './editor/BlockHandle'
import { BlockSelection } from './editor/BlockSelection'
import { EmojiPicker } from './editor/EmojiPicker'
import { EmojiPopover, prefetchEmojiData } from './editor/EmojiPopover'
import { MentionPicker } from './editor/MentionPicker'
import { MobileFormatBar } from './editor/MobileFormatBar'
import { SelectionBubble } from './editor/SelectionBubble'
import { SlashMenu } from './editor/SlashMenu'
import { NotepadSquiggle, NotepadTray, WriterDock } from './kinds/NoteKindChrome'
import { NoteCover } from './NoteCover'
import { NoteCoverPicker } from './NoteCoverPicker'
import { NoteIconGlyph } from './NoteIconGlyph'
import { NoteHeader } from './layout/NoteHeader'
import { NotePageStyleMenu } from './layout/NotePageStyleMenu'
import { NoteTagMenu } from './layout/NoteTagMenu'
import { NoteTagRow } from './layout/NoteTagRow'
import { NotesMobileList } from './NotesMobileList'
import { TrashDialog } from './TrashDialog'
import { NotesFirstRun, NotesNoSelection, NotesViewEmpty } from './states/NotesEmptyStates'
import type { NoteRecord } from '../types'

export function NotesWorkspace() {
  const navigate = useNavigate()
  const isMobile = useIsMobile()
  const view = useNotesView()
  useNoteKeyboard()
  const { notice, dismissNotice } = useNoteLifecycle()

  const note = useActiveNote()
  const notes = useNotesStore((state) => state.notes)
  const hydrated = useNotesStore((state) => state.hydrated)
  const focusMode = useNotesStore((state) => state.focusMode)
  const saveError = useNotesStore((state) => state.saveError)
  const loadError = useNotesStore((state) => state.loadError)
  const setTagFilter = useNotesStore((state) => state.setTagFilter)

  const sidebarOpen = useUIStore((state) => state.sidebarOpen)
  const mobileListOpen = useUIStore((state) => state.mobileNotesListOpen)

  const [styleOpen, setStyleOpen] = useState(false)
  const [coverOpen, setCoverOpen] = useState(false)

  /* The emoji / icon catalogs ride their own chunks; once the notes screen
     is on screen and the main thread goes idle they warm in the background,
     so the first picker open is instant and the page load never pays for
     it. */
  useEffect(() => {
    const supportsIdle = 'requestIdleCallback' in window
    const idle: (cb: () => void) => number = supportsIdle
      ? (cb) => window.requestIdleCallback(cb, { timeout: 4000 })
      : (cb) => window.setTimeout(cb, 800)
    const handle = idle(() => prefetchEmojiData())
    return () => {
      if (supportsIdle) window.cancelIdleCallback(handle)
      else window.clearTimeout(handle)
    }
  }, [])

  useEffect(() => {
    if (view !== 'trash') return
    useNotesStore.getState().setTrashOpen(true)
    navigate(ROUTES.NOTES, { replace: true })
  }, [view, navigate])

  /* Entering the module on a phone starts at the list; a location that
     already names a note (deep link, reload) starts at the editor. */
  useEffect(() => {
    const urlNoteId = noteIdFromPath(window.location.pathname)
    useUIStore.getState().setMobileNotesListOpen(!urlNoteId)
  }, [])

  const create = () => {
    useNotesStore.getState().createNote()
    useUIStore.getState().setMobileNotesListOpen(false)
    navigate(ROUTES.NOTES)
  }

  const createFromTemplate = (templateId: string) => {
    useNotesStore.getState().createNote(templateById(templateId))
    useUIStore.getState().setMobileNotesListOpen(false)
    navigate(ROUTES.NOTES)
  }

  // While the store hydrates there is exactly one screen: the app loader.
  // No seed notes exist anymore, so nothing else could flicker in first.
  if (!hydrated) {
    return (
      <div className="note-boot">
        <BrandLoader size={44} />
      </div>
    )
  }

  const firstRun = notes.length === 0

  /* Phones get a dedicated list screen; the editor opens from its rows and
     the editor's back control returns here. Desktop keeps the split view. */
  if (isMobile && mobileListOpen && !firstRun) {
    return (
      <>
        <NotesMobileList />
        <TrashDialog />
      </>
    )
  }

  return (
    <div className={focusMode ? 'note-focus' : 'flex h-full min-h-0 flex-1'}>
      <section className="relative flex min-h-0 min-w-0 flex-1 flex-col">
        {note ? (
          <NoteScreen
            note={note}
            focusMode={focusMode}
            isMobile={isMobile}
            styleOpen={styleOpen}
            setStyleOpen={setStyleOpen}
            coverOpen={coverOpen}
            setCoverOpen={setCoverOpen}
            onExpandSidebar={
              !isMobile && !sidebarOpen
                ? () => useUIStore.getState().setSidebarOpen(true)
                : undefined
            }
            onExitMobileEditor={() => useUIStore.getState().setMobileNotesListOpen(true)}
            onOpenNote={(id) => {
              useNotesStore.getState().setActive(id)
              useUIStore.getState().setMobileNotesListOpen(false)
            }}
            onOpenTag={(tag) => {
              setTagFilter(tag)
              navigate(ROUTES.NOTES)
            }}
          >
            {(loadError || notice || saveError) && (
              <div className="bg-secondary/70 text-foreground border-border/60 flex items-start gap-2 border-b px-4 py-2 text-[12px]">
                <p className="min-w-0 flex-1">{notice || saveError || loadError}</p>
                <button
                  type="button"
                  aria-label="Dismiss"
                  className="text-muted-foreground hover:text-foreground transition-colors"
                  onClick={dismissNotice}
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            )}
          </NoteScreen>
        ) : firstRun ? (
          <NotesFirstRun onCreateFromTemplate={createFromTemplate} />
        ) : isMobile ? (
          <NotesMobileList />
        ) : notes.some((item) => !item.trashed) ? (
          <NotesNoSelection
            onOpen={(id) => {
              useNotesStore.getState().setActive(id)
            }}
            onCreateFromTemplate={createFromTemplate}
          />
        ) : (
          <NotesViewEmpty view={view} onCreate={create} />
        )}
      </section>

      <TrashDialog />
    </div>
  )
}

/* ── The note screen: header + kind canvas + editor + kind chrome ────────── */

function NoteScreen({
  note,
  focusMode,
  isMobile,
  styleOpen,
  setStyleOpen,
  coverOpen,
  setCoverOpen,
  onExpandSidebar,
  onExitMobileEditor,
  onOpenNote,
  onOpenTag,
  children,
}: {
  note: NoteRecord
  focusMode: boolean
  isMobile: boolean
  styleOpen: boolean
  setStyleOpen: (open: boolean) => void
  coverOpen: boolean
  setCoverOpen: (open: boolean) => void
  onExpandSidebar?: () => void
  onExitMobileEditor: () => void
  onOpenNote: (id: string) => void
  onOpenTag: (tag: string) => void
  children?: ReactNode
}) {
  const kind = note.pageStyle.kind

  /* Emoji / icon picking (page icon) — one shared popover, anchored to the
     tile. No window.prompt anywhere in the module. */
  const [iconPicker, setIconPicker] = useState(false)
  const iconAnchorRef = useRef<HTMLElement | null>(null)
  const pickIcon = (element: HTMLElement | null) => {
    iconAnchorRef.current = element
    setIconPicker(true)
  }
  const setIcon = (icon: string | null) => useNotesStore.getState().setIcon(note.id, icon)

  /* The tag menu — anchored under the title's "Add tag" button. */
  const [tagAnchor, setTagAnchor] = useState<HTMLElement | null>(null)

  const removeCover = () => useNotesStore.getState().setPageStyle(note.id, { cover: null })

  /* The quiet hover row over the title: Add icon · Add cover · Add tag.
     It always occupies its space (the title never shifts when it appears);
     hovering the title block, focusing into it, or opening one of its
     sheets reveals it. The notepad's ruled grid has no room for the row —
     its tags stay in the sidebar. */
  const sheetOpen = iconPicker || coverOpen || tagAnchor !== null
  const showPageActions = !focusMode && kind !== 'notepad'
  const pageActions = showPageActions ? (
    <div className="note-hover-actions">
      {!note.icon && (
        <button
          type="button"
          className="note-page-action"
          onClick={(event) => pickIcon(event.currentTarget)}
        >
          <Smile className="h-4 w-4" strokeWidth={1.6} aria-hidden="true" />
          Add icon
        </button>
      )}
      {!note.pageStyle.cover && (
        <button type="button" className="note-page-action" onClick={() => setCoverOpen(true)}>
          <ImageIcon className="h-4 w-4" strokeWidth={1.6} aria-hidden="true" />
          Add cover
        </button>
      )}
      <button
        type="button"
        className="note-page-action"
        onClick={(event) => setTagAnchor(event.currentTarget)}
      >
        <TagIcon className="h-4 w-4" strokeWidth={1.6} aria-hidden="true" />
        Add tag
      </button>
    </div>
  ) : null

  /* The icon tile shows only when an icon is set — Notion shows no
     placeholder square; "Add icon" in the hover row covers the empty case. */
  const titleBlock = note.icon ? (
    <span
      className="note-lite-icontile"
      role="button"
      tabIndex={0}
      title="Change icon"
      onClick={(event) => pickIcon(event.currentTarget)}
      onKeyDown={(event) => {
        if (event.key === 'Enter' || event.key === ' ') pickIcon(event.currentTarget)
      }}
    >
      <NoteIconGlyph value={note.icon} size={28} />
    </span>
  ) : null

  const canvasAttrs = {
    'data-background': note.pageStyle.background,
    'data-font': note.pageStyle.font,
    'data-textsize': note.pageStyle.textSize,
    'data-width': note.pageStyle.width,
    'data-kind': kind,
    ...(note.pageStyle.cover ? { 'data-cover': note.pageStyle.cover } : {}),
  }

  /* Every kind's writing column carries the same `note-col` hook class so
     the width system (data-width on the canvas) sizes them all the same:
     paper and writer share the 700px column; the notepad pad derives its
     sheet width from it in notes.css. */
  const columnClass =
    kind === 'writer'
      ? 'note-col note-writer-col mx-auto w-full max-w-[700px] px-6 pt-8 sm:px-10 sm:pt-10'
      : kind === 'notepad'
        ? 'note-col note-pad-body'
        : 'note-col note-page mx-auto w-full max-w-[700px] px-6 pt-7 sm:px-10 sm:pt-7'

  const metaRow = (
    <>
      {/* The notepad's ruled grid has no room for the tag row — tags stay
          in the sidebar for that mode so every line keeps landing on a
          rule. Every other kind shows them. */}
      {!focusMode && kind !== 'notepad' && (
        <NoteTagRow
          tags={note.tags}
          onChange={(tags) => useNotesStore.getState().setTags(note.id, tags)}
          onOpen={onOpenTag}
        />
      )}
    </>
  )

  /* Cover — for EVERY kind once it is set. Hover shows Change cover ·
     Remove; Change opens the DEDICATED cover picker (never the style
     sheet, which is reachable only from the top-right menu). */
  const coverBlock = note.pageStyle.cover ? (
    <div className="note-cover-holder">
      <div className="note-cover-frame">
        <NoteCover value={note.pageStyle.cover} />
        <div className="note-cover-actions">
          <button type="button" className="note-cover-action" onClick={() => setCoverOpen(true)}>
            Change cover
          </button>
          <button type="button" className="note-cover-action" onClick={removeCover}>
            Remove
          </button>
        </div>
      </div>
    </div>
  ) : null

  return (
    <>
      <NoteHeader
        note={note}
        focusMode={focusMode}
        isMobile={isMobile}
        onExitMobileEditor={onExitMobileEditor}
        onOpenNote={onOpenNote}
        onOpenStyle={() => setStyleOpen(true)}
        onExpandSidebar={onExpandSidebar}
        onSearch={() => useUIStore.getState().setSearchOpen(true)}
        onCreateNote={() => {
          useNotesStore.getState().createNote()
        }}
      />
      {children}
      <NoteEditorProvider
        noteId={note.id}
        content={note.content}
        onChange={(id, content) => useNotesStore.getState().setContent(id, content)}
      >
        <div className="note-canvas min-h-0 flex-1 overflow-y-auto" {...canvasAttrs}>
          {coverBlock}

          {kind === 'notepad' ? (
            <div className="note-pad">
              <div className="note-pad-rings" aria-hidden="true" />
              <div className="note-pad-ruled flex-1">
                <span className="note-pad-margin" aria-hidden="true" />
                <span className="note-pad-badge">
                  <svg
                    width="13"
                    height="13"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth={1.75}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    aria-hidden="true"
                  >
                    <rect x="4" y="11" width="16" height="10" rx="2" />
                    <path d="M8 11V7a4 4 0 0 1 8 0v4" />
                  </svg>
                  Only you can read this
                </span>
                <div className={columnClass}>
                  <div className="note-pad-title">
                    <TitleInput note={note} />
                    <NotepadSquiggle />
                  </div>
                  <p className="note-pad-meta">
                    {formatDate(note.updatedAt, true)}
                    {note.tags.slice(0, 3).map((tag) => (
                      <span key={tag} className="note-pad-chip">
                        #{tag}
                      </span>
                    ))}
                  </p>
                  {metaRow}
                  <NoteEditorSurface />
                </div>
                <p className="note-pad-foot">
                  <span>
                    {countWords(note.plainText).words} words · sealed when you close the pad
                  </span>
                  <span className="flex items-center">
                    <span className="note-pad-foot-dot" />
                    End-to-end encrypted
                  </span>
                </p>
              </div>
            </div>
          ) : (
            <div className={columnClass}>
              {kind === 'writer' && <p className="note-writer-date">{formatDate(note.updatedAt)}</p>}
              <div
                className={`note-lite-titleblock${kind === 'writer' ? ' is-writer' : ''}`}
                data-sheet-open={sheetOpen ? '' : undefined}
              >
                {titleBlock}
                {pageActions}
                <TitleInput note={note} />
              </div>
              {metaRow}
              <NoteEditorSurface />
              {/* The dock + word count sit IN FLOW at the end of the
                  writer column (desktop): they overlay nothing — the
                  content can always scroll clear of them. */}
              {kind === 'writer' && !isMobile && <WriterDock note={note} />}
            </div>
          )}

          <SlashMenu />
          <EmojiPicker />
          <MentionPicker />
          <SelectionBubble />
          <BlockHandle />
          <BlockSelection />
          {/* Kind docks are DESKTOP chrome — on phones the one bottom bar
              is the default accessory bar (MobileFormatBar); a floating
              dock on top of it would only ever collide with it. The
              writer's dock lives IN its column (see above); the pad tray
              stays floating as designed. */}
          {kind === 'notepad' && !isMobile && <NotepadTray note={note} />}

          {/* Page style — opened only from the ⋯ menu. The cover sheet is
              separate and opens from every cover control. */}
          <NotePageStyleMenu
            noteId={note.id}
            open={styleOpen}
            onClose={() => setStyleOpen(false)}
          />
          {/* Cover sheet — Add cover / Change cover / upload / remove. */}
          <NoteCoverPicker noteId={note.id} open={coverOpen} onClose={() => setCoverOpen(false)} />
          <EmojiPopover
            open={iconPicker}
            onClose={() => setIconPicker(false)}
            anchorEl={iconAnchorRef.current}
            label="Change page icon"
            onSelect={(value) => setIcon(value)}
            onRemove={() => setIcon(null)}
            allowIcons
          />
          {tagAnchor && (
            <NoteTagMenu
              noteId={note.id}
              anchorEl={tagAnchor}
              onClose={() => setTagAnchor(null)}
            />
          )}
        </div>

        {isMobile && !focusMode && <MobileFormatBar />}
      </NoteEditorProvider>
    </>
  )
}

function TitleInput({ note }: { note: NoteRecord }) {
  return (
    <input
      value={note.title}
      aria-label="Note title"
      placeholder="Untitled"
      onChange={(event) => useNotesStore.getState().setTitle(note.id, event.target.value)}
      className={
        note.pageStyle.kind === 'notepad'
          ? 'note-title-input mt-3 block w-full bg-transparent outline-none'
          : 'note-lite-title-input note-title-input'
      }
    />
  )
}

function formatDate(iso: string, short = false): string {
  if (short) {
    // The pad's ruled meta cell shows the mockup's compact stamp.
    return new Date(iso).toLocaleDateString('en-GB', {
      weekday: 'short',
      day: 'numeric',
      month: 'short',
    })
  }
  return new Date(iso).toLocaleDateString('en-GB', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
  })
}
