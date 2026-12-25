import { useEffect, useRef, useState } from 'react'
import { useVirtualizer } from '@tanstack/react-virtual'
import { FileCard } from './FileCard'
import { useFileStore } from '@/modules/files/store/fileStore'
import { usePreviewStore } from '@/stores/previewStore'
import { isFolder } from '@/lib/type-guards'
import type { FileItem } from '@/modules/files/types/files'
import type { Folder } from '@/modules/files/types/folders'

interface FileGridProps {
  files: FileItem[]
  folders: Folder[]
  folderCounts?: Record<string, number>
  onFolderClick?: (folder: Folder) => void
}

export function columnsForWidth(width: number): number {
  if (width < 640) return 2
  if (width < 768) return 3
  if (width < 1024) return 4
  if (width < 1280) return 5
  return 6
}

/** Virtualized grid of file/folder cards. */
export function FileGrid({ files, folders, folderCounts, onFolderClick }: FileGridProps) {
  const parentRef = useRef<HTMLDivElement>(null)
  const [columns, setColumns] = useState(6)

  useEffect(() => {
    const parent = parentRef.current
    if (!parent || typeof ResizeObserver === 'undefined') return
    const update = () => setColumns(columnsForWidth(parent.clientWidth))
    update()
    const observer = new ResizeObserver(update)
    observer.observe(parent)
    return () => observer.disconnect()
  }, [])

  // Folders always appear before files
  const allItems = [...folders, ...files]

  const rows = Math.ceil(allItems.length / columns)

  // Virtualize rows of cards rather than individual cards to keep grid layout intact
  const rowVirtualizer = useVirtualizer({
    count: rows,
    getScrollElement: () => parentRef.current,
    estimateSize: () => 180,
    overscan: 2,
  })

  const editingId = useFileStore((s) => s.editingId)
  const setEditingId = useFileStore((s) => s.setEditingId)
  const selectedFileIds = useFileStore((s) => s.selectedFileIds)

  const openPreview = usePreviewStore((s) => s.open)

  return (
    <div ref={parentRef} className="h-full overflow-auto p-4">
      <div className="relative w-full" style={{ height: `${rowVirtualizer.getTotalSize()}px` }}>
        {rowVirtualizer.getVirtualItems().map((virtualRow) => {
          const startIndex = virtualRow.index * columns
          const rowItems = allItems.slice(startIndex, startIndex + columns)

          return (
            <div
              key={virtualRow.key}
              className="absolute top-0 left-0 grid w-full gap-3"
              style={{
                gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))`,
                height: `${virtualRow.size}px`,
                transform: `translateY(${virtualRow.start}px)`,
              }}
            >
              {rowItems.map((item) => {
                const folderCheck = isFolder(item)
                return (
                  <FileCard
                    key={item.uid}
                    item={item}
                    isSelected={selectedFileIds.has(item.id)}
                    onClick={() => {
                      if (item.deletedAt) return
                      if (folderCheck) onFolderClick?.(item)
                      else openPreview(item.id)
                    }}
                    editingId={editingId}
                    onRenameRequest={setEditingId}
                    itemCount={folderCheck ? folderCounts?.[item.id] || 0 : 0}
                  />
                )
              })}
            </div>
          )
        })}
      </div>
    </div>
  )
}
