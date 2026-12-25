
import { Menu } from 'lucide-react'
import { cn } from '@/lib/utils'
import { useUIStore } from '@/stores/uiStore'

/** The one mobile control that opens the app drawer from any page header. */
export function MobileMenuButton({ className }: { className?: string }) {
  const setMobileMenuOpen = useUIStore((s) => s.setMobileMenuOpen)
  return (
    <button
      type="button"
      aria-label="Open menu"
      title="Open menu"
      onClick={() => setMobileMenuOpen(true)}
      className={cn(
        'text-ghost hover:bg-hover-surface hover:text-ink flex h-10 w-10 shrink-0 items-center justify-center rounded-lg transition-colors lg:hidden',
        className
      )}
    >
      <Menu className="h-5 w-5" strokeWidth={1.8} />
    </button>
  )
}
