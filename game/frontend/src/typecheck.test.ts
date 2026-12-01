import { describe, it, expect } from 'vitest';
import { spawnSync } from 'node:child_process';
import { resolve } from 'node:path';

const frontendDir = resolve(__dirname, '..');

describe('final tree type check', () => {
  it('tsc --noEmit exits with code 0 in game/frontend', () => {
    const result = spawnSync('npx', ['tsc', '--noEmit'], {
      cwd: frontendDir,
      encoding: 'utf8',
      shell: process.platform === 'win32',
    });
    const output = `${result.stdout ?? ''}${result.stderr ?? ''}`;
    expect(result.error, output).toBeUndefined();
    expect(output.trim(), output).toBe('');
    expect(result.status, output).toBe(0);
  }, 180_000);
});
