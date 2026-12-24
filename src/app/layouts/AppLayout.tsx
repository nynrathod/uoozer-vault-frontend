
import { useEffect, useRef } from 'react'
import { Outlet, useLocation } from 'react-router-dom'
import { Sidebar } from './Sidebar'
import { usePreviewStore } from '@/stores/previewStore'
import { useFileStore } from '@/modules/files/store/fileStore'
import { useGlobalShortcuts } from '@/hooks/useGlobalShortcuts'
import { NotesSearch } from '@/modules/notes/components/search/NotesSearch'
import { ShortcutsDialog } from '@/components/ui/overlays/ShortcutsDialog'
import { visualViewportDock } from '@/lib/viewportDock'

/** Root layout shell: the sidebar and routed content. Search (⌘K) and the
 * shortcuts dialog mount once here; each page carries its own header. */
export function AppLayout() {
  const location = useLocation()
  const closePreview = usePreviewStore((s) => s.close)

  const currentFolderId = useFileStore((s) => s.currentFolderId)

  const shellRef = useRef<HTMLDivElement | null>(null)

  // ⌘K search · ⌘/ shortcuts · ⌘⇧L lock — mounted once for the whole app.
  useGlobalShortcuts()

  useEffect(() => {
    closePreview()
  }, [location.pathname, currentFolderId, closePreview])

  useEffect(() => {
    const shell = shellRef.current
    const viewport = window.visualViewport
    if (!shell || !viewport) return

    const apply = () => {
      const dock = visualViewportDock(viewport, window.innerHeight)
      if (dock.engaged) {
        shell.style.height = `${dock.height}px`
        shell.style.transform = `translateY(${dock.offsetY}px)`
      } else {
        shell.style.height = ''
        shell.style.transform = ''
      }
    }

    apply()
    viewport.addEventListener('resize', apply)
    viewport.addEventListener('scroll', apply)
    return () => {
      viewport.removeEventListener('resize', apply)
      viewport.removeEventListener('scroll', apply)
      shell.style.height = ''
      shell.style.transform = ''
    }
  }, [])

  return (
    <div ref={shellRef} className="bg-background text-ink flex h-dvh w-full overflow-hidden">
      <Sidebar />
      <main className="flex min-w-0 flex-1 flex-col overflow-hidden">
        <Outlet />
      </main>
      <NotesSearch />
      <ShortcutsDialog />
    </div>
  )
}
