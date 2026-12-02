import { configDefaults, defineConfig } from 'vitest/config';
import { suggestionsApiPlugin } from './server/suggestionsApi';

const runsE2eSuite = process.argv.some((arg) => arg.includes('e2eSuite'));

export default defineConfig({
  plugins: [suggestionsApiPlugin()],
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
    // Dialogue.test.ts has no jsdom docblock and must not be edited, so pick its environment here.
    environmentMatchGlobs: [['src/ui/Dialogue.test.ts', 'jsdom']],
    // Playwright specs live in e2e/ and run with `npm run test:e2e`.
    // e2eSuite.test.ts runs the whole Playwright suite (~2 min), so it only runs when
    // named explicitly: `npx vitest run src/e2eSuite.test.ts`. The plain unit run skips it.
    exclude: [
      ...configDefaults.exclude,
      'e2e/**',
      ...(runsE2eSuite ? [] : ['src/e2eSuite.test.ts']),
    ],
    // Its blocking spawnSync (>60 s) keeps the worker from answering vitest's RPC, which
    // reports a spurious "Timeout calling onTaskUpdate". Ignore that only for this
    // explicit run; every other run still reports unhandled errors.
    dangerouslyIgnoreUnhandledErrors: runsE2eSuite,
  },
});
