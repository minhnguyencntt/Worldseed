// Scenario coverage for UNIT-884 (REQ-429): one click runs performObjectAction once, adds one story line,
// and plays the action's own sound once. Overlay click, walk arrival and the Phaser pointer echo are driven for real;
// only the sound manager (sfx play) and the Phaser runtime are mocked.
import { createElement } from 'react';
import { act, cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ObjectOverlay } from '../src/components/ObjectOverlay';
import { createInputLayer, type WalkDriver } from '../src/phaser/input';
import { BootScene } from '../src/phaser/BootScene';
import { selectPendingWalk } from '../src/phaser/boyWalk';
import { phaserToReact } from '../src/phaser/events';
import { sceneSpec } from '../src/runtime/content';
import { performObjectAction } from '../src/runtime/objectActions';
import { play } from '../src/runtime/sfx';
import { useGameStore } from '../src/store/gameStore';
import { useSessionStore } from '../src/store/sessionStore';
import { useUiStore } from '../src/store/uiStore';
import type { SceneObject } from '@game/entities/SceneObject';
import type { SoundId } from '../src/art/audio/soundSet';

// Phaser is a browser canvas runtime; BootScene and the input layer only need the members they touch.
vi.mock('phaser', () => ({
  default: {
    Scene: class {
      events = { once: vi.fn() };
      tweens = { killAll: vi.fn() };
      anims = { remove: vi.fn() };
      textures = { remove: vi.fn() };
      input = { keyboard: { on: vi.fn(), off: vi.fn() } };
      scale = { width: 320, height: 240 };
      cameras = { main: { off: vi.fn(), fadeIn: vi.fn() } };
      add = {
        rectangle: vi.fn(() => ({})),
        image: vi.fn(() => ({})),
        text: vi.fn(() => ({})),
        particles: vi.fn(() => ({})),
      };
    },
    Scenes: { Events: { SHUTDOWN: 'shutdown' } },
    Cameras: { Scene2D: { Events: { FADE_OUT_COMPLETE: 'camerafadeoutcomplete' } } },
    Input: { Events: { POINTER_OVER: 'pointerover', POINTER_OUT: 'pointerout', POINTER_DOWN: 'pointerdown' } },
    Geom: { Rectangle: Object.assign(vi.fn(), { Contains: vi.fn() }) },
  },
}));

// Sound is the external dependency: the mock records what would play; the real action logic decides it.
vi.mock('../src/runtime/sfx', () => ({ play: vi.fn() }));
// performObjectAction stays real; the wrapper only counts its calls.
vi.mock('../src/runtime/objectActions', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../src/runtime/objectActions')>();
  return { ...actual, performObjectAction: vi.fn(actual.performObjectAction) };
});

const START_LAYOUT = { left: 0, top: 0, zoom: 1, dpr: 1 };
const OBJECT_BOUNDS = { x: 90, y: 35, width: 64, height: 48 };
// The walk advances in fixed steps of simulated time until the boy arrives (or the step budget runs out).
const WALK_STEPS = 2000;
const WALK_STEP_MS = 50;

// The bookshelf authors inspect and push, the bed authors search, the door authors leave (needs old-key).
const CLICKS: Array<{ objectId: string; actionId: string; sound: SoundId; needsKey?: boolean }> = [
  { objectId: 'bookshelf', actionId: 'inspect', sound: 'inspect' },
  { objectId: 'bookshelf', actionId: 'push', sound: 'push' },
  { objectId: 'bed', actionId: 'search', sound: 'search' },
  { objectId: 'door', actionId: 'leave', sound: 'leave', needsKey: true },
];

function objectSpec(id: string) {
  const spec = sceneSpec.objects.find((o) => o.id === id);
  if (!spec) throw new Error(`scene has no object ${id}`);
  return spec;
}

function dispatchCount(): number {
  return vi.mocked(performObjectAction).mock.calls.length;
}

function playedCount(id: SoundId): number {
  return vi.mocked(play).mock.calls.filter(([sound]) => sound === id).length;
}

// Counts only the four action sounds (actionSounds); outcome sounds such as secret-reveal are not action sounds.
const ACTION_SOUND_IDS: SoundId[] = ['inspect', 'push', 'search', 'leave'];
function actionSoundCount(): number {
  return vi.mocked(play).mock.calls.filter(([sound]) => ACTION_SOUND_IDS.includes(sound as SoundId)).length;
}

