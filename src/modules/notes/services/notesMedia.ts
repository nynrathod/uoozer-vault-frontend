import { useAuthStore } from '@/modules/auth/store/authStore'
import { encryptMetadataObject } from '@/lib/crypto'
import { validateFile } from '@/lib/fileValidation'
import { UPLOAD_CONFIG } from '@/modules/files/config'
import { fileService } from '@/modules/files/api/fileService'
import { uploadFile } from '@/modules/files/api/uploadOrchestrator'
import { downloadFile } from '@/modules/files/api/downloadOrchestrator'
import type { CreateFileRequest } from '@/modules/files/types/files'
import { useNotesStore } from '../store/notesStore'
import { NOTE_ASSET_DELETE_GRACE_MS } from '../constants'

/**
 * notesMedia — the ONE bridge between note media blocks and the vault's
 * zero-knowledge file engine.
 *
 * Notes never re-implement encryption, chunking, dedup, quota or resume:
 * every upload goes through the same `uploadFile` orchestrator, the same
 * `files` API (bulk-init → presigned chunk PUTs → bulk-complete) and the
 * same sealed metadata the Files page uses, so a note attachment and a
 * vault file are indistinguishable to the backend — one engine, one
 * truth. Renders come back through the same `downloadFile` decrypt path,
 * memoized into a small LRU of blob URLs so a note full of media does not
 * re-decrypt on every keystroke.
 *
 * When the vault is locked or the user is offline (local-only notes),
 * every helper degrades honestly: `uploadNoteAsset` resolves `null` and
 * the caller falls back to its inline, device-only representation.
 */

export interface NoteAssetHandle {
  fileId: string
  versionId: string
  size: number
  deduplicated: boolean
}

export interface NoteAssetUploadOptions {
  /** 0..1 as the ciphertext bytes land on the storage backend. */
  onProgress?: (fraction: number) => void
  signal?: AbortSignal
}

/** True when the account is signed in with an unwrapped data key. */
export function isVaultUploadReady(): boolean {
  const { isAuthenticated, cryptoState } = useAuthStore.getState()
  return Boolean(isAuthenticated && cryptoState.dek)
}

/* ── Upload ─────────────────────────────────────────────────────────────── */

/**
 * Uploads one file through the vault engine. Resolves `null` (never
 * throws for that case) when the vault is not ready — callers then use
 * their local-only fallback. Real failures (quota, validation, network)
 * reject with an Error whose message is safe to show in a notice.
 */
export async function uploadNoteAsset(
  file: File,
  options: NoteAssetUploadOptions = {}
): Promise<NoteAssetHandle | null> {
  const { cryptoState } = useAuthStore.getState()
  const dek = cryptoState.dek
  if (!dek) return null

  const validation = await validateFile(file)
  if (!validation.valid) {
    throw new Error(validation.errors[0]?.message ?? 'This file cannot be uploaded.')
  }

  try {
    const precheck = await fileService.precheckUpload(
      '00000000000000000000000000000000',
      file.size
    )
    if (!precheck.allowed) throw new Error('Storage quota exceeded')
  } catch (error) {
    throw error instanceof Error ? error : new Error('Quota check failed')
  }

  const meta = await encryptMetadataObject(
    { name: file.name, mimeType: validation.detectedMimeType, size: file.size },
    dek
  )

  const chunkPlans = Array.from({ length: validation.totalChunks }, (_, i) => ({
    chunk_index: i,
    segment_index: 0,
    chunk_size:
      Math.min(UPLOAD_CONFIG.CHUNK_SIZE, file.size - i * UPLOAD_CONFIG.CHUNK_SIZE) +
      UPLOAD_CONFIG.SECRETSTREAM_OVERHEAD,
    chunk_blake3: 'pending',
  }))

  const initReq: CreateFileRequest = {
    folder_id: null,
    encrypted_metadata: meta.encryptedMetadata,
    metadata_nonce: meta.metadataNonce,
    plaintext_blake3: 'pending',
    total_size: file.size,
    total_chunks: validation.totalChunks,
    encryption_header: 'pending',
    chunks: chunkPlans,
    wrapped_file_key: '',
    wrapped_file_key_nonce: '',
  }

  const [initResult] = await fileService.bulkInitUploads([initReq])
  if (!initResult?.file_id || !initResult?.version_id) {
    throw new Error('The storage backend rejected this upload.')
  }

  if (initResult.deduplicated) {
    options.onProgress?.(1)
    return {
      fileId: initResult.file_id,
      versionId: initResult.version_id,
      size: file.size,
      deduplicated: true,
    }
  }

  try {
    const uploaded = await uploadFile(file, {
      dek,
      folderId: null,
      signal: options.signal,
      preInitData: initResult,
      onProgress: (uploadedBytes) => {
        options.onProgress?.(Math.min(0.999, uploadedBytes / file.size))
      },
    })

    await fileService.bulkCompleteUploads([
      {
        file_id: uploaded.fileId,
        version_id: uploaded.versionId,
        r2_etags: uploaded.r2Etags,
        plaintext_blake3: uploaded.plaintextBlake3,
        encryption_header: uploaded.encryptionHeader,
        chunk_hashes: uploaded.chunkHashes,
        wrapped_file_key: uploaded.wrappedFileKey,
        wrapped_file_key_nonce: uploaded.wrappedFileKeyNonce,
      },
    ])

    options.onProgress?.(1)
    return {
      fileId: uploaded.fileId,
      versionId: uploaded.versionId,
      size: file.size,
      deduplicated: uploaded.deduplicated,
    }
  } catch (error) {
    // The half-built version is orphaned server-side; the vault's own
    // cleanup pass collects it. Best effort — never mask the real error.
    void fileService
      .bulkCancelUploads([{ file_id: initResult.file_id, version_id: initResult.version_id }])
      .catch(() => undefined)
    throw error
  }
}

