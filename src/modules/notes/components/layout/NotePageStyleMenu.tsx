import { useEffect, useRef } from 'react'
import { createPortal } from 'react-dom'
import { Smile, X } from 'lucide-react'
import { cn } from '@/lib/utils'
import { useNotesStore } from '../../store/notesStore'
import {
  kindLocksTypography,
  NOTE_KIND_OPTIONS,
  PAGE_BACKGROUND_OPTIONS,
} from '../../data/pageStyles'
import { DEFAULT_PAGE_STYLE } from '../../types'
import type { NoteKind, PageBackground, PageWidth } from '../../types'

/**
 * Page style — the ONE place a page changes its whole look. Opens only from
 * the top-right note menu; cover hover buttons open the dedicated cover
 * picker instead, never this sheet.
 *
 * Redesigned for speed and calm: four compact mode cards, tight one-line
 * rows, all controls in a single 300px column. Escape, the close button
 * and an outside click dismiss it. Reset returns the page to the default
 * style (Paper, no tint, sans, default size, normal width). Font and text
 * size stay disabled for the modes whose design fixes them (Writer, Notepad, Playful).
 */
export function NotePageStyleMenu({
  noteId,
  open,
  onClose,
  onPickIcon,
  onOpenCover,
}: {
  noteId: string
  open: boolean
  onClose: () => void
  /** Anchors the shared emoji picker on the Icon tile (replaces prompt). */
  onPickIcon?: (element: HTMLElement | null) => void
  /** Opens the cover picker sheet (Change cover / upload / remove). */
  onOpenCover?: () => void
}) {
  const note = useNotesStore((state) => state.notes.find((item) => item.id === noteId) ?? null)
  const setPageStyle = useNotesStore((state) => state.setPageStyle)
  const setNoteKind = useNotesStore((state) => state.setNoteKind)
  const setIcon = useNotesStore((state) => state.setIcon)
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

  return createPortal(
    <div ref={rootRef} className="note-style-panel" role="dialog" aria-label="Page style">
      {/*── Header: bold title + close (per the Notes-Pickers sheet — no
          glyph in front of the title; Escape and outside click also close) ── */}
      <div className="note-style-head">
        <span className="note-style-title">Page style</span>
        <button
          type="button"
          className="note-style-close"
          aria-label="Close page style"
          title="Close (Esc)"
          onClick={onClose}
        >
          <X className="h-4 w-4" strokeWidth={2} aria-hidden="true" />
        </button>
      </div>

      <div className="note-style-body">
        {/*── Mode: the screens ── */}
        <p className="note-style-label">Mode</p>
        <div className="note-style-modes">
          {NOTE_KIND_OPTIONS.map((option) => (
            <button
              key={option.id}
              type="button"
              title={option.description}
              aria-pressed={style.kind === option.id}
              className={cn(
                'note-style-mode',
                `note-style-mode--${option.previewTint}`,
                style.kind === option.id && 'is-active'
              )}
              onClick={() => setNoteKind(note.id, option.id as NoteKind)}
            >
              <span className="note-style-mode-art" aria-hidden="true">
                <span className="note-style-mode-line is-title" />
                <span className="note-style-mode-line" />
                <span className="note-style-mode-line is-last" />
              </span>
              <span className="note-style-mode-name">{option.label}</span>
            </button>
          ))}
        </div>

        {/*── Icon — the current emoji inline at 18px, Change opens the
             shared picker (per the sheet; no tile behind it) ── */}
        <div className="note-style-row is-section">
          <span className="note-style-row-name">Icon</span>
          <span className="note-style-icon" aria-hidden="true">
            {note.icon ?? (
              <Smile className="h-[18px] w-[18px]" strokeWidth={1.6} aria-hidden="true" />
            )}
          </span>
          <button
            type="button"
            className="note-style-mini"
            onClick={(event) => {
              if (onPickIcon) onPickIcon(event.currentTarget)
            }}
          >
            Change
          </button>
          {note.icon && (
            <button
              type="button"
              className="note-style-mini is-quiet"
              onClick={() => setIcon(note.id, null)}
            >
              Remove
            </button>
          )}
        </div>

        {/*── Cover (change/remove both reachable; upload lives in the
             cover sheet this opens — keep the style sheet short) ── */}
        <div className="note-style-row is-section">
          <span className="note-style-row-name">Cover</span>
          <button
            type="button"
            className="note-style-mini"
            onClick={() => {
              onClose()
              onOpenCover?.()
            }}
          >
            {style.cover ? 'Change' : 'Add'}
          </button>
          {style.cover && (
            <button
              type="button"
              className="note-style-mini is-quiet"
              onClick={() => setPageStyle(note.id, { cover: null })}
            >
              Remove
            </button>
          )}
        </div>

        {/*── Background ── */}
        <p className="note-style-label">Background</p>
        <div className="note-style-swatches">
          {PAGE_BACKGROUND_OPTIONS.map((background) => (
            <button
              key={background.id}
              type="button"
              title={background.label}
              aria-label={`${background.label} background`}
              aria-pressed={style.background === background.id}
              className={cn(
                'note-style-swatch',
                background.id !== 'default' && `note-style-swatch-${background.id}`,
                background.id === 'default' && 'note-style-swatch-default',
                style.background === background.id && 'is-active'
              )}
              onClick={() => setPageStyle(note.id, { background: background.id as PageBackground })}
            />
          ))}
        </div>

        {/*── Type ── */}
        <p className="note-style-label">
          Type
          {typeLocked && <span className="note-style-fixed">Locked for the ruled grid</span>}
        </p>
        <div className={cn('note-style-row', typeLocked && 'is-locked')}>
          <span className="note-style-row-name">Font</span>
          <div className="note-style-seg" data-disabled={typeLocked ? 'true' : undefined}>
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
                className={cn('note-style-seg-btn', style.font === value && 'is-active')}
                onClick={() => setPageStyle(note.id, { font: value })}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
        <div className={cn('note-style-row', typeLocked && 'is-locked')}>
          <span className="note-style-row-name">Text size</span>
          <div className="note-style-seg" data-disabled={typeLocked ? 'true' : undefined}>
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
                className={cn('note-style-seg-btn', style.textSize === value && 'is-active')}
                onClick={() => setPageStyle(note.id, { textSize: value })}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        {/*── Width — the resize control: Normal · Stretch · Full. One
             shared measure for every kind, so the level reads identically
             on paper, writer, notepad and playful (Notion-style segment,
             same as the Font and Text size rows above). ── */}
        <p className="note-style-label">Width</p>
        <div className="note-style-row">
          <span className="note-style-row-name">Content</span>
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
                className={cn('note-style-seg-btn', style.width === value && 'is-active')}
                onClick={() => setPageStyle(note.id, { width: value as PageWidth })}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/*── Reset — one tap back to the default style (text-only, per the
          sheet: no glyph) ── */}
      <div className="note-style-foot">
        <button
          type="button"
          className="note-style-reset"
          onClick={() => setPageStyle(note.id, { ...DEFAULT_PAGE_STYLE, kind: 'paper' })}
        >
          Reset to default
        </button>
      </div>
    </div>,
    document.body
  )
}
