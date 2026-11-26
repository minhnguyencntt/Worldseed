import { act, cleanup, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { ObjectOverlay } from '../src/components/ObjectOverlay';
import { sceneSpec } from '../src/runtime/content';
import { useGameStore } from '../src/store/gameStore';
import { useUiStore } from '../src/store/uiStore';

// The focused object is `bed` from the bundled bedroom scene (name "Bed", actions "Inspect" and "Search").
const BED_ID = 'bed';
const bedSpec = sceneSpec.objects.find((o) => o.id === BED_ID);
const CANVAS_LAYOUT = { left: 0, top: 0, zoom: 1, dpr: 1 };

describe('ObjectOverlay renders exactly one name label and one action group', () => {
  beforeEach(() => {
    useGameStore.getState().hydrate();
    useGameStore.getState().setFocusedObject(null);
    useUiStore.setState({ canvasLayout: CANVAS_LAYOUT });
  });

  // Vitest runs without globals, so RTL does not clean up on its own; unmount between tests so queries see one overlay.
  afterEach(() => {
    cleanup();
    useGameStore.getState().setFocusedObject(null);
    useUiStore.setState({ canvasLayout: undefined });
  });

  it('given the Bed object is focused, when the overlay renders, then it shows one label reading Bed and one action group with two buttons', () => {
    expect(bedSpec).toBeDefined();
    expect(bedSpec!.name).toBe('Bed');
    expect(bedSpec!.actions).toHaveLength(2);

    render(<ObjectOverlay />);
    act(() => {
      useGameStore.getState().setFocusedObject(BED_ID);
    });

    const labels = screen.getAllByTestId('object-label');
    expect(labels).toHaveLength(1);
    // The plaque renders the name upper-cased, so the label text is BED.
    expect(labels[0].textContent).toBe('BED');

    const groups = screen.getAllByTestId('object-actions');
    expect(groups).toHaveLength(1);
    expect(within(groups[0]).getAllByRole('button')).toHaveLength(2);
  });
});
