import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import config from '../vite.config';

// Dev-server contract: phaser is pre-bundled fresh and a forced start is one script away.
const root = resolve(__dirname, '..');

describe('dev server start config', () => {
  it('lists phaser in optimizeDeps.include so it is pre-bundled', () => {
    expect(config.optimizeDeps?.include).toContain('phaser');
  });

  it('keeps the dev server on port 5180', () => {
    expect(config.server?.port).toBe(5180);
    expect(config.server?.strictPort).toBe(true);
  });

  it('has a dev:force script that clears the vite cache and forces re-optimisation on 5180', () => {
    const pkg = JSON.parse(readFileSync(resolve(root, 'package.json'), 'utf8'));
    const script: string = pkg.scripts['dev:force'];
    expect(script).toBeTruthy();
    expect(script).toContain('rm -rf node_modules/.vite');
    expect(script).toContain('--force');
    expect(script).toMatch(/--port(=|\s+)5180/);
  });
});
