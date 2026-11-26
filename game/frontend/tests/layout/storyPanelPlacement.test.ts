import { describe, expect, it } from 'vitest';
import {
  BOTTOM_SHEET_COLLAPSED_HEIGHT,
  BOTTOM_SHEET_MAX_EXPANDED,
  DOCKED_MIN_WIDTH,
  storyPanelPlacement,
} from '../../src/layout/storyPanelPlacement';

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

describe('storyPanelPlacement sheet heights', () => {
  it('collapses the bottom sheet to 56 px at 375x812 (Given a 375x812 viewport, When placement is computed, Then collapsedHeight is 56)', () => {
    const p = storyPanelPlacement(375, 812);
    if (p.kind !== 'bottom-sheet') throw new Error('expected bottom-sheet');
    expect(p.collapsedHeight).toBe(56);
  });

  it('expands the bottom sheet to at most 365 px at 375x812 (Given a 375x812 viewport, When placement is computed, Then expandedHeight is at most 365 and exactly 365)', () => {
    const p = storyPanelPlacement(375, 812);
    if (p.kind !== 'bottom-sheet') throw new Error('expected bottom-sheet');
    expect(p.expandedHeight).toBeLessThanOrEqual(365);
    expect(p.expandedHeight).toBe(365);
  });

  it('expands the bottom sheet to 45 percent of height when that is under the cap (Given a 375x400 viewport, When placement is computed, Then expandedHeight is 180)', () => {
    const p = storyPanelPlacement(375, 400);
    if (p.kind !== 'bottom-sheet') throw new Error('expected bottom-sheet');
    expect(p.expandedHeight).toBe(180);
  });

  it('pins the sheet constants to 56 collapsed and 365 maximum expanded (Given the exported constants, Then BOTTOM_SHEET_COLLAPSED_HEIGHT is 56 and BOTTOM_SHEET_MAX_EXPANDED is 365)', () => {
    expect(BOTTOM_SHEET_COLLAPSED_HEIGHT).toBe(56);
    expect(BOTTOM_SHEET_MAX_EXPANDED).toBe(365);
  });
});
