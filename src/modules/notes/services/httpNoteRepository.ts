import { noteCipher } from '../encryption/noteCipherPort'
import { emptyDocument, plainTextFromDoc, withStableOrder } from '../utils/document'
import { parseStoredNote } from '../utils/parseStoredNote'
import { coercePageStyle } from '../validation'
import type { NoteRecord } from '../types'
import type { NotesLoadResult, NotesRepository } from './noteRepository'
import {
  SealedSyncConflictError,
  createSealedSyncClient,
  writeSealedMirror,
  type SealedEnvelopeBase,
} from '@/modules/notes/services/sealedSync'

/** Envelope as it travels to and from the backend. */
interface NoteEnvelope extends SealedEnvelopeBase {
  folderId: string | null
  parentNoteId: string | null
  order: number
  starred: boolean
  pinned: boolean
  trashed: boolean
}

const MIRROR_KEY = 'uoozer.notes.mirror.v1'

const sync = createSealedSyncClient<NoteEnvelope>({
  resourcePath: 'notes',
  mirrorKey: MIRROR_KEY,
  listField: 'notes',
})

/** Seals the private parts of a note; layout flags travel in the clear. */
async function toEnvelope(note: NoteRecord): Promise<NoteEnvelope> {
  const sealed = await noteCipher.seal({
    id: note.id,
    title: note.title,
    tags: note.tags,
    plainText: note.plainText,
    content: note.content,
    pageStyle: note.pageStyle,
    parentNoteId: note.parentNoteId,
    icon: note.icon,
  })
  return {
    id: note.id,
    sealed,
    folderId: note.folderId,
    parentNoteId: note.parentNoteId,
    order: note.order,
    starred: note.starred,
    pinned: note.pinned,
    trashed: note.trashed,
    createdAt: note.createdAt,
    updatedAt: note.updatedAt,
    revision: note.revision,
  }
}

/**
 * Opens one envelope. A note the current keys cannot open (vault locked,
 * key rotated) becomes a locked placeholder instead of failing the load.
 */
async function fromEnvelope(envelope: NoteEnvelope): Promise<NoteRecord> {
  const base = {
    id: envelope.id,
    tags: [] as string[],
    title: 'Locked note',
    plainText: '',
    content: emptyDocument(),
    pageStyle: coercePageStyle(null),
    parentNoteId: envelope.parentNoteId,
    icon: null as string | null,
  }
  let opened = base
  if (envelope.sealed) {
    try {
      const plain = await noteCipher.open(envelope.sealed)
      opened = {
        ...base,
        title: plain.title,
        tags: plain.tags,
        plainText: plain.plainText,
        content: plain.content,
        pageStyle: coercePageStyle(plain.pageStyle),
        parentNoteId: plain.parentNoteId ?? envelope.parentNoteId,
        icon: plain.icon ?? null,
      }
    } catch {
      /* keep the locked placeholder */
    }
  }
  if (!opened.plainText && opened.content.type === 'doc') {
    opened = { ...opened, plainText: plainTextFromDoc(opened.content) }
  }
  return {
    ...opened,
    starred: envelope.starred,
    pinned: envelope.pinned,
    trashed: envelope.trashed,
    folderId: envelope.folderId,
    order: envelope.order,
    createdAt: envelope.createdAt,
    updatedAt: envelope.updatedAt,
    revision: envelope.revision,
    sealed: envelope.sealed,
  }
}

function readMirror(): NoteRecord[] {
  const records = sync
    .readMirror()
    .map(parseStoredNote)
    .filter((note): note is NoteRecord => note !== null)
  return withStableOrder(records)
}

export const httpNoteRepository: NotesRepository = {
  async load(): Promise<NotesLoadResult> {
    try {
      const envelopes = await sync.fetchAll()
      const notes = withStableOrder(
        await Promise.all(envelopes.map((envelope) => fromEnvelope(envelope)))
      )
      writeSealedMirror(MIRROR_KEY, notes)
      return { notes, error: null }
    } catch {
      return {
        notes: readMirror(),
        error: 'Notes could not be reached. Showing the last copy saved on this device.',
      }
    }
  },

  async persist(changed, removed, snapshot) {
    if (changed.length === 0 && removed.length === 0) return
    const envelopes = await Promise.all(changed.map((note) => toEnvelope(note)))
    // Revision conflicts bubble up as SealedSyncConflictError so the store
    // can reload the authoritative list; everything else is a save error.
    await sync.pushBatch(envelopes, removed)
    writeSealedMirror(MIRROR_KEY, snapshot)
  },
}

export { SealedSyncConflictError as NotesConflictError }