/* ── Pending handoff (pickers → node views) ──────────────────────────────── */

/**
 * A file chosen from a picker or dropped on the editor is handed to its
 * node view through this short-lived registry: the command inserts the
 * block with `pendingUploadId` set, the freshly mounted node view takes
 * the file and runs the upload (its own progress bar, cancel, state).
 * Entries that are never claimed (note switched, tab closed) are simply
 * garbage-collected with the map.
 */
const pendingFiles = new Map<string, File>()

export function registerPendingNoteFile(file: File): string {
  const id = crypto.randomUUID()
  pendingFiles.set(id, file)
  return id
}

export function takePendingNoteFile(id: string | null | undefined): File | null {
  if (!id) return null
  const file = pendingFiles.get(id) ?? null
  pendingFiles.delete(id)
  return file
}

/* ── Delete / restore — end-to-end with the engine, undo-safe ────────────── */

/**
 * One map for the WHOLE module (every open editor shares it): file ids that
 * left a document and are now waiting out a short grace before their vault
 * row and R2 objects are purged through the engine's own permanent-delete.
 *
 * Why a grace at all: Backspace, Replace, cut and clear-content all remove a
 * node INSTANTLY, and every one of them is one Ctrl+Z away from putting it
 * back. The timer gives undo that window: restoring the node cancels the
 * purge and nothing ever leaves the vault. When the grace lapses the id is
 * re-verified against EVERY note in the store first — dedup means the same
 * vault file can be referenced by several notes, and one note deleting its
 * copy must never destroy another note's image — and only a truly
 * unreferenced file is purged (DB row + R2 objects, the engine's own
 * pending-storage-deletions pipeline).
 */
const scheduledDeletes = new Map<string, ReturnType<typeof setTimeout>>()

/** Walks a document JSON looking for nodes carrying the given vault file id. */
function documentReferences(doc: unknown, fileId: string): boolean {
  if (!doc || typeof doc !== 'object') return false
  if (Array.isArray(doc)) {
    for (const item of doc) if (documentReferences(item, fileId)) return true
    return false
  }
  const attrs = (doc as { attrs?: Record<string, unknown> }).attrs
  if (attrs && attrs.vaultFileId === fileId) return true
  const content = (doc as { content?: unknown }).content
  return documentReferences(content, fileId)
}

/** True when ANY note in the store still references the vault file. */
function isNoteAssetReferenced(fileId: string): boolean {
  try {
    const { notes } = useNotesStore.getState()
    return notes.some((note) => documentReferences(note.content, fileId))
  } catch {
    // Store unreachable (module torn down) — never purge on a doubt.
    return true
  }
}

