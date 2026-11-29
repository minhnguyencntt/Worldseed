// Scenario coverage for UNIT-823 (REQ-402): each action and outcome runs once through the real
// overlay handler and the real BootScene walk arrival. Sound is mocked; everything else is real.
import { createElement } from 'react';
import { act, cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ObjectOverlay } from '../src/components/ObjectOverlay';
import { BootScene } from '../src/phaser/BootScene';
import { clampFloorX, selectPendingWalk, sideStopX } from '../src/phaser/boyWalk';
import { phaserToReact } from '../src/phaser/events';
import { sceneSpec } from '../src/runtime/content';
import { play } from '../src/runtime/sfx';
import { performObjectAction } from '../src/runtime/objectActions';
import { useGameStore } from '../src/store/gameStore';
import { useSessionStore } from '../src/store/sessionStore';
import { useUiStore } from '../src/store/uiStore';
import type { SceneObject } from '@game/entities/SceneObject';
import type { SoundId } from '../src/art/audio/soundSet';

// Phaser is a browser canvas runtime; BootScene only needs the members its constructor and walk touch.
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

// Sound is the external dependency: the mock records what would play, and the real action and outcome logic decides it.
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

function objectSpec(id: string) {
  const spec = sceneSpec.objects.find((o) => o.id === id);
  if (!spec) throw new Error(`scene has no object ${id}`);
  return spec;
}

function playedCount(id: SoundId): number {
  return vi.mocked(play).mock.calls.filter(([sound]) => sound === id).length;
}

function storyLineCount(): number {
  return useSessionStore.getState().storyLog.length;
}

// The story lines an action's events write, read from the scene spec.
function actionTexts(objectId: string, actionId: string): string[] {
  const action = objectSpec(objectId).actions.find((a) => a.id === actionId);
  if (!action) throw new Error(`${objectId} has no action ${actionId}`);
  return (action.events ?? []).flatMap((e): string[] =>
    (e.type === 'say' || e.type === 'show_text') && typeof e.text === 'string' ? [e.text] : [],
  );
}

function addItem(item: string): void {
  useGameStore.getState().setState((prev) => ({ ...prev, inventory: [...prev.inventory, item] }));
}

function setFlag(flag: string, value: boolean): void {
  useGameStore.getState().setState((prev) => ({ ...prev, flags: { ...prev.flags, [flag]: value } }));
}

// Clicks an action button in the real ObjectOverlay for the object (the overlay opens from an objectClick event).
async function runFromOverlay(objectId: string, actionId: string): Promise<void> {
  const spec = objectSpec(objectId);
  const action = spec.actions.find((a) => a.id === actionId);
  if (!action) throw new Error(`${objectId} has no action ${actionId}`);
  const user = userEvent.setup();
  render(createElement(ObjectOverlay));
  act(() => {
    phaserToReact.emit('objectClick', { id: objectId, bounds: OBJECT_BOUNDS });
  });
  // The overlay renders the available actions in spec order. The door has two actions labelled Leave, so when both
  // are available the first rendered one (the spec's first matching action) is the one clicked.
  const buttons = screen.getAllByRole('button', { name: `${action.label} ${spec.name}` });
  await user.click(buttons[0]);
}

// Walks a real BootScene to the object (its first action) by stepping the real update loop; no characters are attached.
function walkBootSceneToObject(objectId: string): BootScene {
  const scene = new BootScene();
  const spec = objectSpec(objectId);
  selectPendingWalk(scene, objectId, OBJECT_BOUNDS);
  scene.walkTo({ spec } as unknown as SceneObject);
  for (let step = 0; step < WALK_STEPS; step++) scene.update(0, WALK_STEP_MS);
  return scene;
}

