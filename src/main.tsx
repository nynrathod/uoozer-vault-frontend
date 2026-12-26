import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { Toaster } from 'sonner'
import App from './App'
import { APP_DOMAINS } from '@/lib/constants'
import './index.css'

function enforceDriveHost() {
  if (typeof window === 'undefined') return
  const host = window.location.hostname
  if (host === 'uoozer.com' || (host.endsWith('.uoozer.com') && host !== APP_DOMAINS.driveHost)) {
    window.location.replace(
      `${APP_DOMAINS.drive}${window.location.pathname}${window.location.search}${window.location.hash}`
    )
  }
}

enforceDriveHost()

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 30_000,
      gcTime: 1000 * 60 * 30,
      retry: (failureCount, error: any) => {
        const status = error?.statusCode ?? error?.response?.status
        if (status !== undefined && status >= 400 && status < 500) return false
        return failureCount < 1
      },
      refetchOnWindowFocus: false,
    },
    mutations: {
      retry: 0,
    },
  },
})

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <App />
      <Toaster
        position="bottom-right"
        toastOptions={{
          className: 'vault-card',
          duration: 4000,
        }}
      />
    </QueryClientProvider>
  </StrictMode>
)
