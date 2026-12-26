import { defineConfig, type Plugin } from 'vite'
import react from '@vitejs/plugin-react-swc'
import tailwindcss from '@tailwindcss/vite'
import { VitePWA } from 'vite-plugin-pwa'
import path from 'path'
import fs from 'fs'
import { createRequire } from 'module'
import { APP_CONFIG, SITE_HOST } from './src/config/app.ts'
import { PALETTE } from './src/config/design-tokens.ts'

const require = createRequire(import.meta.url)

// ─── Walk up from a file until we find a package.json with matching name ───
function findPackageRoot(entryFile: string, packageName: string): string {
  let dir = path.dirname(entryFile)
  while (dir !== path.parse(dir).root) {
    const pkgJsonPath = path.join(dir, 'package.json')
    if (fs.existsSync(pkgJsonPath)) {
      try {
        const pkg = JSON.parse(fs.readFileSync(pkgJsonPath, 'utf-8'))
        if (pkg.name === packageName) return dir
      } catch {
        /* ignore */
      }
    }
    dir = path.dirname(dir)
  }
  throw new Error(`Could not find root for ${packageName}`)
}

// ─── Auto-detect libsodium.mjs without touching restricted exports ─────────
function findLibsodiumMjs(): string {
  // 1. Try resolving libsodium directly (main entry is always exported)
  try {
    const sodiumMain = require.resolve('libsodium')
    const sodiumRoot = findPackageRoot(sodiumMain, 'libsodium')
    const candidate = path.join(sodiumRoot, 'dist', 'modules-esm', 'libsodium.mjs')
    if (fs.existsSync(candidate)) return candidate
  } catch {
    /* ignore */
  }

  // 2. Resolve libsodium-wrappers, then look for sibling/hoisted libsodium
  try {
    const wrappersMain = require.resolve('libsodium-wrappers')
    const wrappersRoot = findPackageRoot(wrappersMain, 'libsodium-wrappers')

    // 2a. Hoisted (same node_modules level)
    const hoisted = path.resolve(
      wrappersRoot,
      '..',
      'libsodium',
      'dist',
      'modules-esm',
      'libsodium.mjs'
    )
    if (fs.existsSync(hoisted)) return hoisted

    // 2b. Nested inside libsodium-wrappers' own node_modules
    const nested = path.join(
      wrappersRoot,
      'node_modules',
      'libsodium',
      'dist',
      'modules-esm',
      'libsodium.mjs'
    )
    if (fs.existsSync(nested)) return nested
  } catch {
    /* ignore */
  }

  throw new Error(
    'Could not find libsodium/dist/modules-esm/libsodium.mjs. ' +
      'Please ensure both libsodium and libsodium-wrappers are installed.'
  )
}

const LIBSODIUM_MJS = findLibsodiumMjs()

// ─── PWA identity, derived from the app's own config (single source) ─────
const APP_SHORT_NAME = APP_CONFIG.name.split(/\s+/)[0] ?? APP_CONFIG.name

const SITE_APEX = `.${SITE_HOST.split('.').slice(1).join('.')}`

// ─── iOS home-screen tags the manifest cannot express ────────────────────
function injectPwaMetaTags(): Plugin {
  return {
    name: 'inject-pwa-meta-tags',
    apply: 'build',
    transformIndexHtml() {
      return [
        {
          tag: 'link',
          attrs: { rel: 'apple-touch-icon', href: '/apple-touch-icon.png' },
          injectTo: 'head',
        },
        {
          tag: 'meta',
          attrs: { name: 'apple-mobile-web-app-capable', content: 'yes' },
          injectTo: 'head',
        },
        {
          tag: 'meta',
          attrs: { name: 'apple-mobile-web-app-title', content: APP_CONFIG.name },
          injectTo: 'head',
        },
        {
          tag: 'meta',
          attrs: { name: 'apple-mobile-web-app-status-bar-style', content: 'default' },
          injectTo: 'head',
        },
      ]
    },
  }
}

