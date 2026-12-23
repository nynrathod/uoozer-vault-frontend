import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { PointerEvent as ReactPointerEvent } from 'react'
import { Bus, Clock, Flag, Hand, Music, Pizza, Search, Shirt, Smile, Volleyball, X } from 'lucide-react'
import { buildIconGlyph, ICON_TINTS, isIconGlyph } from '../../editor/iconTints'

/* ============================================================================
 * THE PICKER — Notion's two-tab sheet ("Emoji" / "Icons").
 *
 * Emoji data: `emoji-picker-react`'s published dataset, loaded as a separate
 * chunk the first moment it can be needed. Nothing about the emoji catalog
 * is hand-maintained — groups, names, skin tones and popularity all arrive
 * with a library bump.
 *
 * Icon data: Lucide's line icons (editor/iconGlyph.tsx), also a separate
 * chunk. Tapping an icon opens the tint flyout — Notion's ten-step palette —
 * and the pick is stored as a glyph reference (editor/iconTints.ts).
 *
 * Both chunks are prefetched on trigger pointer-down and cached at module
 * level, so by the time the click lands the sheet is ready and every tab
 * switch afterwards is instant.
 * ==========================================================================*/

interface LibEmoji {
  n: string[]
  u: string
  v?: string[]
  p?: number
}

interface LibData {
  emojis: Record<string, LibEmoji[]>
}

/** One normalized emoji: the character, its display name, a lowercase
 *  search blob (precomputed once, so typing filters instantly) and the
 *  toned characters (empty when the emoji has no skin tones). */
interface EmojiRecord {
  char: string
  name: string
  search: string
  popularity: number
  variants: string[]
}

interface EmojiGroup {
  id: string
  title: string
  items: EmojiRecord[]
}

/** A unified hex code ('1f44d-1f3fb') as a character. Invalid segments are
 *  skipped defensively — a bad code must never throw in a picker. */
function unifiedToEmoji(unified: string): string {
  let out = ''
  for (const segment of unified.split('-')) {
    const code = Number.parseInt(segment, 16)
    if (!Number.isNaN(code)) out += String.fromCodePoint(code)
  }
  return out
}

/* The dataset chunks — loaded ONLY when the picker can actually be needed.
   Module-level caches: the first import fetches the chunk, every later call
   (next open, shuffle, prefetch) resolves instantly. A rejected load clears
   the slot so the next attempt retries instead of caching the failure. */
let emojiPromise: Promise<EmojiGroup[]> | null = null
let iconPromise: Promise<typeof import('../../editor/iconGlyph')> | null = null

function loadEmoji(): Promise<EmojiGroup[]> {
  if (!emojiPromise) {
    emojiPromise = (async () => {
      const mod = (await import('emoji-picker-react/data/emojis-en')) as unknown as {
        default: LibData
      }
      const lib = mod.default
      return CATEGORY_META.map((meta) => ({
        id: meta.id,
        title: meta.title,
        items: (lib.emojis[meta.id] ?? []).map((raw) => {
          const name = raw.n[raw.n.length - 1] ?? raw.n[0] ?? raw.u
          return {
            char: unifiedToEmoji(raw.u),
            name,
            search: raw.n.join(' ').toLowerCase(),
            popularity: raw.p ?? 9,
            variants: (raw.v ?? []).map(unifiedToEmoji),
          }
        }),
      }))
    })()
    emojiPromise.catch(() => {
      emojiPromise = null
    })
  }
  return emojiPromise
}

function loadIcons(): Promise<typeof import('../../editor/iconGlyph')> {
  if (!iconPromise) {
    iconPromise = import('../../editor/iconGlyph')
    iconPromise.catch(() => {
      iconPromise = null
    })
  }
  return iconPromise
}

/** Warm both catalogs without opening anything — called on pointer-down
 *  over a trigger and once the notes screen goes idle, so by the time the
 *  click lands the sheet is ready. */
export function prefetchEmojiData(): void {
  void loadEmoji().catch(() => {
    /* a prefetch must never surface an error; the open path retries */
  })
  void loadIcons().catch(() => {
    /* same */
  })
}

/* ============================================================================
 * THE CATEGORY RAIL — the 8 Unicode groups in the picker's fixed order.
 * Each entry maps the LIBRARY's group id to presentation; the rail glyph is
 * a Lucide line icon, like the sheet it lives in.
 * ==========================================================================*/

type CategoryGlyph = (props: { className?: string; strokeWidth?: number }) => React.ReactNode

interface CategoryMeta {
  id: string
  title: string
  Glyph: CategoryGlyph
}

