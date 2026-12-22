import { useEffect, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { useNavigate } from 'react-router-dom'
import { Image as ImageIcon, Lightbulb, Smile, Trash2, X } from 'lucide-react'
import { ROUTES } from '@/lib/constants'
import { useIsMobile } from '@/hooks/useMediaQuery'
import { useUIStore } from '@/stores/uiStore'
import { VaultLoader } from '@/components/ui/feedback'
import { templateById } from '../data/pageStyles'
import { useNoteKeyboard } from '../hooks/useNoteKeyboard'
import { useNoteLifecycle } from '../hooks/useNoteLifecycle'
import { useNotesView } from '../hooks/useNotesView'
import { NoteEditorProvider, NoteEditorSurface } from '../editor/NoteEditorProvider'
import { useActiveNote } from '../store/selectors'
import { useNotesStore } from '../store/notesStore'
import { countWords } from '../utils/document'
import { BlockHandle } from './editor/BlockHandle'
import { BlockSelection } from './editor/BlockSelection'
import { EmojiPicker } from './editor/EmojiPicker'
import { EmojiPopover } from './editor/EmojiPopover'
import { MentionPicker } from './editor/MentionPicker'
import { MobileFormatBar } from './editor/MobileFormatBar'
import { SelectionBubble } from './editor/SelectionBubble'
import { SlashMenu } from './editor/SlashMenu'
import {
  NotepadSquiggle,
  NotepadTray,
  PlayfulDock,
  WriterDock,
  WriterTopStrip,
} from './kinds/NoteKindChrome'
import { NoteCover } from './NoteCover'
import { NoteCoverPicker } from './NoteCoverPicker'
import { NoteFooter } from './layout/NoteFooter'
import { NoteHeader } from './layout/NoteHeader'
import { NotePageStyleMenu } from './layout/NotePageStyleMenu'
import { NoteTagRow } from './layout/NoteTagRow'
import { TrashDialog } from './TrashDialog'
import { NotesFirstRun, NotesNoSelection, NotesViewEmpty } from './states/NotesEmptyStates'
import type { NoteRecord } from '../types'

/** Kinds that frame the title inside a cover-style card. */
const CARD_KINDS = ['playful'] as const

const KIND_FALLBACK_ICON: Partial<Record<string, typeof Lightbulb>> = {
  playful: Lightbulb,
}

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

  const [styleOpen, setStyleOpen] = useState(false)
  const [coverOpen, setCoverOpen] = useState(false)

  useEffect(() => {
    if (view !== 'trash') return
    useNotesStore.getState().setTrashOpen(true)
    navigate(ROUTES.NOTES, { replace: true })
  }, [view, navigate])

  const create = () => {
    useNotesStore.getState().createNote()
    navigate(ROUTES.NOTES)
  }

  const createFromTemplate = (templateId: string) => {
    useNotesStore.getState().createNote(templateById(templateId))
    navigate(ROUTES.NOTES)
  }

  // While the store hydrates there is exactly one screen: the app loader.
  // No seed notes exist anymore, so nothing else could flicker in first.
  if (!hydrated) {
    return (
      <div className="note-boot">
        <VaultLoader />
      </div>
    )
  }

  const firstRun = notes.length === 0

  return (
    <div className={focusMode ? 'note-focus' : 'note-lite flex h-full min-h-0'}>
      <section className="note-lite-main">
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
            onExitMobileEditor={() => useUIStore.getState().setMobileMenuOpen(true)}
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
  onOpenTag: (tag: string) => void
  children?: ReactNode
}) {
  const kind = note.pageStyle.kind
  const isCardKind = (CARD_KINDS as readonly string[]).includes(kind)
  /* The header owns the exit bar for focus mode, the MOBILE edit header
     (‹ Notes · Saved · ⋯ — the E-Mobile sheet) and the desktop lite bar;
     only the writer kind replaces it with its own strip on desktop. */
  const showLiteHeader = focusMode || isMobile || kind !== 'writer'
  const FallbackIcon = KIND_FALLBACK_ICON[kind] ?? null

  /* Emoji icon picking (page icon) — one shared popover, anchored to the
     tile. No window.prompt anywhere in the module. */
  const [iconPicker, setIconPicker] = useState(false)
  const iconAnchorRef = useRef<HTMLElement | null>(null)
  const pickIcon = (element: HTMLElement | null) => {
    iconAnchorRef.current = element
    setIconPicker(true)
  }
  const setIcon = (icon: string | null) => useNotesStore.getState().setIcon(note.id, icon)

  const removeCover = () => useNotesStore.getState().setPageStyle(note.id, { cover: null })

  /* Notion's quiet "Add icon · Add cover" row above the title. A set cover
     ALSO gets an always-visible "Remove banner" here — the hover pair only
     appears under a pointer, and touch needed a way to remove. */
  const showPageActions = !focusMode && kind !== 'writer' && kind !== 'notepad'
  const pageActions = showPageActions ? (
    <div className="note-page-actions">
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
      {!note.pageStyle.cover ? (
        <button type="button" className="note-page-action" onClick={() => setCoverOpen(true)}>
          <ImageIcon className="h-4 w-4" strokeWidth={1.6} aria-hidden="true" />
          Add cover
        </button>
      ) : (
        <button type="button" className="note-page-action is-quiet" onClick={removeCover}>
          <Trash2 className="h-4 w-4" strokeWidth={1.6} aria-hidden="true" />
          Remove banner
        </button>
      )}
    </div>
  ) : null

  const titleBlock = isCardKind ? (
    <div
      className="note-icon-badge"
      role="button"
      tabIndex={0}
      title="Change icon"
      onClick={(event) => pickIcon(event.currentTarget)}
      onKeyDown={(event) => {
        if (event.key === 'Enter' || event.key === ' ') pickIcon(event.currentTarget)
      }}
    >
      {note.icon ??
        (FallbackIcon ? (
          <FallbackIcon className="h-[26px] w-[26px]" strokeWidth={1.6} aria-hidden="true" />
        ) : null)}
    </div>
  ) : (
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
      {note.icon ??
        (FallbackIcon ? (
          <FallbackIcon className="h-6 w-6" strokeWidth={1.6} aria-hidden="true" />
        ) : (
          '•'
        ))}
    </span>
  )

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
     paper and writer share the 700px column; the notepad pad and the
     playful card derive their sheet widths from it in notes.css. */
  const columnClass =
    kind === 'writer'
      ? 'note-col note-writer-col mx-auto w-full max-w-[700px] px-6 pt-10 sm:px-10 sm:pt-12'
      : isCardKind
        ? 'note-col note-card-body'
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
        {isCardKind && (
          <span className="note-cover-badge">
            <svg
              width="14"
              height="14"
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
        )}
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
      {showLiteHeader && (
        <NoteHeader
          note={note}
          view="all"
          focusMode={focusMode}
          isMobile={isMobile}
          onExitMobileEditor={onExitMobileEditor}
          onOpenStyle={() => setStyleOpen(true)}
          onExpandSidebar={onExpandSidebar}
        />
      )}
      {children}
      <NoteEditorProvider
        noteId={note.id}
        content={note.content}
        onChange={(id, content) => useNotesStore.getState().setContent(id, content)}
      >
        <div className="note-canvas min-h-0 flex-1 overflow-y-auto" {...canvasAttrs}>
          {/* Desktop only: on phones the mobile edit header (‹ Notes ·
              Saved · ⋯) owns the top edge, and a second floating strip
              would overlap it. Palette = style sheet, maximize = the same
              focus mode every other mode has; leaving focus never resets
              the kind (that is what the style sheet is for). */}
          {kind === 'writer' && !focusMode && !isMobile && (
            <WriterTopStrip onOpenStyle={() => setStyleOpen(true)} />
          )}

          {coverBlock}

          {isCardKind ? (
            <div className="note-card">
              <div className={columnClass}>
                {titleBlock}
                <TitleInput note={note} />
                {metaRow}
                {pageActions}
                <NoteEditorSurface />
              </div>
            </div>
          ) : kind === 'notepad' ? (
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
              {kind !== 'writer' && (
                <div className="note-lite-titleblock">
                  {titleBlock}
                  <TitleInput note={note} />
                </div>
              )}
              {kind === 'writer' && (
                <p className="note-writer-date">{formatDate(note.updatedAt)}</p>
              )}
              {kind === 'writer' && <TitleInput note={note} />}
              {metaRow}
              {pageActions}
              <NoteEditorSurface />
              {/* The dock + word count sit IN FLOW at the end of the
                  writer column (desktop): they overlay nothing — the old
                  window-pinned absolutes covered the last lines and the
                  app's bottom bar, and the content could never scroll
                  clear of them. */}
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
              dock on top of it only ever collided with it. The writer's
              dock moved INTO its column (see above); the pad tray and the
              playful dock stay floating as designed. */}
          {kind === 'notepad' && !isMobile && <NotepadTray note={note} />}
          {kind === 'playful' && !isMobile && <PlayfulDock note={note} />}

          {/* Page style — from the palette icon ON THE TOP BAR (every
              kind's lite header now), the writer's top-corner palette, or
              the top-right menu; the cover sheet is separate and opens
              from every cover control. */}
          <NotePageStyleMenu
            noteId={note.id}
            open={styleOpen}
            onClose={() => setStyleOpen(false)}
            onPickIcon={(element) => pickIcon(element)}
            onOpenCover={() => setCoverOpen(true)}
          />
          {/*Cover sheet — Add cover / Change cover / upload / remove. */}
          <NoteCoverPicker noteId={note.id} open={coverOpen} onClose={() => setCoverOpen(false)} />
          <EmojiPopover
            open={iconPicker}
            onClose={() => setIconPicker(false)}
            anchorEl={iconAnchorRef.current}
            label="Change page icon"
            onSelect={(char) => setIcon(char)}
            onRemove={() => setIcon(null)}
          />
        </div>

        {kind === 'paper' && <NoteFooter note={note} focusMode={focusMode} />}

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
      className={`placeholder:text-muted-foreground/40 ${
        note.pageStyle.kind === 'playful' || note.pageStyle.kind === 'notepad'
          ? 'note-title-input mt-3 block w-full bg-transparent outline-none'
          : 'note-lite-title-input note-title-input'
      }`}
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
