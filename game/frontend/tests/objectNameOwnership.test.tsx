import { act, cleanup, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { ObjectOverlay } from '../src/components/ObjectOverlay';
import { StoryPanel } from '../src/components/StoryPanel';
import { sceneSpec } from '../src/runtime/content';
import { useGameStore } from '../src/store/gameStore';
import { useUiStore } from '../src/store/uiStore';

// The focused object is `bed` from the bundled bedroom scene, named "Bed".
const BED_ID = 'bed';
const bedSpec = sceneSpec.objects.find((o) => o.id === BED_ID);
const CANVAS_LAYOUT = { left: 0, top: 0, zoom: 1, dpr: 1 };
// ObjectOverlay draws the name upper-cased ("BED"), so the name matcher ignores case but still requires the whole text to be the name.
const BED_NAME = /^bed$/i;

describe('object name label is drawn only by ObjectOverlay', () => {
  beforeEach(() => {
    useGameStore.getState().hydrate();
    useGameStore.getState().setFocusedObject(null);
    useUiStore.setState({ canvasLayout: CANVAS_LAYOUT });
  });

  // Vitest runs without globals, so RTL does not clean up on its own; unmount between tests so queries see one owner.
  afterEach(() => {
    cleanup();
    useGameStore.getState().setFocusedObject(null);
    useUiStore.setState({ canvasLayout: undefined });
  });

  it('given the Bed object is focused with dialogue showing, when StoryPanel renders alone, then no element reads Bed', () => {
    expect(bedSpec).toBeDefined();
    expect(bedSpec!.name).toBe('Bed');

    act(() => {
      useGameStore.getState().setFocusedObject(BED_ID);
    });
    render(<StoryPanel />);

    // The dialogue text is shown in the panel, so the panel is rendering its dialogue.
    expect(screen.getByText(/I don't know what to do next/)).toBeTruthy();
    expect(screen.queryByText(BED_NAME)).toBeNull();
  });

  it('given the Bed object is focused with dialogue showing, when StoryPanel and ObjectOverlay render together, then the name Bed appears exactly once', () => {
    act(() => {
      useGameStore.getState().setFocusedObject(BED_ID);
    });
    render(
      <>
        <StoryPanel />
        <ObjectOverlay />
      </>,
    );

    expect(screen.getByText(/I don't know what to do next/)).toBeTruthy();
    expect(screen.getAllByText(BED_NAME)).toHaveLength(1);
  });
});
