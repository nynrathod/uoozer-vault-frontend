import { BellRing } from 'lucide-react'

import { ComingSoon } from '@/components/ui/feedback'

/** Reusable settings row with a label, description, and toggle switch. */

/** Settings section for toggling email, product, and security notification preferences. */
export function NotificationsSection() {
  return (
    <div className="space-y-8">
      <div>
        <h3 className="text-[15px] font-semibold">Notifications</h3>
        <p className="text-muted-foreground/70 mt-0.5 text-[13px]">
          Choose what updates you want to receive.
        </p>
      </div>

      <div className="border-border/60 flex h-[400px] items-center justify-center rounded-xl border">
        <ComingSoon
          icon={BellRing}
          title="Notification Preferences"
          description="Granular controls for email, product updates, and security alerts are coming soon."
          className="h-auto"
        />
      </div>
    </div>
  )
}



