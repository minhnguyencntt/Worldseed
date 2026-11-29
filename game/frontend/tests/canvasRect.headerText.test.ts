import { describe, expect, it } from 'vitest';
import { HEADER_TEXT_MIN_PX } from '../src/components/canvasRect';
import { fontSizes } from '../src/theme/fonts';

describe('header text minimum export', () => {
  it('HEADER_TEXT_MIN_PX equals the display md size — Given the canvasRect module, when HEADER_TEXT_MIN_PX is read, then it is exported and strictly equals fontSizes.display.md (16 px)', () => {
    expect(HEADER_TEXT_MIN_PX).toBe(fontSizes.display.md);
  });
});
