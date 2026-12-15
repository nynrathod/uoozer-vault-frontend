import { useEffect, useMemo, useRef, useState } from 'react'
import { Search } from 'lucide-react'
import { EMOJI_GROUPS } from './emojiData'

const CARD_WIDTH = 312
const CARD_MAX_HEIGHT = 296
const EDGE = 8

/* ============================================================================
 * SKIN TONES — Notion/Apple-style tone variants, no package needed.
 *
 * Most "people" emojis accept a Fitzpatrick skin-tone modifier
 * (U+1F3FB light … U+1F3FF dark). The picker stores the chosen tone
 * (localStorage, so it sticks between sessions) and every pick applies it
 * to the emoji automatically. Emojis that cannot take a tone (hearts,
 * animals, objects…) pass through unchanged.
 * ==========================================================================*/

const TONE_MODIFIERS = ['\u{1F3FB}', '\u{1F3FC}', '\u{1F3FD}', '\u{1F3FE}', '\u{1F3FF}']

/** Code points that accept a skin-tone modifier (Unicode Emoji_Modifier_Base). */
const MODIFIER_BASES: Record<string, boolean> = {
  '\u{261D}': true, '\u{26F9}': true, '\u{270A}': true, '\u{270B}': true,
  '\u{270C}': true, '\u{270D}': true, '\u{1F385}': true, '\u{1F3C2}': true,
  '\u{1F3C3}': true, '\u{1F3C4}': true, '\u{1F3C7}': true, '\u{1F3CA}': true,
  '\u{1F3CB}': true, '\u{1F3CC}': true, '\u{1F3CD}': true, '\u{1F3CE}': true,
  '\u{1F3CF}': true, '\u{1F442}': true, '\u{1F443}': true, '\u{1F446}': true,
  '\u{1F447}': true, '\u{1F448}': true, '\u{1F449}': true, '\u{1F44A}': true,
  '\u{1F44B}': true, '\u{1F44C}': true, '\u{1F44D}': true, '\u{1F44E}': true,
  '\u{1F44F}': true, '\u{1F450}': true, '\u{1F466}': true, '\u{1F467}': true,
  '\u{1F468}': true, '\u{1F469}': true, '\u{1F46E}': true, '\u{1F470}': true,
  '\u{1F471}': true, '\u{1F472}': true, '\u{1F473}': true, '\u{1F474}': true,
  '\u{1F475}': true, '\u{1F476}': true, '\u{1F477}': true, '\u{1F478}': true,
  '\u{1F47C}': true, '\u{1F481}': true, '\u{1F482}': true, '\u{1F483}': true,
  '\u{1F485}': true, '\u{1F486}': true, '\u{1F487}': true, '\u{1F48F}': true,
  '\u{1F491}': true, '\u{1F4AA}': true, '\u{1F574}': true, '\u{1F575}': true,
  '\u{1F57A}': true, '\u{1F590}': true, '\u{1F595}': true, '\u{1F596}': true,
  '\u{1F645}': true, '\u{1F646}': true, '\u{1F647}': true, '\u{1F64B}': true,
  '\u{1F64C}': true, '\u{1F64D}': true, '\u{1F64E}': true, '\u{1F64F}': true,
  '\u{1F6A3}': true, '\u{1F6B4}': true, '\u{1F6B5}': true, '\u{1F6B6}': true,
  '\u{1F6C0}': true, '\u{1F6CC}': true, '\u{1F918}': true, '\u{1F919}': true,
  '\u{1F91A}': true, '\u{1F91B}': true, '\u{1F91C}': true, '\u{1F91D}': true,
  '\u{1F91E}': true, '\u{1F91F}': true, '\u{1F926}': true, '\u{1F930}': true,
  '\u{1F931}': true, '\u{1F932}': true, '\u{1F933}': true, '\u{1F934}': true,
  '\u{1F935}': true, '\u{1F936}': true, '\u{1F937}': true, '\u{1F938}': true,
  '\u{1F939}': true, '\u{1F93C}': true, '\u{1F93D}': true, '\u{1F93E}': true,
  '\u{1F9B8}': true, '\u{1F9B9}': true, '\u{1F9BB}': true, '\u{1F9CD}': true,
  '\u{1F9CE}': true, '\u{1F9CF}': true, '\u{1F9D1}': true, '\u{1F9D2}': true,
  '\u{1F9D3}': true, '\u{1F9D4}': true, '\u{1F9D5}': true, '\u{1F9D6}': true,
  '\u{1F9D7}': true, '\u{1F9D8}': true, '\u{1F9D9}': true, '\u{1F9DA}': true,
  '\u{1F9DB}': true, '\u{1F9DC}': true, '\u{1F9DD}': true,
}

