// @vitest-environment node
import { describe, it, expect, afterEach } from 'vitest';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const scriptPath = resolve(__dirname, '../scripts/verify.mjs');
const tmpRoots: string[] = [];

function makeRoot(): string {
  const dir = mkdtempSync(join(tmpdir(), 'verify-vite-'));
  tmpRoots.push(dir);
  return dir;
}

async function loadVerify(): Promise<{ clearViteCache: (root: string) => unknown }> {
  return import(/* @vite-ignore */ pathToFileURL(scriptPath).href);
}

afterEach(() => {
  for (const d of tmpRoots.splice(0)) rmSync(d, { recursive: true, force: true });
});

describe('verify clears the Vite dependency cache', () => {
  it('removes a stale node_modules/.vite/deps folder', async () => {
    const root = makeRoot();
    const deps = join(root, 'node_modules', '.vite', 'deps');
    mkdirSync(deps, { recursive: true });
    writeFileSync(join(deps, 'stale.js'), 'x');
    const { clearViteCache } = await loadVerify();
    clearViteCache(root);
    expect(existsSync(join(root, 'node_modules', '.vite'))).toBe(false);
  });

  it('keeps the rest of node_modules', async () => {
    const root = makeRoot();
    mkdirSync(join(root, 'node_modules', '.vite', 'deps'), { recursive: true });
    mkdirSync(join(root, 'node_modules', 'pkg'), { recursive: true });
    writeFileSync(join(root, 'node_modules', 'pkg', 'index.js'), 'x');
    const { clearViteCache } = await loadVerify();
    clearViteCache(root);
    expect(existsSync(join(root, 'node_modules', 'pkg', 'index.js'))).toBe(true);
  });

  it('does not fail when the folder is missing', async () => {
    const root = makeRoot();
    const { clearViteCache } = await loadVerify();
    expect(() => clearViteCache(root)).not.toThrow();
    mkdirSync(join(root, 'node_modules'));
    expect(() => clearViteCache(root)).not.toThrow();
  });

  it('resolves against the given frontend directory, not the working directory', async () => {
    const root = makeRoot();
    const other = makeRoot();
    mkdirSync(join(root, 'node_modules', '.vite', 'deps'), { recursive: true });
    mkdirSync(join(other, 'node_modules', '.vite', 'deps'), { recursive: true });
    const { clearViteCache } = await loadVerify();
    const before = process.cwd();
    process.chdir(other);
    try {
      clearViteCache(root);
    } finally {
      process.chdir(before);
    }
    expect(existsSync(join(root, 'node_modules', '.vite'))).toBe(false);
    expect(existsSync(join(other, 'node_modules', '.vite'))).toBe(true);
  });

  it('main clears the cache before the first command runs', () => {
    const src = readFileSync(scriptPath, 'utf8');
    const mainAt = src.indexOf('export function main');
    const body = src.slice(mainAt);
    const clearAt = body.indexOf('clearViteCache(');
    const runAt = body.indexOf('run(p.command');
    expect(clearAt).toBeGreaterThan(-1);
    expect(runAt).toBeGreaterThan(-1);
    expect(clearAt).toBeLessThan(runAt);
  });
});
