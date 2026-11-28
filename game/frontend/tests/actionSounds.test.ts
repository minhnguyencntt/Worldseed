import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createInitialState } from '@game/state/gameState';
import { scene, world } from '../src/runtime/content';
import { performObjectAction } from '../src/runtime/objectActions';
import { play } from '../src/runtime/sfx';
import { useGameStore } from '../src/store/gameStore';
import { useUiStore } from '../src/store/uiStore';

// The effect play function is the external dependency (Web Audio); it is mocked so the tests only
// observe which action sound ids are requested. The object action path itself is real.
vi.mock('../src/runtime/sfx', () => ({ play: vi.fn() }));

const playMock = vi.mocked(play);

// The bookshelf authors inspect, push, search and leave in the bundled bedroom scene.
const OBJECT_ID = 'bookshelf';
const ACTION_IDS = ['inspect', 'push', 'search', 'leave'] as const;

describe('object action sounds', () => {
  beforeEach(() => {
    playMock.mockClear();
    useGameStore.setState({ state: createInitialState(world, scene) });
    useUiStore.setState({ soundEnabled: true });
  });

  it.each(ACTION_IDS)('plays its own sound once when the %s action runs with sound on', (actionId) => {
    performObjectAction(OBJECT_ID, actionId);

    // Outcome sounds (e.g. search's secret-reveal and nothing-found) may also play; only the action's own id counts here.
    const actionCalls = playMock.mock.calls.filter(([id]) => id === actionId);
    expect(actionCalls).toHaveLength(1);
    expect(playMock).toHaveBeenCalledWith(actionId);
  });

  it('plays no action sound for any of the four actions when sound is off', () => {
    useUiStore.setState({ soundEnabled: false });

    for (const actionId of ACTION_IDS) {
      performObjectAction(OBJECT_ID, actionId);
    }

    expect(playMock).not.toHaveBeenCalled();
  });

  // Given an unknown object id, when the action runs, then no action sound plays.
  it('plays nothing for blocked or unknown actions: unknown object id', () => {
    performObjectAction('no-such-object', 'inspect');

    expect(playMock).toHaveBeenCalledTimes(0);
  });

  // Given an unknown action id on a known object, when the action runs, then no action sound plays.
  it('plays nothing for blocked or unknown actions: unknown action id', () => {
    performObjectAction(OBJECT_ID, 'no-such-action');

    expect(playMock).toHaveBeenCalledTimes(0);
  });

  // Given the door's leave action needs hasItem old-key and the inventory is empty, when leave runs, then it is blocked and no action sound plays.
  it('plays nothing for blocked or unknown actions: failed condition (door leave without old-key)', () => {
    performObjectAction('door', 'leave');

    expect(playMock).toHaveBeenCalledTimes(0);
  });
});