const ZWJ = '\u{200D}'
const VS16 = '\u{FE0F}'

/** True when the emoji can carry a skin tone (single-person/hand emojis).
 *  Already-toned sequences and ZWJ groups (families, couples) never count. */
export function supportsSkinTone(char: string): boolean {
  if (char.includes(ZWJ)) return false // families/couples: leave untouched
  let hasBase = false
  for (const codePoint of char) {
    if (codePoint === VS16) continue
    if (TONE_MODIFIERS.includes(codePoint)) return false // already toned
    if (MODIFIER_BASES[codePoint]) hasBase = true
  }
  return hasBase
}

/** The emoji with the chosen Fitzpatrick tone (0 = the untouched original). */
export function applySkinTone(char: string, tone: number): string {
  if (tone < 1 || tone > 5 || !supportsSkinTone(char)) return char
  const modifier = TONE_MODIFIERS[tone - 1]
  let out = ''
  let inserted = false
  let skipVs16 = false
  for (const codePoint of char) {
    // The modifier already implies emoji presentation; a VS16 left after it
    // would be a non-standard order, so it is dropped once toned.
    if (skipVs16 && codePoint === VS16) {
      continue
    }
    skipVs16 = false
    if (!inserted && MODIFIER_BASES[codePoint]) {
      out += codePoint + modifier
      inserted = true
      skipVs16 = true
      continue
    }
    out += codePoint
  }
  return out
}

const TONE_STORAGE_KEY = 'uoozer.notes.emoji-tone'
const TONE_OPTIONS = [
  { tone: 0, label: 'Default tone', chip: null as string | null },
  { tone: 1, label: 'Light tone', chip: '\u{1F590}\u{FE0F}\u{1F3FB}' },
  { tone: 2, label: 'Medium-light tone', chip: '\u{1F590}\u{FE0F}\u{1F3FC}' },
  { tone: 3, label: 'Medium tone', chip: '\u{1F590}\u{FE0F}\u{1F3FD}' },
  { tone: 4, label: 'Medium-dark tone', chip: '\u{1F590}\u{FE0F}\u{1F3FE}' },
  { tone: 5, label: 'Dark tone', chip: '\u{1F590}\u{FE0F}\u{1F3FF}' },
]

function readStoredTone(): number {
  try {
    const stored = Number.parseInt(window.localStorage.getItem(TONE_STORAGE_KEY) ?? '0', 10)
    return Number.isFinite(stored) && stored >= 0 && stored <= 5 ? stored : 0
  } catch {
    return 0
  }
}

export interface EmojiPopoverProps {
  open: boolean
  onClose: () => void
  /** Receives the picked emoji character (tone already applied). */
  onSelect: (char: string) => void
  /** Offered when set (e.g. "Remove icon"). */
  onRemove?: () => void
  /** The element to anchor to; centered under it, clamped to the viewport. */
  anchorEl: HTMLElement | null
  /** Label for the dialog (a11y). */
  label?: string
}

