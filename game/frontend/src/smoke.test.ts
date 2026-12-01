import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const root = resolve(__dirname, '..');
const read = (file: string) => readFileSync(resolve(root, file), 'utf8');

describe('scaffold smoke test', () => {
  it('has a package.json with the scripts and dependencies', () => {
    const pkg = JSON.parse(read('package.json'));
    expect(pkg.scripts.dev).toContain('vite');
    expect(pkg.scripts.build).toContain('vite build');
    expect(pkg.scripts.test).toContain('vitest');
    const deps = { ...pkg.dependencies, ...pkg.devDependencies };
    for (const name of ['phaser', 'vite', 'typescript', 'vitest', '@playwright/test']) {
      expect(deps, name).toHaveProperty(name);
    }
    expect(String(deps.phaser)).toMatch(/3\./);
  });

  it('serves Vite on port 5180 with strictPort', () => {
    const config = read('vite.config.ts');
    expect(config).toMatch(/port:\s*5180/);
    expect(config).toMatch(/strictPort:\s*true/);
  });

  it('keeps Vitest and Playwright specs apart', () => {
    expect(read('vite.config.ts')).toMatch(/exclude[\s\S]*e2e/);
    expect(existsSync(resolve(root, 'playwright.config.ts'))).toBe(true);
    expect(read('playwright.config.ts')).toMatch(/5180/);
  });

  it('uses strict TypeScript', () => {
    const tsconfig = read('tsconfig.json');
    expect(tsconfig).toMatch(/"strict":\s*true/);
  });

  it('boots a Phaser game from src/main.ts', () => {
    const main = read('src/main.ts');
    expect(main).toMatch(/from ['"]phaser['"]/);
    expect(main).toMatch(/new Phaser\.Game\(/);
  });
});
