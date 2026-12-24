
import { Outlet } from 'react-router-dom'

/** Centered layout wrapper for authentication pages. */
export function AuthLayout() {
  return (
    <div className="bg-background flex min-h-dvh w-full flex-col items-center justify-center px-4 py-6 pt-[max(1.5rem,env(safe-area-inset-top))] pb-[max(1.5rem,env(safe-area-inset-bottom))]">
      <div className="w-full max-w-105">
        <Outlet />
      </div>
    </div>
  )
}