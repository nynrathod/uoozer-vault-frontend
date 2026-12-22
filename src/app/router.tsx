import { lazy, Suspense } from 'react'
import { createBrowserRouter, RouterProvider, Navigate, Outlet } from 'react-router-dom'
import { useAuthStore } from '@/modules/auth/store/authStore'
import { ROUTES } from '@/lib/constants'
import { AppLayout } from '@/app/layouts/AppLayout'
import { AuthLayout } from '@/app/layouts/AuthLayout'
import { VaultLoader } from '@/components/ui/feedback/VaultLoader'
import { PublicSharePage } from '@/modules/shares/pages/PublicSharePage'

const LoginPage = lazy(() =>
  import('@/modules/auth/pages/LoginPage').then((m) => ({ default: m.LoginPage }))
)
const SignupPage = lazy(() =>
  import('@/modules/auth/pages/SignupPage').then((m) => ({ default: m.SignupPage }))
)
const RecoveryPage = lazy(() =>
  import('@/modules/auth/pages/RecoveryPage').then((m) => ({ default: m.RecoveryPage }))
)
const VaultPage = lazy(() =>
  import('@/modules/files/pages/VaultPage').then((m) => ({ default: m.VaultPage }))
)
const NotesPage = lazy(() =>
  import('@/modules/notes/pages/NotesPage').then((m) => ({ default: m.NotesPage }))
)
const DevicesPage = lazy(() =>
  import('@/modules/account/pages/DevicesPage').then((m) => ({ default: m.DevicesPage }))
)
const AuditLogsPage = lazy(() =>
  import('@/modules/account/pages/AuditLogsPage').then((m) => ({ default: m.AuditLogsPage }))
)
const SettingsPage = lazy(() =>
  import('@/modules/account/pages/SettingsPage').then((m) => ({ default: m.SettingsPage }))
)

/** Route guard: redirects unauthenticated users to the login page. */
function ProtectedRoute() {
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated)
  return isAuthenticated ? <Outlet /> : <Navigate to={ROUTES.LOGIN} replace />
}

/** Route guard: redirects already-authenticated users away from public pages (login/signup). */
function PublicRoute() {
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated)
  return !isAuthenticated ? <Outlet /> : <Navigate to={ROUTES.VAULT} replace />
}

/** Loading spinner shown while lazy-loaded route components are being fetched. */
const SuspenseFallback = () => (
  <div className="flex h-full w-full items-center justify-center">
    <VaultLoader size={48} />
  </div>
)

const router = createBrowserRouter([
  {
    path: '/s/:shareId',
    element: <PublicSharePage />,
  },
  {
    element: <PublicRoute />,
    children: [
      {
        element: <AuthLayout />,
        children: [
          {
            path: ROUTES.LOGIN,
            element: (
              <Suspense fallback={<SuspenseFallback />}>
                <LoginPage />
              </Suspense>
            ),
          },
          {
            path: ROUTES.SIGNUP,
            element: (
              <Suspense fallback={<SuspenseFallback />}>
                <SignupPage />
              </Suspense>
            ),
          },
          {
            path: ROUTES.RECOVERY,
            element: (
              <Suspense fallback={<SuspenseFallback />}>
                <RecoveryPage />
              </Suspense>
            ),
          },
        ],
      },
    ],
  },
  {
    element: <ProtectedRoute />,
    children: [
      {
        element: <AppLayout />,
        children: [
          {
            path: ROUTES.VAULT,
            element: (
              <Suspense fallback={<SuspenseFallback />}>
                <VaultPage />
              </Suspense>
            ),
          },
          {
            path: ROUTES.VAULT_RECENT,
            element: (
              <Suspense fallback={<SuspenseFallback />}>
                <VaultPage />
              </Suspense>
            ),
          },
          {
            path: ROUTES.VAULT_STARRED,
            element: (
              <Suspense fallback={<SuspenseFallback />}>
                <VaultPage />
              </Suspense>
            ),
          },
          {
            path: ROUTES.VAULT_SHARED,
            element: (
              <Suspense fallback={<SuspenseFallback />}>
                <VaultPage />
              </Suspense>
            ),
          },
          {
            path: ROUTES.VAULT_PRIVATE,
            element: (
              <Suspense fallback={<SuspenseFallback />}>
                <VaultPage />
              </Suspense>
            ),
          },
          {
            path: ROUTES.VAULT_TRASH,
            element: (
              <Suspense fallback={<SuspenseFallback />}>
                <VaultPage trashed={true} />
              </Suspense>
            ),
          },
          {
            path: ROUTES.VAULT_TRASH_FOLDER,
            element: (
              <Suspense fallback={<SuspenseFallback />}>
                <VaultPage trashed={true} />
              </Suspense>
            ),
          },
          {
            path: ROUTES.VAULT_FOLDER,
            element: (
              <Suspense fallback={<SuspenseFallback />}>
                <VaultPage />
              </Suspense>
            ),
          },
          {
            path: ROUTES.NOTES,
            element: (
              <Suspense fallback={<SuspenseFallback />}>
                <NotesPage />
              </Suspense>
            ),
          },
          {
            path: ROUTES.NOTES_STARRED,
            element: (
              <Suspense fallback={<SuspenseFallback />}>
                <NotesPage />
              </Suspense>
            ),
          },
          {
            path: ROUTES.NOTES_PINNED,
            element: (
              <Suspense fallback={<SuspenseFallback />}>
                <NotesPage />
              </Suspense>
            ),
          },
          {
            path: ROUTES.NOTES_TRASH,
            element: (
              <Suspense fallback={<SuspenseFallback />}>
                <NotesPage />
              </Suspense>
            ),
          },
          {
            /* Deep links to a single note ride in the path, Notion-style:
               /notes/<32-hex> and /notes/<view>/<32-hex>. The static view
               routes above still win for their exact paths; anything else
               under /notes renders the same NotesPage and the notes module
               reconciles the id with its store
               (modules/notes/hooks/useNotesView). */
            path: '/notes/*',
            element: (
              <Suspense fallback={<SuspenseFallback />}>
                <NotesPage />
              </Suspense>
            ),
          },
          {
            path: ROUTES.SETTINGS,
            element: (
              <Suspense fallback={<SuspenseFallback />}>
                <SettingsPage />
              </Suspense>
            ),
          },
          {
            path: ROUTES.DEVICES,
            element: (
              <Suspense fallback={<SuspenseFallback />}>
                <DevicesPage />
              </Suspense>
            ),
          },
          {
            path: ROUTES.AUDIT_LOGS,
            element: (
              <Suspense fallback={<SuspenseFallback />}>
                <AuditLogsPage />
              </Suspense>
            ),
          },
          {
            path: ROUTES.PASSWORDS,
            element: (
              <Suspense fallback={<SuspenseFallback />}>
                <VaultPage />
              </Suspense>
            ),
          },
          {
            path: ROUTES.PASSWORDS_FAVORITES,
            element: (
              <Suspense fallback={<SuspenseFallback />}>
                <VaultPage />
              </Suspense>
            ),
          },
          {
            path: ROUTES.PASSWORDS_TRASH,
            element: (
              <Suspense fallback={<SuspenseFallback />}>
                <VaultPage />
              </Suspense>
            ),
          },
          { path: '/', element: <Navigate to={ROUTES.VAULT} replace /> },
        ],
      },
    ],
  },
])

/** Application router component wrapping the React Router provider. */
export function Router() {
  return <RouterProvider router={router} />
}
