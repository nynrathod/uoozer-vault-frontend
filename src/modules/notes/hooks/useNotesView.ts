
import { useEffect, useMemo, useRef } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { ROUTES } from '@/lib/constants'
import { useUIStore } from '@/stores/uiStore'
import { viewFromPath, visibleNotes } from '../utils/document'
import { useNotesStore } from '../store/notesStore'
import type { NoteView } from '../types'

/* ============================================================================
 * NOTE ID ↔ URL — path style, like Notion's /p/<32-hex>
 *
 * Each note carries a random UUIDv4 (122 random bits).
 * That is the zero-knowledge-optimal identifier — the Notion/Google/Apple
 * pattern: random, opaque, non-enumerable, and it carries NO metadata
 * (unlike UUIDv1/UUIDv7, which embed a timestamp the server could mine).
 * The backend only ever stores the opaque id, so an id in a URL leaks
 * nothing, cannot be guessed and cannot be enumerated. Base64 or other
 * encodings would add ambiguity (case, padding) with no privacy gain —
 * the UUID IS the secret-free handle. When private/public sharing arrives,
 * sharing will mint its OWN random share token (a second unguessable id,
 * same separation the existing /s/:shareId file shares use), so revoking
 * a share never touches the note's id.
 *
 * The id rides in the PATH, Notion-style — compact hex, no dashes:
 *   /notes/e4f1c0ffee1234567890abcdefabcdef
 * While a filter view is open it nests under it (the view survives):
 *   /notes/starred/e4f1c0ffee1234567890abcdefabcdef
 * Both hex forms (dashed/undashed) are accepted on the way in; the store
 * always keeps the canonical dashed form. The old query style
 * (/notes?note=<hex>) is still parsed so existing links keep working —
 * the address bar immediately upgrades itself to the path form.
 *
 * Direction rule (no feedback loops): every URL write the store makes is
 * remembered in `lastWrittenRef`; a location that differs from it is
 * EXTERNAL (pasted URL, address-bar edit, back/forward) and the URL wins,
 * driving the store. While such a reconciliation is in flight
 * (`urlDrivenRef`) the store never writes back. And until the store has
 * hydrated, the URL is left untouched so a deep link can survive a
 * from-scratch server load.
 * ==========================================================================*/

/** Legacy query key — still parsed, never written. */
export const NOTE_URL_KEY = 'note'

/** Dashed UUID → compact 32-hex path segment (Notion-style). */
export function toNoteUrlParam(id: string): string {
  return id.replace(/-/g, '')
}

