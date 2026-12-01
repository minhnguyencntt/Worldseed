import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const frontendDir = path.resolve(here, '../..');
const scriptPath = path.join(frontendDir, 'scripts', 'clean-strays.mjs');

type CleanStrays = (roots: { repoRoot: string; frontendRoot: string }) => unknown;

async function loadCleanStrays(): Promise<CleanStrays> {
  // @ts-ignore the script is plain JS without type declarations
  const mod = await import('../../scripts/clean-strays.mjs');
  return mod.cleanStrays as CleanStrays;
}

let tmp: string;
let repoRoot: string;
let frontendRoot: string;

function touch(rel: string) {
  const p = path.join(tmp, rel);
  fs.mkdirSync(path.dirname(p), { recursive: true });
  fs.writeFileSync(p, 'x');
  return p;
}

beforeEach(() => {
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'clean-strays-'));
  repoRoot = tmp;
  frontendRoot = path.join(tmp, 'game', 'frontend');
  fs.mkdirSync(frontendRoot, { recursive: true });
});

afterEach(() => {
  fs.rmSync(tmp, { recursive: true, force: true });
});

describe('clean-strays', () => {
  it('exports cleanStrays and the script file exists', async () => {
    expect(fs.existsSync(scriptPath)).toBe(true);
    expect(typeof (await loadCleanStrays())).toBe('function');
  });

  it('deletes PNGs in the repo root and sparkle-*.png in the frontend dir', async () => {
    const rootPngs = [touch('font-1366x768.png'), touch('before.png')];
    const sparkles = [
      touch('game/frontend/sparkle-320x568.png'),
      touch('game/frontend/sparkle-reduced.png'),
    ];
    const cleanStrays = await loadCleanStrays();
    await cleanStrays({ repoRoot, frontendRoot });
    for (const p of [...rootPngs, ...sparkles]) expect(fs.existsSync(p)).toBe(false);
  });

  it('leaves e2e/screenshots and src/art untouched', async () => {
    const protectedFiles = [
      touch('game/frontend/e2e/screenshots/start-320x568.png'),
      touch('game/frontend/e2e/screenshots/sparkle-x.png'),
      touch('game/frontend/src/art/hero.png'),
      touch('game/frontend/src/art/sparkle-1.png'),
    ];
    touch('stray.png');
    const cleanStrays = await loadCleanStrays();
    await cleanStrays({ repoRoot, frontendRoot });
    for (const p of protectedFiles) {
      expect(fs.existsSync(p)).toBe(true);
      expect(fs.readFileSync(p, 'utf8')).toBe('x');
    }
  });

  it('does not recurse and keeps non-matching files', async () => {
    const keep = [
      touch('README.md'),
      touch('notes.txt'),
      touch('other/nested.png'),
      touch('game/other.png'),
      touch('game/frontend/logo.png'),
      touch('game/frontend/sparkle.txt'),
      touch('game/frontend/src/sparkle-nested.png'),
      touch('game/frontend/public/sparkle-public.png'),
    ];
    const cleanStrays = await loadCleanStrays();
    await cleanStrays({ repoRoot, frontendRoot });
    for (const p of keep) expect(fs.existsSync(p)).toBe(true);
  });

  it('is safe to run twice and on a tree with no strays', async () => {
    const cleanStrays = await loadCleanStrays();
    await cleanStrays({ repoRoot, frontendRoot });
    touch('a.png');
    await cleanStrays({ repoRoot, frontendRoot });
    await cleanStrays({ repoRoot, frontendRoot });
    expect(fs.existsSync(path.join(tmp, 'a.png'))).toBe(false);
  });
});

describe('package.json wiring', () => {
  it('defines clean:strays and runs it as pretest', () => {
    const pkg = JSON.parse(fs.readFileSync(path.join(frontendDir, 'package.json'), 'utf8'));
    expect(pkg.scripts['clean:strays']).toBe('node scripts/clean-strays.mjs');
    expect(pkg.scripts.pretest).toBe('npm run clean:strays');
  });
});
