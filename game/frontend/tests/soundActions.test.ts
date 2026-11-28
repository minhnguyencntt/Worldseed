import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createInitialState } from '@game/state/gameState';
import type { GameState } from '@game/state/types';
import { scene, world } from '../src/runtime/content';
import { performObjectAction } from '../src/runtime/objectActions';
import { playDoorSounds } from '../src/runtime/soundActions';
import { play } from '../src/runtime/sfx';
import { useGameStore } from '../src/store/gameStore';

// The effect play function is the external dependency (Web Audio); it is mocked so the tests only
// observe which door sound ids are requested.
vi.mock('../src/runtime/sfx', () => ({ play: vi.fn() }));

const playMock = vi.mocked(play);

// A fresh bedroom state from the core, with door_unlocked set to the given value.
function stateWithDoor(unlocked: boolean): GameState {
  const base = createInitialState(world, scene);
  return { ...base, flags: { ...base.flags, door_unlocked: unlocked } };
}

describe('door sounds', () => {
  beforeEach(() => {
    playMock.mockClear();
  });

  it('plays door-open once when door_unlocked goes from false to true', () => {
    playDoorSounds(stateWithDoor(false), stateWithDoor(true));

    expect(playMock).toHaveBeenCalledTimes(1);
    expect(playMock).toHaveBeenCalledWith('door-open');
  });

  it('plays door-close once when door_unlocked goes from true to false', () => {
    playDoorSounds(stateWithDoor(true), stateWithDoor(false));

    expect(playMock).toHaveBeenCalledTimes(1);
    expect(playMock).toHaveBeenCalledWith('door-close');
  });

  it('plays no door sound when door_unlocked is unchanged in either direction', () => {
    playDoorSounds(stateWithDoor(false), stateWithDoor(false));
    playDoorSounds(stateWithDoor(true), stateWithDoor(true));

    expect(playMock).not.toHaveBeenCalled();
  });

  it('performObjectAction plays door-open once when the door is unlocked through the real leave action', () => {
    // Real content and real entry point; only the sound play function is mocked.
    // The leave action needs the old-key, which the bed's search action grants (no door flag changes there).
    useGameStore.setState({ state: createInitialState(world, scene) });
    performObjectAction('bed', 'search');
    playMock.mockClear();

    performObjectAction('door', 'leave');

    expect(useGameStore.getState().state?.flags.door_unlocked).toBe(true);
    expect(playMock).toHaveBeenCalledTimes(1);
    expect(playMock).toHaveBeenCalledWith('door-open');
    expect(playMock).not.toHaveBeenCalledWith('door-close');
  });
});
