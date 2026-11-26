// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';

// The placement rule must not reach the stores. These factories throw if the module graph touches them.
vi.mock('../src/store/gameStore', () => {
  throw new Error('store touched');
});
vi.mock('../src/store/uiStore', () => {
  throw new Error('store touched');
});

import { storyPanelPlacement } from '../src/layout/storyPanelPlacement';

describe('storyPanelPlacement placement boundary (REQ-SG2-4)', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('storyPanelPlacement picks docked at 640 and above, bottom-sheet below', () => {
    // Given the docked boundary is 640 CSS pixels wide,
    // when storyPanelPlacement is called at widths 640, 1280, 639 and 375 with height 800,
    // then 640 and 1280 are docked and 639 and 375 are bottom-sheet.
    expect(storyPanelPlacement(640, 800).kind).toBe('docked');
    expect(storyPanelPlacement(1280, 800).kind).toBe('docked');
    expect(storyPanelPlacement(639, 800).kind).toBe('bottom-sheet');
    expect(storyPanelPlacement(375, 800).kind).toBe('bottom-sheet');
  });

  it('bottom sheet at 375x812 is 56 collapsed and at most 365 expanded', () => {
    // Given a 375 x 812 viewport,
    // when storyPanelPlacement is called,
    // then the bottom sheet collapses to 56px and expands to at most 365px.
    const s = storyPanelPlacement(375, 812);
    expect(s.kind).toBe('bottom-sheet');
    if (s.kind !== 'bottom-sheet') throw new Error('expected bottom-sheet');
    expect(s.collapsedHeight).toBe(56);
    expect(s.expandedHeight).toBeLessThanOrEqual(365);
  });

  it('storyPanelPlacement reads only width and height', () => {
    // Given the module is loaded with the stores mocked to throw and the DOM globals removed,
    // when storyPanelPlacement is called with explicit numbers,
    // then it takes exactly two parameters, returns the same result as before the stubs,
    // and never touches the document, the window or the stores.
    const before = storyPanelPlacement(375, 812);

    vi.stubGlobal('document', undefined);
    vi.stubGlobal('window', undefined);

    expect(storyPanelPlacement.length).toBe(2);
    expect(storyPanelPlacement(375, 812)).toEqual(before);
    expect(storyPanelPlacement(1280, 800)).toEqual({ kind: 'docked' });
  });
});
