import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react-swc'
import tailwindcss from '@tailwindcss/vite'
import path from 'path'
import fs from 'fs'
import { createRequire } from 'module'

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
  ],
  server: {
    host: true,
    proxy: {
      '/api': {
        target: 'http://localhost:8080',
        changeOrigin: true,
      },
    },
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
