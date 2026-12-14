import { useEffect, useRef } from 'react'
import { createPortal } from 'react-dom'
import { Image as ImageIcon, Lock, Palette, Smile, Trash2, X } from 'lucide-react'
import { cn } from '@lib/utils'
import { useNotesStore } from '../../store/notesStore'
import { NOTE_KIND_OPTIONS, PAGE_BACKGROUND_OPTIONS } from '../../data/pageStyles'
import { COVER_PRESETS } from '../../data/covers'
import { BURN_OPTIONS, PAGE_FONTS, PAGE_TEXT_SIZES } from '../../validation'
import type { BurnAfter, NoteKind, PageBackground, PageFont, PageTextSize } from '../../types'

/**
 * Page style — the one place a page changes its look.
 *
 * Design: a quiet sheet with a header (title + close; Escape and outside
 * click close too), uppercase section labels, tinted kind cards, compact
 * rows and the module's familiar segments/switches. Every value lives in
 * notes.css (`.note-style-*` riding the §1 page tokens) — the component
 * carries no inline styles, so light/dark and future tweaks stay in one
 * place. Features are all here: kind, icon, cover, background, font, text
 * size, full width, lock, burn, delete.
 */
export function NotePageStyleMenu({
  noteId,
  open,
  onClose,
  onPickIcon,
}: {
  noteId: string
  open: boolean
  onClose: () => void
  /** Anchors the shared emoji picker on the Icon tile (replaces prompt). */
  onPickIcon?: (element: HTMLElement | null) => void
}) {
  const note = useNotesStore((state) => state.notes.find((item) => item.id === noteId) ?? null)
  const setPageStyle = useNotesStore((state) => state.setPageStyle)
  const setNoteKind = useNotesStore((state) => state.setNoteKind)
  const setIcon = useNotesStore((state) => state.setIcon)
  const rootRef = useRef<HTMLDivElement>(null)
  const iconTileRef = useRef<HTMLSpanElement>(null)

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

  /* PORTAL to document.body — the panel is a top-level sheet (fixed
     placement in notes.css; a bottom sheet on phones). Rendering inside the
     canvas used to inherit it as the positioning context, pushing "Change
     cover" below the fold. */
  return createPortal(
    <div
      ref={rootRef}
      className="note-pop note-style-panel"
      role="dialog"
      aria-label="Page style"
    >
      {/*── Header: title + close (Escape and outside click also close) ── */}
      <div className="note-style-head">
        <Palette className="h-3.5 w-3.5" strokeWidth={1.6} aria-hidden="true" />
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
        {/*── Kind: the six screens ── */}
        <p className="note-style-label">Kind</p>
        <div className="note-style-kind-grid">
          {NOTE_KIND_OPTIONS.map((option) => (
            <button
              key={option.id}
              type="button"
              title={option.description}
              aria-pressed={style.kind === option.id}
              className={cn(
                'note-style-kind',
                `note-style-kind--${option.previewTint}`,
                style.kind === option.id && 'is-active'
              )}
              onClick={() => setNoteKind(note.id, option.id as NoteKind)}
            >
              <span className="note-style-kind-art" aria-hidden="true" />
              <span className="note-style-kind-line is-title" aria-hidden="true" />
              <span className="note-style-kind-line" aria-hidden="true" />
              <span className="note-style-kind-line is-last" aria-hidden="true" />
              <span className="note-style-kind-name">{option.label}</span>
            </button>
          ))}
        </div>

        {/*── Icon ── */}
        <p className="note-style-label">Icon</p>
        <div className="note-style-row">
          <span
            ref={iconTileRef}
            className="note-style-tile is-icon"
            title="Change icon"
            onClick={(event) => {
              if (onPickIcon) onPickIcon(event.currentTarget)
            }}
          >
            {note.icon ?? <Smile className="h-[18px] w-[18px]" strokeWidth={1.6} aria-hidden="true" />}
          </span>
          <span className="flex-1">Page icon</span>
          <button
            type="button"
            className="note-style-action"
            onClick={() => iconTileRef.current?.click()}
          >
            Change
          </button>
          {note.icon && (
            <button type="button" className="note-style-quiet" onClick={() => setIcon(note.id, null)}>
              Remove
            </button>
          )}
        </div>

        {/*── Cover ── */}
        <p className="note-style-label">Cover</p>
        <div className="note-style-covers">
          {COVER_PRESETS.map((preset) => (
            <button
              key={preset.id}
              type="button"
              title={preset.label}
              aria-label={`${preset.label} cover`}
              aria-pressed={style.cover === preset.id}
              className={cn('note-style-cover', style.cover === preset.id && 'is-active')}
              onClick={() => setPageStyle(note.id, { cover: preset.id })}
            >
              <svg
                viewBox={`0 0 ${preset.id === 'circles' ? 120 : 100} ${preset.height}`}
                className="h-full w-full"
                preserveAspectRatio="none"
                aria-hidden="true"
              >
                <rect width="120" height={preset.height} fill={preset.bg} />
                {preset.shapes
                  .slice(0, 2)
                  .map((shape, index) =>
                    shape.t === 'circle' ? (
                      <circle
                        key={index}
                        cx={shape.cx / 10}
                        cy={shape.cy / 2}
                        r={shape.r / 4}
                        fill={shape.fill}
                      />
                    ) : shape.t === 'rect' ? (
                      <rect
                        key={index}
                        x={shape.x / 10}
                        y={shape.y / 2}
                        width={shape.w / 10}
                        height={shape.h / 2}
                        rx={shape.rx}
                        fill={shape.fill}
                        opacity={shape.o}
                      />
                    ) : (
                      <path key={index} d={shape.d} fill={shape.fill} opacity={shape.o} />
                    )
                  )}
              </svg>
            </button>
          ))}
          <button
            type="button"
            title="Solid color band"
            aria-label="Solid color cover"
            aria-pressed={Boolean(style.cover?.startsWith('#'))}
            className={cn('note-style-cover', style.cover?.startsWith('#') && 'is-active')}
            onClick={() => setPageStyle(note.id, { cover: '#DCE8FB' })}
          >
            <span className="note-style-cover-solid" aria-hidden="true" />
          </button>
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

        {/*── Typography + layout rows ── */}
        <p className="note-style-label">Type</p>
        <div className="note-style-row">
          <span className="flex-1">Font</span>
          <div className="note-seg" role="radiogroup" aria-label="Page font">
            {PAGE_FONTS.map((font) => (
              <button
                key={font}
                type="button"
                role="radio"
                aria-checked={style.font === font}
                className={cn('note-seg-btn', style.font === font && 'is-active')}
                onClick={() => setPageStyle(note.id, { font: font as PageFont })}
              >
                {font.charAt(0).toUpperCase() + font.slice(1)}
              </button>
            ))}
          </div>
        </div>
        <div className="note-style-row">
          <span className="flex-1">Text size</span>
          <div className="note-seg" role="radiogroup" aria-label="Text size">
            {PAGE_TEXT_SIZES.map((size) => (
              <button
                key={size}
                type="button"
                role="radio"
                aria-checked={style.textSize === size}
                className={cn('note-seg-btn', style.textSize === size && 'is-active')}
                onClick={() => setPageStyle(note.id, { textSize: size as PageTextSize })}
              >
                {size.charAt(0).toUpperCase() + size.slice(1)}
              </button>
            ))}
          </div>
        </div>
        <button
          type="button"
          className="note-style-row"
          aria-pressed={style.fullWidth}
          onClick={() => setPageStyle(note.id, { fullWidth: !style.fullWidth })}
        >
          <span className="flex-1 text-left">Full width</span>
          <span className={cn('note-switch', style.fullWidth && 'is-on')} aria-hidden="true">
            <span className="note-switch-knob" />
          </span>
        </button>

        {/*── Privacy rows ── */}
        <p className="note-style-label">Privacy</p>
        <button
          type="button"
          className="note-style-row"
          aria-pressed={style.locked}
          onClick={() => setPageStyle(note.id, { locked: !style.locked })}
        >
          <span className="flex-1 text-left">Lock this page</span>
          <span className={cn('note-switch', style.locked && 'is-on')} aria-hidden="true">
            <span className="note-switch-knob" />
          </span>
        </button>
        <div className="note-style-row">
          <span className="flex-1">Burn after</span>
          <div className="note-seg" role="radiogroup" aria-label="Burn after">
            {BURN_OPTIONS.map((option) => (
              <button
                key={option}
                type="button"
                role="radio"
                aria-checked={style.burnAfter === option}
                className={cn('note-seg-btn', style.burnAfter === option && 'is-active')}
                onClick={() => setPageStyle(note.id, { burnAfter: option as BurnAfter })}
              >
                {option === 'off' ? 'Off' : option}
              </button>
            ))}
          </div>
        </div>

        {/*── Hints + destructive ── */}
        <p className="note-style-hint">
          <Palette className="h-3 w-3 shrink-0" aria-hidden="true" />
          One editor, many looks. A kind changes the chrome around your words — never the words.
        </p>
        {style.locked && (
          <p className="note-style-hint">
            <Lock className="h-3 w-3 shrink-0" aria-hidden="true" />
            This page will ask for your password once the notes backend lands.
          </p>
        )}
        {(style.burnAfter !== 'off' || note.trashed) && (
          <button
            type="button"
            className="note-pop-item note-pop-danger note-style-delete"
            onClick={() => {
              useNotesStore.getState().trashNote(note.id, 'all')
              onClose()
            }}
          >
            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" /> Delete this note now
          </button>
        )}
      </div>
    </div>,
    document.body
  )
}
