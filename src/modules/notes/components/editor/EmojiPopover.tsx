import { useEffect, useMemo, useRef, useState } from 'react'
import type { PointerEvent as ReactPointerEvent, ReactNode } from 'react'
import {
  Bus,
  Clock,
  Flag,
  Music,
  PawPrint,
  Pizza,
  Search,
  Shirt,
  Shuffle,
  Smile,
  Volleyball,
  X,
} from 'lucide-react'

/* ============================================================================
 * THE ICON PICKER — Notion's two-tab sheet ("Emoji" / "Icons"), rebuilt on
 * LIBRARY DATA ONLY. Nothing about the emoji catalog is hand-maintained:
 * the groups, the names/keywords, the skin-tone variants and the popularity
 * bands all come from `emoji-picker-react`'s published dataset, so new
 * Unicode releases arrive with a library bump — never a regenerated file.
 *
 * What this file owns is the app chrome the dataset knows nothing about:
 *
 *   - the anchored popover shell: position under the tile, flip above when
 *     it would overflow, clamp to the viewport, close on outside press /
 *     Escape / resize;
 *   - the two tabs: Emoji (the full colored picker) and Icons (the SAME
 *     catalog rendered as monochrome glyphs, Canva-style — tapping one
 *     opens its tone variants, so every toneable emoji is reachable);
 *   - the Notion chrome: "Filter…" search, the skin-tone hand beside it,
 *     the category rail that scroll-spies, Frequently Used, the shuffle;
 *   - the performance contract: the dataset is a separate chunk loaded the
 *     first moment it can be needed (pointer-down on the trigger, or open),
 *     sections render progressively (three rows, then six more each time
 *     the user scrolls near), and a skeleton paints instantly — the picker
 *     never adds anything to the page's initial load.
 * ==========================================================================*/

/* ============================================================================
 * THE DATASET — one dynamic import, cached at module level. The library's
 * shape: { categories: { id → { name } }, emojis: { id → DataEmoji[] } }
 * with DataEmoji = { n: string[] (names/keywords), u: unified hex code,
 * v?: toned unified variants, p?: popularity band (1 = most used) }. */
/* ==========================================================================*/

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

/* The dataset chunk — loaded ONLY when the picker can actually be needed.
   Module-level cache: the first import fetches the chunk, every later call
   (next open, shuffle, prefetch) resolves instantly. */
let datasetPromise: Promise<EmojiGroup[]> | null = null

