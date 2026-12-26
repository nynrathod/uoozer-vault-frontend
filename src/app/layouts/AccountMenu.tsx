import { useState, type ReactNode } from 'react'
import { useNavigate } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import {
  Activity,
  HardDrive,
  Keyboard,
  Lock,
  LogOut,
  Monitor,
  Moon,
  Settings,
  Sun,
} from 'lucide-react'
import { cn } from '@/lib/utils'
import { QUERY_KEYS, ROUTES } from '@/lib/constants'
import { authService } from '@/modules/auth/api/authService'
import { useAuthStore } from '@/modules/auth/store/authStore'
import { useUIStore } from '@/stores/uiStore'
import { useVaultLock } from '@/modules/auth/hooks/useVaultLock'
import { useTheme, type ThemeVariant } from '@/hooks/useTheme'
import { modCombo, modKey } from '@/lib/platform'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/primitives/Popover'

/**
 * The account row pinned to the bottom-left of the sidebar — the one
 * account surface in the app. The trigger and the lock button sit side by
 * side; the menu opens upward and carries identity, plan, theme, accent
 * and every account destination. All actions are real: routes exist, the
 * devices count is live and the lock wipes the device keys.
 */

const Kbd = ({ children }: { children: ReactNode }) => (
  <span className="text-muted-foreground ml-auto text-[12px] tabular-nums">{children}</span>
)

const ACCENTS: { id: ThemeVariant; label: string; color: string }[] = [
  { id: 'default', label: 'Paper', color: '#F9F8F7' },
  { id: 'uoozer', label: 'Amber', color: '#F7941D' },
  { id: 'slate', label: 'Slate', color: '#475569' },
  { id: 'forest', label: 'Green', color: '#2E8B57' },
]

