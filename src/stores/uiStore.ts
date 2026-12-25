
import { create } from 'zustand'

interface UIState {
  sidebarOpen: boolean
  mobileMenuOpen: boolean
  mobileNotesListOpen: boolean
  searchOpen: boolean
  commandOpen: boolean
  shortcutsOpen: boolean

  toggleSidebar: () => void
  setSidebarOpen: (open: boolean) => void
  setMobileMenuOpen: (open: boolean) => void
  setMobileNotesListOpen: (open: boolean) => void
  setSearchOpen: (open: boolean) => void
  setCommandOpen: (open: boolean) => void
  setShortcutsOpen: (open: boolean) => void
}

/** Controls global UI panel visibility (sidebar, search, command palette, shortcuts). */
export const useUIStore = create<UIState>((set) => ({
  sidebarOpen: true,
  mobileMenuOpen: false,
  mobileNotesListOpen: false,
  searchOpen: false,
  commandOpen: false,
  shortcutsOpen: false,

  toggleSidebar: () => set((s) => ({ sidebarOpen: !s.sidebarOpen })),
  setSidebarOpen: (sidebarOpen) => set({ sidebarOpen }),
  setMobileMenuOpen: (mobileMenuOpen) => set({ mobileMenuOpen }),
  setMobileNotesListOpen: (mobileNotesListOpen) => set({ mobileNotesListOpen }),
  setSearchOpen: (searchOpen) => set({ searchOpen }),
  setCommandOpen: (commandOpen) => set({ commandOpen }),
  setShortcutsOpen: (shortcutsOpen) => set({ shortcutsOpen }),
}))