const CATEGORY_META: CategoryMeta[] = [
  { id: 'smileys_people', title: 'Smileys & People', Glyph: Smile },
  { id: 'animals_nature', title: 'Animals & Nature', Glyph: Hand },
  { id: 'food_drink', title: 'Food & Drink', Glyph: Pizza },
  { id: 'travel_places', title: 'Travel & Places', Glyph: Bus },
  { id: 'activities', title: 'Activities', Glyph: Volleyball },
  { id: 'objects', title: 'Objects', Glyph: Shirt },
  { id: 'symbols', title: 'Symbols', Glyph: Music },
  { id: 'flags', title: 'Flags', Glyph: Flag },
]

/* ============================================================================
 * RECENTS + TONE — tiny localStorage prefs (Notion persists both). Recents
 * store the PICKED value (emoji character, or a glyph reference when the
 * pick came from the Icons tab).
 * ==========================================================================*/

const RECENTS_KEY = 'uoozer.notes.emoji.recents.v1'
const TONE_KEY = 'uoozer.notes.emoji.tone.v1'
const RECENTS_MAX = 18

function loadRecents(): string[] {
  try {
    const raw = window.localStorage.getItem(RECENTS_KEY)
    const list = raw ? (JSON.parse(raw) as unknown) : []
    return Array.isArray(list) ? list.filter((c): c is string => typeof c === 'string') : []
  } catch {
    return []
  }
}

function saveRecents(list: string[]): void {
  try {
    window.localStorage.setItem(RECENTS_KEY, JSON.stringify(list.slice(0, RECENTS_MAX)))
  } catch {
    /* private mode: recents are a flourish, never a failure */
  }
}

function loadTone(): number {
  try {
    const raw = Number.parseInt(window.localStorage.getItem(TONE_KEY) ?? '', 10)
    return raw >= 0 && raw <= 5 ? raw : 0
  } catch {
    return 0
  }
}

function saveTone(tone: number): void {
  try {
    window.localStorage.setItem(TONE_KEY, String(tone))
  } catch {
    /* same: a preference, never a failure */
  }
}

/* ============================================================================
 * GEOMETRY — the card is 384 wide, capped at 420 tall; emoji sections render
 * three rows (27 cells) at first and grow six rows per approach, so the
 * first paint is a few hundred nodes instead of the whole 1,900-emoji
 * catalog. The Icons tab renders its ~230 glyphs at once — they are cheap.
 * ==========================================================================*/

const CARD_WIDTH = 384
const CARD_MAX_HEIGHT = 420
const EDGE = 8
const GRID_COLUMNS = 9
const INITIAL_ROWS = 3
const ROWS_PER_EXPAND = 6

type PickerTab = 'emoji' | 'icons'

/** A group of icon catalog entries (the lazy iconGlyph module's shape). */
interface IconGroupRef {
  id: string
  title: string
  items: { name: string }[]
}

/* ---- flyout placement — the one rule both flyouts share ----------------
   Above the tapped cell; when the cell sits too close to the card's top
   (the first grid rows) the flyout opens BELOW it instead, so it never
   crowds the search row. Horizontally it centers on the cell, clamped
   inside the card. */

function flyoutLeft(
  cellRect: DOMRect,
  cardRect: DOMRect,
  width: number,
  inset: number
): number {
  return Math.max(
    inset,
    Math.min(
      cellRect.left - cardRect.left + cellRect.width / 2 - width / 2,
      cardRect.width - width - inset
    )
  )
}

function flyoutTop(
  cellRect: DOMRect,
  cardRect: DOMRect,
  above: number,
  below: number
): number {
  return cellRect.top - cardRect.top > 52
    ? cellRect.top - cardRect.top - above
    : cellRect.bottom - cardRect.top + below
}

/** A hovered / long-pressed cell asking for its tone flyout. */
interface VariantsState {
  record: EmojiRecord
  left: number
  top: number
}

/** An icon cell asking for its tint flyout. */
interface TintState {
  name: string
  left: number
  top: number
}

export interface EmojiPopoverProps {
  open: boolean
  onClose: () => void
  /** Receives the picked value — an emoji character or a glyph reference. */
  onSelect: (value: string) => void
  /** Offered when set (e.g. "Remove icon"). */
  onRemove?: () => void
  /** The element to anchor to; centered under it, clamped to the viewport. */
  anchorEl: HTMLElement | null
  /** Label for the dialog (a11y). */
  label?: string
  /** Offers the Icons tab (icon pickers only — the editor's caret picker
   *  inserts text emoji, so it stays emoji-only). */
  allowIcons?: boolean
}

