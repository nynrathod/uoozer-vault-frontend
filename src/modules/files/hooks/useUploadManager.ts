
import { useCallback, useEffect } from 'react'
import { useUploadStore } from '@/modules/files/store/uploadStore'
import { useAuthStore } from '@/modules/auth/store/authStore'
import { uploadDb } from '@/modules/files/api/uploadDatabase'
import { networkMonitor } from '@/modules/files/api/networkMonitor'
import {
  abortAllUploads,
  abortUpload,
  getUploadControl,
  removeUploadControl,
} from '@/modules/files/api/uploadControl'
import { cancelUpload } from '@/modules/files/api/uploadOrchestrator'

/** Marks interrupted persisted uploads as paused on session start. */
async function resumeInterruptedUploads(): Promise<void> {
  const pending = await uploadDb.getPendingUploads()
  const dek = useAuthStore.getState().cryptoState.dek
  if (!dek || pending.length === 0) return
  for (const upload of pending) {
    useUploadStore.getState().updateUpload(upload.uploadId, {
      status: upload.status === 'uploading' ? 'paused' : upload.status,
      overallProgress: Math.round((upload.uploadedChunks.length / upload.totalChunks) * 100),
    })
  }
}

/** Global transport watchers: offline and hidden-mobile abort every live
 * upload; coming back online restarts the paused ones that still hold a
 * control (rows whose file left with the page simply stay paused). */
let watcherCount = 0

function installWatchers(): () => void {
  const unsubscribeNetwork = networkMonitor.subscribe((isOnline) => {
    if (!isOnline) {
      abortAllUploads()
      const uploads = useUploadStore.getState().uploads
      uploads.forEach((u) => {
        if (u.status === 'uploading' || u.status === 'encrypting') {
          useUploadStore.getState().updateUpload(u.id, { status: 'paused' })
        }
      })
    } else {
      const uploads = useUploadStore.getState().uploads
      uploads.forEach((u) => {
        if (u.status === 'paused' || u.status === 'error') {
          getUploadControl(u.id)?.restart()
        }
      })
    }
  })

  const handleVisibilityChange = () => {
    if (document.visibilityState === 'hidden' && /Mobi|Android/i.test(navigator.userAgent)) {
      abortAllUploads()
    }
  }
  document.addEventListener('visibilitychange', handleVisibilityChange)

  const handleBeforeUnload = (event: BeforeUnloadEvent) => {
    const uploads = useUploadStore.getState().uploads
    const hasActive = Array.from(uploads.values()).some(
      (u) => u.status === 'uploading' || u.status === 'encrypting'
    )
    if (hasActive) {
      event.preventDefault()
      event.returnValue = ''
      abortAllUploads()
    }
  }
  window.addEventListener('beforeunload', handleBeforeUnload)

  return () => {
    unsubscribeNetwork()
    document.removeEventListener('visibilitychange', handleVisibilityChange)
    window.removeEventListener('beforeunload', handleBeforeUnload)
  }
}

/**
 * Controls the lifecycle of the upload rows: pause stops the live
 * transport, resume and retry restart the whole task through the shared
 * control registry, cancel also removes the row (and the server-side
 * version when one exists). The registry is module-level, so every row's
 * buttons reach the uploader's controllers no matter which component
 * holds this hook.
 */
export function useUploadManager() {
  useEffect(() => {
    watcherCount += 1
    let disposer: (() => void) | null = null
    if (watcherCount === 1) {
      void resumeInterruptedUploads()
      disposer = installWatchers()
    }
    return () => {
      watcherCount -= 1
      if (watcherCount === 0 && disposer) disposer()
    }
  }, [])

  const pauseUpload = useCallback((uploadId: string) => {
    abortUpload(uploadId)
    const current = useUploadStore.getState().uploads.get(uploadId)
    if (current && (current.status === 'uploading' || current.status === 'encrypting')) {
      useUploadStore.getState().updateUpload(uploadId, { status: 'paused', errorMessage: null })
    }
  }, [])

  const resumeUpload = useCallback((uploadId: string) => {
    getUploadControl(uploadId)?.restart()
  }, [])

  const retryUpload = useCallback((uploadId: string) => {
    getUploadControl(uploadId)?.restart()
  }, [])

  const cancelUploadById = useCallback(
    async (uploadId: string, fileId?: string, versionId?: string) => {
      abortUpload(uploadId)
      removeUploadControl(uploadId)

      if (fileId && versionId) {
        try {
          await cancelUpload(fileId, versionId)
        } catch (error) {
          console.warn('Server cancel failed', error)
        }
      }

      await uploadDb.deleteUpload(uploadId)
      useUploadStore.getState().removeUpload(uploadId)
    },
    []
  )

  return {
    pauseUpload,
    resumeUpload,
    cancelUpload: cancelUploadById,
    retryUpload,
  }
}
