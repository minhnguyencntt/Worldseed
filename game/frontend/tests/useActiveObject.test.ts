import { act, cleanup, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// The event bus is mocked with a fresh in-memory bus so the hook talks to a controlled instance.
vi.mock('../src/phaser/events', async () => {
  const actual = await vi.importActual<typeof import('../src/phaser/events')>('../src/phaser/events');
  return { ...actual, phaserToReact: actual.createEventBus() };
});
vi.mock('../src/runtime/sfx', () => ({ play: vi.fn() }));

import { phaserToReact } from '../src/phaser/events';
import { useActiveObject } from '../src/lib/useActiveObject';
import { useGameStore } from '../src/store/gameStore';

// The walk-start signal the Act adds on the bus: an object click starts a walk to that object.
// The bus type does not declare it yet, so it is emitted through a narrow cast.
type WalkStartEmitter = { emit(event: 'walkStart', payload: { id: string }): void };
const emitWalkStart = (id: string): void => (phaserToReact as unknown as WalkStartEmitter).emit('walkStart', { id });

const emitHover = (id: string | null): void => phaserToReact.emit('objectHover', { id, bounds: null });

// Counts how many times the active object changed to the given id across renders.
function countTransitionsTo(history: Array<string | null>, id: string): number {
  return history.filter((value, i) => value === id && history[i - 1] !== id).length;
}

describe('useActiveObject walk arrival menu', () => {
  beforeEach(() => {
    phaserToReact.clear();
    useGameStore.setState({ focusedObjectId: null });
  });

  afterEach(() => {
    cleanup();
  });

  it('no menu on hover during a walk, one menu after arrival', () => {
    // Given a walk started to 'bed', when hover reports 'bed' mid-walk, then no menu shows.
    // When the boy arrives and focus lands on 'bed', then the menu opens once and stays on hover.
    const history: Array<string | null> = [];
    const { result } = renderHook(() => {
      const value = useActiveObject();
      history.push(value.activeId);
      return value;
    });

    act(() => emitWalkStart('bed'));
    act(() => emitHover('bed'));
    expect(result.current.activeId).toBeNull();
    expect(countTransitionsTo(history, 'bed')).toBe(0);

    act(() => useGameStore.getState().setFocusedObject('bed'));
    expect(result.current.activeId).toBe('bed');
    expect(countTransitionsTo(history, 'bed')).toBe(1);

    act(() => emitHover('bed'));
    expect(result.current.activeId).toBe('bed');
  });

  it('keeps activeId null from walkStart until the arrival focus', () => {
    // Given hover reports 'bed', when a walk to 'bed' starts, then activeId stays null.
    // When focus lands on 'bed' on arrival, then activeId becomes 'bed'.
    const { result } = renderHook(() => useActiveObject());

    act(() => emitHover('bed'));
    act(() => emitWalkStart('bed'));
    expect(result.current.activeId).toBeNull();

    act(() => useGameStore.getState().setFocusedObject('bed'));
    expect(result.current.activeId).toBe('bed');
  });

  it('ignores hover-out and hover-in during a walk', () => {
    // Given a walk to 'bed' is pending, when hover-out and then hover on 'desk' arrive, then activeId stays null after each event.
    const { result } = renderHook(() => useActiveObject());

    act(() => emitHover('bed'));
    act(() => emitWalkStart('bed'));
    expect(result.current.activeId).toBeNull();

    act(() => emitHover(null));
    expect(result.current.activeId).toBeNull();

    act(() => emitHover('desk'));
    expect(result.current.activeId).toBeNull();
  });

  it('keeps activeId null on a retargeted walk until the final focus', () => {
    // Given a walk to 'bed' is retargeted to 'desk', when focus lands on 'desk', then activeId is 'desk' only after that focus.
    const { result } = renderHook(() => useActiveObject());

    act(() => emitWalkStart('bed'));
    act(() => emitWalkStart('desk'));
    expect(result.current.activeId).toBeNull();

    act(() => useGameStore.getState().setFocusedObject('desk'));
    expect(result.current.activeId).toBe('desk');
  });

  it('hover with no walk pending sets active object', () => {
    // Given no walk is pending, when hover reports 'bed', then the active object becomes 'bed'.
    const { result } = renderHook(() => useActiveObject());

    act(() => emitHover('bed'));

    expect(result.current.activeId).toBe('bed');
  });
});