export function EmojiPopover({
  open,
  onClose,
  onSelect,
  onRemove,
  anchorEl,
  label = 'Emoji picker',
  allowIcons = false,
}: EmojiPopoverProps) {
  const rootRef = useRef<HTMLDivElement>(null)
  const scrollRef = useRef<HTMLDivElement>(null)
  /* Which tab the sheet is on — Emoji first, like Notion. */
  const [tab, setTab] = useState<PickerTab>('emoji')
  /* The catalogs (null until the chunks land → skeleton paints instantly). */
  const [groups, setGroups] = useState<EmojiGroup[] | null>(null)
  const [iconCatalog, setIconCatalog] = useState<typeof import('../../editor/iconGlyph') | null>(null)
  const [query, setQuery] = useState('')
  const [tone, setTone] = useState(0)
  const [toneStripOpen, setToneStripOpen] = useState(false)
  const [recents, setRecents] = useState<string[]>([])
  /* Progressive sections: how many GRID ROWS each emoji group renders. */
  const [rows, setRows] = useState<Record<string, number>>({})
  const [variants, setVariants] = useState<VariantsState | null>(null)
  const [tints, setTints] = useState<TintState | null>(null)
  const [activeCat, setActiveCat] = useState('recent')
  const [dark, setDark] = useState(false)
  const scrollRafRef = useRef(0)
  /* The skin-tone hand, drawn from the LIBRARY's catalog (never literal). */
  const [hand, setHand] = useState<EmojiRecord | null>(null)
  /* Each group's total row count — read by the IntersectionObserver callback
     without re-subscribing, written once when the dataset lands. */
  const groupRowTotals = useRef<Record<string, number>>({})
  /* A chunk that failed to arrive — the sheet offers a retry row. */
  const [loadFailed, setLoadFailed] = useState(false)

  /* ---- data — two chunks, cached; prefetched on trigger pointer-down ---- */

  useEffect(() => {
    let alive = true
    void loadEmoji()
      .then((loaded) => {
        if (!alive) return
        setGroups(loaded)
        setLoadFailed(false)
        const totals: Record<string, number> = {}
        for (const group of loaded) totals[group.id] = Math.ceil(group.items.length / GRID_COLUMNS)
        groupRowTotals.current = totals
        setHand(loaded[0]?.items.find((item) => item.char === '\u{270B}') ?? null)
      })
      .catch(() => {
        if (alive) setLoadFailed(true)
      })
    if (allowIcons) {
      void loadIcons()
        .then((loaded) => {
          if (!alive) return
          setIconCatalog(loaded)
          setLoadFailed(false)
        })
        .catch(() => {
          if (alive) setLoadFailed(true)
        })
    }
    return () => {
      alive = false
    }
  }, [allowIcons])

  const retryLoad = () => {
    setLoadFailed(false)
    void loadEmoji()
      .then((loaded) => {
        setGroups(loaded)
        const totals: Record<string, number> = {}
        for (const group of loaded) totals[group.id] = Math.ceil(group.items.length / GRID_COLUMNS)
        groupRowTotals.current = totals
        setHand(loaded[0]?.items.find((item) => item.char === '\u{270B}') ?? null)
      })
      .catch(() => setLoadFailed(true))
    if (allowIcons) {
      void loadIcons()
        .then(setIconCatalog)
        .catch(() => setLoadFailed(true))
    }
  }

  useEffect(() => {
    if (!anchorEl) return
    const onDown = (event: PointerEvent) => {
      if (anchorEl.contains(event.target as Node)) prefetchEmojiData()
    }
    document.addEventListener('pointerdown', onDown, true)
    return () => document.removeEventListener('pointerdown', onDown, true)
  }, [anchorEl])

  /* Open: fresh sheet — last tone and recents persist, the query clears. */
  useEffect(() => {
    if (!open) return
    setQuery('')
    setTone(loadTone())
    setRecents(loadRecents())
    setVariants(null)
    setTints(null)
    setToneStripOpen(false)
    setRows({})
    setActiveCat('recent')
    const nightPage = anchorEl?.closest('[data-background="night"]')
    setDark(Boolean(nightPage) || document.documentElement.classList.contains('dark'))
  }, [open, anchorEl])

  /* ---- outside press / escape / resize — the popover's own chrome ------- */

  useEffect(() => {
    if (!open) return
    const onDocDown = (event: MouseEvent) => {
      const target = event.target as Node
      if (!rootRef.current?.contains(target) && !anchorEl?.contains(target)) onClose()
    }
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return
      event.stopPropagation()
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

  /* ---- progressive emoji sections — three rows now, +6 on approach ------ */

  useEffect(() => {
    if (!open || !scrollRef.current || query || tab !== 'emoji' || !groups) return
    const root = scrollRef.current
    const observer = new IntersectionObserver(
      (entries) => {
        const hit = entries
          .filter((entry) => entry.isIntersecting)
          .map((entry) => entry.target.getAttribute('data-sentinel') ?? '')
          .filter(Boolean)
        if (hit.length === 0) return
        setRows((prev) => {
          const next = { ...prev }
          for (const id of hit) {
            const total = groupRowTotals.current[id] ?? 0
            if (total > 0) next[id] = Math.min((prev[id] ?? INITIAL_ROWS) + ROWS_PER_EXPAND, total)
          }
          return next
        })
      },
      { root, rootMargin: '260px 0px' }
    )
    /* Sentinels mount/unmount as groups grow (rows changes then), the
       dataset lands (groups), the sheet opens or the query clears — those
       are the only moments worth re-observing; scroll-spy state changes
       must never tear the observer down. */
    const raf = requestAnimationFrame(() => {
      for (const el of root.querySelectorAll('[data-sentinel]')) observer.observe(el)
    })
    return () => {
      cancelAnimationFrame(raf)
      observer.disconnect()
    }
  }, [open, query, tab, groups, rows])

  /* ---- search — precomputed blobs, popularity-ranked, capped ----------- */

  const results = useMemo(() => {
    const q = query.trim().toLowerCase()
    if (!q || !groups) return null
    const hits: EmojiRecord[] = []
    for (const group of groups) {
      for (const item of group.items) {
        if (item.search.includes(q)) hits.push(item)
      }
    }
    hits.sort((a, b) => a.popularity - b.popularity || a.name.length - b.name.length)
    return hits.slice(0, 150)
  }, [query, groups])

  const icons = iconCatalog?.ICON_GROUPS ?? null

  /* The icon hits while filtering the Icons tab (name match). */
  const iconResults = useMemo(() => {
    const q = query.trim().toLowerCase()
    if (!q || !icons) return null
    const hits: { name: string }[] = []
    for (const group of icons) {
      for (const item of group.items) {
        if (item.name.toLowerCase().includes(q)) hits.push(item)
      }
    }
    return hits.slice(0, 150)
  }, [query, icons])

  /* The emoji a cell renders: the global tone applies to toneable emoji. */
  const toned = (record: EmojiRecord): string =>
    tone > 0 && record.variants.length > 0
      ? (record.variants[tone - 1] ?? record.char)
      : record.char

  /* ---- the pools for the shuffle — the loaded datasets, no extra load ---- */

  const shuffle = () => {
    if (tab === 'icons' && icons && icons.length > 0) {
      const group = icons[Math.floor(Math.random() * icons.length)]
      const item = group?.items[Math.floor(Math.random() * (group?.items.length ?? 1))]
      if (item) {
        const tint = ICON_TINTS[Math.floor(Math.random() * ICON_TINTS.length)]
        select(buildIconGlyph(item.name, tint.id))
      }
      return
    }
    if (!groups || groups.length === 0) return
    const group = groups[Math.floor(Math.random() * groups.length)]
    const item = group?.items[Math.floor(Math.random() * (group?.items.length ?? 1))]
    if (item) select(toned(item))
  }

  /* ---- stable cell handlers — memoized cells re-render only when the
     tone or the handlers themselves change, never on scroll-spy ticks ---- */

  const select = useCallback(
    (value: string) => {
      setRecents((prev) => {
        const next = [value, ...prev.filter((c) => c !== value)].slice(0, RECENTS_MAX)
        saveRecents(next)
        return next
      })
      onSelect(value)
      onClose()
    },
    [onSelect, onClose]
  )

  const chooseTone = (value: number) => {
    setTone(value)
    saveTone(value)
    setToneStripOpen(false)
  }

  const toggleToneStrip = () => {
    setVariants(null)
    setToneStripOpen((prev) => !prev)
  }

  const openVariants = useCallback(
    (record: EmojiRecord, cell: HTMLElement) => {
      setToneStripOpen(false)
      const card = rootRef.current
      if (!card) return
      const cardRect = card.getBoundingClientRect()
      const cellRect = cell.getBoundingClientRect()
      const count = record.variants.length + 1
      const width = count * 32 + (count - 1) * 2 + 10
      setVariants({
        record,
        left: flyoutLeft(cellRect, cardRect, width, 10),
        top: flyoutTop(cellRect, cardRect, 44, 8),
      })
    },
    []
  )

  /* ---- tint flyout — the icon's color variants, clamped inside the card -- */

  const openTints = useCallback((name: string, cell: HTMLElement) => {
    const card = rootRef.current
    if (!card) return
    const cardRect = card.getBoundingClientRect()
    const cellRect = cell.getBoundingClientRect()
    const width = ICON_TINTS.length * 30 + 12
    setTints({
      name,
      left: flyoutLeft(cellRect, cardRect, width, 8),
      top: flyoutTop(cellRect, cardRect, 42, 8),
    })
  }, [])

  /* ---- rail scroll-spy + jumps ----------------------------------------- */

  const scrollToCat = (id: string) => {
    const root = scrollRef.current
    root?.querySelector(`[data-group='${id}']`)?.scrollIntoView({ block: 'start' })
    setActiveCat(id)
  }

  const onScroll = () => {
    if (scrollRafRef.current) return
    scrollRafRef.current = requestAnimationFrame(() => {
      scrollRafRef.current = 0
      const root = scrollRef.current
      if (!root || query) return
      let current = 'recent'
      for (const el of root.querySelectorAll<HTMLElement>('[data-group]')) {
        if (el.offsetTop - root.scrollTop <= 44) current = el.dataset.group ?? 'recent'
      }
      setActiveCat(current)
    })
  }

  /* Searching: one flat, ranked grid — the rail hides, like Notion. */
  const searching = Boolean(tab === 'emoji' ? results : iconResults)
  const showSkeleton = tab === 'emoji' ? !groups && !searching : !icons && !searching

  /* The frequently-used section: values may be emoji or glyph references. */
  const recentValues = useMemo(
    () => recents.filter((value) => (tab === 'icons' ? isIconGlyph(value) : !isIconGlyph(value))),
    [recents, tab]
  )
  const recentTitle = tab === 'icons' ? 'Recently used icons' : 'Frequently Used'

  /* Position: under the anchor, clamped; flips above when it would overflow. */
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

  if (!open) return null

  /* An emoji cell's pick: the body inserts (the corner caret opens the
     tone flyout instead). */
  const onCellPick = (record: EmojiRecord) => select(toned(record))

  const switchTab = (value: PickerTab) => {
    setTab(value)
    setVariants(null)
    setTints(null)
    setQuery('')
    scrollRef.current?.scrollTo({ top: 0 })
  }

  return (
    <div
      ref={rootRef}
      className={`note-emoji is-card${dark ? ' is-dark' : ''}`}
      style={{ top, left, maxHeight: CARD_MAX_HEIGHT }}
      role="dialog"
      aria-label={label}
      /* stopPropagation (NOT preventDefault — that would swallow the
         search field's click-to-focus): keeps the outside-press listener
         from misfiring while everything inside stays clickable. */
      onMouseDown={(event) => event.stopPropagation()}
    >
      {/* Header — “Emoji | Icons” tabs, the shuffle, the right “Remove”. */}
      <div className="note-emoji-tabs" role="tablist" aria-label="Icon picker">
        {(['emoji', 'icons'] as const)
          .filter((value) => value === 'emoji' || allowIcons)
          .map((value) => (
            <button
              key={value}
              type="button"
              role="tab"
              aria-selected={tab === value}
              className={`note-emoji-tab${tab === value ? ' is-active' : ''}`}
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => switchTab(value)}
            >
              {value === 'emoji' ? 'Emoji' : 'Icons'}
            </button>
          ))}
        <button
          type="button"
          className="note-emoji-shuffle"
          aria-label="Random icon"
          title="Random"
          onMouseDown={(event) => event.preventDefault()}
          onClick={shuffle}
        >
          <ShuffleGlyph />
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

      {/* Search — Notion's “Filter…” with the tone hand at its right (the
          hand belongs to the Emoji tab only). */}
      <div className="note-emoji-searchrow">
        <div className="note-emoji-search">
          <Search
            className="h-3.5 w-3.5 flex-none text-[hsl(var(--muted-foreground))]"
            strokeWidth={1.75}
          />
          <input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Filter…"
            aria-label="Filter emoji"
            spellCheck={false}
            autoFocus
          />
          {query && (
            <button
              type="button"
              className="note-emoji-clear"
              aria-label="Clear filter"
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => setQuery('')}
            >
              <X className="h-3.5 w-3.5" strokeWidth={1.75} />
            </button>
          )}
        </div>
        {hand && tab === 'emoji' && (
          <div className="note-tone-anchor">
            <button
              type="button"
              className="note-emoji-tone"
              aria-label="Default skin tone"
              aria-expanded={toneStripOpen}
              title="Skin tone"
              onMouseDown={(event) => event.preventDefault()}
              onClick={toggleToneStrip}
            >
              {tone > 0 ? (hand.variants[tone - 1] ?? hand.char) : hand.char}
            </button>
            {toneStripOpen && (
              <div className="note-emoji-variants note-tone-strip" role="menu" aria-label="Skin tone">
                {[hand.char, ...hand.variants].map((char, index) => (
                  <button
                    key={char}
                    type="button"
                    role="menuitemradio"
                    aria-checked={tone === index}
                    aria-label={index === 0 ? 'No skin tone' : `Skin tone ${index}`}
                    className={tone === index ? 'is-active' : undefined}
                    onMouseDown={(event) => event.preventDefault()}
                    onClick={() => chooseTone(index)}
                  >
                    {char}
                  </button>
                ))}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Category rail — Notion's emoji glyph bar under the search; it rides
          only on the Emoji tab and hides while filtering. */}
      {tab === 'emoji' && !searching && (
        <div className="note-emoji-cats" role="tablist" aria-label="Emoji categories">
          <button
            type="button"
            role="tab"
            aria-selected={activeCat === 'recent'}
            aria-label="Frequently Used"
            title="Frequently Used"
            className={`note-emoji-cat${activeCat === 'recent' ? ' is-active' : ''}`}
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => scrollToCat('recent')}
          >
            <Clock className="note-emoji-cat-icon" strokeWidth={1.7} aria-hidden="true" />
          </button>
          {CATEGORY_META.map((meta) => (
            <button
              key={meta.id}
              type="button"
              role="tab"
              aria-selected={activeCat === meta.id}
              aria-label={meta.title}
              title={meta.title}
              className={`note-emoji-cat${activeCat === meta.id ? ' is-active' : ''}`}
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => scrollToCat(meta.id)}
            >
              <meta.Glyph className="note-emoji-cat-icon" strokeWidth={1.7} aria-hidden="true" />
            </button>
          ))}
        </div>
      )}

      {/* The sheet — skeleton while a chunk decodes (instant paint), a retry
          row when one failed to arrive, the ranked flat grid while
          filtering, sections while browsing. */}
      <div className="note-emoji-groups" ref={scrollRef} onScroll={onScroll}>
        {showSkeleton && !loadFailed && <Skeleton />}

        {loadFailed && (
          <div className="note-emoji-empty">
            <button type="button" className="note-emoji-retry" onClick={retryLoad}>
              Couldn't load — retry
            </button>
          </div>
        )}

        {!showSkeleton && tab === 'emoji' && searching && (results?.length ?? 0) === 0 && (
          <div className="note-emoji-empty">No emoji found</div>
        )}
        {!showSkeleton && tab === 'icons' && searching && (iconResults?.length ?? 0) === 0 && (
          <div className="note-emoji-empty">No icons found</div>
        )}

        {!showSkeleton && tab === 'emoji' && searching && (
          <EmojiSearchGrid items={results ?? []} tone={tone} onPick={onCellPick} onOpenVariants={openVariants} />
        )}
        {!showSkeleton && tab === 'icons' && searching && (
          <IconSearchGrid
            items={iconResults ?? []}
            GlyphView={iconCatalog?.IconGlyphView}
            onOpenTints={openTints}
          />
        )}

        {!showSkeleton && !searching && recentValues.length > 0 && (
          <RecentsSection
            values={recentValues}
            title={recentTitle}
            tone={tone}
            GlyphView={iconCatalog?.IconGlyphView}
            onPick={onCellPick}
            onOpenVariants={openVariants}
            onOpenTints={openTints}
          />
        )}

        {!showSkeleton && !searching && tab === 'emoji' &&
          groups?.map((group) => {
            if (group.items.length === 0) return null
            return (
              <EmojiSection
                key={group.id}
                group={group}
                rowsShown={rows[group.id] ?? INITIAL_ROWS}
                tone={tone}
                onPick={onCellPick}
                onOpenVariants={openVariants}
              />
            )
          })}

        {!showSkeleton && !searching && tab === 'icons' &&
          icons?.map((group) => (
            <IconSection
              key={group.id}
              group={group}
              GlyphView={iconCatalog?.IconGlyphView}
              onOpenTints={openTints}
            />
          ))}
      </div>

      {/* The tone flyout — floats above the tapped emoji cell (Emoji tab). */}
      {variants && (
        <div className="note-emoji-variants" style={{ left: variants.left, top: variants.top }}>
          {[variants.record.char, ...variants.record.variants].map((char, index) => (
            <button
              key={char}
              type="button"
              aria-label={
                index === 0
                  ? variants.record.name
                  : `${variants.record.name} — skin tone ${index}`
              }
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => {
                setVariants(null)
                select(char)
              }}
            >
              {char}
            </button>
          ))}
        </div>
      )}

      {/* The tint flyout — floats above the tapped icon cell (Icons tab):
          the same glyph in Notion's ten tints; a tap picks that pairing. */}
      {tints && iconCatalog && (
        <div className="note-emoji-variants note-tint-strip" style={{ left: tints.left, top: tints.top }}>
          {ICON_TINTS.map((tint) => (
            <button
              key={tint.id}
              type="button"
              aria-label={tint.label}
              title={tint.label}
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => {
                setTints(null)
                select(buildIconGlyph(tints.name, tint.id))
              }}
            >
              <iconCatalog.IconGlyphView name={tints.name} tint={tint.id} size={22} />
            </button>
          ))}
        </div>
      )}
    </div>
  )
}

