
import { Activity } from 'lucide-react'

import { MobileMenuButton } from '@/app/layouts/MobileMenuButton'
import { ComingSoon } from '@/components/ui/feedback'

export function AuditLogsPage() {
  return (
    <div className="bg-background flex h-full w-full flex-col">
      <div className="border-border/60 flex shrink-0 items-center border-b px-4 py-2 lg:px-6">
        <MobileMenuButton className="-ml-2" />
      </div>
      <ComingSoon
        icon={Activity}
        title="Audit Logs"
        description="A detailed, encrypted timeline of your account activity and security events is on its way."
      />
    </div>
  )
}

/** Audit log viewer page with stats summary and filterable event table. */
