import { describe, expect, it } from 'vitest';
import { HEADER_TEXT_MIN_PX } from '../src/components/canvasRect';

describe('header text minimum export', () => {
  it('HEADER_TEXT_MIN_PX equals 14 — Given the canvasRect module, when HEADER_TEXT_MIN_PX is read, then it is exported and strictly equals 14', () => {
    expect(HEADER_TEXT_MIN_PX).toBe(14);
  });
});