/* ---- tiny render helpers ------------------------------------------------- */

/** A glyph value's display name (`icn:Rocket:blue` → "Rocket"). */
function glyphNameOf(value: string): string {
  return value.slice('icn:'.length).split(':')[0] ?? value
}

/** A recent emoji value as a bare record (recents never carry tone carets). */
function recentsRecord(char: string): EmojiRecord {
  return { char, name: 'Recent emoji', search: '', popularity: 0, variants: [] }
}

/* ============================================================================
 * THE CELLS + SECTIONS — memoized so a scroll-spy tick (or any state change
 * that does not touch the cells' own inputs) reconciles nine section
 * wrappers instead of a thousand buttons. Cells own their long-press timer
 * so no parent ref churns them either.
 * ==========================================================================*/

type GlyphView = typeof import('../../editor/iconGlyph').IconGlyphView

interface EmojiCellProps {
  record: EmojiRecord
  tone: number
  onPick: (record: EmojiRecord) => void
  onOpenVariants: (record: EmojiRecord, cell: HTMLElement) => void
}

/** One emoji cell: the body inserts, the corner caret opens the tone flyout,
 *  press-and-hold (touch) opens it too. */
const EmojiCell = memo(function EmojiCell({ record, tone, onPick, onOpenVariants }: EmojiCellProps) {
  const toneable = record.variants.length > 0
  const pressTimer = useRef<number | null>(null)
  const longPressed = useRef(false)
  const char =
    tone > 0 && record.variants.length > 0 ? (record.variants[tone - 1] ?? record.char) : record.char

  const clearPress = () => {
    if (pressTimer.current !== null) {
      window.clearTimeout(pressTimer.current)
      pressTimer.current = null
    }
  }

  return (
    <button
      type="button"
      className={`note-emoji-item${toneable ? ' has-tone' : ''}`}
      aria-label={record.name}
      title={record.name}
      onPointerDown={(event: ReactPointerEvent<HTMLButtonElement>) => {
        if (event.pointerType === 'mouse') return
        const cell = event.currentTarget
        clearPress()
        longPressed.current = false
        pressTimer.current = window.setTimeout(() => {
          pressTimer.current = null
          longPressed.current = true
          onOpenVariants(record, cell)
        }, 380)
      }}
      onPointerUp={clearPress}
      onPointerLeave={clearPress}
      onPointerCancel={clearPress}
      onContextMenu={(event) => event.preventDefault()}
      onClick={() => {
        if (longPressed.current) {
          longPressed.current = false
          return
        }
        onPick(record)
      }}
    >
      {char}
      {toneable && (
        <span
          className="note-tone-caret"
          role="button"
          tabIndex={-1}
          aria-label={`${record.name} — skin tones`}
          onPointerDown={(event) => event.stopPropagation()}
          onClick={(event) => {
            event.stopPropagation()
            onOpenVariants(
              record,
              (event.currentTarget.parentElement as HTMLElement) ?? event.currentTarget
            )
          }}
        >
          <svg width="8" height="5" viewBox="0 0 8 5" aria-hidden="true">
            <path
              d="M1 1l3 3 3-3"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.4"
              strokeLinecap="round"
            />
          </svg>
        </span>
      )}
    </button>
  )
})

