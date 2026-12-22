import { Activity } from 'lucide-react'

import { ComingSoon } from '@/components/ui/feedback'


export function AuditLogsPage() {
  return (
    <div className="bg-background flex h-full flex-col">
      <ComingSoon
        icon={Activity}
        title="Audit Logs"
        description="A detailed, encrypted timeline of your account activity and security events is on its way."
      />
    </div>
  )
}

/** Audit log viewer page with stats summary and filterable event table. */




