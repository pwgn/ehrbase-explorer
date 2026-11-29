import { defineConfig } from 'vitest/config'

// Separate from vite.config.ts, so tests don't load the dev server's proxy.
export default defineConfig({
  test: {
    include: ['src/**/*.test.ts'],
    environment: 'node',
  },
})
