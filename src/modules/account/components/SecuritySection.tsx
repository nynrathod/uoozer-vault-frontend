import { ShieldCheck } from 'lucide-react'
import { ComingSoon } from '@/components/ui/feedback'

/** Settings section for password change, 2FA via authenticator app, and biometric login. */
export function SecuritySection() {
  return (
    <div className="space-y-8">
      <div>
        <h3 className="text-[15px] font-semibold">Security</h3>
        <p className="text-muted-foreground/70 mt-0.5 text-[13px]">
          Manage your password and security settings.
        </p>
      </div>

      <div className="border-border/60 flex h-[400px] items-center justify-center rounded-xl border">
        <ComingSoon
          icon={ShieldCheck}
          title="Advanced Security & 2FA"
          description="Password changes, Two-Factor Authentication (2FA), and biometric login are currently being engineered."
          className="h-auto"
        />
      </div>
    </div>
  )
}




