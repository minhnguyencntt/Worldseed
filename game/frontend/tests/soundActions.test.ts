import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createInitialState } from '@game/state/gameState';
import type { GameState } from '@game/state/types';
import { scene, world } from '../src/runtime/content';
import { performObjectAction } from '../src/runtime/objectActions';
import { playDoorSounds } from '../src/runtime/soundActions';
import { play } from '../src/runtime/sfx';
import { useGameStore } from '../src/store/gameStore';
import { useUiStore } from '../src/store/uiStore';

// The effect play function is the external dependency (Web Audio); it is mocked so the tests only
// observe which door sound ids are requested.
vi.mock('../src/runtime/sfx', () => ({ play: vi.fn() }));

const playMock = vi.mocked(play);

// A fresh bedroom state from the core, with door_unlocked set to the given value.
function stateWithDoor(unlocked: boolean): GameState {
  const base = createInitialState(world, scene);
  return { ...base, flags: { ...base.flags, door_unlocked: unlocked } };
}

// The flag names the bedroom scene toggles, read from the scene content (not literals):
// the door flag is the one its leave action sets, the secret flag is the bookshelf persistentState flag.
function sceneDoorFlag(): string {
  const door = scene.objects.find((o) => o.id === 'door');
  const setFlag = door?.actions.flatMap((a) => a.events).find((e) => e.type === 'set_flag');
  if (setFlag === undefined || setFlag.type !== 'set_flag') throw new Error('door flag missing in scene');
  return setFlag.flag;
}

function sceneSecretFlag(): string {
  const bookshelf = scene.objects.find((o) => o.id === 'bookshelf');
  const flag = bookshelf?.persistentState?.flag;
  if (flag === undefined) throw new Error('secret door flag missing in scene');
  return flag;
}

// A fresh bedroom state with one scene flag set to the given value.
function stateWithFlag(flag: string, value: boolean): GameState {
  const base = createInitialState(world, scene);
  return { ...base, flags: { ...base.flags, [flag]: value } };
}

describe('door sounds', () => {
  beforeEach(() => {
    playMock.mockClear();
  });

  it('plays door-open once when door_unlocked goes from false to true', () => {
    playDoorSounds(stateWithDoor(false), stateWithDoor(true), true);

    expect(playMock).toHaveBeenCalledTimes(1);
    expect(playMock).toHaveBeenCalledWith('door-open');
  });

  it('plays door-close once when door_unlocked goes from true to false', () => {
    playDoorSounds(stateWithDoor(true), stateWithDoor(false), true);

    expect(playMock).toHaveBeenCalledTimes(1);
    expect(playMock).toHaveBeenCalledWith('door-close');
  });

  it('plays no door sound when door_unlocked is unchanged in either direction', () => {
    playDoorSounds(stateWithDoor(false), stateWithDoor(false), true);
    playDoorSounds(stateWithDoor(true), stateWithDoor(true), true);

    expect(playMock).not.toHaveBeenCalled();
  });

  it('plays door and secret sounds from the scene flags', () => {
    // Given the door and secret flag names read from the scene content
    const doorFlag = sceneDoorFlag();
    const secretFlag = sceneSecretFlag();

    // When the door flag goes from false to true
    playDoorSounds(stateWithFlag(doorFlag, false), stateWithFlag(doorFlag, true), true);
    // Then only door-open is played, once
    expect(playMock).toHaveBeenCalledTimes(1);
    expect(playMock).toHaveBeenCalledWith('door-open');

    // When the door flag goes from true to false
    playMock.mockClear();
    playDoorSounds(stateWithFlag(doorFlag, true), stateWithFlag(doorFlag, false), true);
    // Then only door-close is played, once
    expect(playMock).toHaveBeenCalledTimes(1);
    expect(playMock).toHaveBeenCalledWith('door-close');

    // When the secret flag goes from false to true
    playMock.mockClear();
    playDoorSounds(stateWithFlag(secretFlag, false), stateWithFlag(secretFlag, true), true);
    // Then only secret-reveal is played, once
    expect(playMock).toHaveBeenCalledTimes(1);
    expect(playMock).toHaveBeenCalledWith('secret-reveal');

    // When neither flag changes
    playMock.mockClear();
    playDoorSounds(stateWithFlag(doorFlag, false), stateWithFlag(doorFlag, false), true);
    playDoorSounds(stateWithFlag(secretFlag, true), stateWithFlag(secretFlag, true), true);
    // Then nothing is played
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
    // The leave action also plays its own sfx-leave; only the door sounds are counted here.
    const doorCalls = playMock.mock.calls.map((call) => call[0]).filter((id) => id.startsWith('door-'));
    expect(doorCalls).toEqual(['door-open']);
  });
});

// Real content and real entry point: a search that adds the old-key, an empty search that finds nothing,
// and the door leave that flips door_unlocked. Only the sound play function is mocked.
function runSoundfulActions(): void {
  performObjectAction('bed', 'search');
  performObjectAction('old-computer', 'search');
  performObjectAction('door', 'leave');
}

describe('action and outcome sounds follow soundEnabled', () => {
  beforeEach(() => {
    playMock.mockClear();
    useGameStore.setState({ state: createInitialState(world, scene) });
  });

  afterEach(() => {
    useUiStore.setState({ soundEnabled: true });
  });

  it('plays no action or outcome sound when soundEnabled is false', () => {
    useUiStore.setState({ soundEnabled: false });

    runSoundfulActions();

    // The actions still change the game state while muted.
    expect(useGameStore.getState().state?.flags.door_unlocked).toBe(true);
    expect(playMock).not.toHaveBeenCalled();
  });

  it('plays each action and outcome sound once when soundEnabled is true', () => {
    useUiStore.setState({ soundEnabled: true });

    runSoundfulActions();

    expect(useGameStore.getState().state?.flags.door_unlocked).toBe(true);
    expect(playMock.mock.calls.map((call) => call[0])).toEqual([
      'search',
      'pickup',
      'search',
      'nothing-found',
      'leave',
      'door-open',
    ]);
  });
});

describe('new: door sounds once', () => {
  beforeEach(() => {
    playMock.mockClear();
  });

  it('door open, close and secret reveal play once each', () => {
    const doorFlag = sceneDoorFlag();
    const secretFlag = sceneSecretFlag();

    playDoorSounds(stateWithFlag(doorFlag, false), stateWithFlag(doorFlag, true), true);
    expect(playMock.mock.calls).toEqual([['door-open']]);

    playMock.mockClear();
    playDoorSounds(stateWithFlag(doorFlag, true), stateWithFlag(doorFlag, false), true);
    expect(playMock.mock.calls).toEqual([['door-close']]);

    playMock.mockClear();
    playDoorSounds(stateWithFlag(secretFlag, false), stateWithFlag(secretFlag, true), true);
    expect(playMock.mock.calls).toEqual([['secret-reveal']]);
  });
});