describe('action entry points', () => {
  beforeEach(() => {
    useGameStore.getState().hydrate();
    useUiStore.setState({ canvasLayout: START_LAYOUT, soundEnabled: true });
    vi.mocked(play).mockClear();
  });

  afterEach(() => {
    cleanup();
    useUiStore.setState({ canvasLayout: undefined });
  });

  describe('overlay action buttons', () => {
    it('plays sfx-inspect once and adds one story line for Inspect on the bookshelf', async () => {
      const before = storyLineCount();
      await runFromOverlay('bookshelf', 'inspect');
      expect(playedCount('inspect')).toBe(1);
      expect(storyLineCount() - before).toBe(1);
    });

    it('plays sfx-push once and adds one story line for Push on the bookshelf', async () => {
      const before = storyLineCount();
      await runFromOverlay('bookshelf', 'push');
      expect(playedCount('push')).toBe(1);
      expect(storyLineCount() - before).toBe(1);
    });

    it('plays sfx-search once and adds one story line for Search on the bed', async () => {
      const before = storyLineCount();
      await runFromOverlay('bed', 'search');
      expect(playedCount('search')).toBe(1);
      expect(storyLineCount() - before).toBe(1);
    });

    it('plays sfx-leave once and adds one story line for Leave on the door when the key is held', async () => {
      addItem('old-key');
      const before = storyLineCount();
      await runFromOverlay('door', 'leave');
      expect(playedCount('leave')).toBe(1);
      expect(storyLineCount() - before).toBe(1);
    });

    it('plays sfx-pickup once when Search on the bed adds the old key', async () => {
      await runFromOverlay('bed', 'search');
      expect(playedCount('pickup')).toBe(1);
    });

    it('plays sfx-nothing-found once when Search on the old computer adds nothing', async () => {
      await runFromOverlay('old-computer', 'search');
      expect(playedCount('nothing-found')).toBe(1);
      expect(playedCount('pickup')).toBe(0);
    });

    it('plays sfx-door-open once when Leave on the door unlocks it', async () => {
      addItem('old-key');
      await runFromOverlay('door', 'leave');
      expect(playedCount('door-open')).toBe(1);
    });

    it('plays sfx-secret-reveal once when Search on the bookshelf opens the hidden passage', async () => {
      await runFromOverlay('bookshelf', 'search');
      expect(playedCount('secret-reveal')).toBe(1);
      expect(playedCount('search')).toBe(1);
    });
  });

  describe('walk arrival', () => {
    it('plays no sfx-inspect and adds no story line when the boy arrives at the bookshelf', () => {
      // Arrival no longer runs the object action; the action sound and story line come from the ObjectOverlay button.
      const before = storyLineCount();
      walkBootSceneToObject('bookshelf');
      expect(playedCount('inspect')).toBe(0);
      expect(storyLineCount() - before).toBe(0);
    });

    it('walks the boy to the bookshelf walk target', () => {
      // Scenario: Given the bookshelf has interaction bounds in the scene spec and the boy starts at x 0 (no boy sprite in this scene),
      // When the boy walks there from a click, Then he stops at the side stop SIDE_GAP_PX outside the left edge of its click area, held on the floor.
      const spec = objectSpec('bookshelf');
      const expectedX = clampFloorX(sideStopX({ spec } as unknown as SceneObject, 0));
      const scene = walkBootSceneToObject('bookshelf');
      expect(scene.x).toBe(expectedX);
    });
  });

  describe('click path runs each action once', () => {
    it('click_runs_action_once: each Inspect, Push, Search and Leave click plays its own sound once and adds one story line', async () => {
      const clicks: Array<{ objectId: string; actionId: string; sound: SoundId; addKey?: boolean }> = [
        { objectId: 'bookshelf', actionId: 'inspect', sound: 'inspect' },
        { objectId: 'bookshelf', actionId: 'push', sound: 'push' },
        { objectId: 'bed', actionId: 'search', sound: 'search' },
        { objectId: 'door', actionId: 'leave', sound: 'leave', addKey: true },
      ];
      for (const click of clicks) {
        if (click.addKey) addItem('old-key');
        const before = storyLineCount();
        await runFromOverlay(click.objectId, click.actionId);
        expect(playedCount(click.sound), `${click.actionId} sound plays once`).toBe(1);
        expect(storyLineCount() - before, `${click.actionId} adds one story line`).toBe(1);
        cleanup();
        vi.mocked(play).mockClear();
      }
    });
  });

  describe('walk then click', () => {
    it('Inspect click after a walk adds exactly one story line', async () => {
      const before = storyLineCount();
      walkBootSceneToObject('bookshelf');
      expect(storyLineCount() - before).toBe(0);
      vi.mocked(performObjectAction).mockClear();
      vi.mocked(play).mockClear();
      await runFromOverlay('bookshelf', 'inspect');
      expect(storyLineCount() - before).toBe(1);
      expect(vi.mocked(performObjectAction)).toHaveBeenCalledTimes(1);
      expect(vi.mocked(performObjectAction)).toHaveBeenCalledWith('bookshelf', 'inspect');
    });

    it('Push after a walk adds only the Push line', async () => {
      walkBootSceneToObject('bookshelf');
      const afterArrival = storyLineCount();
      vi.mocked(play).mockClear();
      await runFromOverlay('bookshelf', 'push');
      const added = useSessionStore.getState().storyLog.slice(afterArrival).map((e) => e.text);
      expect(added).toHaveLength(1);
      expect(added).toEqual(actionTexts('bookshelf', 'push'));
      const inspectTexts = actionTexts('bookshelf', 'inspect');
      expect(added.filter((text) => inspectTexts.includes(text))).toEqual([]);
      expect(playedCount('inspect')).toBe(0);
    });
  });
});
