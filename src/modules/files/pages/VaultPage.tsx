
import { useCallback, useRef, useState } from 'react'
import { useParams, useNavigate, generatePath, useLocation } from 'react-router-dom'
import { useShallow } from 'zustand/react/shallow'
import { usePreviewStore } from '@/stores/previewStore'
import {
  useFileStore,
  selectCurrentFiles,
  selectCurrentFolders,
  selectFolderItemCounts,
} from '@/modules/files/store/fileStore'
import { QUERY_KEYS, ROUTES } from '@/lib/constants'
import { cn, formatBytes } from '@/lib/utils'
import { randomUUID } from '@/lib/uuid'
import {
  Clock,
  File,
  Folder as FolderIcon,
  Link as LinkIcon,
  Lock,
  Star,
  Trash2,
  Upload,
} from 'lucide-react'

import { FileGrid } from '@/modules/files/components/fileList/FileGrid'
import { MobileMenuButton } from '@/app/layouts/MobileMenuButton'
import { FileList } from '@/modules/files/components/fileList/FileList'
import { FileBreadcrumb } from '@/modules/files/components/fileList/FileBreadcrumb'
import { EmptyState } from '@/components/ui/feedback/EmptyState'
import { FilePreviewDialog } from '@/components/ui/overlays/FilePreviewDialog'
import { ShareDialog } from '@/components/ui/overlays/ShareDialog'
import { VersionHistoryDialog } from '@/components/ui/overlays/VersionHistoryDialog'
import { VaultToolbar } from '@/modules/files/components/VaultToolbar'
import { useVaultFiles } from '@/modules/files/hooks/useVaultFiles'
import {
  useVaultSearch,
  seedStoreFromSearchItem,
  getRecentItems,
  purgeLegacyRecentItems,
  type VaultSearchItem,
} from '@/modules/files/hooks/useVaultSearch'
import { useFileUpload } from '@/modules/files/hooks/useFileUpload'
import { useQueryClient } from '@tanstack/react-query'
import type { Folder } from '@/modules/files/types/folders'
import { UploadQueue } from '../components'
import { VaultSkeleton } from '@/modules/files/components/fileList/VaultSkeleton'
import { useDelayedLoading } from '@/modules/files/hooks/useDelayedLoading'
import { toast } from 'sonner'
import { ComingSoon } from '@/components/ui/feedback'
import { useMoveToFolder, type MoveTarget } from '@/modules/files/hooks/useMoveToFolder'
import { MoveDropZone } from '@/modules/files/components/MoveDropZone'

// Helper to recursively read dropped folders (for drag-and-drop)
function readAllEntries(dirReader: any): Promise<any[]> {
  return new Promise((resolve, reject) => {
    const allEntries: any[] = []
    const readEntries = () => {
      dirReader.readEntries((entries: any[]) => {
        if (entries.length === 0) resolve(allEntries)
        else {
          allEntries.push(...entries)
          readEntries()
        }
      }, reject)
    }
    readEntries()
  })
}

async function traverseFileTree(item: any, path: string): Promise<File[]> {
  if (item.isFile) {
    return new Promise((resolve) => {
      item.file((file: File) => {
        // @ts-ignore
        file.path = path + file.name
        resolve([file])
      })
    })
  } else if (item.isDirectory) {
    const dirReader = item.createReader()
    const entries = await readAllEntries(dirReader)
    const promises = entries.map((entry) => traverseFileTree(entry, path + item.name + '/'))
    const results = await Promise.all(promises)
    return results.flat()
  }
  return []
}

/**
 * Recent — the Library's "Recent" section, backed by the same local recents
 * the ⌘K search uses (every opened file/folder is recorded there). Rows are
 * 44 high with an 8px radius per Foundations; clicking a file opens the real
 * preview, clicking a folder navigates into it. "Clear" wipes the list.
 */
