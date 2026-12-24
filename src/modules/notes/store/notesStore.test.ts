/**
 * Notes store behavior against the real local repository: dirty tracking,
 * persistence, trashing, permanent deletion and rehydration.
 */
import { describe, it, expect, beforeEach } from 'vitest'
import { flushNotes, useNotesStore } from '@/modules/notes/store/notesStore'
import { NOTES_STORAGE_KEY } from '@/modules/notes/constants'

function storedNotes(): Array<Record<string, unknown>> {
  const raw = localStorage.getItem(NOTES_STORAGE_KEY)
  return raw ? (JSON.parse(raw) as { notes: Array<Record<string, unknown>> }).notes : []
}

beforeEach(() => {
  localStorage.clear()
  useNotesStore.setState({
    notes: [],
    activeNoteId: null,
    dirtyIds: [],
    pendingDeletes: [],
    hydrated: true,
    saveStatus: 'saved',
    saveError: null,
    loadError: null,
  })
})

describe('notes store persistence (local repository)', () => {
  it('marks created notes dirty and persists them on flush', async () => {
    const id = useNotesStore.getState().createNote()
    expect(useNotesStore.getState().dirtyIds).toContain(id)

    await flushNotes()

    expect(useNotesStore.getState().dirtyIds).toHaveLength(0)
    expect(useNotesStore.getState().saveStatus).toBe('saved')
    const saved = storedNotes()
    expect(saved).toHaveLength(1)
    expect(saved[0].id).toBe(id)
  })

  it('persists title and content edits', async () => {
    const id = useNotesStore.getState().createNote()
    useNotesStore.getState().setTitle(id, 'Meeting notes')
    useNotesStore.getState().setTags(id, ['work'])
    await flushNotes()

    const saved = storedNotes()
    expect(saved[0].title).toBe('Meeting notes')
    expect(saved[0].tags).toEqual(['work'])
  })

  it('trashes a note and keeps it recoverable until deleted forever', async () => {
    const id = useNotesStore.getState().createNote()
    await flushNotes()

    useNotesStore.getState().trashNote(id, 'all')
    await flushNotes()

    const trashed = storedNotes().find((n) => n.id === id)
    expect(trashed?.trashed).toBe(true)

    // Still present — recovery is possible.
    useNotesStore.getState().restoreNote(id)
    await flushNotes()
    const restored = storedNotes().find((n) => n.id === id)
    expect(restored?.trashed).toBe(false)

    // Delete forever removes the record.
    useNotesStore.getState().deleteForever(id)
    await flushNotes()
    expect(storedNotes().find((n) => n.id === id)).toBeUndefined()
  })

  it('rehydrates the store from the local repository', async () => {
    const id = useNotesStore.getState().createNote()
    useNotesStore.getState().setTitle(id, 'Persisted title')
    await flushNotes()

    // Simulate a fresh boot: clear in-memory state, reload.
    useNotesStore.setState({ notes: [], activeNoteId: null })
    await useNotesStore.getState().rehydrate()

    const notes = useNotesStore.getState().notes
    expect(notes).toHaveLength(1)
    expect(notes[0].title).toBe('Persisted title')
  })

  it('moves a note under a parent but refuses a cycle', async () => {
    const parent = useNotesStore.getState().createNote()
    const child = useNotesStore.getState().createNote()

    useNotesStore.getState().setNoteParent(child, parent)
    expect(useNotesStore.getState().notes.find((n) => n.id === child)?.parentNoteId).toBe(parent)

    // A note can never become its own ancestor.
    useNotesStore.getState().setNoteParent(parent, child)
    expect(useNotesStore.getState().notes.find((n) => n.id === parent)?.parentNoteId).toBeNull()
  })
})
