import { useEffect } from 'react'
import { Outlet, useLocation } from 'react-router-dom'
import { Sidebar } from './Sidebar'
import { usePreviewStore } from '@/stores/previewStore'
import { useFileStore } from '@/modules/files/store/fileStore'
import { useGlobalShortcuts } from '@/hooks/useGlobalShortcuts'
import { NotesSearch } from '@/modules/notes/components/search/NotesSearch'
import { ShortcutsDialog } from '@/components/ui/overlays/ShortcutsDialog'

/** Root layout shell: the sidebar and routed content. Search (⌘K) and the
 * shortcuts dialog mount once here; each page carries its own header. */
export function AppLayout() {
  const location = useLocation()
  const closePreview = usePreviewStore((s) => s.close)

  const currentFolderId = useFileStore((s) => s.currentFolderId)

  // ⌘K search · ⌘/ shortcuts · ⌘⇧L lock — mounted once for the whole app.
  useGlobalShortcuts()

  useEffect(() => {
    closePreview()
  }, [location.pathname, currentFolderId, closePreview])

  return (
    <div className="bg-background text-ink flex h-screen w-screen overflow-hidden">
      <Sidebar />
      <main className="flex min-w-0 flex-1 flex-col overflow-hidden">
        <Outlet />
      </main>
      <NotesSearch />
      <ShortcutsDialog />
    </div>
  )
}
