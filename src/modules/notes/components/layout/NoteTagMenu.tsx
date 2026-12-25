import { useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Check, Hash, Plus } from 'lucide-react'
import { useNotesStore } from '../../store/notesStore'
import { sanitizeNoteTag } from '../../validation'

/**
 * The tag menu — the popover the title's "Add tag" button opens. One field
 * on top (type, Enter commits), the vault's existing tags under it (a click
 * toggles the tag on this note), and the draft offering a create row when
 * it names something new. Escape and an outside press dismiss it.
 */
export function NoteTagMenu({
  noteId,
  anchorEl,
  onClose,
}: {
  noteId: string
  anchorEl: HTMLElement | null
  onClose: () => void
}) {
  const note = useNotesStore((state) => state.notes.find((item) => item.id === noteId) ?? null)
  const notes = useNotesStore((state) => state.notes)
  const setTags = useNotesStore((state) => state.setTags)
  const inputRef = useRef<HTMLInputElement>(null)
  const rootRef = useRef<HTMLDivElement>(null)
  const [draft, setDraft] = useState('')

  useEffect(() => {
    if (!anchorEl) return
    inputRef.current?.focus()
  }, [anchorEl])

  useEffect(() => {
    const onDown = (event: MouseEvent) => {
      const target = event.target as Node
      if (!rootRef.current?.contains(target) && !anchorEl?.contains(target)) onClose()
    }
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose()
    }
    window.addEventListener('mousedown', onDown)
    window.addEventListener('keydown', onKey)
    return () => {
      window.removeEventListener('mousedown', onDown)
      window.removeEventListener('keydown', onKey)
    }
  }, [anchorEl, onClose])

  /* Every tag in the vault, ranked by how often it is used. */
  const vaultTags = useMemo(() => {
    const counts = new Map<string, number>()
    for (const item of notes) {
      if (item.trashed) continue
      for (const tag of item.tags) counts.set(tag, (counts.get(tag) ?? 0) + 1)
    }
    return [...counts.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
  }, [notes])

  const query = sanitizeNoteTag(draft)
  const tags = note?.tags ?? []
  const matches = query
    ? vaultTags.filter(([tag]) => tag.includes(query))
    : vaultTags
  const canCreate = Boolean(query) && !tags.includes(query)

  const add = (raw: string) => {
    const tag = sanitizeNoteTag(raw)
    if (!tag || tags.includes(tag)) {
      setDraft('')
      return
    }
    setTags(noteId, [...tags, tag])
    setDraft('')
  }

  const toggle = (tag: string) => {
    setTags(
      noteId,
      tags.includes(tag) ? tags.filter((item) => item !== tag) : [...tags, tag]
    )
  }

  if (!note || !anchorEl) return null

  const rect = anchorEl.getBoundingClientRect()
  const WIDTH = 264
  const left = Math.max(8, Math.min(rect.left, window.innerWidth - WIDTH - 8))
  const openUp = rect.bottom + 340 > window.innerHeight
  const top = openUp
    ? Math.max(8, rect.top - 340 - 6)
    : rect.bottom + 6

  return createPortal(
    <div
      ref={rootRef}
      className="note-menu-sheet note-tagmenu"
      style={{ top, left }}
      role="dialog"
      aria-label="Tags"
      onMouseDown={(event) => event.stopPropagation()}
    >
      <input
        ref={inputRef}
        value={draft}
        onChange={(event) => setDraft(event.target.value)}
        onKeyDown={(event) => {
          if (event.nativeEvent.isComposing) return
          if (event.key === 'Enter') {
            event.preventDefault()
            add(draft)
          } else if (event.key === 'Escape') {
            event.preventDefault()
            onClose()
          }
        }}
        placeholder="Filter or create…"
        aria-label="Filter or create a tag"
        spellCheck={false}
        className="note-tagmenu-input"
      />
      <div className="note-tagmenu-list">
        {canCreate && (
          <button
            type="button"
            className="note-menu-row note-tagmenu-create"
            onClick={() => add(draft)}
          >
            <Plus className="h-4 w-4" strokeWidth={1.6} />
            <span className="truncate">
              Create <b>#{query}</b>
            </span>
          </button>
        )}
        {matches.slice(0, 40).map(([tag]) => {
          const on = tags.includes(tag)
          return (
            <button
              key={tag}
              type="button"
              aria-pressed={on}
              className={`note-menu-row${on ? ' is-on' : ''}`}
              onClick={() => toggle(tag)}
            >
              {on ? (
                <Check className="h-4 w-4" strokeWidth={1.8} />
              ) : (
                <Hash className="text-muted-foreground h-4 w-4" strokeWidth={1.6} />
              )}
              <span className="truncate">#{tag}</span>
            </button>
          )
        })}
        {matches.length === 0 && !canCreate && (
          <p className="note-tagmenu-empty">No tags yet</p>
        )}
      </div>
    </div>,
    document.body
  )
}
