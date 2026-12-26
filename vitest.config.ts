import { defineConfig } from 'vitest/config'
import path from 'path'

// Vitest config for the Uoozer frontend suite.
// - jsdom: the store/transport tests exercise localStorage, matchMedia and
//   the visual viewport (jsdom is a devDependency for exactly this).
// - The `@/*` alias mirrors tsconfig.app.json, which vite.config.ts relies
//   on at runtime via native tsconfigPaths resolution.
export default defineConfig({
  resolve: {
    alias: {
      '@': path.resolve(__dirname, 'src'),
    },
  },
  test: {
    environment: 'jsdom',
    include: ['src/**/*.{test,test.ts,test.tsx}'],
  },
})
