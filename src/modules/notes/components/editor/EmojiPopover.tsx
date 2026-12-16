import { useEffect, useMemo, useRef, useState } from 'react'
import { Search, X } from 'lucide-react'
import { EMOJI_GROUPS } from './emojiData'

const CARD_WIDTH = 336
const CARD_MAX_HEIGHT = 340
const EDGE = 8

/* Recently picked emojis (per device, plaintext — an emoji reveals nothing).
 * Surfaces as the picker's first row, Notion-style. */
const RECENT_EMOJI_KEY = 'uoozer.notes.recentEmoji.v1'
const RECENT_EMOJI_MAX = 8

function readRecentEmojis(): string[] {
  try {
    const raw = localStorage.getItem(RECENT_EMOJI_KEY)
    if (!raw) return []
    const parsed = JSON.parse(raw) as unknown
    if (!Array.isArray(parsed)) return []
    return parsed.filter((item): item is string => typeof item === 'string').slice(0, RECENT_EMOJI_MAX)
  } catch {
    return []
  }
}

function rememberEmoji(char: string): void {
  try {
    const next = [char, ...readRecentEmojis().filter((item) => item !== char)].slice(0, RECENT_EMOJI_MAX)
    localStorage.setItem(RECENT_EMOJI_KEY, JSON.stringify(next))
  } catch {
    /* the mirror is an optimization and must never surface errors */
  }
}

/* The skin-tone flyout: 6 variants (default + 5 tones) × 32px + padding. */
const VARIANTS_WIDTH = 6 * 32 + 5 * 2 + 2 * 5 + 2
const VARIANTS_HEIGHT = 32 + 2 * 5 + 2

/* Hover opens the flyout ONLY through the little caret in the corner — the
   Notion pattern: the emoji body always inserts, the caret is the “I want a
   different tone” affordance, so tones appear exactly when someone wants
   them. Once open, the flyout follows with a short grace so the pointer can
   travel up into it. On touch there is no caret: press-and-hold owns the
   tone variants instead. */
const HOVER_GRACE_MS = 180
const HOLD_MS = 420

/* ============================================================================
 * SKIN TONES — Notion-style, per emoji.
 *
 * Most "people" emojis accept a Fitzpatrick skin-tone modifier
 * (U+1F3FB light … U+1F3FF dark). Hovering (desktop) or press-and-holding
 * (touch) such an emoji opens a small flyout with the emoji in all six
 * tones — exactly the pattern Notion uses. A tiny corner dot on the emoji
 * hints that variants exist. Emojis that cannot take a tone (hearts,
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

/** The six variants a tone-capable emoji offers: base + 5 Fitzpatrick tones. */
const TONE_LABELS = ['Default', 'Light', 'Medium light', 'Medium', 'Medium dark', 'Dark']

interface VariantAnchor {
  char: string
  x: number
  y: number
}

export interface EmojiPopoverProps {
  open: boolean
  onClose: () => void
  /** Receives the picked emoji character (tone applied when a variant was used). */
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
  const inputRef = useRef<HTMLInputElement>(null)
  const [query, setQuery] = useState('')
  /* The full grid is heavy (hundreds of buttons). The shell paints on the
     first frame, the grid lands on the next — the panel opens instantly
     instead of freezing the press. */
  const [ready, setReady] = useState(false)
  /* The recent row re-reads on every open so two open pickers never show
     stale copies. */
  const [recent, setRecent] = useState<string[]>([])
  useEffect(() => {
    if (!open) {
      setReady(false)
      return
    }
    setRecent(readRecentEmojis())
    const frame = requestAnimationFrame(() => setReady(true))
    return () => cancelAnimationFrame(frame)
  }, [open])

  /* ---- skin-tone flyout state ------------------------------------------ */
  const [flyout, setFlyout] = useState<VariantAnchor | null>(null)
  const flyoutRef = useRef<VariantAnchor | null>(null)
  flyoutRef.current = flyout
  const closeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const touchTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  /* A long-press that opened the flyout swallows the click that follows it. */
  const suppressClickRef = useRef(false)
  /* Hover flyouts are a fine-pointer feature. On touch, synthetic
     mouseenter/leave pairs would open the flyout and instantly snap it
     shut — there, press-and-hold owns the tone variants instead. */
  const canHover = useMemo(
    () =>
      typeof window !== 'undefined' &&
      window.matchMedia('(hover: hover) and (pointer: fine)').matches,
    []
  )

  const clearTimers = () => {
    if (closeTimerRef.current) clearTimeout(closeTimerRef.current)
    if (touchTimerRef.current) clearTimeout(touchTimerRef.current)
    closeTimerRef.current = null
    touchTimerRef.current = null
  }

  const closeFlyout = () => {
    clearTimers()
    setFlyout(null)
  }

