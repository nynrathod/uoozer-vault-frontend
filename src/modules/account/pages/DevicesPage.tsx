import { HardDrive } from 'lucide-react'
import { ComingSoon } from '@/components/ui/feedback'


export function DevicesPage() {
  return (
    <div className="bg-background flex h-full flex-col">
      <ComingSoon
        icon={HardDrive}
        title="Device Management"
        description="You'll soon be able to view, monitor, and instantly revoke active sessions across all your devices."
      />
    </div>
  )
}