const pendingPurge = async (fileId: string) => {
  // Re-verify at fire time: the store persists on a debounce, so an id that
  // left the editor may still be referenced by ANOTHER note (dedup shares
  // file ids). Referenced → keep. Unreferenced → the engine's real purge.
  if (isNoteAssetReferenced(fileId)) return
  try {
    await fileService.permanentDelete(fileId)
  } catch {
    /* offline / locked vault — the engine's cleanup pass collects orphans;
       a failed purge must never surface in the editor. */
  }
}

/** Schedules the end-to-end purge of one vault asset (grace window first). */
export function scheduleNoteAssetDelete(fileId: string | null | undefined): void {
  if (!fileId || scheduledDeletes.has(fileId)) return
  const timer = setTimeout(() => {
    scheduledDeletes.delete(fileId)
    void pendingPurge(fileId)
  }, NOTE_ASSET_DELETE_GRACE_MS)
  scheduledDeletes.set(fileId, timer)
}

/** Cancels a scheduled purge — the node came back (undo / redo / re-paste). */
export function cancelNoteAssetDelete(fileId: string | null | undefined): void {
  if (!fileId) return
  const timer = scheduledDeletes.get(fileId)
  if (timer) clearTimeout(timer)
  scheduledDeletes.delete(fileId)
}

/* ── Render / download ──────────────────────────────────────────────────── */

const ASSET_URL_CACHE_LIMIT = 16
const assetUrlCache = new Map<string, string>()

function cacheKey(fileId: string, versionId?: string | null): string {
  return `${fileId}:${versionId ?? ''}`
}

function rememberAssetUrl(key: string, url: string): void {
  const existing = assetUrlCache.get(key)
  if (existing === url) return
  if (existing) URL.revokeObjectURL(existing)
  assetUrlCache.delete(key)
  assetUrlCache.set(key, url)
  while (assetUrlCache.size > ASSET_URL_CACHE_LIMIT) {
    const oldest = assetUrlCache.keys().next().value
    if (oldest === undefined) break
    const stale = assetUrlCache.get(oldest)
    if (stale) URL.revokeObjectURL(stale)
    assetUrlCache.delete(oldest)
  }
}

/**
 * Seeds the cache with a URL the caller already holds (the object URL of a
 * file it JUST uploaded) so rendering the fresh upload never pays a
 * second encrypt→store→download→decrypt round trip.
 */
export function seedNoteAssetUrl(
  fileId: string,
  versionId: string | null | undefined,
  url: string
): void {
  rememberAssetUrl(cacheKey(fileId, versionId), url)
}

/**
 * Decrypts one stored asset back into a renderable blob URL (image src,
 * audio src, object URL for download). Cached — a note reopening or a
 * re-render never re-downloads what it already holds. Resolves null when
 * the vault is locked or the fetch fails; callers show their quiet
 * fallback instead of crashing the document.
 */
export async function resolveNoteAssetUrl(
  fileId: string | null | undefined,
  versionId?: string | null
): Promise<string | null> {
  if (!fileId) return null
  const key = cacheKey(fileId, versionId)
  const cached = assetUrlCache.get(key)
  if (cached) return cached
  const { cryptoState } = useAuthStore.getState()
  if (!cryptoState.dek) return null
  try {
    const blob = await downloadFile({ dek: cryptoState.dek, fileId, versionId: versionId ?? undefined })
    const url = URL.createObjectURL(blob)
    rememberAssetUrl(key, url)
    return url
  } catch {
    return null
  }
}

/** Saves a stored asset back to the user's disk (the file card's Download). */
export async function downloadNoteAsset(
  fileId: string | null | undefined,
  fileName: string,
  versionId?: string | null
): Promise<boolean> {
  const url = await resolveNoteAssetUrl(fileId, versionId)
  if (!url) return false
  const link = document.createElement('a')
  link.href = url
  link.download = fileName
  document.body.appendChild(link)
  link.click()
  link.remove()
  return true
}

/** Drops every cached blob URL (called on vault lock so no plaintext lingers). */
export function clearNoteAssetCache(): void {
  for (const url of assetUrlCache.values()) URL.revokeObjectURL(url)
  assetUrlCache.clear()
}