function VaultRecentView() {
  const navigate = useNavigate()
  const openPreview = usePreviewStore((s) => s.open)
  const { items: allItems, isLoading } = useVaultSearch()
  const recents = getRecentItems(allItems)

  const open = (item: VaultSearchItem) => {
    if (item.type === 'folder') {
      seedStoreFromSearchItem(item)
      navigate(generatePath(ROUTES.VAULT_FOLDER, { folderId: item.id }))
    } else {
      seedStoreFromSearchItem(item)
      openPreview(item.id)
    }
  }

  return (
    <div className="bg-background flex h-full w-full flex-col">
      <div className="border-line flex shrink-0 items-center justify-between border-b px-6 py-4">
        <div className="flex items-center gap-2.5">
          <MobileMenuButton className="-ml-2.5" />
          <Clock className="text-ghost h-[17px] w-[17px]" strokeWidth={1.6} />
          <h1 className="text-ink text-[19px] leading-7 font-semibold">Recent</h1>
        </div>
        {recents.length > 0 && (
          <button
            type="button"
            onClick={() => purgeLegacyRecentItems()}
            className="text-muted-foreground hover:bg-hover-surface hover:text-body-text rounded-[6px] px-2.5 py-1.5 text-[13px] font-medium transition-colors duration-150"
          >
            Clear
          </button>
        )}
      </div>

      <div className="vault-content-max flex-1 overflow-y-auto px-6 py-4">
        {isLoading ? (
          <VaultSkeleton viewMode="list" />
        ) : recents.length === 0 ? (
          <EmptyState
            icon={Clock}
            title="Nothing recent yet"
            description="Files and folders you open will show up here."
          />
        ) : (
          <div className="space-y-0.5">
            {recents.map((item) => {
              const Icon = item.type === 'folder' ? FolderIcon : File
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => open(item)}
                  className="hover:bg-hover-surface focus-visible:outline-ring flex h-11 w-full items-center gap-3 rounded-md px-3 text-left outline outline-2 outline-offset-2 outline-transparent transition-colors duration-[120ms]"
                >
                  <Icon className="text-ghost h-4 w-4 shrink-0" strokeWidth={1.6} />
                  <span className="text-ink min-w-0 flex-1 truncate text-[14px] font-medium">
                    {item.name}
                  </span>
                  <span className="text-muted-foreground hidden shrink-0 text-[12px] tabular-nums sm:block">
                    {item.type === 'folder' ? 'Folder' : formatBytes(item.size)}
                  </span>
                </button>
              )
            })}
          </div>
        )}
      </div>
    </div>
  )
}

/** Folder-picker attributes: Chromium/Safari use `webkitdirectory`, Firefox `directory`.
 *  Neither is in React's DOM typings — typed once here instead of scattering @ts-ignore. */
const folderPickerProps = {
  webkitdirectory: '',
  directory: '',
} as unknown as React.InputHTMLAttributes<HTMLInputElement>

