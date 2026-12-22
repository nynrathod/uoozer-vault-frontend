import { create } from 'zustand'
import { tokenManager } from '@/modules/auth/api/tokenManager'
import { authService } from '@/modules/auth/api/authService'
import { base64ToBytes, unwrapDek } from '@/lib/crypto'
import type { AuthResponse, User } from '@/modules/auth/types'

interface CryptoState {
  masterKey: Uint8Array | null
  dek: Uint8Array | null
}
interface AuthState {
  user: User | null
  isAuthenticated: boolean
  isCryptoReady: boolean
  isInitializing: boolean
  isLoading: boolean
  cryptoState: CryptoState

  setUser: (user: User | null) => void
  setAuthenticated: (value: boolean) => void
  setCryptoReady: (ready: boolean) => void
  setCryptoState: (state: CryptoState) => void
  setDek: (dek: Uint8Array | null) => void

  initialize: () => Promise<void>
  logout: () => Promise<void>

  recoveryTokens?: AuthResponse | null
}

const hasSession = tokenManager.getHasSession()
const userEmail = tokenManager.getUserEmail()

let _initPromise: Promise<void> | null = null

/** Manages authentication state, session restoration, and in-memory crypto keys. */
export const useAuthStore = create<AuthState>((set, get) => ({
  user:
    hasSession && userEmail
      ? { id: '', email: userEmail, fullName: '', createdAt: '', updatedAt: '' }
      : null,
  isAuthenticated: hasSession,
  isCryptoReady: false,
  isInitializing: hasSession,
  isLoading: false,
  cryptoState: { masterKey: null, dek: null },
  recoveryTokens: null,
  setUser: (user) => set({ user }),
  setAuthenticated: (isAuthenticated) => set({ isAuthenticated }),
  setCryptoReady: (isCryptoReady) => set({ isCryptoReady }),
  setCryptoState: (cryptoState) => set({ cryptoState, isCryptoReady: !!cryptoState.dek }),
  setDek: (dek) =>
    set((state) => ({ cryptoState: { ...state.cryptoState, dek }, isCryptoReady: !!dek })),

  initialize: async () => {
    if (_initPromise) return _initPromise

    if (!hasSession) {
      set({ isInitializing: false })
      return
    }

    _initPromise = (async () => {
      try {
        await authService.ensureCryptoReady()

        const deviceKeyB64 = await tokenManager.getDeviceKey()
        const deviceWrappedDek = await tokenManager.getDeviceWrappedDek()

        if (deviceKeyB64 && deviceWrappedDek) {
          try {
            const dk = await base64ToBytes(deviceKeyB64)
            const wrappedDek = {
              ciphertext: await base64ToBytes(deviceWrappedDek.wrappedDek),
              nonce: await base64ToBytes(deviceWrappedDek.nonce),
            }
            const dek = await unwrapDek(wrappedDek, dk)
            if (dek) {
              set({ cryptoState: { masterKey: null, dek }, isCryptoReady: true })
            }
          } catch (e) {
            // Best-effort restore: if the stored DEK cannot be unwrapped,
            // the session falls back to a fresh login with re-derived keys.
            console.warn('Stored DEK could not be unwrapped during init', e)
          }
        }

        const restored = await authService.tryRestoreSession()
        if (!restored) {
          await get().logout()
        } else {
          try {
            const profile = await authService.getMe()
            set({ user: profile })
          } catch (e) {
            console.warn('Failed to fetch user profile', e)
          }
        }
      } catch {
        await get().logout()
      } finally {
        set({ isInitializing: false })
        _initPromise = null
      }
    })()

    return _initPromise
  },

  logout: async () => {
    const { cryptoState } = get()
    if (cryptoState.masterKey) cryptoState.masterKey.fill(0)
    if (cryptoState.dek) cryptoState.dek.fill(0)

    await tokenManager.clearAll()
    set({
      user: null,
      isAuthenticated: false,
      isCryptoReady: false,
      isInitializing: false,
      cryptoState: { masterKey: null, dek: null },
    })
  },
}))
