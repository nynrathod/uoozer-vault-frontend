import type { JSONContent } from '@tiptap/core'
import { isVaultSeal } from '@/lib/crypto'
import { migrateTint, type LegacyNoteRecord, type NoteRecord, type SealedNoteBlob } from '../types'
import { coercePageStyle, isNoteTint } from '../validation'
import { emptyDocument, plainTextFromDoc } from './document'

export function asSealedBlob(value: unknown): SealedNoteBlob | null {
  return isVaultSeal(value) ? value : null
}

export function parseStoredNote(value: unknown): NoteRecord | null {
  if (!value || typeof value !== 'object') return null
  const note = value as LegacyNoteRecord
  if (typeof note.id !== 'string' || typeof note.title !== 'string') return null
  const content = (note.content ?? emptyDocument()) as JSONContent
  if (content.type !== 'doc') return null

  const pageStyle = coercePageStyle(note.pageStyle)
  const migrated: NoteRecord['pageStyle'] =
    pageStyle.background === 'default' && isNoteTint(note.tint)
      ? { ...pageStyle, background: migrateTint(note.tint) }
      : pageStyle

  return {
    id: note.id,
    title: note.title,
    tags: Array.isArray(note.tags) ? note.tags.filter((tag) => typeof tag === 'string') : [],
    starred: Boolean(note.starred),
    pinned: Boolean(note.pinned),
    trashed: Boolean(note.trashed),
    parentNoteId: typeof note.parentNoteId === 'string' ? note.parentNoteId : null,
    icon: typeof note.icon === 'string' ? note.icon : null,
    folderId: typeof note.folderId === 'string' ? note.folderId : null,
    order: typeof note.order === 'number' && Number.isFinite(note.order) ? note.order : Number.NaN,
    content,
    plainText: typeof note.plainText === 'string' ? note.plainText : plainTextFromDoc(content),
    createdAt: typeof note.createdAt === 'string' ? note.createdAt : new Date().toISOString(),
    updatedAt: typeof note.updatedAt === 'string' ? note.updatedAt : new Date().toISOString(),
    revision: typeof note.revision === 'number' ? note.revision : 0,
    sealed: asSealedBlob(note.sealed),
    pageStyle: migrated,
  }
}
