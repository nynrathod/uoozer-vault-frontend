import { useEffect } from 'react'
import { NotesWorkspace } from '@/modules/notes'
import { configureNotesPersistence } from '@/modules/notes/services/notesBackend'

export function NotesPage() {
  // The notes module auto-connects at import time (notesBackend.ts), so the
  // loader already owns the first paint on refresh. This effect stays as a
  // belt-and-braces no-op: configureNotesPersistence is idempotent and its
  // subscription lives for the app's lifetime, so remounts re-trigger nothing.
  useEffect(() => configureNotesPersistence(), [])

  return <NotesWorkspace />
}
