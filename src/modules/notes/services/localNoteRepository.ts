import { NOTES_STORAGE_KEY } from '../constants'
import { demoTourNotes, seedNotes } from '../data/seedNotes'
import { prepareNotesForStorage, withStableOrder } from '../utils/document'
import { parseStoredNote } from '../utils/parseStoredNote'
import type { NoteRecord } from '../types'
import type { NotesLoadResult, NotesRepository } from './noteRepository'

const UNREADABLE_COPY =
  'Saved notes could not be read. Showing the sample workspace. Editing replaces the unreadable copy on this device.'

function readStored(): NotesLoadResult {
  try {
    const raw = localStorage.getItem(NOTES_STORAGE_KEY)
    if (!raw) return { notes: seedNotes(), error: null }
    const parsed = JSON.parse(raw) as { version?: number; notes?: unknown[] }
    if (parsed.version !== 1 || !Array.isArray(parsed.notes)) {
      return {
        notes: seedNotes(),
        error: 'Saved notes were in an unknown format. ' + UNREADABLE_COPY,
      }
    }
    const notes = withStableOrder(
      parsed.notes.map(parseStoredNote).filter((note): note is NoteRecord => note !== null)
    )
    return { notes: ensureDemoTour(notes), error: null }
  } catch {
    return { notes: seedNotes(), error: UNREADABLE_COPY }
  }
}

function ensureDemoTour(notes: NoteRecord[]): NoteRecord[] {
  const present = new Set(notes.map((note) => note.id))
  const missing = demoTourNotes().filter((demo) => !present.has(demo.id))
  return missing.length === 0 ? notes : withStableOrder([...notes, ...missing])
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
}
