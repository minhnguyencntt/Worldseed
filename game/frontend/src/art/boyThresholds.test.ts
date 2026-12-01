import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const e2eDir = join(__dirname, '..', '..', 'e2e');

type Counts = { tunic: number; brown: number; opaque: number };
const measurements = JSON.parse(
  readFileSync(join(e2eDir, 'boy-measurements.json'), 'utf8'),
) as Record<string, Counts>;

const spec = readFileSync(join(e2eDir, 'boy-consistency.spec.ts'), 'utf8');

function threshold(name: string): number {
  const m = spec.match(new RegExp(`const\\s+${name}\\s*=\\s*(\\d+)\\s*;`));
  if (!m) throw new Error(`${name} not found in boy-consistency.spec.ts`);
  return Number(m[1]);
}

const smallest = (key: 'tunic' | 'brown') =>
  Math.min(...Object.values(measurements).map((c) => c[key]));

describe('boy-consistency thresholds follow the measured counts', () => {
  it('MIN_TUNIC_PIXELS is 40-60% of the smallest measured tunic count', () => {
    const min = smallest('tunic');
    const t = threshold('MIN_TUNIC_PIXELS');
    expect(t).toBeGreaterThanOrEqual(min * 0.4);
    expect(t).toBeLessThanOrEqual(min * 0.6);
  });

  it('MIN_BROWN_PIXELS is 40-60% of the smallest measured brown count', () => {
    const min = smallest('brown');
    const t = threshold('MIN_BROWN_PIXELS');
    expect(t).toBeGreaterThanOrEqual(min * 0.4);
    expect(t).toBeLessThanOrEqual(min * 0.6);
  });
});