export function VaultPage({ trashed = false }: { trashed?: boolean }) {
  const { folderId } = useParams<{ folderId?: string }>()
  const location = useLocation()
  const isTrash = location.pathname.startsWith('/vault/trash')
  const isStarred = location.pathname === ROUTES.VAULT_STARRED
  const isShared = location.pathname === ROUTES.VAULT_SHARED
  const isPrivate = location.pathname === ROUTES.VAULT_PRIVATE
  const queryClient = useQueryClient()
  const navigate = useNavigate()
  const currentFolderId = folderId || null

  const previewFileId = usePreviewStore((s) => s.fileId)
  const openPreview = usePreviewStore((s) => s.open)
  const isPreviewOpen = usePreviewStore((s) => !!s.fileId)
  const { isLoading, isError, error, refresh, breadcrumbPath, isBreadcrumbLoading } = useVaultFiles(
    currentFolderId,
    trashed
  )
  const { uploadFiles } = useFileUpload()
  const { moveToFolder } = useMoveToFolder()

  const files = useFileStore(useShallow(selectCurrentFiles))
  const folders = useFileStore(useShallow(selectCurrentFolders))
  const folderItemCounts = useFileStore(useShallow(selectFolderItemCounts))

  const shareTargetId = useFileStore((s) => s.shareTargetId)
  const versionFileId = useFileStore((s) => s.versionFileId)
  const viewMode = useFileStore((s) => s.viewMode)
  const setShareTarget = useFileStore((s) => s.setShareTarget)
  const toggleFileSelection = useFileStore((s) => s.toggleFileSelection)
  const setEditingId = useFileStore((s) => s.setEditingId)

  const sharedItem = useFileStore((s) =>
    s.shareTargetId ? s.files.get(s.shareTargetId) || s.folders.get(s.shareTargetId) : null
  )

  const [isDragging, setIsDragging] = useState(false)
  const fileInputRef = useRef<HTMLInputElement>(null)
  const folderInputRef = useRef<HTMLInputElement>(null)

  const handleNewFolder = useCallback(() => {
    const tempId = `temp-${randomUUID()}`
    const newFolder: Folder = {
      id: tempId,
      uid: tempId,
      parentId: currentFolderId,
      name: 'Untitled Folder',
      encryptedMetadata: '',
      metadataNonce: '',
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    }

    queryClient.setQueryData<Folder[]>(
      [QUERY_KEYS.FOLDERS.LIST, currentFolderId, false],
      (old = []) => [newFolder, ...old]
    )

    setEditingId(tempId)
  }, [currentFolderId, queryClient, setEditingId])

  const showSkeleton = useDelayedLoading(isLoading, 300)

  const handleFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files) {
      const files = Array.from(e.target.files)
      // @ts-ignore
      files.forEach((f) => (f.path = ''))
      uploadFiles(files, currentFolderId)
      e.target.value = ''
    }
  }

  const handleFolderSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files) {
      const files = Array.from(e.target.files)
      // @ts-ignore
      files.forEach((f) => (f.path = f.webkitRelativePath || ''))
      uploadFiles(files, currentFolderId)
      e.target.value = ''
    }
  }

  const handleFolderClick = (folder: Folder) => {
    if (trashed) {
      toast.info('Restore this folder to your Vault to view its contents.')
      return
    }
    queryClient.setQueryData(['breadcrumb', folder.id], [...breadcrumbPath, folder])
    navigate(generatePath(ROUTES.VAULT_FOLDER, { folderId: folder.id }))
  }

  const handleBreadcrumbClick = (id: string | null) => {
    if (!id) {
      navigate(trashed ? ROUTES.VAULT_TRASH : ROUTES.VAULT)
      return
    }
    const index = breadcrumbPath.findIndex((f) => f.id === id)
    if (index !== -1) {
      queryClient.setQueryData(['breadcrumb', id], breadcrumbPath.slice(0, index + 1))
    }
    const route = trashed ? ROUTES.VAULT_TRASH_FOLDER : ROUTES.VAULT_FOLDER
    navigate(generatePath(route, { folderId: id }))
  }

  const handleBreadcrumbDropMove = useCallback(
    (target: MoveTarget, destinationFolderId: string | null) => {
      const state = useFileStore.getState()
      const item = target.isFolder
        ? state.folders.get(target.item.id)
        : state.files.get(target.item.id)
      if (!item) return
      void moveToFolder({ item, isFolder: target.isFolder }, destinationFolderId).then((result) => {
        if (result.ok) {
          toast.success(
            `Moved to ${destinationFolderId ? (state.folders.get(destinationFolderId)?.name ?? 'folder') : 'Vault'}`
          )
        } else if (result.message) {
          toast.info(result.message)
        }
      })
    },
    [moveToFolder]
  )

  const dragCounter = useRef(0)

  const handleDragEnter = useCallback(
    (e: React.DragEvent) => {
      if (isTrash) return

      // Only trigger for files dragged from the OS, not internal vault items
      const isFileDrag = Array.from(e.dataTransfer.types).includes('Files')
      if (!isFileDrag) return

      e.preventDefault()
      e.stopPropagation()
      dragCounter.current++
      if (dragCounter.current === 1) {
        setIsDragging(true)
      }
    },
    [isTrash]
  )

  const handleDragLeave = useCallback(
    (e: React.DragEvent) => {
      if (isTrash) return
      const isFileDrag = Array.from(e.dataTransfer.types).includes('Files')
      if (!isFileDrag) return

      e.preventDefault()
      e.stopPropagation()
      dragCounter.current--
      if (dragCounter.current <= 0) {
        dragCounter.current = 0
        setIsDragging(false)
      }
    },
    [isTrash]
  )

  const handleDragOver = useCallback(
    (e: React.DragEvent) => {
      if (isTrash) return
      // Prevent default to allow drop
      e.preventDefault()
      e.stopPropagation()
    },
    [isTrash]
  )

  const handleDrop = useCallback(
    async (e: React.DragEvent) => {
      if (isTrash) return
      e.preventDefault()
      e.stopPropagation()
      dragCounter.current = 0
      setIsDragging(false) // Hide overlay immediately

      const items = e.dataTransfer.items
      const files: File[] = []

      if (items && items.length > 0) {
        const promises: Promise<File[]>[] = []
        for (let i = 0; i < items.length; i++) {
          const item = (items[i] as any).webkitGetAsEntry?.()
          if (item) {
            promises.push(traverseFileTree(item, ''))
          }
        }
        const results = await Promise.all(promises)
        results.forEach((res) => files.push(...res))
      } else if (e.dataTransfer.files) {
        Array.from(e.dataTransfer.files).forEach((f) => {
          // @ts-ignore
          f.path = ''
          files.push(f)
        })
      }

      if (files.length > 0) {
        uploadFiles(files, currentFolderId)
      }
    },
    [uploadFiles, currentFolderId, isTrash]
  )

  // Recent — a real, working view fed by the local recents of the search.
  if (location.pathname === ROUTES.VAULT_RECENT) {
    return <VaultRecentView />
  }

  if (isStarred) {
    return (
      <div className="bg-background flex h-full w-full flex-col">
        <div className="border-border/60 flex shrink-0 items-center border-b px-4 py-2 lg:px-6">
          <MobileMenuButton className="-ml-2" />
        </div>
        <ComingSoon
          icon={Star}
          title="Starred Items"
          description="Quick access to your favorite and most important files is coming soon."
        />
      </div>
    )
  }

  if (isShared) {
    return (
      <div className="bg-background flex h-full w-full flex-col">
        <div className="border-border/60 flex shrink-0 items-center border-b px-4 py-2 lg:px-6">
          <MobileMenuButton className="-ml-2" />
        </div>
        <ComingSoon
          icon={LinkIcon}
          title="Shared Items"
          description="Everything you have shared — with live expiry for each link — is coming soon."
        />
      </div>
    )
  }

  if (isPrivate) {
    return (
      <div className="bg-background flex h-full w-full flex-col">
        <div className="border-border/60 flex shrink-0 items-center border-b px-4 py-2 lg:px-6">
          <MobileMenuButton className="-ml-2" />
        </div>
        <ComingSoon
          icon={Lock}
          title="Private Files"
          description="A secure enclave for your most sensitive documents is currently under construction."
        />
      </div>
    )
  }

  if (isError) {
    return (
      <div className="flex h-full flex-col items-center justify-center p-8 text-center">
        <p className="text-destructive text-sm font-medium">
          {error instanceof Error ? error.message : 'Failed to load vault'}
        </p>
        <button onClick={refresh} className="text-primary mt-4 text-sm font-medium hover:underline">
          Try again
        </button>
      </div>
    )
  }

  return (
    <div
      className="bg-background relative flex h-full overflow-hidden"
      onDragEnter={handleDragEnter}
      onDragLeave={handleDragLeave}
      onDragOver={handleDragOver}
      onDrop={handleDrop}
    >
      <input
        type="file"
        multiple
        ref={fileInputRef}
        className="hidden"
        onChange={handleFileSelect}
      />
      <input
        type="file"
        multiple
        ref={folderInputRef}
        className="hidden"
        onChange={handleFolderSelect}
        {...folderPickerProps}
      />

      <div className="bg-background relative flex h-full min-h-0 w-full min-w-0 overflow-hidden">
        <div
          className={cn(
            'flex h-full min-h-0 min-w-0 flex-col overflow-hidden',
            previewFileId ? 'hidden md:flex md:flex-1 md:border-r' : 'w-full'
          )}
        >
          <FileBreadcrumb
            path={breadcrumbPath}
            onNavigate={handleBreadcrumbClick}
            isLoading={isBreadcrumbLoading}
            onDropMove={trashed ? undefined : handleBreadcrumbDropMove}
          />
          <VaultToolbar
            onUploadFiles={() => fileInputRef.current?.click()}
            onUploadFolder={() => folderInputRef.current?.click()}
            onNewFolder={handleNewFolder}
          />

          <MoveDropZone
            currentFolderId={currentFolderId}
            currentFolderName={
              breadcrumbPath.length ? breadcrumbPath[breadcrumbPath.length - 1].name : 'Vault'
            }
            disabled={trashed}
          >
            {/* Files table — fluid, max 1040 (Foundations) */}
            <div className="relative flex-1 overflow-hidden">
              {showSkeleton ? (
                <VaultSkeleton viewMode={viewMode} />
              ) : isLoading ? (
                <div className="bg-background h-full w-full"></div>
              ) : files.length === 0 && folders.length === 0 ? (
                isTrash ? (
                  <EmptyState
                    icon={Trash2}
                    title="Trash is empty"
                    description="Items moved to trash will appear here."
                    hideAction
                  />
                ) : (
                  <EmptyState onUpload={() => fileInputRef.current?.click()} />
                )
              ) : viewMode === 'list' ? (
                <div className="h-full overflow-auto">
                  <FileList
                    files={files}
                    folders={folders}
                    folderCounts={Object.fromEntries(folderItemCounts)}
                    onFolderClick={handleFolderClick}
                    onFileClick={(file) => openPreview(file.id)}
                    onFileSelect={toggleFileSelection}
                    onShare={(item) => setShareTarget(item.id)}
                  />
                </div>
              ) : (
                <FileGrid
                  files={files}
                  folders={folders}
                  folderCounts={Object.fromEntries(folderItemCounts)}
                />
              )}
            </div>
          </MoveDropZone>
        </div>

        {isPreviewOpen && (
          <div className="bg-active-surface flex min-h-0 min-w-0 flex-1 p-3">
            <div className="bg-card shadow-preview-panel flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden rounded-2xl">
              <FilePreviewDialog />
            </div>
          </div>
        )}

        {versionFileId && <VersionHistoryDialog />}

        {shareTargetId && sharedItem && (
          <ShareDialog
            open={!!shareTargetId}
            onOpenChange={(open) => {
              if (!open) useFileStore.getState().setShareTarget(null)
            }}
            item={sharedItem}
          />
        )}
      </div>

      {isDragging && (
        <div
          className="bg-background/50 animate-fade-in absolute inset-0 z-50 flex flex-col items-center justify-center gap-5 backdrop-blur-[3px]"
          onClick={() => {
            dragCounter.current = 0
            setIsDragging(false)
          }}
        >
          <div className="relative flex h-20 w-20 items-center justify-center">
            <div className="border-primary/20 absolute inset-0 animate-ping rounded-full border-2"></div>
            <div className="bg-primary text-primary-foreground shadow-primary/20 relative flex h-16 w-16 scale-100 items-center justify-center rounded-full shadow-xl transition-transform duration-200">
              <Upload className="h-8 w-8" strokeWidth={1.75} />
            </div>
          </div>
          <div className="text-center">
            <p className="text-ink text-lg font-semibold tracking-tight">Drop to upload</p>
            <p className="text-muted-foreground mt-1 max-w-xs text-sm">
              Files are encrypted locally before upload
            </p>
          </div>
        </div>
      )}
      <UploadQueue />
    </div>
  )
}