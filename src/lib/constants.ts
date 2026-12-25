export const APP_NAME = 'Uoozer Vault'
export const APP_VERSION = '0.1.0'

/* ── Domains ── uoozer.com is the umbrella domain for every Uoozer product.
   The files + notes app is hosted on the drive subdomain:
   drive.uoozer.com/files opens the Files workspace, drive.uoozer.com/notes
   opens the Notes workspace (ROUTES below). uoozer.com itself (the main
   product) comes later. */
export const APP_DOMAINS = {
  main: 'https://uoozer.com',
  www: 'https://www.uoozer.com',
  drive: 'https://drive.uoozer.com',
} as const

export const API_BASE_URL = import.meta.env.VITE_API_BASE_URL ?? ''
export const SSE_BASE_URL = import.meta.env.VITE_SSE_BASE_URL || ''
export const STORAGE_KEYS = {
  THEME: 'uoozer-theme',
  ACCESS_TOKEN: 'vault:access_token',
  REFRESH_TOKEN: 'vault:refresh_token',
  DEVICE_ID: 'vault:device_id',
  USER_EMAIL: 'vault:user_email',
  HAS_SESSION: 'vault:has_session',
} as const

export const UI_CONFIG = {
  COPY_FEEDBACK_MS: 2000,
  RENAME_SAVE_DELAY_MS: 600,
  DOUBLE_CLICK_THRESHOLD_MS: 220,
  PREVIEW_LOAD_DELAY_MS: 1500,
  REMOVE_ANIMATION_MS: 150,
  SEARCH_FOCUS_DELAY_MS: 50,
} as const

export const UPLOAD_CONFIG = {
  CHUNK_SIZE: 4 * 1024 * 1024, // 4MB
  MAX_CONCURRENT_UPLOADS: 6,
  RETRY_ATTEMPTS: 3,
  RETRY_DELAY_MS: 2000,
} as const

export const MOCK_URLS = {
  UNSPLASH_IMAGE:
    'https://images.unsplash.com/photo-1518770660439-4636190af475?q=80&w=2400&auto=format&fit=crop',
  DUMMY_PDF: 'https://www.w3.org/WAI/ER/tests/xhtml/testfiles/resources/pdf/dummy.pdf',
  SHARE_LINK_BASE: `${APP_DOMAINS.drive}/s/`,
} as const

export const FILE_TYPE_COLORS: Record<string, string> = {
  image: 'text-pink-500 bg-pink-500/10',
  video: 'text-rose-500 bg-rose-500/10',
  audio: 'text-amber-500 bg-amber-500/10',
  pdf: 'text-red-500 bg-red-500/10',
  archive: 'text-orange-500 bg-orange-500/10',
  code: 'text-emerald-500 bg-emerald-500/10',
  spreadsheet: 'text-green-500 bg-green-500/10',
  presentation: 'text-orange-500 bg-orange-500/10',
  document: 'text-blue-500 bg-blue-500/10',
  file: 'text-slate-500 bg-slate-500/10',
}

export const ROUTES = {
  HOME: '/',
  LOGIN: '/login',
  SIGNUP: '/signup',
  RECOVERY: '/recovery',
  UNLOCK: '/unlock',
  /* Files workspace lives at /files so drive.uoozer.com/files opens it
     directly (no /vault prefix). Notes already ride at /notes. */
  VAULT: '/files',
  VAULT_RECENT: '/files/recent',
  VAULT_STARRED: '/files/starred',
  VAULT_SHARED: '/files/shared',
  VAULT_PRIVATE: '/files/private',
  VAULT_TRASH: '/files/trash',
  VAULT_TRASH_FOLDER: '/files/trash/folder/:folderId',
  VAULT_FOLDER: '/files/folder/:folderId',
  NOTES: '/notes',
  NOTES_STARRED: '/notes/starred',
  NOTES_PINNED: '/notes/pinned',
  NOTES_TRASH: '/notes/trash',
  PASSWORDS: '/passwords',
  PASSWORDS_FAVORITES: '/passwords/favorites',
  PASSWORDS_TRASH: '/passwords/trash',
  SETTINGS: '/settings',
  DEVICES: '/devices',
  AUDIT_LOGS: '/audit-logs',
} as const

export const QUERY_KEYS = {
  AUTH: { ME: 'auth:me', SESSIONS: 'auth:sessions', DEVICES: 'auth:devices' },
  FILES: { LIST: 'files:list', DETAIL: 'files:detail', VERSIONS: 'files:versions' },
  FOLDERS: { LIST: 'folders:list', TREE: 'folders:tree', DETAIL: 'folders:detail' },
  UPLOAD: { PRESIGNED: 'upload:presigned' },
} as const

export const SSE_EVENTS = {
  FILE_CREATED: 'file:created',
  FILE_UPDATED: 'file:updated',
  FILE_DELETED: 'file:deleted',
  FOLDER_CREATED: 'folder:created',
  FOLDER_UPDATED: 'folder:updated',
  FOLDER_DELETED: 'folder:deleted',
  DEVICE_ADDED: 'device:added',
  DEVICE_REMOVED: 'device:removed',
  SESSION_REVOKED: 'session:revoked',
} as const

export const TOAST_DURATION = 4000
export const API_V1 = '/api/v1'

export const AUTH_ENDPOINTS = {
  PRELOGIN: '/api/v1/auth/prelogin',
  SIGNUP_INIT: '/api/v1/auth/signup/init',
  SIGNUP_COMPLETE: '/api/v1/auth/signup/complete',
  LOGIN: '/api/v1/auth/login',
  REFRESH: '/api/v1/auth/refresh',
  LOGOUT: '/api/v1/auth/logout',
  PASSWORD_CHANGE: '/api/v1/auth/password',
  DEVICES: '/api/v1/devices',
  SESSIONS: '/api/v1/devices/sessions',
  SYNC_EVENTS: '/api/v1/sync/events',
  OAUTH_INIT: (provider: string) => `/api/v1/auth/oauth/${provider}/init`,
  OAUTH_CALLBACK: (provider: string) => `/api/v1/auth/oauth/${provider}/callback`,
} as const