interface GlyphCellProps {
  name: string
  tint: string
  GlyphView?: GlyphView
  onOpenTints: (name: string, cell: HTMLElement) => void
}

/** One glyph cell (Icons tab + glyph recents): the Lucide icon in the
 *  default ink; a tap opens the tint flyout anchored to the cell. */
const GlyphCell = memo(function GlyphCell({ name, tint, GlyphView, onOpenTints }: GlyphCellProps) {
  return (
    <button
      type="button"
      className="note-emoji-item is-glyph"
      aria-label={name}
      title={name}
      onClick={(event) => onOpenTints(name, event.currentTarget)}
    >
      {GlyphView && <GlyphView name={name} tint={tint} size={28} />}
    </button>
  )
})

interface EmojiSectionProps {
  group: EmojiGroup
  rowsShown: number
  tone: number
  onPick: (record: EmojiRecord) => void
  onOpenVariants: (record: EmojiRecord, cell: HTMLElement) => void
}

/** One browsing section: title, the visible rows, the approach sentinel. */
const EmojiSection = memo(function EmojiSection({
  group,
  rowsShown,
  tone,
  onPick,
  onOpenVariants,
}: EmojiSectionProps) {
  const fullyShown = rowsShown * GRID_COLUMNS >= group.items.length
  return (
    <section className="note-emoji-group" data-group={group.id}>
      <div className="note-emoji-group-title">{group.title}</div>
      <div className="note-emoji-grid">
        {group.items.slice(0, rowsShown * GRID_COLUMNS).map((item) => (
          <EmojiCell
            key={item.char}
            record={item}
            tone={tone}
            onPick={onPick}
            onOpenVariants={onOpenVariants}
          />
        ))}
      </div>
      {!fullyShown && <div className="note-emoji-sentinel" data-sentinel={group.id} />}
    </section>
  )
})

