import { X } from 'lucide-react'

/**
 * The tag row — the note's tag chips under the title. Adding and filtering
 * live in the NoteTagMenu popover the title's "Add tag" button opens; this
 * row only presents and edits the chips themselves.
 */
export function NoteTagRow({
  tags,
  onChange,
  onOpen,
}: {
  tags: string[]
  onChange: (tags: string[]) => void
  onOpen: (tag: string) => void
}) {
  if (tags.length === 0) return null

  return (
    <div className="note-tagrow mt-2 flex flex-wrap items-center gap-1.5">
      {tags.map((tag) => (
        <span
          key={tag}
          className="bg-secondary/80 text-foreground/75 hover:bg-accent flex items-center gap-0.5 rounded-full py-0.5 pr-1 pl-2.5 text-[12px] font-medium transition-colors duration-150"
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
    </div>
  )
}
