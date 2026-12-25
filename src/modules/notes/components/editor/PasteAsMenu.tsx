import { useEffect, useRef, useState } from 'react'
import { Bookmark as BookmarkIcon, Link2, SquarePlay } from 'lucide-react'
import type { Editor } from '@tiptap/core'
import type { ReactNode } from 'react'

/**
 * Paste-as — the "choose once" popover (Notes-Bookmark-Slash sheet · 1).
 *
 * Pasting a bare URL into the editor inserts NOTHING until the user picks
 * how it should live: a Link (↵, the default), a Bookmark card, or an
 * Embed. Escape, an outside click or moving the caret away cancels and
 * the clipboard is simply not pasted — exactly Notion's behavior, so a
 * URL never silently becomes the wrong thing.
 */

export interface PasteAsRequest {
  url: string
  top: number
  left: number
}

const OPTIONS: { id: 'link' | 'bookmark' | 'embed'; label: string; icon: typeof Link2; hint?: string }[] = [
  { id: 'link', label: 'Link', icon: Link2, hint: '↵' },
  { id: 'bookmark', label: 'Bookmark', icon: BookmarkIcon },
  { id: 'embed', label: 'Embed', icon: SquarePlay },
]

export function PasteAsMenu({
  editor,
  request,
  onDone,
}: {
  editor: Editor
  request: PasteAsRequest
  onDone: () => void
}) {
  const [index, setIndex] = useState(0)
  const rootRef = useRef<HTMLDivElement | null>(null)
  const doneRef = useRef(false)

  const close = () => {
    if (doneRef.current) return
    doneRef.current = true
    onDone()
  }

  const apply = (id: 'link' | 'bookmark' | 'embed') => {
    if (doneRef.current) return
    doneRef.current = true
    try {
      if (id === 'link') {
        editor
          .chain()
          .focus()
          .insertContent({
            type: 'text',
            text: request.url,
            marks: [{ type: 'link', attrs: { href: request.url } }],
          })
          .run()
      } else if (id === 'bookmark') {
        editor
          .chain()
          .focus()
          .insertContent({ type: 'bookmark', attrs: { url: request.url, title: '' } })
          .run()
      } else {
        editor
          .chain()
          .focus()
          .insertContent({ type: 'embed', attrs: { url: request.url, allowed: 'never' } })
          .run()
      }
    } catch {
      /* editor torn down (note switched) — nothing to insert into */
    }
    onDone()
  }

  /* Keyboard: ↑/↓ move, ↵ applies the highlighted choice (Link is the
     default — one Enter, done), Escape cancels. Capture phase beats the
     editor's own keymap. */
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'ArrowDown') {
        event.preventDefault()
        event.stopPropagation()
        setIndex((current) => (current + 1) % OPTIONS.length)
      } else if (event.key === 'ArrowUp') {
        event.preventDefault()
        event.stopPropagation()
        setIndex((current) => (current - 1 + OPTIONS.length) % OPTIONS.length)
      } else if (event.key === 'Enter') {
        event.preventDefault()
        event.stopPropagation()
        apply(OPTIONS[index]?.id ?? 'link')
      } else if (event.key === 'Escape') {
        event.preventDefault()
        event.stopPropagation()
        close()
      }
    }
    document.addEventListener('keydown', onKey, true)
    return () => document.removeEventListener('keydown', onKey, true)
    // eslint-disable-next-line react-hooks/exhaustive-deps -- index read from the latest handler
  }, [index])

  /* Any pointer press outside the popover cancels the paste. */
  useEffect(() => {
    const onDown = (event: PointerEvent) => {
      if (rootRef.current?.contains(event.target as Node)) return
      close()
    }
    document.addEventListener('pointerdown', onDown, true)
    return () => document.removeEventListener('pointerdown', onDown, true)
    // eslint-disable-next-line react-hooks/exhaustive-deps -- mounted once per request
  }, [])

  const left = Math.max(12, Math.min(request.left, window.innerWidth - 236))
  const top = Math.min(request.top, window.innerHeight - 156)

  return (
    <div
      ref={rootRef}
      className="note-pasteas"
      style={{ top, left }}
      role="menu"
      aria-label="Paste as"
      contentEditable={false}
      onMouseDown={(event) => {
        /* keep the caret and focus where they are */
        event.preventDefault()
      }}
    >
      <p className="note-pasteas-head">Paste as</p>
      {OPTIONS.map((option, optionIndex) => {
        const Icon = option.icon
        const content: ReactNode = (
          <>
            <Icon className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
            <span className="flex-1">{option.label}</span>
            {option.hint && <span className="note-pasteas-hint">{option.hint}</span>}
          </>
        )
        return (
          <button
            key={option.id}
            type="button"
            role="menuitem"
            aria-disabled={false}
            className={`note-pasteas-item${optionIndex === index ? ' is-active' : ''}`}
            onMouseEnter={() => setIndex(optionIndex)}
            onClick={() => apply(option.id)}
          >
            {content}
          </button>
        )
      })}
    </div>
  )
}
