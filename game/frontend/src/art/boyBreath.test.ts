// Unit tests for the idle breath (REQ-169): BREATH is at least 2, and idle frame 1 is frame 0
// with IDLE_TORSO_HEAD_ROWS moved up by BREATH. boyFrame is pure, so nothing is mocked.

import { describe, it, expect } from 'vitest';
import { BREATH, IDLE_TORSO_HEAD_ROWS, boyFrame } from './boy';
import type { Grid } from './types';

// Expected idle frame 1 from the spec: a copy of frame 0 where each row r in rows is written to row r - by.
// Rows not written to keep their frame 0 content.
function shiftUp(frame0: Grid, rows: readonly number[], by: number): Grid {
  const expected = frame0.map((row) => row.slice());
  for (const r of rows) expected[r - by] = frame0[r].slice();
  return expected;
}

describe('idle breath', () => {
  it('BREATH is at least 2 rows', () => {
    // Given the exported BREATH constant,
    // When its value is read,
    // Then it is at least 2, so the breath is visible.
    expect(BREATH).toBeGreaterThanOrEqual(2);
  });

  it('idle frame 1 equals frame 0 with IDLE_TORSO_HEAD_ROWS moved up by BREATH', () => {
    // Given idle frame 0 and idle frame 1 from boyFrame('idle'),
    // When frame 0 is shifted up by BREATH in the IDLE_TORSO_HEAD_ROWS,
    // Then the shifted grid equals idle frame 1 exactly.
    const [frame0, frame1] = boyFrame('idle');
    expect(frame1).toEqual(shiftUp(frame0, IDLE_TORSO_HEAD_ROWS, BREATH));
  });

  it('idle frame 1 differs from frame 0 so the breath can be seen', () => {
    // Given idle frame 0 and idle frame 1,
    // When they are compared,
    // Then they are not equal.
    const [frame0, frame1] = boyFrame('idle');
    expect(frame1).not.toEqual(frame0);
  });
});
