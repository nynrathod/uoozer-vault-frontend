import { defineConfig } from 'vitest/config'
import path from 'path'

// Minimal test configuration. The application's vite.config.ts carries
// browser-only plugins (worker resolution, tailwind); tests deliberately do
// not load them. Test files live next to the code they verify, matched by
// the include pattern below.
export default defineConfig({
  test: {
    environment: 'jsdom',
    include: ['src/**/*.test.ts'],
    globals: false,
  },
  resolve: {
    alias: {
      '@': path.resolve(__dirname, 'src'),
    },
  },
})