interface IconSectionProps {
  group: IconGroupRef
  GlyphView?: GlyphView
  onOpenTints: (name: string, cell: HTMLElement) => void
}

/** One Icons-tab section — the glyphs render in the default ink; a tap
 *  opens the tint flyout. */
const IconSection = memo(function IconSection({ group, GlyphView, onOpenTints }: IconSectionProps) {
  return (
    <section className="note-emoji-group" data-group={group.id}>
      <div className="note-emoji-group-title">{group.title}</div>
      <div className="note-emoji-grid">
        {group.items.map((item) => (
          <GlyphCell
            key={`${group.id}:${item.name}`}
            name={item.name}
            tint="ink"
            GlyphView={GlyphView}
            onOpenTints={onOpenTints}
          />
        ))}
      </div>
    </section>
  )
})

/** The searching grid — one flat, ranked run of emoji hits. */
const EmojiSearchGrid = memo(function EmojiSearchGrid({
  items,
  tone,
  onPick,
  onOpenVariants,
}: {
  items: EmojiRecord[]
  tone: number
  onPick: (record: EmojiRecord) => void
  onOpenVariants: (record: EmojiRecord, cell: HTMLElement) => void
}) {
  return (
    <div className="note-emoji-grid">
      {items.map((item) => (
        <EmojiCell
          key={item.char}
          record={item}
          tone={tone}
          onPick={onPick}
          onOpenVariants={onOpenVariants}
        />
      ))}
    </div>
  )
})