  const openFlyout = (char: string, button: HTMLElement) => {
    const rootRect = rootRef.current?.getBoundingClientRect()
    const rect = button.getBoundingClientRect()
    if (!rootRect || !rect) return
    let x = rect.left - rootRect.left + rect.width / 2 - VARIANTS_WIDTH / 2
    const rootInnerWidth = rootRect.width - 4
    x = Math.max(2, Math.min(x, rootInnerWidth - VARIANTS_WIDTH))
    const aboveY = rect.top - rootRect.top - VARIANTS_HEIGHT - 4
    const y = aboveY >= 2 ? aboveY : rect.bottom - rootRect.top + 4
    clearTimers()
    setFlyout({ char, x, y })
  }

  const hoverEmoji = (char: string, button: HTMLElement) => {
    if (closeTimerRef.current) clearTimeout(closeTimerRef.current)
    closeTimerRef.current = null
    // Hovering the caret of another tone-capable emoji while a flyout is
    // open just moves it — the user is clearly shopping for tones.
    if (flyoutRef.current) openFlyout(char, button)
  }

  const leaveEmoji = () => {
    if (!flyoutRef.current) return
    if (closeTimerRef.current) clearTimeout(closeTimerRef.current)
    closeTimerRef.current = setTimeout(() => {
      closeTimerRef.current = null
      setFlyout(null)
    }, HOVER_GRACE_MS)
  }

  // A new search rebuilds the grid: any open flyout points at a dead button.
  useEffect(() => {
    closeFlyout()
  }, [query])

  /* Multi-word search: every word must match somewhere in the emoji's
     name ("heart eyes" finds 😍). No query → the full catalog. */
  const filtered = useMemo(() => {
    const tokens = query.trim().toLowerCase().split(/\s+/).filter(Boolean)
    if (!tokens.length) return EMOJI_GROUPS
    return EMOJI_GROUPS.map((group) => ({
      name: group.name,
      emojis: group.emojis.filter(([, name]) => tokens.every((token) => name.includes(token))),
    })).filter((group) => group.emojis.length > 0)
  }, [query])

