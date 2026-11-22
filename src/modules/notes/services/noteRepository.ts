import type { NoteRecord } from '../types'

export interface NotesLoadResult {
  notes: NoteRecord[]
  error: string | null
}

export interface NotesRepository {
  load(): Promise<NotesLoadResult>
  loadSync?(): NotesLoadResult
  persist(changed: NoteRecord[], removed: string[], snapshot: NoteRecord[]): Promise<void>
}
