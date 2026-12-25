
import { HardDrive } from 'lucide-react'
import { MobileMenuButton } from '@/app/layouts/MobileMenuButton'
import { ComingSoon } from '@/components/ui/feedback'


export function DevicesPage() {
  return (
    <div className="bg-background flex h-full w-full flex-col">
      <div className="border-border/60 flex shrink-0 items-center border-b px-4 py-2 lg:px-6">
        <MobileMenuButton className="-ml-2" />
      </div>
      <ComingSoon
        icon={HardDrive}
        title="Device Management"
        description="You'll soon be able to view, monitor, and instantly revoke active sessions across all your devices."
      />
    </div>
  )
}
