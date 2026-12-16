import { apiClient } from '@services/api/client'
import type { VaultSeal } from '@lib/crypto'

/**
 * Generic transport for zero-knowledge feature sync (notes today, chat or
 * other workspaces later). Records travel as *envelopes*: a sealed blob
 * holding everything private plus the small set of non-sensitive fields the
 * server needs to list, order and trash items. The engine owns transport,
 * offline mirroring and conflict signalling so each feature only supplies
 * its seal/open mapping.
 */

export interface SealedEnvelopeBase {
  id: string
  sealed: VaultSeal | null
  createdAt: string
  updatedAt: string
  revision: number
}

export interface SealedSyncConfig {
  /** API resource path, e.g. `notes`. Endpoints: `GET /{path}`, `POST /{path}/batch`. */
  resourcePath: string
  /** localStorage key for the offline mirror. */
  mirrorKey: string
  /** Response field that carries the envelope list (defaults to `notes`). */
  listField?: string
}

/** Thrown when the server rejects a push because another device is ahead. */
export class SealedSyncConflictError extends Error {
  readonly resourcePath: string

  constructor(resourcePath: string, message = 'The server has newer data for this account.') {
    super(message)
    this.name = 'SealedSyncConflictError'
    // Plain field assignment (NOT a constructor parameter property): the
    // project compiles with `erasableSyntaxOnly`, where TypeScript-only
    // parameter properties are rejected (TS1294).
    this.resourcePath = resourcePath
  }
}

function isConflict(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'response' in error &&
    (error as { response?: { status?: number } }).response?.status === 409
  )
}

export interface SealedSyncClient<TEnvelope extends SealedEnvelopeBase> {
  /** Fetches every envelope the server holds for the account. */
  fetchAll(): Promise<TEnvelope[]>
  /** Pushes changed envelopes and removed ids; throws on revision conflict. */
  pushBatch(changed: TEnvelope[], removed: string[]): Promise<void>
  /** Reads the offline mirror (empty when unavailable). */
  readMirror(): unknown[]
}

export function createSealedSyncClient<TEnvelope extends SealedEnvelopeBase>(
  config: SealedSyncConfig
): SealedSyncClient<TEnvelope> {
  const { resourcePath, mirrorKey, listField = 'notes' } = config

  return {
    async fetchAll() {
      const { data } = await apiClient.get<Record<string, TEnvelope[]>>(`/api/v1/${resourcePath}`)
      return data[listField] ?? []
    },

    async pushBatch(changed, removed) {
      try {
        await apiClient.post(`/api/v1/${resourcePath}/batch`, { changed, removed })
      } catch (error) {
        if (isConflict(error)) {
          throw new SealedSyncConflictError(resourcePath)
        }
        throw error
      }
    },

    readMirror() {
      try {
        const raw = localStorage.getItem(mirrorKey)
        if (!raw) return []
        const parsed = JSON.parse(raw) as { items?: unknown[] }
        return parsed.items ?? []
      } catch {
        return []
      }
    },
  }
}

/** Persists an opaque mirror snapshot; quota failures stay silent. */
export function writeSealedMirror(mirrorKey: string, items: unknown[]): void {
  try {
    localStorage.setItem(mirrorKey, JSON.stringify({ version: 1, items }))
  } catch {
    /* the mirror is an optimization and must never surface errors */
  }
}