export function AccountMenu({ sidebarOpen }: { sidebarOpen: boolean }) {
  const navigate = useNavigate()
  const user = useAuthStore((s) => s.user)
  const logout = useAuthStore((s) => s.logout)
  const setShortcutsOpen = useUIStore((s) => s.setShortcutsOpen)
  const lockVault = useVaultLock()
  const { scheme, setScheme, variant, setVariant } = useTheme()

  const { data: devices } = useQuery({
    queryKey: [QUERY_KEYS.AUTH.DEVICES],
    queryFn: () => authService.getDevices(),
    retry: 0,
    staleTime: 60_000,
  })

  const email = user?.email ?? ''
  const initial = (email.charAt(0) || 'U').toUpperCase()
  const displayName = user?.fullName?.trim() || email.split('@')[0] || 'Guest User'
  const deviceCount = devices?.length

  const item =
    'focus-visible:outline-ring hover:bg-active-surface flex h-[34px] w-full items-center gap-2.5 rounded-sm px-2.5 text-[13.5px] text-gray-ui outline outline-offset-2 outline-2 outline-transparent transition-colors duration-[120ms]'

  const signOut = async () => {
    await logout()
    navigate(ROUTES.LOGIN, { replace: true })
  }

  const menuItems = [
    {
      label: 'Settings',
      icon: Settings,
      action: () => navigate(ROUTES.SETTINGS),
      shortcut: modCombo(','),
    },
    {
      label: 'Devices',
      icon: HardDrive,
      action: () => navigate(ROUTES.DEVICES),
      value: typeof deviceCount === 'number' ? String(deviceCount) : undefined,
    },
    {
      label: 'Activity log',
      icon: Activity,
      action: () => navigate(ROUTES.AUDIT_LOGS),
    },
    {
      label: 'Keyboard shortcuts',
      icon: Keyboard,
      action: () => setShortcutsOpen(true),
      shortcut: modCombo('/'),
    },
  ]

  const [popoverOpen, setPopoverOpen] = useState(false)

  const setMobileMenuOpen = useUIStore((s) => s.setMobileMenuOpen)

  const runAndClose = (action: () => void) => {
    setPopoverOpen(false)
    setMobileMenuOpen(false)
    action()
  }

  return (
    <div className={cn('flex items-center gap-1', !sidebarOpen && 'flex-col')}>
      <Popover open={popoverOpen} onOpenChange={setPopoverOpen}>
        <PopoverTrigger
          className={cn(
            'focus-visible:outline-ring bg-active-surface hover:bg-sidebar-hover outline outline-2 outline-offset-2 outline-transparent transition-colors duration-[120ms]',
            sidebarOpen
              ? 'flex h-9 min-w-0 flex-1 items-center gap-2 rounded-lg px-2'
              : 'mx-auto flex h-9 w-9 shrink-0 items-center justify-center rounded-lg'
          )}
          aria-label="Open account menu"
        >
          <span className="bg-tint text-blue-ink flex h-[22px] w-[22px] shrink-0 items-center justify-center rounded-full text-[12px] font-semibold">
            {initial}
          </span>
          {sidebarOpen && (
            <span className="text-gray-ui min-w-0 flex-1 truncate text-left text-[13px]">
              {displayName}
            </span>
          )}
        </PopoverTrigger>

        {/* Opens upward — it lives at the very bottom of the sidebar. */}
        <PopoverContent
          side="top"
          align="start"
          sideOffset={6}
          className="bg-popover text-popover-foreground animate-scale-in shadow-menu w-[280px] rounded-xl p-1.5 outline-none"
        >
          {/* Identity */}
          <div className="flex items-center gap-2.5 px-2.5 pt-2 pb-2.5">
            <span className="bg-tint text-blue-ink flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-[13px] font-semibold">
              {initial}
            </span>
            <span className="flex min-w-0 flex-1 flex-col leading-[18px]">
              <span className="text-ink truncate text-[13.5px] font-semibold">{displayName}</span>
              <span className="text-muted-foreground truncate text-[12px]">
                {email || 'No email'}
              </span>
            </span>
          </div>

          {/* Plan */}
          <div className="px-2.5 pb-2 pt-0.5">
            <div className="text-gray-ui flex items-center text-[12.5px]">
              Free plan
              <button
                type="button"
                className="text-blue-ink ml-auto cursor-pointer text-[12.5px] font-semibold"
                onClick={() => navigate(ROUTES.SETTINGS)}
              >
                Upgrade
              </button>
            </div>
            <div className="bg-line mt-1.5 h-[3px] w-full overflow-hidden rounded-[2px]">
              <div className="bg-primary h-full w-[2%] rounded-[2px]" />
            </div>
          </div>

          <div className="bg-line mx-2 my-1 h-px" />

          {/* Theme */}
          <p className="text-muted-foreground px-2.5 pt-1.5 pb-1 text-[11.5px]">Theme</p>
          <div className="bg-active-surface mx-1 flex gap-0.5 rounded-lg p-[3px]">
            {(
              [
                ['light', 'Light', Sun],
                ['dark', 'Dark', Moon],
                ['system', 'System', Monitor],
              ] as const
            ).map(([value, label, Icon]) => (
              <button
                key={value}
                type="button"
                className={cn(
                  'flex h-[26px] flex-1 items-center justify-center gap-1.5 rounded-md text-[12.5px] transition-colors',
                  scheme === value
                    ? 'bg-popover text-ink shadow-xs'
                    : 'text-gray-strong hover:text-ink'
                )}
                onClick={() => setScheme(value)}
              >
                <Icon
                  className={cn('h-3.5 w-3.5', scheme === value ? 'text-ink' : 'text-ghost')}
                  strokeWidth={1.6}
                />
                {label}
              </button>
            ))}
          </div>

          {/* Accent */}
          <div className="text-gray-ui flex items-center gap-2.5 px-2.5 pt-2.5 pb-1 text-[13.5px]">
            Accent
            <span className="ml-auto flex items-center gap-2">
              {ACCENTS.map((accent) => (
                <button
                  key={accent.id}
                  type="button"
                  aria-label={accent.label}
                  title={accent.label}
                  className={cn(
                    'h-[22px] w-[22px] rounded-full border-2 border-white transition-shadow',
                    variant === accent.id && 'ring-[1.5px] ring-blue-ink'
                  )}
                  style={{ background: accent.color }}
                  onClick={() => setVariant(accent.id)}
                />
              ))}
            </span>
          </div>

          <div className="bg-line mx-2 my-1 h-px" />

          {menuItems.map((menuItem) => {
            const Icon = menuItem.icon
            return (
              <button
                key={menuItem.label}
                type="button"
                onClick={() => runAndClose(menuItem.action)}
                className={item}
              >
                <Icon className="text-ghost h-4 w-4 shrink-0" strokeWidth={1.6} />
                <span className="flex-1 text-left">{menuItem.label}</span>
                {menuItem.value && <Kbd>{menuItem.value}</Kbd>}
                {menuItem.shortcut && <Kbd>{menuItem.shortcut}</Kbd>}
              </button>
            )
          })}

          <div className="bg-line mx-2 my-1 h-px" />

          <button
            type="button"
            className={item}
            onClick={() => runAndClose(() => void lockVault())}
          >
            <Lock className="text-ghost h-4 w-4 shrink-0" strokeWidth={1.6} />
            <span className="flex-1 text-left">Lock vault</span>
            <Kbd>{modCombo('⇧L')}</Kbd>
          </button>
          <button
            type="button"
            className={cn(item, 'text-failed hover:bg-active-surface')}
            onClick={() => runAndClose(() => void signOut())}
          >
            <LogOut className="text-failed h-4 w-4 shrink-0" strokeWidth={1.6} />
            <span className="flex-1 text-left">Sign out</span>
          </button>
        </PopoverContent>
      </Popover>

      {/* Standalone lock — always one tap from anywhere in the sidebar. */}
      <button
        type="button"
        className={cn(
          'focus-visible:outline-ring bg-active-surface text-gray-strong hover:bg-sidebar-hover outline outline-2 outline-offset-2 outline-transparent flex h-9 w-9 shrink-0 items-center justify-center rounded-lg transition-colors duration-[120ms]'
        )}
        aria-label={`Lock vault (${modKey}⇧L)`}
        title={`Lock vault (${modKey}⇧L)`}
        onClick={() => void lockVault()}
      >
        <Lock className="h-4 w-4" strokeWidth={1.6} />
      </button>
    </div>
  )
}
