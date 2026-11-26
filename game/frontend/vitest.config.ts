import { fileURLToPath, URL } from 'node:url';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: {
      '@game': fileURLToPath(new URL('../src', import.meta.url)),
    },
  },
  test: {
    environment: 'jsdom',
    setupFiles: ['./tests/setup.ts'],
    include: [
      'tests/**/*.test.{ts,tsx}',
      'src/theme/**/*.test.{ts,tsx}',
      'src/art/boy.test.ts',
      'src/art/boyManifest.test.ts',
      'src/art/boySheetManifest.test.ts',
      'src/art/boyBreath.test.ts',
    ],
  },
});
