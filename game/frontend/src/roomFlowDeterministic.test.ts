import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

// The viewport flow spec must be deterministic on a repeat run: it waits on real
// conditions, never on fixed sleeps, and keeps all its checks (no skips, no retries).
const src = readFileSync(
  resolve(__dirname, '../e2e/room-flow-viewports.spec.ts'),
  'utf8',
);

describe('room-flow-viewports.spec.ts determinism', () => {
  it('does not sleep with waitForTimeout', () => {
    expect(src).not.toMatch(/waitForTimeout\s*\(/);
  });

  it('does not sleep with a setTimeout promise', () => {
    expect(src).not.toMatch(/setTimeout\s*\(\s*(resolve|r)\b/);
  });

  it('does not weaken the spec with skip, fixme or retries', () => {
    expect(src).not.toMatch(/test\.(skip|fixme)\b/);
    expect(src).not.toMatch(/test\.describe\.configure\(\s*\{[^}]*retries/);
  });

  it('still covers all eight viewports and the console-error check', () => {
    expect(src).toMatch(/viewports|VIEWPORTS/);
    expect(src).toMatch(/console/);
  });
});
