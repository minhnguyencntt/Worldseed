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
      'src/art/boyManifest.test.ts',
      'src/layout/**/*.test.{ts,tsx}',
      'src/components/**/*.test.{ts,tsx}',
      'src/phaser/**/*.test.{ts,tsx}',
    ],
  },
});
