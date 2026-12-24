
import { useAuthStore } from '@/modules/auth/store/authStore'
import { flushNotes, setNotesRepository, useNotesStore } from '../store/notesStore'
import { httpNoteRepository } from './httpNoteRepository'
import { localNoteRepository } from './localNoteRepository'
import type { NotesRepository } from './noteRepository'

type PersistenceMode = 'local' | 'backend'

function currentMode(): PersistenceMode {
  const { isAuthenticated, cryptoState } = useAuthStore.getState()
  return isAuthenticated && cryptoState.dek ? 'backend' : 'local'
}

let activeMode: PersistenceMode | null = null
let started = false

async function applyMode(mode: PersistenceMode): Promise<void> {
  if (mode === activeMode) return
  const previousMode = activeMode
  activeMode = mode
  // The swap must OWN the very first paint. Flipping to the boot loader
  // happens SYNCHRONOUSLY here — before the first `await` — whenever the
  // incoming repository is async-only. An effect (or an await) would leave a
  // paint gap where the previously active tree shows: on a page refresh that
  // is the local seed, which renders as dummy notes flashing before the
  // loader. With this flip the loader is the only screen until real notes
  // arrive, for refreshes and live sign-in alike.
  if (mode === 'backend') {
    useNotesStore.setState({ hydrated: false, loadError: null })
  }
  // Land any pending edits in the outgoing repository before switching so
  // nothing is lost on the boundary.
  await flushNotes()
  if (mode === 'backend' && previousMode === 'local') {
    await migrateNotes(localNoteRepository, httpNoteRepository)
  }
  setNotesRepository(mode === 'backend' ? httpNoteRepository : localNoteRepository)
  await useNotesStore.getState().rehydrate()
}

/**
 * Notes created while signed out are stored in the clear on this device.
 * When the vault unlocks, they are sealed with the account key and pushed
 * to the zero-knowledge backend; only after that push succeeds is the
 * plaintext copy erased. A failed migration keeps the plaintext (and
 * retries on the next sign-in) — data is never silently destroyed.
 */
export async function migrateNotes(
  local: NotesRepository,
  backend: NotesRepository
): Promise<void> {
  try {
    const stored = await local.load()
    if (stored.notes.length === 0) {
      await local.clear?.()
      return
    }
    await backend.persist(stored.notes, [], stored.notes)
    await local.clear?.()
  } catch (error) {
    console.warn(
      'Local notes could not be migrated into the vault; they remain on this device.',
      error
    )
  }
}

/**
 * Connects the notes module to the vault account. While the user is signed
 * in with an unwrapped data key, the backend is the single source of truth;
 * otherwise notes stay on this device.
 *
 * The subscription lives for the app's lifetime (the store it feeds is
 * module-level), so repeated calls are safe no-ops and route remounts never
 * orphan the listener.
 */
export function configureNotesPersistence(): () => void {
  if (started) return () => {}
  started = true
  void applyMode(currentMode())
  useAuthStore.subscribe(() => {
    void applyMode(currentMode())
  })
  return () => {}
}

// Auto-connect once at module load, BEFORE the notes route renders. The
// notes page imports this module, so by the time <NotesWorkspace /> first
// paints the store is already loading from the right repository: a refresh
// while signed in shows the loader from frame one — never the local seed.
// Repeated calls are no-ops (`started` guard); late auth changes are covered
// by the subscription above, so route remounts never re-trigger a swap.
void configureNotesPersistence()