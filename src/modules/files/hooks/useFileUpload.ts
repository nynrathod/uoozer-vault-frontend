
import { useCallback } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { useAuthStore } from '@/modules/auth/store/authStore'
import { useUploadStore } from '@/modules/files/store/uploadStore'
import { uploadFile } from '@/modules/files/api/uploadOrchestrator'
import { registerUploadControl, removeUploadControl, setUploadController, abortUpload, abortAllUploads } from '@/modules/files/api/uploadControl'
import { validateFile, isJunkFile } from '@/lib/fileValidation'
import { UPLOAD_CONFIG } from '@/modules/files/config'
import { QUERY_KEYS } from '@/lib/constants'
import { randomUUID } from '@/lib/uuid'
import { folderService } from '@/modules/files/api/folderService'
import { fileService } from '@/modules/files/api/fileService'
import { encryptMetadataObject } from '@/lib/crypto'
import type { UploadChunk } from '@/modules/files/types/upload'
import type { CreateFileRequest } from '@/modules/files/types/files'
import type { CreateFolderRequest } from '@/modules/files/types/folders'

function buildChunks(totalChunks: number, fileSize: number): UploadChunk[] {
  return Array.from({ length: totalChunks }, (_, i) => ({
    index: i,
    segmentIndex: 0,
    status: 'pending' as const,
    progress: 0,
    size: Math.min(UPLOAD_CONFIG.CHUNK_SIZE, fileSize - i * UPLOAD_CONFIG.CHUNK_SIZE),
    ciphertextSize: 0,
    blake3Hash: null,
    r2Etag: null,
    r2Key: null,
    presignedUrl: null,
    error: null,
    retries: 0,
  }))
}

interface InitResult {
  file_id: string
  version_id: string
  deduplicated: boolean
}