export default defineConfig({
  resolve: {
    // Native Vite 8 support for the `@/*` alias declared in tsconfig.app.json
    tsconfigPaths: true,
  },
  plugins: [
    // ─── Redirect libsodium-wrappers' relative import to the ESM build ────
    {
      name: 'fix-libsodium-wrappers',
      enforce: 'pre',
      resolveId(source, importer) {
        if (source === './libsodium.mjs' && importer?.includes('libsodium-wrappers')) {
          return LIBSODIUM_MJS
        }
      },
    },
    // ──────────────────────────────────────────────────────────────────────
    react(),
    tailwindcss(),
    // ─── Progressive Web App: installable, offline app shell ────────────
    // Precache covers the built shell only (hash-revisioned by Workbox).
    // No runtimeCaching routes are registered, so API responses and
    // presigned R2 ciphertext never enter cache storage.
    VitePWA({
      registerType: 'autoUpdate',
      injectRegister: 'auto',
      manifest: {
        id: '/',
        name: APP_CONFIG.name,
        short_name: APP_SHORT_NAME,
        description: APP_CONFIG.description,
        lang: 'en',
        dir: 'ltr',
        start_url: '/',
        scope: '/',
        display: 'standalone',
        theme_color: PALETTE.page,
        background_color: PALETTE.page,
        icons: [
          { src: '/pwa-192x192.png', sizes: '192x192', type: 'image/png' },
          { src: '/pwa-512x512.png', sizes: '512x512', type: 'image/png' },
          {
            src: '/pwa-512x512-masked.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'maskable',
          },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,svg,png,ico,webmanifest,woff,woff2,wasm}'],
        navigateFallback: 'index.html',
        navigateFallbackDenylist: [/^\/api\//],
        cleanupOutdatedCaches: true,
        clientsClaim: true,
        skipWaiting: true,
        maximumFileSizeToCacheInBytes: 5 * 1024 * 1024,
      },
      devOptions: {
        enabled: false,
      },
    }),
    injectPwaMetaTags(),
  ],
  server: {
    host: true,
    allowedHosts: [SITE_APEX, 'localhost'],
    proxy: {
      '/api': {
        target: 'http://localhost:8080',
        changeOrigin: true,
      },
    },
  },
  preview: {
    allowedHosts: [SITE_APEX, 'localhost'],
  },
  optimizeDeps: {
    exclude: ['libsodium-wrappers', 'libsodium'],
  },
  worker: {
    format: 'es',
  },
  build: {
    target: 'es2023',
    sourcemap: true,
    rollupOptions: {
      input: {
        main: path.resolve(__dirname, 'index.html'),
        preview: path.resolve(__dirname, 'preview.html'),
      },
      output: {
        manualChunks(id) {
          if (id.includes('node_modules')) {
            // The emoji catalog loads on first picker open — its own chunk,
            // never on the page's critical path.
            if (id.includes('emoji-picker-react')) {
              return 'emoji-data'
            }

            // Core React stuff
            if (
              id.includes('react') ||
              id.includes('react-dom') ||
              id.includes('react-router-dom') ||
              id.includes('scheduler')
            ) {
              return 'vendor'
            }

            // Crypto & Workers (Keep them isolated so they load in the background!)
            if (id.includes('libsodium') || id.includes('hash-wasm') || id.includes('comlink')) {
              return 'crypto'
            }
            if (id.includes('pdfjs-dist') || id.includes('react-pdf')) {
              return 'pdf'
            }

            // Data fetching & Forms
            if (id.includes('@tanstack/react-query')) {
              return 'query'
            }
            if (
              id.includes('react-hook-form') ||
              id.includes('zod') ||
              id.includes('@hookform/resolvers')
            ) {
              return 'form'
            }

            // UI Libraries (Radix, Lucide)
            if (id.includes('lucide-react') || id.includes('@radix-ui')) {
              return 'ui'
            }

            // Axios and other utilities
            if (id.includes('axios')) {
              return 'network'
            }
          }
        },
      },
    },
  },
})
