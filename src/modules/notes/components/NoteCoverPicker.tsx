import { useEffect, useRef } from 'react'
import { createPortal } from 'react-dom'
import { ImageIcon, Trash2, Upload, X } from 'lucide-react'
import { cn } from '@/lib/utils'
import { useNotesStore } from '../store/notesStore'
import { COVER_PRESETS } from '../data/covers'
import { isCustomCover } from './NoteCover'
import { noteUiBus } from '../bus'
import { NOTE_IMAGE_BYTE_LIMIT } from '../constants'

/** Quiet flat bands that match the page tints. */
const SOLID_COVERS: readonly string[] = [
  '#DCE8FB',
  '#FDEBD3',
  '#FCE7F3',
  '#DCFCE7',
  '#FEF3C7',
  '#E0E7FF',
  '#2563EB',
  '#111827',
]

/**
 * Cover picker — the popup every cover control opens ("Add cover",
 * "Change cover"). Deliberately separate from the page-style panel: a cover
 * click never opens the style sheet, and the style sheet opens only from
 * the top-right menu.
 *
 * All features, one compact sheet: preset gallery, solid bands, a custom
 * UPLOAD, and a always-reachable Remove. Escape, the close button and an
 * outside click all close it. No inline styles — `.note-cvr-*` in notes.css.
 */
export function NoteCoverPicker({
  noteId,
  open,
  onClose,
}: {
  noteId: string
  open: boolean
  onClose: () => void
}) {
  const note = useNotesStore((state) => state.notes.find((item) => item.id === noteId) ?? null)
  const setPageStyle = useNotesStore((state) => state.setPageStyle)
  const rootRef = useRef<HTMLDivElement>(null)
  const fileRef = useRef<HTMLInputElement>(null)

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
  const cover = note.pageStyle.cover

  const apply = (value: string | null) => setPageStyle(noteId, { cover: value })

  /* Upload rejections ride the workspace notice bar (noteUiBus notify). */
  const fail = (message: string) => noteUiBus.emit({ type: 'notify', tone: 'error', message })

  const onFile = (file: File | undefined) => {
    if (!file) return
    if (!file.type.startsWith('image/')) {
      fail('Covers must be an image file.')
      return
    }
    if (file.size > NOTE_IMAGE_BYTE_LIMIT) {
      fail('That image is too large for a cover. Pick one under 1.5 MB.')
      return
    }
    const reader = new FileReader()
    reader.onload = () => {
      const url = String(reader.result ?? '')
      if (url.startsWith('data:image/')) apply(`custom:${url}`)
    }
    reader.onerror = () => fail('The image could not be read.')
    reader.readAsDataURL(file)
  }

  return createPortal(
    <div
      ref={rootRef}
      className="note-cvr-panel"
      role="dialog"
      aria-label="Cover"
    >
      <div className="note-cvr-head">
        <ImageIcon className="h-3.5 w-3.5" strokeWidth={1.6} aria-hidden="true" />
        <span className="note-cvr-title">Cover</span>
        <button
          type="button"
          className="note-cvr-close"
          aria-label="Close cover picker"
          title="Close (Esc)"
          onClick={onClose}
        >
          <X className="h-4 w-4" strokeWidth={2} aria-hidden="true" />
        </button>
      </div>

      <div className="note-cvr-body">
        <p className="note-cvr-label">Gallery</p>
        <div className="note-cvr-grid">
          {COVER_PRESETS.map((preset) => (
            <button
              key={preset.id}
              type="button"
              title={preset.label}
              aria-label={`${preset.label} cover`}
              aria-pressed={cover === preset.id}
              className={cn('note-cvr-tile', cover === preset.id && 'is-active')}
              onClick={() => apply(preset.id)}
            >
              <svg
                viewBox={`0 0 ${preset.id === 'circles' ? 120 : 100} ${preset.height}`}
                preserveAspectRatio="none"
                aria-hidden="true"
              >
                <rect width="120" height={preset.height} fill={preset.bg} />
                {preset.shapes
                  .slice(0, 3)
                  .map((shape, index) =>
                    shape.t === 'circle' ? (
                      <circle
                        key={index}
                        cx={shape.cx / 10}
                        cy={shape.cy / 2}
                        r={shape.r / 4}
                        fill={shape.fill}
                        opacity={shape.o}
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
        </div>

        <p className="note-cvr-label">Solid</p>
        <div className="note-cvr-solids">
          {SOLID_COVERS.map((color) => (
            <button
              key={color}
              type="button"
              title={color}
              aria-label={`Solid ${color} cover`}
              aria-pressed={cover === color}
              className={cn('note-cvr-solid', cover === color && 'is-active')}
              style={{ background: color }}
              onClick={() => apply(color)}
            />
          ))}
        </div>

        <div className="note-cvr-actions">
          <button
            type="button"
            className="note-cvr-btn"
            onClick={() => fileRef.current?.click()}
          >
            <Upload className="h-3.5 w-3.5" strokeWidth={1.8} aria-hidden="true" />
            Upload image
          </button>
          {cover && (
            <button
              type="button"
              className="note-cvr-btn is-danger"
              onClick={() => {
                apply(null)
                onClose()
              }}
            >
              <Trash2 className="h-3.5 w-3.5" strokeWidth={1.8} aria-hidden="true" />
              Remove cover
            </button>
          )}
        </div>

        <p className="note-cvr-hint">
          {cover
            ? isCustomCover(cover)
              ? 'Custom upload · stored encrypted with this note.'
              : 'Click any design to switch. Remove drops the banner.'
            : 'Pick a design, a solid band, or upload your own.'}
        </p>
      </div>

      <input
        ref={fileRef}
        type="file"
        accept="image/*"
        className="hidden"
        tabIndex={-1}
        aria-hidden="true"
        onChange={(event) => {
          onFile(event.target.files?.[0])
          event.target.value = ''
        }}
      />
    </div>,
    document.body
  )
}