function storyLineCount(): number {
  return useSessionStore.getState().storyLog.length;
}

function addItem(item: string): void {
  useGameStore.getState().setState((prev) => ({ ...prev, inventory: [...prev.inventory, item] }));
}

// Clicks an action button in the real ObjectOverlay for the object (the overlay opens from an objectClick event).
async function clickOverlayAction(objectId: string, actionId: string): Promise<void> {
  const spec = objectSpec(objectId);
  const action = spec.actions.find((a) => a.id === actionId);
  if (!action) throw new Error(`${objectId} has no action ${actionId}`);
  const user = userEvent.setup();
  render(createElement(ObjectOverlay));
  act(() => {
    phaserToReact.emit('objectClick', { id: objectId, bounds: OBJECT_BOUNDS });
  });
  const buttons = screen.getAllByRole('button', { name: `${action.label} ${spec.name}` });
  await user.click(buttons[0]);
}

// A fake Phaser scene object: the input layer registers its click handler, and the test fires it as the pointer echo.
function fakeSceneObject(id: string) {
  let onClick: (() => void) | null = null;
  return {
    spec: objectSpec(id),
    isFocused: false,
    onInteract(fn: () => void) { onClick = fn; },
    onHoverChange() {},
    getBounds() { return OBJECT_BOUNDS; },
    focus() {},
    blur() {},
    handleKey() {},
    click() {
      if (!onClick) throw new Error('object has no interact listener');
      onClick();
    },
  };
}

// Walk driver backed by a real BootScene: the echo selects, starts and arrives through the scene's own walk code.
function sceneWalkDriver(scene: BootScene): WalkDriver {
  return {
    select: (id, bounds) => selectPendingWalk(scene, id, bounds),
    setTarget: () => {},
    start: (target, onArrive) => scene.walkTo(target as unknown as SceneObject, onArrive),
    arrive: (target) => (scene as unknown as { arriveAt(t: SceneObject): void }).arriveAt(target),
  };
}

describe('each action plays its own sound once', () => {
  beforeEach(() => {
    useGameStore.getState().hydrate();
    useUiStore.setState({ canvasLayout: START_LAYOUT, soundEnabled: true });
    vi.mocked(play).mockClear();
    vi.mocked(performObjectAction).mockClear();
  });

  afterEach(() => {
    cleanup();
    useUiStore.setState({ canvasLayout: undefined });
  });

  it.each(CLICKS)(
    'one overlay click on $actionId runs performObjectAction once, adds one story line and plays $sound once',
    async ({ objectId, actionId, sound, needsKey }) => {
      if (needsKey) addItem('old-key');
      const before = storyLineCount();

      await clickOverlayAction(objectId, actionId);

      expect(dispatchCount()).toBe(1);
      expect(storyLineCount() - before).toBe(1);
      expect(playedCount(sound)).toBe(1);
    },
  );

  it.each(CLICKS)(
    'the Phaser pointer echo after the $actionId overlay click is ignored: still one dispatch, one story line, one sound',
    async ({ objectId, actionId, sound, needsKey }) => {
      if (needsKey) addItem('old-key');
      const before = storyLineCount();
      await clickOverlayAction(objectId, actionId);
      cleanup();

      // The Phaser object under the pointer fires its interact handler for the same click.
      const scene = new BootScene();
      const object = fakeSceneObject(objectId);
      createInputLayer({ keyboard: null }, [object as unknown as SceneObject], { scrollX: 0, scrollY: 0, zoom: 1 }, sceneWalkDriver(scene));
      object.click();
      for (let step = 0; step < WALK_STEPS; step++) scene.update(0, WALK_STEP_MS);

      expect(dispatchCount()).toBe(1);
      expect(storyLineCount() - before).toBe(1);
      expect(playedCount(sound)).toBe(1);
    },
  );

});

// One direct performObjectAction call per pick (no overlay): the bundled bookshelf authors all four actions.
// Push and Search author show_text lines; Leave authors no events, so its single line is the fallback.
const PICKS: Array<{ actionId: string; sound: SoundId; line: string }> = [
  { actionId: 'inspect', sound: 'inspect', line: 'Dusty spines line the shelves, mostly adventure stories.' },
  { actionId: 'push', sound: 'push', line: 'The bookshelf is heavy and does not budge.' },
  { actionId: 'search', sound: 'search', line: 'A hidden door swings open behind the books.' },
  { actionId: 'leave', sound: 'leave', line: 'Bookshelf: Leave' },
];

