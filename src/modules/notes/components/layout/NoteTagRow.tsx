import { useState, type RefObject } from 'react'
import { X } from 'lucide-react'
import { addTag, sanitizeNoteTag } from '../../validation'

/**
 * The tag row — chips plus one quiet inline field.
 *
 * Enter commits. The commit path is deliberately belt-and-braces after the
 * "sometimes adds on Enter, sometimes not" reports; every known failure
 * mode is covered:
 *  - the value is read from the EVENT TARGET (never from possibly-stale
 *    state), so Enter and blur always commit exactly what is on screen;
 *  - IME composition Enter (the keypress that CONFIRMS a composition in
 *    emoji/CJK keyboards) never commits half-composed text;
 *  - a duplicate tag no longer vanishes silently — the text stays and the
 *    matching chip flashes, so "it didn't add" now visibly means "it's
 *    already there";
 *  - Escape clears the field without adding anything.
 */
export function NoteTagRow({
  tags,
  onChange,
  onOpen,
  inputRef,
}: {
  tags: string[]
  onChange: (tags: string[]) => void
  onOpen: (tag: string) => void
  /** Focused by the title block's hover "Add tag" button. */
  inputRef?: RefObject<HTMLInputElement | null>
}) {
  const [draft, setDraft] = useState('')
  const [flash, setFlash] = useState<string | null>(null)

  const commit = (raw: string) => {
    const next = addTag(tags, raw)
    if (next === tags) {
      const tag = sanitizeNoteTag(raw)
      if (tag && tags.includes(tag)) {
        // Duplicate: keep the text and flash the existing chip once so
        // the user sees why nothing new appeared.
        setFlash(tag)
        window.setTimeout(() => setFlash(null), 900)
      }
      setDraft('')
      return
    }
    setDraft('')
    onChange(next)
  }

  return (
    <div className="note-tagrow mt-3 flex flex-wrap items-center gap-1.5">
      {tags.map((tag) => (
        <span
          key={tag}
          className={`bg-secondary/80 text-foreground/75 hover:bg-accent flex items-center gap-0.5 rounded-full py-0.5 pr-1 pl-2.5 text-[12px] font-medium transition-colors duration-150${
            flash === tag ? ' is-flash' : ''
          }`}
        >
          <button
            type="button"
            className="hover:text-primary transition-colors"
            onClick={() => onOpen(tag)}
          >
            #{tag}
          </button>
          <button
            type="button"
            className="text-muted-foreground/60 hover:text-destructive flex h-4 w-4 items-center justify-center rounded-full transition-colors"
            aria-label={`Remove ${tag}`}
            onClick={() => onChange(tags.filter((item) => item !== tag))}
          >
            <X className="h-3 w-3" strokeWidth={2.5} />
          </button>
        </span>
      ))}
      <input
        ref={inputRef}
        value={draft}
        onChange={(event) => setDraft(event.target.value)}
        onKeyDown={(event) => {
          // The Enter that merely confirms an IME composition is not a
          // commit — let it finish the composition instead.
          if (event.nativeEvent.isComposing) return
          if (event.key === 'Enter') {
            event.preventDefault()
            commit(event.currentTarget.value)
          } else if (event.key === 'Escape') {
            event.preventDefault()
            setDraft('')
          }
        }}
        onBlur={(event) => commit(event.currentTarget.value)}
        placeholder="Add tag"
        aria-label="Add tag"
        className="placeholder:text-muted-foreground/50 w-24 rounded-full bg-transparent px-2 py-0.5 text-[12px] transition-[width] duration-150 outline-none focus:w-32"
      />
    </div>
  )
}
