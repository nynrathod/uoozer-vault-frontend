import { NOTES_STORAGE_KEY } from '../constants'
import { prepareNotesForStorage, withStableOrder } from '../utils/document'
import { parseStoredNote } from '../utils/parseStoredNote'
import type { NoteRecord } from '../types'
import type { NotesLoadResult, NotesRepository } from './noteRepository'
function readStored(): NotesLoadResult {
  try {
    const raw = localStorage.getItem(NOTES_STORAGE_KEY)
    // Nothing saved yet → EMPTY workspace. The old build seeded a demo
    // workspace of mock notes here; those were removed so the very first
    // run starts clean (and the sidebar skeleton owns the loading state).
    if (!raw) return { notes: [], error: null }
    const parsed = JSON.parse(raw) as { version?: number; notes?: unknown[] }
    if (parsed.version !== 1 || !Array.isArray(parsed.notes)) {
      return {
        notes: [],
        error:
          'Saved notes were in an unknown format and could not be opened on this device.',
      }
    }
    const notes = withStableOrder(
      parsed.notes.map(parseStoredNote).filter((note): note is NoteRecord => note !== null)
    )
    return { notes, error: null }
  } catch {
    return {
      notes: [],
      error: 'Saved notes could not be read from this device.',
    }
  }
}

export const localNoteRepository: NotesRepository = {
  loadSync: () => readStored(),

  async load() {
    return readStored()
  },

  async persist(changed, removed, snapshot) {
    if (changed.length === 0 && removed.length === 0) return
    const removedIds = new Set(removed)
    const next = prepareNotesForStorage(snapshot.filter((note) => !removedIds.has(note.id)))
    localStorage.setItem(NOTES_STORAGE_KEY, JSON.stringify({ version: 1, notes: next }))
  },

  /** Removes every note stored on this device. */
  async clear() {
    localStorage.removeItem(NOTES_STORAGE_KEY)
  },
}