describe('one pick adds one story line and one sound', () => {
  beforeEach(() => {
    useGameStore.getState().hydrate();
    useUiStore.setState({ canvasLayout: START_LAYOUT, soundEnabled: true });
    useSessionStore.setState({ storyLog: [] });
    vi.mocked(play).mockClear();
    vi.mocked(performObjectAction).mockClear();
  });

  afterEach(() => {
    cleanup();
    useUiStore.setState({ canvasLayout: undefined });
  });

  it.each(PICKS)(
    'the $actionId pick on the bookshelf adds one story line with its text and plays $sound once',
    ({ actionId, sound, line }) => {
      const before = storyLineCount();

      performObjectAction('bookshelf', actionId);

      expect(dispatchCount()).toBe(1);
      expect(storyLineCount() - before).toBe(1);
      expect(useSessionStore.getState().storyLog.at(-1)?.text).toBe(line);
      expect(playedCount(sound)).toBe(1);
    },
  );

  it.each(['inspect', 'push', 'search', 'leave'])(
    'one pick adds one line and one sound: %s, then a second pick adds one more line and sound',
    (actionId) => {
      const sound = PICKS.find((p) => p.actionId === actionId)!.sound;
      const before = storyLineCount();

      performObjectAction('bookshelf', actionId);
      expect(storyLineCount() - before).toBe(1);
      expect(playedCount(sound)).toBe(1);

      performObjectAction('bookshelf', actionId);
      expect(storyLineCount() - before).toBe(2);
      expect(playedCount(sound)).toBe(2);
      expect(dispatchCount()).toBe(2);
    },
  );

  it.each(['push', 'search', 'leave'])(
    'no Inspect line follows the %s pick',
    (actionId) => {
      performObjectAction('bookshelf', actionId);

      const texts = useSessionStore.getState().storyLog.map((entry) => entry.text);
      expect(texts).not.toContain(PICKS[0].line);
      expect(texts).not.toContain('Bookshelf: Inspect');
    },
  );

  it('a failed condition adds 0 story lines and plays no action sound', () => {
    const before = storyLineCount();

    performObjectAction('door', 'leave');

    expect(dispatchCount()).toBe(1);
    expect(storyLineCount() - before).toBe(0);
    expect(playedCount('leave')).toBe(0);
  });
});

describe('muted clicks play nothing', () => {
  beforeEach(() => {
    useGameStore.getState().hydrate();
    useUiStore.setState({ canvasLayout: START_LAYOUT, soundEnabled: false });
    vi.mocked(play).mockClear();
    vi.mocked(performObjectAction).mockClear();
  });

  afterEach(() => {
    cleanup();
    useUiStore.setState({ canvasLayout: undefined });
  });

  it.each(CLICKS)('a muted $actionId overlay click never calls play', async ({ objectId, actionId, needsKey }) => {
    if (needsKey) addItem('old-key');

    await clickOverlayAction(objectId, actionId);

    expect(play).not.toHaveBeenCalled();
  });

});

// Step 1 of UNIT-1033: each of the four object actions, picked once on a mocked object, adds one story line and plays one sound.
describe('each object action adds one story line and one sound per pick', () => {
  beforeEach(() => {
    useGameStore.getState().hydrate();
    useUiStore.setState({ canvasLayout: START_LAYOUT, soundEnabled: true });
    useSessionStore.setState({ storyLog: [] });
    vi.mocked(play).mockClear();
    vi.mocked(performObjectAction).mockClear();
  });

  afterEach(() => {
    cleanup();
    useUiStore.setState({ canvasLayout: undefined });
  });

  it.each(['inspect', 'push', 'search', 'leave'])(
    'each of inspect, push, search, leave adds one line and one sound: %s',
    (actionId) => {
      const sound = PICKS.find((p) => p.actionId === actionId)!.sound;
      const before = storyLineCount();

      performObjectAction('bookshelf', actionId);

      expect(storyLineCount() - before).toBe(1);
      expect(actionSoundCount()).toBe(1);
      expect(playedCount(sound)).toBe(1);
    },
  );
});
