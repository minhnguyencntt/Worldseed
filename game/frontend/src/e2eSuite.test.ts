import { describe, it, expect } from 'vitest';
import { spawnSync } from 'node:child_process';
import { resolve } from 'node:path';

const frontendDir = resolve(__dirname, '..');
const shell = process.platform === 'win32';

describe('full Playwright suite on a clean port', () => {
  it('frees port 5180, then npm run test:e2e exits 0 with every spec passing and no console errors', () => {
    const free = spawnSync('node', ['scripts/free-port.mjs', '5180'], {
      cwd: frontendDir,
      encoding: 'utf8',
      shell,
    });
    expect(free.status, `${free.stdout}${free.stderr}`).toBe(0);

    const run = spawnSync('npm', ['run', 'test:e2e'], {
      cwd: frontendDir,
      encoding: 'utf8',
      shell,
      maxBuffer: 64 * 1024 * 1024,
      env: { ...process.env, CI: '', FORCE_COLOR: '0' },
    });
    const output = `${run.stdout ?? ''}${run.stderr ?? ''}`;
    expect(run.error, output).toBeUndefined();
    expect(run.status, output).toBe(0);
    expect(output, output).toMatch(/\d+ passed/);
    expect(output, output).not.toMatch(/\d+ failed/);
    expect(output, output).not.toMatch(/\d+ flaky/);
    expect(output, output).not.toMatch(/\d+ skipped/);
    expect(output, output).not.toMatch(/Console errors?:|console\.error|pageerror/i);
  }, 1_800_000);
});
