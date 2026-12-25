import type { JSONContent } from '@tiptap/core'
import { isVaultSeal, openVaultObject, sealVaultObject } from '@/lib/crypto'
import { useAuthStore } from '@/modules/auth/store/authStore'
import type { PageStyle, SealedNoteBlob } from '../types'

export interface NotePlaintext {
  id: string
  title: string
  tags: string[]
  plainText: string
  content: JSONContent
  pageStyle?: PageStyle
  parentNoteId?: string | null
  icon?: string | null
}

export interface NoteCipher {
  seal(plaintext: NotePlaintext): Promise<SealedNoteBlob>
  open(sealed: SealedNoteBlob): Promise<NotePlaintext>
}

export class NoteCipherError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'NoteCipherError'
  }
}

export function createVaultNoteCipher(getDek: () => Uint8Array | null): NoteCipher {
  return {
    async seal(plaintext: NotePlaintext) {
      const dek = getDek()
      if (!dek) throw new NoteCipherError('The vault is locked; notes cannot be encrypted yet.')
      return sealVaultObject(plaintext as unknown as Record<string, unknown>, dek)
    },

    async open(sealed: SealedNoteBlob) {
      if (!isVaultSeal(sealed)) {
        throw new NoteCipherError('This note was saved in an unknown format.')
      }
      const dek = getDek()
      if (!dek) throw new NoteCipherError('The vault is locked; notes cannot be decrypted yet.')
      const opened = await openVaultObject<NotePlaintext>(sealed, dek)
      if (!opened || typeof opened.id !== 'string') {
        throw new NoteCipherError('This note could not be decrypted with the current keys.')
      }
      return opened
    },
  }
}

export const noteCipher: NoteCipher = createVaultNoteCipher(
  () => useAuthStore.getState().cryptoState.dek
)