  useEffect(() => {
    if (!open) {
      setQuery('')
      clearTimers()
      setFlyout(null)
      return
    }
    const onDocDown = (event: MouseEvent) => {
      const target = event.target as Node
      if (!rootRef.current?.contains(target) && !anchorEl?.contains(target)) onClose()
    }
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return
      event.stopPropagation()
      if (flyoutRef.current) {
        closeFlyout() // first Escape dismisses the tone flyout only
        return
      }
      onClose()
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

  const pick = (char: string) => {
    rememberEmoji(char)
    onSelect(char)
    onClose()
  }

  return (
    <div
      ref={rootRef}
      className="note-emoji is-card"
      style={{ top, left, maxHeight: CARD_MAX_HEIGHT }}
      role="dialog"
      aria-label={label}
      /* stopPropagation (NOT preventDefault — that would swallow the
         search field's click-to-focus): keeps the outside-press listener
         from misfiring while everything inside stays clickable. */
      onMouseDown={(event) => event.stopPropagation()}
    >
      {/* Tabs — Emoji active on the left, Remove right-aligned (per the
          Notes-Pickers sheet). The Remove button used to be a footer row. */}
      <div className="note-emoji-tabs" role="tablist" aria-label="Icon picker">
        <button type="button" role="tab" aria-selected="true" className="note-emoji-tab is-active">
          Emoji
        </button>
        <span className="flex-1" aria-hidden="true" />
        {onRemove && (
          <button
            type="button"
            role="tab"
            aria-selected="false"
            className="note-emoji-tab is-remove"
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
      <div className="note-emoji-search">
        <Search className="text-muted-foreground h-4 w-4" />
        <input
          ref={inputRef}
          autoFocus
          value={query}
          placeholder="Search emoji…"
          aria-label="Search emoji"
          onChange={(event) => setQuery(event.target.value)}
        />
        {query && (
          <button
            type="button"
            className="note-emoji-clear"
            aria-label="Clear search"
            onClick={() => {
              setQuery('')
              inputRef.current?.focus()
            }}
          >
            <X className="h-3 w-3" strokeWidth={2.2} />
          </button>
        )}
      </div>
      <div
        className="note-emoji-groups"
        onScroll={closeFlyout}
        /* Tapping empty grid space (touch) dismisses an open flyout; the
           buttons' own clicks handle themselves first. */
        onClick={() => {
          if (flyoutRef.current) closeFlyout()
        }}
      >
        {!ready && <p className="text-muted-foreground px-1 py-6 text-center text-[12px]">…</p>}
        {ready && filtered.length === 0 && !recent.length && (
          <p className="text-muted-foreground px-1 py-6 text-center text-[12px]">
            No matching emoji
          </p>
        )}
        {ready && !query.trim() && recent.length > 0 && (
          <div className="note-emoji-group">
            <p className="note-emoji-group-title">Recent</p>
            <div className="note-emoji-grid">
              {recent.map((char) => (
                <button
                  key={`recent-${char}`}
                  type="button"
                  title="Recent"
                  aria-label="Recent emoji"
                  className="note-emoji-item"
                  onMouseDown={(event) => event.preventDefault()}
                  onClick={() => pick(char)}
                >
                  {char}
                </button>
              ))}
            </div>
          </div>
        )}
        {ready &&
          filtered.map((group) => (
            <div key={group.name} className="note-emoji-group">
              <p className="note-emoji-group-title">{group.name}</p>
              <div className="note-emoji-grid">
                {group.emojis.map(([char, name]) => {
                  const capable = supportsSkinTone(char)
                  return (
                    <button
                      key={`${group.name}-${name}`}
                      type="button"
                      title={name}
                      aria-label={capable ? `${name} — hold for skin tones` : name}
                      aria-haspopup={capable ? 'dialog' : undefined}
                      className={`note-emoji-item${capable ? ' has-tone' : ''}`}
                      onMouseDown={(event) => event.preventDefault()}
                      onMouseLeave={capable && canHover ? leaveEmoji : undefined}
                      onTouchStart={
                        capable
                          ? (event) => {
                              const button = event.currentTarget
                              if (touchTimerRef.current) clearTimeout(touchTimerRef.current)
                              touchTimerRef.current = setTimeout(() => {
                                touchTimerRef.current = null
                                suppressClickRef.current = true
                                openFlyout(char, button)
                              }, HOLD_MS)
                            }
                          : undefined
                      }
                      onTouchMove={() => {
                        if (touchTimerRef.current) {
                          clearTimeout(touchTimerRef.current)
                          touchTimerRef.current = null
                        }
                      }}
                      onTouchEnd={() => {
                        if (touchTimerRef.current) {
                          clearTimeout(touchTimerRef.current)
                          touchTimerRef.current = null
                        }
                      }}
                      onContextMenu={
                        capable
                          ? (event) => {
                              // Long-press on touch also raises the browser's
                              // callout menu — ours is the only one wanted.
                              if (suppressClickRef.current) event.preventDefault()
                            }
                          : undefined
                      }
                      onClick={(event) => {
                        if (suppressClickRef.current) {
                          // the tap that ended a press-and-hold: keep the
                          // flyout open, eat the click
                          suppressClickRef.current = false
                          event.stopPropagation()
                          return
                        }
                        closeFlyout()
                        pick(char)
                      }}
                    >
                      {char}
                      {capable && canHover && (
                        /* The tone caret — Notion's tiny corner affordance.
                           The emoji body inserts on click; only the caret
                           opens the tone flyout. */
                        <span
                          className="note-tone-caret"
                          role="button"
                          aria-label={`${name} — skin tones`}
                          onMouseDown={(event) => {
                            event.preventDefault()
                            event.stopPropagation()
                          }}
                          onMouseEnter={(event) => hoverEmoji(char, event.currentTarget)}
                          onClick={(event) => {
                            event.stopPropagation()
                            openFlyout(char, event.currentTarget)
                          }}
                        >
                          <svg
                            width="7"
                            height="7"
                            viewBox="0 0 10 6"
                            fill="none"
                            stroke="currentColor"
                            strokeWidth="1.8"
                            strokeLinecap="round"
                            strokeLinejoin="round"
                            aria-hidden="true"
                          >
                            <path d="M1.5 1.5 5 4.5 8.5 1.5" />
                          </svg>
                        </span>
                      )}
                    </button>
                  )
                })}
              </div>
            </div>
          ))}
      </div>
      {flyout && (
        <div
          className="note-emoji-variants"
          role="group"
          aria-label={`Skin tones for ${flyout.char}`}
          style={{ left: flyout.x, top: flyout.y }}
          onMouseEnter={() => {
            if (closeTimerRef.current) {
              clearTimeout(closeTimerRef.current)
              closeTimerRef.current = null
            }
          }}
          onMouseLeave={closeFlyout}
        >
          {[0, 1, 2, 3, 4, 5].map((tone) => {
            const variant = tone === 0 ? flyout.char : applySkinTone(flyout.char, tone)
            return (
              <button
                key={tone}
                type="button"
                title={TONE_LABELS[tone]}
                aria-label={`${TONE_LABELS[tone]} tone`}
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => {
                  suppressClickRef.current = false
                  pick(variant)
                }}
              >
                {variant}
              </button>
            )
          })}
        </div>
      )}
    </div>
  )
}
