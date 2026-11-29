import { readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createInitialState } from '@game/state/gameState';
import { scene, world } from '../src/runtime/content';
import { performObjectAction } from '../src/runtime/objectActions';
import { playActionSound } from '../src/runtime/actionSounds';
import { playOutcomeSounds } from '../src/runtime/outcomeSounds';
import { playDoorSounds } from '../src/runtime/soundActions';
import { play } from '../src/runtime/sfx';
import { useGameStore } from '../src/store/gameStore';
import { useUiStore } from '../src/store/uiStore';
import { useSessionStore } from '../src/store/sessionStore';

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

// Each action and outcome plays exactly its own sound id once, in order, with no extra sound.
describe('one sound per action and outcome', () => {
  beforeEach(() => {
    playMock.mockClear();
    useGameStore.setState({ state: createInitialState(world, scene) });
    useUiStore.setState({ soundEnabled: true });
  });

  it('Given the bookshelf, when Inspect runs, then only sfx inspect plays once', () => {
    performObjectAction('bookshelf', 'inspect');

    expect(playMock.mock.calls).toEqual([['inspect']]);
  });

  it('Given the bookshelf, when Push runs, then only sfx push plays once', () => {
    performObjectAction('bookshelf', 'push');

    expect(playMock.mock.calls).toEqual([['push']]);
  });

  it('Given the bookshelf, when Leave runs, then only sfx leave plays once', () => {
    performObjectAction('bookshelf', 'leave');

    expect(playMock.mock.calls).toEqual([['leave']]);
  });

  it('Given the old computer, when Search adds no item, then sfx search and sfx nothing-found play once each', () => {
    performObjectAction('old-computer', 'search');

    expect(playMock.mock.calls).toEqual([['search'], ['nothing-found']]);
  });

  it('Given the bed, when Search adds the old key, then sfx search and sfx pickup play once each and no nothing-found', () => {
    performObjectAction('bed', 'search');

    expect(playMock.mock.calls).toEqual([['search'], ['pickup']]);
  });

  it('Given the bookshelf, when Search opens the secret passage without adding an item, then sfx search, sfx secret-reveal and sfx nothing-found play once each', () => {
    performObjectAction('bookshelf', 'search');

    expect(playMock.mock.calls).toEqual([['search'], ['secret-reveal'], ['nothing-found']]);
  });

  it('Given the player holds the old key, when the door Leave action unlocks the door, then sfx leave and sfx door-open play once each', () => {
    useGameStore.setState((prev) => ({
      state: prev.state === null ? null : { ...prev.state, inventory: ['old-key'] },
    }));

    performObjectAction('door', 'leave');

    expect(playMock.mock.calls).toEqual([['leave'], ['door-open']]);
  });

  it('Given the door flag flips from open to closed, when the door sounds are checked, then sfx door-close plays once', () => {
    const before = { ...createInitialState(world, scene), flags: { door_unlocked: true } };
    const after = { ...before, flags: { door_unlocked: false } };

    playDoorSounds(before, after, true);

    expect(playMock.mock.calls).toEqual([['door-close']]);
  });
});

// Direct calls to the sound dispatchers: each action id and outcome plays its own id exactly once.
describe('new: action sounds once', () => {
  it.each(ACTION_IDS)('Given the %s action id, when playActionSound runs with sound on, then play is called once with that id', (actionId) => {
    const sink = vi.fn();

    playActionSound(actionId, sink, true);

    expect(sink).toHaveBeenCalledTimes(1);
    expect(sink).toHaveBeenCalledWith(actionId);
  });

  it('Given an inventory gain, when playOutcomeSounds runs for a search, then play is called once with pickup', () => {
    const sink = vi.fn();
    const before = createInitialState(world, scene);
    const after = { ...before, inventory: ['old-key'] };

    playOutcomeSounds(before, after, 'search', true, sink, true);

    expect(sink).toHaveBeenCalledTimes(1);
    expect(sink).toHaveBeenCalledWith('pickup');
  });

  it('Given a ran search that adds nothing, when playOutcomeSounds runs, then play is called once with nothing-found', () => {
    const sink = vi.fn();
    const same = createInitialState(world, scene);

    playOutcomeSounds(same, same, 'search', true, sink, true);

    expect(sink).toHaveBeenCalledTimes(1);
    expect(sink).toHaveBeenCalledWith('nothing-found');
  });
});

// Each action's sound id is the manifest audio entry audio:sfx-<id>; the committed manifest must list it.
describe('new: action sounds once', () => {
  beforeEach(() => {
    playMock.mockClear();
    useGameStore.setState({ state: createInitialState(world, scene) });
    useUiStore.setState({ soundEnabled: true });
  });

  it.each(ACTION_IDS)('Given the %s action, when it runs with sound on, then it plays its own sound once', (actionId) => {
    const manifest = JSON.parse(
      readFileSync(join(process.cwd(), '../public/assets/worlds/the-boys-room/manifest.json'), 'utf8'),
    ) as { assets: { id: string }[] };
    expect(manifest.assets.map((asset) => asset.id)).toContain(`audio:sfx-${actionId}`);

    performObjectAction(OBJECT_ID, actionId);

    expect(playMock.mock.calls.filter(([id]) => id === actionId)).toHaveLength(1);
  });
});

// Each click adds exactly one story line for the inspect action, read from the session story log.
describe('new: action story line once', () => {
  beforeEach(() => {
    playMock.mockClear();
    useGameStore.setState({ state: createInitialState(world, scene) });
    useUiStore.setState({ soundEnabled: true });
    useSessionStore.setState({ storyLog: [] });
  });

  it('Given the bookshelf, when Inspect runs once, then the story log gains exactly one line', () => {
    performObjectAction(OBJECT_ID, 'inspect');

    expect(useSessionStore.getState().storyLog).toHaveLength(1);
  });

  it('Given the bookshelf, when Push runs once, then the story log gains exactly one line', () => {
    performObjectAction(OBJECT_ID, 'push');

    expect(useSessionStore.getState().storyLog).toHaveLength(1);
  });

  it('Given the bookshelf, when Search runs once, then the story log gains exactly one line', () => {
    performObjectAction(OBJECT_ID, 'search');

    expect(useSessionStore.getState().storyLog).toHaveLength(1);
  });

  it('Given the player holds the old key, when the door Leave action runs once, then the story log gains exactly one line', () => {
    useGameStore.setState((prev) => ({
      state: prev.state === null ? null : { ...prev.state, inventory: ['old-key'] },
    }));

    performObjectAction('door', 'leave');

    expect(useSessionStore.getState().storyLog).toHaveLength(1);
  });
});