export function EmojiPopover({
  open,
  onClose,
  onSelect,
  onRemove,
  anchorEl,
  label = 'Emoji picker',
}: EmojiPopoverProps) {
  const rootRef = useRef<HTMLDivElement>(null)
  const [query, setQuery] = useState('')
  const [tone, setTone] = useState<number>(readStoredTone)
  /* The full grid is heavy (hundreds of buttons). The shell paints on the
     first frame, the grid lands on the next — the panel opens instantly
     instead of freezing the press. */
  const [ready, setReady] = useState(false)
  useEffect(() => {
    if (!open) {
      setReady(false)
      return
    }
    const frame = requestAnimationFrame(() => setReady(true))
    return () => cancelAnimationFrame(frame)
  }, [open])

  const chooseTone = (next: number) => {
    setTone(next)
    try {
      window.localStorage.setItem(TONE_STORAGE_KEY, String(next))
    } catch {
      /* storage blocked — the choice still holds for this session */
    }
  }

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    if (!q) return EMOJI_GROUPS
    return EMOJI_GROUPS.map((group) => ({
      name: group.name,
      emojis: group.emojis.filter(([, name]) => name.includes(q)),
    })).filter((group) => group.emojis.length > 0)
  }, [query])

  useEffect(() => {
    if (!open) {
      setQuery('')
      return
    }
    const onDocDown = (event: MouseEvent) => {
      const target = event.target as Node
      if (!rootRef.current?.contains(target) && !anchorEl?.contains(target)) onClose()
    }
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.stopPropagation()
        onClose()
      }
    }
    document.addEventListener('mousedown', onDocDown)
    window.addEventListener('keydown', onKey, true)
    window.addEventListener('resize', onClose)
    return () => {
      document.removeEventListener('mousedown', onDocDown)
      window.removeEventListener('keydown', onKey, true)
      window.removeEventListener('resize', onClose)
    }
  }, [open, onClose, anchorEl])

  if (!open) return null

  // Position: under the anchor, clamped; flips above when it would overflow.
  let top = 12
  let left = window.innerWidth / 2 - CARD_WIDTH / 2
  const rect = anchorEl?.getBoundingClientRect()
  if (rect) {
    left = Math.max(
      EDGE,
      Math.min(rect.left + rect.width / 2 - CARD_WIDTH / 2, window.innerWidth - CARD_WIDTH - EDGE)
    )
    const openUp = rect.bottom + CARD_MAX_HEIGHT + 96 > window.innerHeight
    top = openUp ? Math.max(EDGE, rect.top - CARD_MAX_HEIGHT - 10) : rect.bottom + 8
  }

  return (
    <div
      ref={rootRef}
      className="note-emoji is-card"
      style={{ top, left, maxHeight: CARD_MAX_HEIGHT }}
      role="dialog"
      aria-label={label}
      onMouseDown={(event) => event.stopPropagation()}
    >
      <div className="note-emoji-search">
        <Search className="text-muted-foreground h-3.5 w-3.5" />
        <input
          autoFocus
          value={query}
          placeholder="Search emoji…"
          aria-label="Search emoji"
          onChange={(event) => setQuery(event.target.value)}
        />
      </div>
      <div className="note-emoji-groups">
        {!ready && <p className="text-muted-foreground px-1 py-6 text-center text-[12px]">…</p>}
        {ready && filtered.length === 0 && (
          <p className="text-muted-foreground px-1 py-6 text-center text-[12px]">
            No matching emoji
          </p>
        )}
        {ready &&
          filtered.map((group) => (
            <div key={group.name} className="note-emoji-group">
              <p className="note-emoji-group-title">{group.name}</p>
              <div className="note-emoji-grid">
                {group.emojis.map(([char, name]) => (
                  <button
                    key={`${group.name}-${name}`}
                    type="button"
                    title={name}
                    aria-label={name}
                    className="note-emoji-item"
                    onMouseDown={(event) => event.preventDefault()}
                    onClick={() => {
                      onSelect(applySkinTone(char, tone))
                      onClose()
                    }}
                  >
                    {char}
                  </button>
                ))}
              </div>
            </div>
          ))}
      </div>
      <div className="note-emoji-foot">
        <div className="note-emoji-tones" role="radiogroup" aria-label="Emoji skin tone">
          {TONE_OPTIONS.map((option) => (
            <button
              key={option.tone}
              type="button"
              role="radio"
              aria-checked={tone === option.tone}
              title={option.label}
              aria-label={option.label}
              className={`note-emoji-tone${tone === option.tone ? ' is-active' : ''}`}
              onClick={() => chooseTone(option.tone)}
            >
              {option.chip ? (
                option.chip
              ) : (
                <span className="note-emoji-tone-dot" aria-hidden="true" />
              )}
            </button>
          ))}
        </div>
        {onRemove && (
          <button
            type="button"
            className="note-emoji-remove"
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => {
              onRemove()
              onClose()
            }}
          >
            Remove
          </button>
        )}
      </div>
    </div>
  )
}
