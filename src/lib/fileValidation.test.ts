/** Filename sanitization and upload validation guards. */
import { describe, it, expect } from 'vitest'
import { sanitizeFileName, verifyMimeType, isJunkFile, hasBlockedExtension } from '@/lib/fileValidation'

describe('sanitizeFileName', () => {
  it('strips path traversal components', () => {
    expect(sanitizeFileName('../../../etc/passwd')).toBe('passwd')
    expect(sanitizeFileName('..\\..\\windows\\system32\\cmd.exe')).toBe('cmd.exe')
    expect(sanitizeFileName('folder/child/file.txt')).toBe('file.txt')
  })

  it('removes null bytes and control characters', () => {
    expect(sanitizeFileName('na\x00me.txt')).toBe('name.txt')
    expect(sanitizeFileName('na\x1fme.txt')).toBe('name.txt')
    expect(sanitizeFileName('na\x7fme.txt')).toBe('name.txt')
  })

  it('cannot produce a dotfile from traversal input', () => {
    // `.gitconfig` as-is survives; leading dots of traversal are removed.
    expect(sanitizeFileName('./.gitconfig')).toBe('gitconfig')
  })

  it('prefixes Windows reserved device names', () => {
    expect(sanitizeFileName('CON.txt')).toBe('_CON.txt')
    expect(sanitizeFileName('aux.dat')).toBe('_aux.dat')
    expect(sanitizeFileName('nul')).toBe('_nul')
  })

  it('truncates to 255 characters while keeping the extension', () => {
    const long = 'a'.repeat(300) + '.txt'
    const sanitized = sanitizeFileName(long)
    expect(sanitized.length).toBe(255)
    expect(sanitized.endsWith('.txt')).toBe(true)
  })

  it('falls back to a default for empty names', () => {
    expect(sanitizeFileName('')).toBe('untitled-file')
    expect(sanitizeFileName('...')).toBe('untitled-file')
  })
})

describe('verifyMimeType', () => {
  it('detects a PNG by magic number regardless of the declared type', async () => {
    const png = new File([new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])], 'photo.jpg', { type: 'image/jpeg' })
    expect(await verifyMimeType(png)).toBe('image/png')
  })

  it('falls back to the declared type for unknown content', async () => {
    const plain = new File(['plain text bytes'], 'notes.txt', { type: 'text/plain' })
    expect(await verifyMimeType(plain)).toBe('text/plain')
  })

  it('uses octet-stream when nothing is declared and nothing matches', async () => {
    const mystery = new File(['\x00\x01\x02\x03'], 'blob.bin')
    expect(await verifyMimeType(mystery)).toBe('application/octet-stream')
  })
})

describe('junk and extension filters', () => {
  it('recognizes OS junk files', () => {
    expect(isJunkFile('.DS_Store')).toBe(true)
    expect(isJunkFile('Thumbs.db')).toBe(true)
    expect(isJunkFile('real-file.txt')).toBe(false)
  })

  it('recognizes blocked extensions case-insensitively', () => {
    expect(hasBlockedExtension('installer.EXE')).toBe(true)
    expect(hasBlockedExtension('script.ps1')).toBe(true)
    expect(hasBlockedExtension('document.pdf')).toBe(false)
  })
})
