import { useEffect, useState } from 'react'
import { Router } from '@/app/router'
import { useAuthStore } from '@/modules/auth/store/authStore'
import { useCryptoStore } from '@/stores/cryptoStore'
import { ErrorBoundary } from '@/app/providers/ErrorBoundary'
import { StartupSplash } from '@/components/ui/brand'

/** Root application component — initializes crypto and auth state, then renders the router. */
function App() {
  const isInitializing = useAuthStore((s) => s.isInitializing)
  const initialize = useAuthStore((s) => s.initialize)
  const initializeCrypto = useCryptoStore((s) => s.initialize)

  /** The PWA start-up animation plays once per launch while the vault boots. */
  const [splashDone, setSplashDone] = useState(false)
  const showSplash = isInitializing || !splashDone

  useEffect(() => {
    initializeCrypto()
    initialize()
  }, [initialize, initializeCrypto])

  if (showSplash) {
    return <StartupSplash onComplete={() => setSplashDone(true)} />
  }

  return (
    <ErrorBoundary>
      <Router />
    </ErrorBoundary>
  )
}

export default App