function loadGroups(): Promise<EmojiGroup[]> {
  datasetPromise ??= (async () => {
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
  return datasetPromise
}

/** Warm the dataset chunk without opening anything — called on pointer-down
 *  over the trigger, so by the time the click lands the picker is ready. */
export function prefetchEmojiData(): void {
  void loadGroups().catch(() => {
    /* a prefetch must never surface an error; the open path retries */
  })
}

/* ============================================================================
 * THE CATEGORY RAIL — the 8 Unicode groups in the picker's fixed order with
 * Notion's section titles and rail glyphs. This maps the LIBRARY's group ids
 * to presentation; the emojis themselves never live here.
 * ==========================================================================*/

interface CategoryMeta {
  id: string
  title: string
  icon: ReactNode
}

const CATEGORY_META: CategoryMeta[] = [
  { id: 'smileys_people', title: 'Smileys & People', icon: <Smile strokeWidth={1.75} /> },
  { id: 'animals_nature', title: 'Animals & Nature', icon: <PawPrint strokeWidth={1.75} /> },
  { id: 'food_drink', title: 'Food & Drink', icon: <Pizza strokeWidth={1.75} /> },
  { id: 'travel_places', title: 'Travel & Places', icon: <Bus strokeWidth={1.75} /> },
  { id: 'activities', title: 'Activities', icon: <Volleyball strokeWidth={1.75} /> },
  { id: 'objects', title: 'Objects', icon: <Shirt strokeWidth={1.75} /> },
  { id: 'symbols', title: 'Symbols', icon: <Music strokeWidth={1.75} /> },
  { id: 'flags', title: 'Flags', icon: <Flag strokeWidth={1.75} /> },
]

/* ============================================================================
 * RECENTS + TONE — tiny localStorage prefs (Notion persists both). Recents
 * store the PICKED character (already toned if the user chose a variant).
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
 * GEOMETRY — the card is 336 wide and capped at 340 tall; sections render
 * three rows (27 cells) at first and grow six rows per approach, so the
 * first paint is a few hundred nodes instead of the whole 1,900-emoji
 * catalog.
 * ==========================================================================*/

const CARD_WIDTH = 336
const CARD_MAX_HEIGHT = 340
const EDGE = 8
const GRID_COLUMNS = 9
const INITIAL_ROWS = 3
const ROWS_PER_EXPAND = 6

type PickerTab = 'emoji' | 'icons'

/** A hovered / long-pressed cell asking for its tone flyout. */
interface VariantsState {
  record: EmojiRecord
  left: number
  top: number
}

export interface EmojiPopoverProps {
  open: boolean
  onClose: () => void
  /** Receives the picked emoji character (tone variant applied when picked). */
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
  const scrollRef = useRef<HTMLDivElement>(null)
  /* Which tab the sheet is on — Emoji first, like the shared screenshot. */
  const [tab, setTab] = useState<PickerTab>('emoji')
  /* The catalog (null until the chunk lands → skeleton paints instantly). */
  const [groups, setGroups] = useState<EmojiGroup[] | null>(null)
  const [query, setQuery] = useState('')
  const [tone, setTone] = useState(0)
  const [toneStripOpen, setToneStripOpen] = useState(false)
  const [recents, setRecents] = useState<string[]>([])
  /* Progressive sections: how many GRID ROWS each group renders (three on
     first paint, +6 per approach) — the sheet mounts ~200 cells, never
     the whole 1,900-emoji catalog at once. */
  const [rows, setRows] = useState<Record<string, number>>({})
  const [variants, setVariants] = useState<VariantsState | null>(null)
  const [activeCat, setActiveCat] = useState('recent')
  const [dark, setDark] = useState(false)
  /* Long-press: the touch path opens the tone flyout INSTEAD of selecting. */
  const pressTimerRef = useRef<number | null>(null)
  const longPressRef = useRef(false)
  const scrollRafRef = useRef(0)
  /* The skin-tone hand, drawn from the LIBRARY's catalog (never literal). */
  const [hand, setHand] = useState<EmojiRecord | null>(null)
  /* Each group's total row count — read by the IntersectionObserver callback
     without re-subscribing, written once when the dataset lands. */
  const groupRowTotals = useRef<Record<string, number>>({})

  /* ---- data — one chunk, cached; prefetch on trigger pointer-down ------- */

  useEffect(() => {
    let alive = true
    void loadGroups().then((loaded) => {
      if (!alive) return
      setGroups(loaded)
      const totals: Record<string, number> = {}
      for (const group of loaded) totals[group.id] = Math.ceil(group.items.length / GRID_COLUMNS)
      groupRowTotals.current = totals
      setHand(loaded[0]?.items.find((item) => item.char === '\u{270B}') ?? null)
    })
    return () => {
      alive = false
    }
  }, [])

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

  /* ---- progressive sections — three rows now, +6 rows on approach ------ */

  useEffect(() => {
    if (!open || !scrollRef.current || query) return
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
    /* Re-observe after every render: sentinels mount/unmount as groups
       grow, and there are at most nine of them. */
    const raf = requestAnimationFrame(() => {
      for (const el of root.querySelectorAll('[data-sentinel]')) observer.observe(el)
    })
    return () => {
      cancelAnimationFrame(raf)
      observer.disconnect()
    }
  })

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

  /* The emoji a cell renders: the global tone applies to toneable emoji. */
  const toned = (record: EmojiRecord): string =>
    tone > 0 && record.variants.length > 0
      ? (record.variants[tone - 1] ?? record.char)
      : record.char

  /* ---- the pool for the shuffle — the loaded dataset, no extra load ---- */

  const shuffle = () => {
    if (!groups || groups.length === 0) return
    const group = groups[Math.floor(Math.random() * groups.length)]
    const item = group?.items[Math.floor(Math.random() * (group?.items.length ?? 1))]
    if (item) select(item.char)
  }

  const select = (char: string) => {
    setRecents((prev) => {
      const next = [char, ...prev.filter((c) => c !== char)].slice(0, RECENTS_MAX)
      saveRecents(next)
      return next
    })
    onSelect(char)
    onClose()
  }

  const chooseTone = (value: number) => {
    setTone(value)
    saveTone(value)
    setToneStripOpen(false)
  }

  const toggleToneStrip = () => {
    setVariants(null)
    setToneStripOpen((prev) => !prev)
  }

  /* ---- tone flyout — anchored above the tapped cell, clamped ----------- */

  const openVariants = (record: EmojiRecord, cell: HTMLElement) => {
    setToneStripOpen(false)
    const card = rootRef.current
    if (!card) return
    const cardRect = card.getBoundingClientRect()
    const cellRect = cell.getBoundingClientRect()
    const count = record.variants.length + 1
    const width = count * 32 + (count - 1) * 2 + 10
    const left = Math.max(
      10,
      Math.min(
        cellRect.left - cardRect.left + cellRect.width / 2 - width / 2,
        cardRect.width - width - 10
      )
    )
    const top = Math.max(4, cellRect.top - cardRect.top - 44)
    setVariants({ record, left, top })
  }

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

  /* ---- long-press (touch) — hold a cell for its tones ------------------- */

  const clearPress = () => {
    if (pressTimerRef.current !== null) {
      window.clearTimeout(pressTimerRef.current)
      pressTimerRef.current = null
    }
  }

  const onCellPointerDown =
    (record: EmojiRecord) => (event: ReactPointerEvent<HTMLButtonElement>) => {
      if (event.pointerType === 'mouse') return
      const cell = event.currentTarget
      clearPress()
      longPressRef.current = false
      pressTimerRef.current = window.setTimeout(() => {
        pressTimerRef.current = null
        longPressRef.current = true
        openVariants(record, cell)
      }, 380)
    }

  const onCellPressEnd = () => {
    clearPress()
  }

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

  const pick = (char: string) => select(char)

  /* A cell's click behavior: on the Emoji tab the body inserts (the corner
     caret opens tones); on the Icons tab EVERY tap opens the tone flyout —
     the monochrome glyph is a preview, the colored variants are the pick. */
  const onCellClick = (record: EmojiRecord, cell: HTMLElement): void => {
    if (longPressRef.current) {
      longPressRef.current = false
      return
    }
    if (tab === 'icons') {
      openVariants(record, cell)
      return
    }
    pick(toned(record))
  }

  const renderCell = (record: EmojiRecord) => {
    const toneable = record.variants.length > 0
    return (
      <button
        type="button"
        key={record.char}
        className={`note-emoji-item${tab === 'icons' ? 'is-icon' : ''}${toneable ? 'has-tone' : ''}`}
        aria-label={record.name}
        title={record.name}
        onPointerDown={onCellPointerDown(record)}
        onPointerUp={onCellPressEnd}
        onPointerLeave={onCellPressEnd}
        onPointerCancel={onCellPressEnd}
        onContextMenu={(event) => event.preventDefault()}
        onClick={(event) => onCellClick(record, event.currentTarget)}
      >
        {tab === 'icons' ? record.char : toned(record)}
        {toneable && tab === 'emoji' && (
          <span
            className="note-tone-caret"
            role="button"
            tabIndex={-1}
            aria-label={`${record.name} — skin tones`}
            onPointerDown={(event) => event.stopPropagation()}
            onClick={(event) => {
              event.stopPropagation()
              openVariants(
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
  }

  const renderGrid = (items: EmojiRecord[]) => (
    <div className="note-emoji-grid">{items.map(renderCell)}</div>
  )

  /* Searching: one flat, ranked grid — the rail hides, like Notion. */
  const searching = Boolean(results)
  const showSkeleton = !groups && !searching

  /* The frequently-used section: shared across both tabs; the Icons tab
     labels it "Recently used" like the icon sheets do. */
  const recentItems: EmojiRecord[] = recents.map((char) => ({
    char,
    name: 'Recent emoji',
    search: '',
    popularity: 0,
    variants: [],
  }))
  const recentTitle = tab === 'icons' ? 'Recently used' : 'Frequently Used'

  return (
    <div
      ref={rootRef}
      className={`note-emoji is-card${dark ? 'is-dark' : ''}`}
      style={{ top, left, maxHeight: CARD_MAX_HEIGHT }}
      role="dialog"
      aria-label={label}
      /* stopPropagation (NOT preventDefault — that would swallow the
         search field's click-to-focus): keeps the outside-press listener
         from misfiring while everything inside stays clickable. */
      onMouseDown={(event) => event.stopPropagation()}
    >
      {/* Header — “Emoji | Icons” tabs (the shared sheet), the shuffle and
          the right-aligned “Remove”. */}
      <div className="note-emoji-tabs" role="tablist" aria-label="Icon picker">
        {(['emoji', 'icons'] as const).map((value) => (
          <button
            key={value}
            type="button"
            role="tab"
            aria-selected={tab === value}
            className={`note-emoji-tab${tab === value ? 'is-active' : ''}`}
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => {
              setTab(value)
              setVariants(null)
              setQuery('')
            }}
          >
            {value === 'emoji' ? 'Emoji' : 'Icons'}
          </button>
        ))}
        <button
          type="button"
          className="note-emoji-shuffle"
          aria-label="Random emoji"
          title="Random emoji"
          onMouseDown={(event) => event.preventDefault()}
          onClick={shuffle}
        >
          <Shuffle className="h-3.5 w-3.5" strokeWidth={1.75} />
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

      {/* Search — Notion's “Filter…” with the tone hand at its right; the
          strip flyout swaps the whole sheet's skin tone. */}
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
        {hand && (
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
              <div
                className="note-emoji-variants note-tone-strip"
                role="menu"
                aria-label="Skin tone"
              >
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

      {/* Category rail — Notion's glyph bar: recents clock + one glyph per
          group; hidden while filtering. */}
      {!searching && (
        <div className="note-emoji-cats" role="tablist" aria-label="Emoji categories">
          <button
            type="button"
            role="tab"
            aria-selected={activeCat === 'recent'}
            aria-label="Frequently Used"
            title="Frequently Used"
            className={`note-emoji-cat${activeCat === 'recent' ? 'is-active' : ''}`}
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => scrollToCat('recent')}
          >
            <Clock className="h-4 w-4" strokeWidth={1.75} />
          </button>
          {CATEGORY_META.map((meta) => (
            <button
              key={meta.id}
              type="button"
              role="tab"
              aria-selected={activeCat === meta.id}
              aria-label={meta.title}
              title={meta.title}
              className={`note-emoji-cat${activeCat === meta.id ? 'is-active' : ''}`}
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => scrollToCat(meta.id)}
            >
              {meta.icon}
            </button>
          ))}
        </div>
      )}

      {/* The sheet — skeleton while the chunk decodes (instant paint), the
          ranked flat grid while filtering, sections while browsing. */}
      <div className="note-emoji-groups" ref={scrollRef} onScroll={onScroll}>
        {showSkeleton && (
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
        )}

        {!showSkeleton && searching && (results?.length ?? 0) === 0 && (
          <div className="note-emoji-empty">No emoji found</div>
        )}

        {!showSkeleton && searching && renderGrid(results ?? [])}

        {!showSkeleton && !searching && recentItems.length > 0 && (
          <section className="note-emoji-group" data-group="recent">
            <div className="note-emoji-group-title">{recentTitle}</div>
            {renderGrid(recentItems)}
          </section>
        )}

        {!showSkeleton &&
          !searching &&
          groups?.map((group) => {
            if (group.items.length === 0) return null
            const rowsShown = rows[group.id] ?? INITIAL_ROWS
            const fullyShown = rowsShown * GRID_COLUMNS >= group.items.length
            return (
              <section key={group.id} className="note-emoji-group" data-group={group.id}>
                <div className="note-emoji-group-title">{group.title}</div>
                {renderGrid(group.items.slice(0, rowsShown * GRID_COLUMNS))}
                {!fullyShown && <div className="note-emoji-sentinel" data-sentinel={group.id} />}
              </section>
            )
          })}
      </div>

      {/* The tone flyout — floats above the tapped cell (Emoji corner-caret,
          touch long-press, or an Icons tap), clamped inside the card. */}
      {variants && (
        <div className="note-emoji-variants" style={{ left: variants.left, top: variants.top }}>
          {[variants.record.char, ...variants.record.variants].map((char, index) => (
            <button
              key={char}
              type="button"
              aria-label={
                index === 0 ? variants.record.name : `${variants.record.name} — skin tone ${index}`
              }
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => {
                setVariants(null)
                pick(char)
              }}
            >
              {char}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}