/** The searching grid for the Icons tab — icon hits by name. */
const IconSearchGrid = memo(function IconSearchGrid({
  items,
  GlyphView,
  onOpenTints,
}: {
  items: { name: string }[]
  GlyphView?: GlyphView
  onOpenTints: (name: string, cell: HTMLElement) => void
}) {
  return (
    <div className="note-emoji-grid">
      {items.map((item) => (
        <GlyphCell
          key={item.name}
          name={item.name}
          tint="ink"
          GlyphView={GlyphView}
          onOpenTints={onOpenTints}
        />
      ))}
    </div>
  )
})

/** The frequently-used strip — emoji characters and glyph references,
 *  whatever the current tab collects. */
const RecentsSection = memo(function RecentsSection({
  values,
  title,
  tone,
  GlyphView,
  onPick,
  onOpenVariants,
  onOpenTints,
}: {
  values: string[]
  title: string
  tone: number
  GlyphView?: GlyphView
  onPick: (record: EmojiRecord) => void
  onOpenVariants: (record: EmojiRecord, cell: HTMLElement) => void
  onOpenTints: (name: string, cell: HTMLElement) => void
}) {
  return (
    <section className="note-emoji-group" data-group="recent">
      <div className="note-emoji-group-title">{title}</div>
      <div className="note-emoji-grid">
        {values.map((value) =>
          isIconGlyph(value) ? (
            <GlyphCell
              key={value}
              name={glyphNameOf(value)}
              tint={value.slice('icn:'.length).split(':')[1] || 'ink'}
              GlyphView={GlyphView}
              onOpenTints={onOpenTints}
            />
          ) : (
            <EmojiCell
              key={value}
              record={recentsRecord(value)}
              tone={tone}
              onPick={onPick}
              onOpenVariants={onOpenVariants}
            />
          )
        )}
      </div>
    </section>
  )
})

/** The inline shuffle glyph. */
function ShuffleGlyph() {
  return (
    <svg
      width="14"
      height="14"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.75"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M16 3h5v5" />
      <path d="M4 20 21 3" />
      <path d="M21 16v5h-5" />
      <path d="M15 15l6 6" />
      <path d="M4 4l5 5" />
    </svg>
  )
}

/** The instant skeleton — paints before a chunk decodes, so the popup never
 *  shows an empty card. */
function Skeleton() {
  return (
    <div className="note-emoji-skel" aria-hidden="true">
      <div className="note-emoji-skel-row" />
      <div className="note-emoji-skel-grid">
        {Array.from({ length: 18 }, (_, i) => (
          <div key={i} className="note-emoji-skel-cell" />
        ))}
      </div>
      <div className="note-emoji-skel-row" />
      <div className="note-emoji-skel-grid">
        {Array.from({ length: 18 }, (_, i) => (
          <div key={i} className="note-emoji-skel-cell" />
        ))}
      </div>
    </div>
  )
}