export function useFileUpload() {
  const dek = useAuthStore((s) => s.cryptoState.dek)
  const addUpload = useUploadStore((s) => s.addUpload)
  const updateUpload = useUploadStore((s) => s.updateUpload)
  const updateChunk = useUploadStore((s) => s.updateChunk)
  const removeUpload = useUploadStore((s) => s.removeUpload)
  const queryClient = useQueryClient()

  /** Builds the init request for one file from its validated metadata. */
  const buildInitRequest = useCallback(
    async (file: File, folderId: string | null, dekValue: Uint8Array): Promise<CreateFileRequest | null> => {
      const validation = await validateFile(file)
      if (!validation.valid) return null
      const meta = await encryptMetadataObject(
        { name: file.name, mimeType: validation.detectedMimeType, size: file.size },
        dekValue
      )
      const chunkPlans = Array.from({ length: validation.totalChunks }, (_, i) => ({
        chunk_index: i,
        segment_index: 0,
        chunk_size:
          Math.min(UPLOAD_CONFIG.CHUNK_SIZE, file.size - i * UPLOAD_CONFIG.CHUNK_SIZE) +
          UPLOAD_CONFIG.SECRETSTREAM_OVERHEAD,
        chunk_blake3: 'pending',
      }))
      return {
        folder_id: folderId,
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
    },
    []
  )

  /**
   * Runs ONE file through the vault engine end to end — init (unless the
   * caller already has one from the batch), chunk upload, complete — and
   * updates its row along the way. A restart re-enters here with a fresh
   * init, so a retry always mints a clean version instead of resuming a
   * half-built one (the wire format has one header per version).
   */
  const runUploadTask = useCallback(
    async (uploadId: string, file: File, folderId: string | null, preInit?: InitResult) => {
      const liveDek = useAuthStore.getState().cryptoState.dek
      if (!liveDek) {
        updateUpload(uploadId, { status: 'error', errorMessage: 'Vault is locked. Please unlock to upload.' })
        return
      }
      let initResult = preInit ?? null
      if (!initResult) {
        const initReq = await buildInitRequest(file, folderId, liveDek)
        if (!initReq) {
          updateUpload(uploadId, { status: 'error', errorMessage: 'Validation failed' })
          removeUploadControl(uploadId)
          return
        }
        try {
          const [result] = await fileService.bulkInitUploads([initReq])
          initResult = result as InitResult
        } catch (error: any) {
          updateUpload(uploadId, { status: 'error', errorMessage: error?.message ?? 'Upload failed' })
          return
        }
      }

      updateUpload(uploadId, {
        status: 'encrypting',
        fileId: initResult.file_id,
        versionId: initResult.version_id,
        deduplicated: initResult.deduplicated,
      })

      if (initResult.deduplicated) {
        updateUpload(uploadId, { status: 'done', completedAt: Date.now(), overallProgress: 100 })
        removeUploadControl(uploadId)
        return
      }

      const controller = new AbortController()
      setUploadController(uploadId, controller)
      try {
        const res = await uploadFile(file, {
          dek: liveDek,
          folderId,
          signal: controller.signal,
          preInitData: initResult as any,
          onProgress: (uploadedBytes) => {
            const overallProgress = Math.min(99, Math.round((uploadedBytes / file.size) * 100))
            updateUpload(uploadId, { overallProgress })
          },
          onChunkStatus: (chunkIndex, status) => {
            updateChunk(uploadId, String(chunkIndex), { status })
          },
        })

        await fileService.bulkCompleteUploads([
          {
            file_id: res.fileId,
            version_id: res.versionId,
            r2_etags: res.r2Etags,
            plaintext_blake3: res.plaintextBlake3,
            encryption_header: res.encryptionHeader,
            chunk_hashes: res.chunkHashes,
            wrapped_file_key: res.wrappedFileKey,
            wrapped_file_key_nonce: res.wrappedFileKeyNonce,
          },
        ])

        updateUpload(uploadId, { status: 'done', completedAt: Date.now(), overallProgress: 100 })
        removeUploadControl(uploadId)
      } catch (error: any) {
        if (controller.signal.aborted) {
          updateUpload(uploadId, { status: 'paused', errorMessage: null })
        } else {
          updateUpload(uploadId, {
            status: 'error',
            errorMessage: error?.message ?? 'Upload failed',
          })
        }
      } finally {
        setUploadController(uploadId, null)
      }
    },
    [buildInitRequest, updateUpload, updateChunk]
  )

  const uploadFiles = useCallback(
    async (files: File[], currentFolderId: string | null) => {
      if (!dek) {
        toast.error('Vault is locked. Please unlock to upload files.')
        return
      }

      const validFiles = files.filter((file) => !isJunkFile(file.name))
      if (validFiles.length === 0) {
        toast.info('No valid files found for upload.')
        return
      }

      const uploadIdByFile = new Map<File, string>()
      for (const file of validFiles) {
        const uploadId = randomUUID()
        uploadIdByFile.set(file, uploadId)
        const estimatedChunks = Math.max(1, Math.ceil(file.size / UPLOAD_CONFIG.CHUNK_SIZE))
        addUpload({
          id: uploadId,
          file,
          fileId: null,
          versionId: null,
          folderId: currentFolderId,
          totalSize: file.size,
          totalChunks: estimatedChunks,
          chunks: buildChunks(estimatedChunks, file.size),
          status: 'queued',
          overallProgress: 0,
          errorMessage: null,
          startedAt: Date.now(),
          completedAt: null,
          deduplicated: false,
        })
      }
      const failQueuedRows = (message: string) => {
        for (const id of uploadIdByFile.values()) {
          const row = useUploadStore.getState().uploads.get(id)
          if (row && (row.status === 'queued' || row.status === 'encrypting')) {
            updateUpload(id, { status: 'error', errorMessage: message })
          }
        }
      }

      const folderMap = new Map<string, string | null>()
      folderMap.set('', currentFolderId)
      const foldersToCreate: { path: string; name: string; parentPath: string; depth: number }[] =
        []

      for (const file of validFiles) {
        const rawPath = (file as any).path || (file as any).webkitRelativePath || ''
        let normalizedPath = rawPath
          .replace(/\\/g, '/')
          .replace(/^[a-zA-Z]:/, '')
          .replace(/^\/+/, '')

        if (!normalizedPath.includes('/')) {
          ;(file as any)._targetFolderId = currentFolderId
          continue
        }

        const parts = normalizedPath.split('/').filter((p: string) => p && p !== '.' && p !== '..')
        parts.pop()

        if (parts.length > UPLOAD_CONFIG.MAX_FOLDER_DEPTH) {
          toast.error(`Folder depth exceeds limit of ${UPLOAD_CONFIG.MAX_FOLDER_DEPTH}`)
          continue
        }

        let currentPath = ''
        let parentPath = ''
        let depth = 0

        for (const part of parts) {
          parentPath = currentPath
          currentPath = currentPath ? `${currentPath}/${part}` : part
          depth++

          if (!folderMap.has(currentPath)) {
            foldersToCreate.push({ path: currentPath, name: part, parentPath, depth })
            folderMap.set(currentPath, null)
          }
        }
        ;(file as any)._targetFolderId = null
      }

      if (foldersToCreate.length > 0) {
        try {
          foldersToCreate.sort((a, b) => a.depth - b.depth)

          const encryptedMetas = await Promise.all(
            foldersToCreate.map((f) => encryptMetadataObject({ name: f.name }, dek))
          )
          const bulkReqs: CreateFolderRequest[] = foldersToCreate.map((f, i) => {
            const parentId = f.parentPath ? folderMap.get(f.parentPath) : currentFolderId
            const newFolderId = randomUUID()
            folderMap.set(f.path, newFolderId)
            return {
              encrypted_metadata: encryptedMetas[i].encryptedMetadata,
              metadata_nonce: encryptedMetas[i].metadataNonce,
              parent_folder_id: parentId ?? null,
              folder_id: newFolderId,
            }
          })

          await folderService.bulkCreate(bulkReqs)

          for (const file of validFiles) {
            const rawPath = (file as any).path || (file as any).webkitRelativePath || ''
            let normalizedPath = rawPath
              .replace(/\\/g, '/')
              .replace(/^[a-zA-Z]:/, '')
              .replace(/^\/+/, '')
            const parts = normalizedPath
              .split('/')
              .filter((p: string) => p && p !== '.' && p !== '..')
            parts.pop()
            if (parts.length > 0) {
              ;(file as any)._targetFolderId = folderMap.get(parts.join('/'))
            }
          }
        } catch (err: any) {
          toast.error(err?.message ?? 'Failed to create folder structure. Upload aborted.')
          failQueuedRows('Folder creation failed')
          return
        }
      }

      const prepared = await Promise.all(
        validFiles.map(async (file) => {
          const validation = await validateFile(file)
          if (!validation.valid) return { file, validation, meta: null }
          const meta = await encryptMetadataObject(
            { name: file.name, mimeType: validation.detectedMimeType, size: file.size },
            dek
          )
          return { file, validation, meta }
        })
      )

      const initRequests: CreateFileRequest[] = []
      const tasks: { uploadId: string; file: File; folderId: string | null }[] = []
      for (const { file, validation, meta } of prepared) {
        const uploadId = uploadIdByFile.get(file)!
        if (!validation.valid || !meta) {
          toast.error(`${file.name}: ${validation.errors[0]?.message ?? 'Validation failed'}`)
          removeUpload(uploadId)
          continue
        }

        const targetFolderId = (file as any)._targetFolderId || currentFolderId

        const chunkPlans = Array.from({ length: validation.totalChunks }, (_, i) => ({
          chunk_index: i,
          segment_index: 0,
          chunk_size:
            Math.min(UPLOAD_CONFIG.CHUNK_SIZE, file.size - i * UPLOAD_CONFIG.CHUNK_SIZE) +
            UPLOAD_CONFIG.SECRETSTREAM_OVERHEAD,
          chunk_blake3: 'pending',
        }))

        const initReq: CreateFileRequest = {
          folder_id: targetFolderId,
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

        updateUpload(uploadId, {
          folderId: targetFolderId,
          totalChunks: validation.totalChunks,
          chunks: buildChunks(validation.totalChunks, file.size),
        })
        tasks.push({ uploadId, file, folderId: targetFolderId })
        initRequests.push(initReq)
      }
      if (tasks.length === 0) return

      try {
        const initResults = await fileService.bulkInitUploads(initRequests)

        await Promise.allSettled(
          tasks.map(({ uploadId, file, folderId }, index) => {
            registerUploadControl(uploadId, {
              controller: null,
              restart: () => {
                updateUpload(uploadId, { status: 'queued', errorMessage: null })
                void runUploadTask(uploadId, file, folderId)
              },
            })
            return runUploadTask(uploadId, file, folderId, initResults[index] as InitResult)
          })
        )

        queryClient.invalidateQueries({ queryKey: [QUERY_KEYS.FILES.LIST] })
        queryClient.invalidateQueries({ queryKey: [QUERY_KEYS.FOLDERS.LIST] })
      } catch (error: any) {
        toast.error(error?.message ?? 'Bulk upload initialization failed')
        failQueuedRows(error?.message ?? 'Upload failed')
      }
    },
    [dek, addUpload, updateUpload, removeUpload, runUploadTask, queryClient]
  )

  const cancelUpload = useCallback(
    (uploadId: string) => {
      abortUpload(uploadId)
    },
    []
  )

  const cancelAllUploads = useCallback(() => {
    abortAllUploads()
  }, [])

  return { uploadFiles, cancelUpload, cancelAllUploads }
}
