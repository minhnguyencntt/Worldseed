import { configDefaults, defineConfig } from 'vitest/config';

export default defineConfig({
  server: {
    port: 5180,
    strictPort: true,
  },
  optimizeDeps: {
    // Pre-bundle phaser at startup so a stale cached bundle never 504s.
    include: ['phaser'],
  },
  preview: {
    port: 5180,
    strictPort: true,
  },
  test: {
    // Playwright specs live in e2e/ and run with `npm run test:e2e`.
    exclude: [...configDefaults.exclude, 'e2e/**'],
  },
});
