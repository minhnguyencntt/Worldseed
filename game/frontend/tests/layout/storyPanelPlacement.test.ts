import { describe, expect, it } from 'vitest';
import { DOCKED_MIN_WIDTH, storyPanelPlacement } from '../../src/layout/storyPanelPlacement';

describe('storyPanelPlacement kind', () => {
  it('uses a docked story panel at exactly 640 px wide (Given a 640 px viewport, When placement is computed, Then kind is docked)', () => {
    expect(storyPanelPlacement(640, 800).kind).toBe('docked');
  });

  it('uses a docked story panel at 1280 px wide (Given a 1280 px viewport, When placement is computed, Then kind is docked)', () => {
    expect(storyPanelPlacement(1280, 800).kind).toBe('docked');
  });

  it('uses a bottom sheet at 639 px wide, one pixel below the boundary (Given a 639 px viewport, When placement is computed, Then kind is bottom-sheet)', () => {
    expect(storyPanelPlacement(639, 800).kind).toBe('bottom-sheet');
  });

  it('uses a bottom sheet on a 375 px phone viewport (Given a 375 px viewport, When placement is computed, Then kind is bottom-sheet)', () => {
    expect(storyPanelPlacement(375, 812).kind).toBe('bottom-sheet');
  });

  it('sets the docked breakpoint to 640 px (Given the exported constant, Then DOCKED_MIN_WIDTH equals 640)', () => {
    expect(DOCKED_MIN_WIDTH).toBe(640);
  });
});
