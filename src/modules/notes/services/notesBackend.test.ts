/**
 * Sign-in migration of local plaintext notes into the sealed backend, and
 * the failure path that keeps plaintext when the push fails.
 */
import { describe, it, expect, vi } from 'vitest'
import { migrateNotes } from '@/modules/notes/services/notesBackend'
import type { NotesRepository } from '@/modules/notes/services/noteRepository'
import type { NoteRecord } from '@/modules/notes/types'

function note(id: string): NoteRecord {
  const now = new Date().toISOString()
  return {
    id,
    title: `Local note ${id}`,
    tags: [],
    starred: false,
    pinned: false,
    trashed: false,
    parentNoteId: null,
    icon: null,
    folderId: null,
    order: 0,
    content: { type: 'doc', content: [] },
    plainText: '',
    createdAt: now,
    updatedAt: now,
    revision: 0,
    sealed: null,
    pageStyle: {} as NoteRecord['pageStyle'],
  }
}

function fakeRepo(
  notes: NoteRecord[]
): NotesRepository & { persisted: unknown[][]; cleared: boolean } {
  const marker = { persisted: [] as unknown[][], cleared: false }
  const repo: NotesRepository & typeof marker = {
    ...marker,
    async load() {
      return { notes, error: null }
    },
    async persist(changed, removed) {
      marker.persisted.push([changed, removed])
      repo.persisted = marker.persisted
    },
    async clear() {
      marker.cleared = true
      repo.cleared = true
    },
  }
  return repo
}

describe('migrateNotes', () => {
  it('pushes every local note to the backend, then wipes the local store', async () => {
    const local = fakeRepo([note('a'), note('b')])
    const backend = fakeRepo([])
    const backendWarn = vi.spyOn(console, 'warn').mockImplementation(() => {})

    await migrateNotes(local as NotesRepository, backend as NotesRepository)

    expect(backend.persisted).toHaveLength(1)
    const [changed, removed] = backend.persisted[0] as [NoteRecord[], string[]]
    expect(changed.map((n) => n.id)).toEqual(['a', 'b'])
    expect(removed).toEqual([])
    expect((local as ReturnType<typeof fakeRepo>).cleared).toBe(true)
    backendWarn.mockRestore()
  })

  it('wipes the local store when there is nothing to migrate', async () => {
    const local = fakeRepo([])
    const backend = fakeRepo([])
    await migrateNotes(local as NotesRepository, backend as NotesRepository)
    expect((local as ReturnType<typeof fakeRepo>).cleared).toBe(true)
    expect(backend.persisted).toHaveLength(0)
  })

  it('keeps the plaintext when the backend push fails (no data loss)', async () => {
    const local = fakeRepo([note('a')])
    const failing: NotesRepository = {
      async load() {
        return { notes: [], error: null }
      },
      async persist() {
        throw new Error('network unreachable')
      },
    }
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})

    await migrateNotes(local as NotesRepository, failing)

    expect((local as ReturnType<typeof fakeRepo>).cleared).toBe(false)
    expect(warn).toHaveBeenCalledOnce()
    warn.mockRestore()
  })
})
