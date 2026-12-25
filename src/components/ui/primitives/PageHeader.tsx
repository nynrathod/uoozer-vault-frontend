import type { LucideIcon } from 'lucide-react'
import { cn } from '@/lib/utils'

interface PageHeaderProps {
  title: string
  subtitle?: string
  icon?: LucideIcon
  className?: string
  /** Leading control (back button, menu toggle) rendered before the title. */
  leading?: React.ReactNode
  children?: React.ReactNode
}

/** Top bar with page title, optional subtitle/icon, and a slot for actions. */
export function PageHeader({
  title,
  subtitle,
  icon: Icon,
  className,
  leading,
  children,
}: PageHeaderProps) {
  return (
    <div
      className={cn(
        'border-border/60 flex h-[60px] shrink-0 items-center justify-between border-b px-4 lg:px-6',
        className
      )}
    >
      <div className="flex min-w-0 items-center gap-3">
        {leading}
        {Icon && <Icon className="text-primary h-5 w-5" strokeWidth={1.75} />}
        <div className="min-w-0">
          <h2 className="truncate text-[15px] font-semibold">{title}</h2>
          {subtitle && <p className="text-muted-foreground/60 text-[11px]">{subtitle}</p>}
        </div>
      </div>
      {children}
    </div>
  )
}