/** Compact (or dashed) segment → dashed UUID; null when not a UUID shape. */
export function fromNoteUrlParam(param: string | null): string | null {
  if (!param) return null
  const hex = param.replace(/-/g, '').toLowerCase()
  if (hex.length !== 32 || !/^[0-9a-f]{32}$/.test(hex)) return null
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`
}

const VIEW_SEGMENTS: Record<NoteView, string> = {
  all: '',
  starred: '/starred',
  pinned: '/pinned',
  trash: '/trash',
}

/** The canonical address of a note: `/notes/<id>`, or `/notes/<view>/<id>`
 *  when a filter view is open — used by search results and deep links. */
export function notesUrlFor(noteId: string, view: NoteView = 'all'): string {
  return `${ROUTES.NOTES}${VIEW_SEGMENTS[view]}/${toNoteUrlParam(noteId)}`
}

/** The bare address of a view (no note selected). */
function viewUrl(view: NoteView): string {
  return `${ROUTES.NOTES}${VIEW_SEGMENTS[view]}`
}

/** The note id a /notes… path carries (null when it names no note). */
export function noteIdFromPath(pathname: string): string | null {
  const rest = pathname.slice(ROUTES.NOTES.length)
  const segments = rest.split('/').filter(Boolean)
  const last = segments[segments.length - 1]
  return fromNoteUrlParam(last ?? '')
}

export function useNotesView(): NoteView {
  const navigate = useNavigate()
  const { pathname, search } = useLocation()
  const view = viewFromPath(pathname)

  const notes = useNotesStore((state) => state.notes)
  const activeNoteId = useNotesStore((state) => state.activeNoteId)
  const tagFilter = useNotesStore((state) => state.tagFilter)
  const hydrated = useNotesStore((state) => state.hydrated)
  const setActive = useNotesStore((state) => state.setActive)
  const setTagFilter = useNotesStore((state) => state.setTagFilter)

  /* Path first; a legacy ?note= param is still honored (then upgraded). */
  const urlNoteId = useMemo(
    () => noteIdFromPath(pathname) ?? fromNoteUrlParam(new URLSearchParams(search).get(NOTE_URL_KEY)),
    [pathname, search]
  )
  /* The URL note counts once it exists in the loaded tree (hydration may
     still be in flight — then the deep link simply waits a beat). */
  const urlNoteReady = useMemo(
    () => Boolean(urlNoteId && notes.some((note) => note.id === urlNoteId && !note.trashed)),
    [urlNoteId, notes]
  )

  /* The location we last wrote ourselves (or know is consistent with the
     store). A location that differs from it was changed OUTSIDE the app. */
  const lastWrittenRef = useRef<string>('')
  /* While the URL is driving the store toward a note (deep link, pasted
     URL), the store must not write the URL back mid-flight. */
  const urlDrivenRef = useRef<string | null>(null)

  const locationKey = pathname + search

  // Tag filters only apply on the All Notes view; leaving it clears them.
  useEffect(() => {
    if (view !== 'all' && tagFilter) setTagFilter(null)
  }, [view, tagFilter, setTagFilter])

  /* URL → store: a location change we did not author (deep link, pasted
     URL, address-bar edit) selects exactly that note. */
  useEffect(() => {
    if (!urlNoteId) return
    if (urlNoteId === activeNoteId) return
    if (!urlNoteReady) return
    if (locationKey === lastWrittenRef.current) return // our own replace() landing
    urlDrivenRef.current = urlNoteId
    setActive(urlNoteId)
  }, [urlNoteId, urlNoteReady, activeNoteId, setActive, locationKey])

  // Keep a valid active note: when the current one leaves the visible set
  // (filtered out, trashed), fall back to the first visible row — but a
  // note the URL explicitly names always wins, even if the current view's
  // list does not contain it (the page opens; the list just has no row).
  useEffect(() => {
    if (urlNoteReady) return
    const visible = visibleNotes(notes, view, view === 'all' ? tagFilter : null, '')
    if (activeNoteId && visible.some((item) => item.id === activeNoteId)) return
    urlDrivenRef.current = null // a fallback pick is a store decision
    setActive(visible[0]?.id ?? null)
  }, [notes, view, tagFilter, activeNoteId, setActive, urlNoteReady])

  /* External note navigation (deep link, back/forward, a search hit)
     decides the phone list/editor split: a location that names a note opens
     the editor, a bare view address falls back to the list. The FIRST
     observation of each hook instance is skipped (its mount location is not
     a user intent), and store-driven URL rewrites (lastWrittenRef) never
     touch the split. */
  const observedLocationRef = useRef<string | null>(null)
  useEffect(() => {
    if (observedLocationRef.current === locationKey) return
    const firstObservation = observedLocationRef.current === null
    observedLocationRef.current = locationKey
    if (firstObservation) return
    if (locationKey === lastWrittenRef.current) return
    useUIStore.getState().setMobileNotesListOpen(!urlNoteId)
  }, [locationKey, urlNoteId])

  /* Store → URL: switching notes keeps the address bar in sync, so every
     note has a shareable, bookmarkable address in Notion's path style.
     replace() keeps the history stack clean — switching notes is not
     navigation; going back should leave the notes app, not flip through
     every note you read. Never writes before hydration (a deep link must
     survive a cold load) and never while the URL itself is driving the
     reconciliation. Legacy ?note= links land here too and are upgraded to
     the path form on the spot. */
  useEffect(() => {
    if (urlDrivenRef.current === activeNoteId) urlDrivenRef.current = null
    if (!hydrated) return
    if (!pathname.startsWith(ROUTES.NOTES)) return
    const target = activeNoteId ? notesUrlFor(activeNoteId, view) : viewUrl(view)
    if (locationKey === target) {
      lastWrittenRef.current = target
      return
    }
    if (urlDrivenRef.current) return
    lastWrittenRef.current = target
    navigate(target, { replace: true })
  }, [hydrated, activeNoteId, view, pathname, locationKey, navigate])

  // Programmatic navigation helper used by menus and empty states.
  useEffect(() => {
    // Exposed via a module-level ref so components can call goHome()
    notesViewNavigate = navigate
  }, [navigate])

  return view
}

/** Navigate-to-All-Notes handle (set by the hook above). */
let notesViewNavigate: ReturnType<typeof useNavigate> | null = null

export function goNotesHome() {
  notesViewNavigate?.(ROUTES.NOTES)
}