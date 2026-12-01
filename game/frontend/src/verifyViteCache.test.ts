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

const STALE_FAILED_RECORD =
  '# Verification\n\n## Vitest\n\n- Command: `npx vitest run`\n- Exit code: 1\n- Passed: 300 passed, 18 failed\n- Console errors: none reported\n';

describe('verify does not block on its own stale record', () => {
  it('the vitest step skips the check of the existing VERIFICATION.md', async () => {
    const mod = (await loadVerify()) as unknown as {
      buildPlan: () => { title: string; command: string; kind: string }[];
    };
    const root = makeRoot();
    writeFileSync(join(root, 'VERIFICATION.md'), STALE_FAILED_RECORD);
    const step = mod.buildPlan().find((p) => p.kind === 'vitest');
    expect(step).toBeDefined();
    expect(step!.command).toMatch(/vitest run/);
    expect(step!.command).toMatch(/--exclude[ =]\S*verificationReal/);
  });

  it('runs the record check again after the new record is written', async () => {
    const mod = (await loadVerify()) as unknown as {
      buildPlan: () => { title: string; command: string; kind: string }[];
      recordCheckCommand: () => string;
    };
    expect(mod.recordCheckCommand()).toMatch(/vitest run\s+\S*verificationReal/);
    const src = readFileSync(scriptPath, 'utf8');
    const body = src.slice(src.indexOf('export function main'));
    const writeAt = body.indexOf("writeFileSync(file");
    const checkAt = body.indexOf('recordCheckCommand()');
    expect(writeAt).toBeGreaterThan(-1);
    expect(checkAt).toBeGreaterThan(writeAt);
  });

  it('the record check is not one of the steps that run before the write', async () => {
    const mod = (await loadVerify()) as unknown as {
      buildPlan: () => { command: string }[];
    };
    for (const p of mod.buildPlan()) {
      expect(p.command).not.toMatch(/vitest run\s+\S*verificationReal/);
    }
  });

  it('the final check still fails the run on a real failure', () => {
    const src = readFileSync(scriptPath, 'utf8');
    const body = src.slice(src.indexOf('export function main'));
    expect(body.slice(body.indexOf('recordCheckCommand()'))).toMatch(/process\.exit(Code)?\b/);
  });
});

