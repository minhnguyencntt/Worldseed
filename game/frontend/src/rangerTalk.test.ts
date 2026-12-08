// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as phaser from 'phaser';
import { STATE_VERSION, STORAGE_KEY, loadState, type GameState } from './room/gameState';
import { RANGER_HANDOVER_LINE, RANGER_REPEAT_LINE } from './room/interactions';
import { CARROT_ITEM, MAP_ITEM } from './room/items';
import { GREEN_MARK_STEP } from './room/quests';
import { forestRoom } from './room/rooms/forestRoom';
import { FOREST_HOOKS_KEY, type ForestHooks } from './scenes/ForestScene';
import { createJourneyPane } from './ui/JourneyPane';

// Acceptance: the ranger is talked to from the Green Forest through main.ts.
//  - the forest reports onRanger; main.ts calls talkToRanger on the saved game and shows the ranger's
//    reply in the forest's dialogue panel, the same panel the lantern's line uses.
//  - with three carrots: the reply is the handover line, the backpack holds no carrots and one compass,
//    and the saved game has 'Find the green mark' current and not done.
//  - with fewer than three carrots: the reply says how many are still needed, and no carrot is taken.
//  - talking again after the handover gives no second compass, also after a reload.
//  - leaving the forest clears the ranger's line, so the garden does not show it.
// Phaser needs a real canvas, so the game is mocked; it records the hooks main.ts registers.

vi.mock('phaser', () => {
  const registrySets: Array<[string, unknown]> = [];
  class Scene {
    constructor(_key?: string) {}
  }
  class Game {
    events = { on() {}, off() {} };
    registry = {
      set(key: string, value: unknown) {
        registrySets.push([key, value]);
      },
      get() {},
    };
    scale = { resize() {}, refresh() {} };
    scene = { getScenes: () => [], getScene: () => undefined };
    constructor(_config?: unknown) {}
    destroy() {}
  }
  const Phaser = {
    Scene,
    Game,
    CANVAS: 0,
    Scale: { RESIZE: 'RESIZE', Events: { RESIZE: 'resize' } },
    Scenes: { Events: { SHUTDOWN: 'shutdown', DESTROY: 'destroy' } },
    Core: { Events: { POST_RENDER: 'postrender' } },
    GameObjects: { Sprite: class {}, GameObject: class {} },
    Input: { Pointer: class {} },
    Math: { Clamp: (v: number, a: number, b: number) => Math.min(Math.max(v, a), b) },
  };
  return { default: Phaser, ...Phaser, registrySets };
});

const WORDS: Record<number, string> = { 1: 'one', 2: 'two', 3: 'three' };

/** A started save with the boy on the Green Forest, the map held and the given number of carrots in the backpack. */
const forestSave = (carrotCount: number, handedOver = false) => ({
  version: STATE_VERSION,
  started: true,
  screen: 'forest',
  world: 'boys-room',
  position: { ...(forestRoom.spawn ?? { x: 160, y: 120 }) },
  facing: 'down',
  doorUnlocked: true,
  dialogueLine: '',
  looted: ['bed'],
  lookedUnder: ['bed'],
  opened: [],
  inventory: [{ ...MAP_ITEM }, ...Array.from({ length: carrotCount }, () => ({ ...CARROT_ITEM }))],
  purse: 3,
  parcels: 0,
  journal: ['Looked under Bed: Map'],
  patch: 'empty',
  pot: 'empty',
  backpackOpened: true,
  watered: false,
  harvested: false,
  snowmanBuilt: false,
  askedAboutRoad: false,
  weatherTurn: 0,
  mapMarkFollowed: false,
  questsPaid: [],
  rangerHandedOver: handedOver,
  villageFrom: 'winter-garden',
});

const seedForest = (carrotCount: number, handedOver = false) =>
  localStorage.setItem(STORAGE_KEY, JSON.stringify(forestSave(carrotCount, handedOver)));

/** The game as it is saved now. */
const saved = (): GameState => loadState(localStorage);

const countOf = (inventory: { id: string }[], id: string) => inventory.filter((i) => i.id === id).length;

/**
 * Mounts main.ts on the saved game (the forest, when the save says so) and returns the forest hooks it
 * registered. Each call is a fresh page load, as a reload is.
 */
async function loadForest(): Promise<ForestHooks> {
  vi.resetModules();
  document.body.innerHTML = '<div id="game"></div>';
  (phaser as unknown as { registrySets: unknown[] }).registrySets.length = 0;
  vi.stubGlobal('matchMedia', (q: string) => ({
    matches: false,
    media: q,
    addEventListener() {},
    removeEventListener() {},
  }));
  await import('./main');
  await new Promise((r) => setTimeout(r, 0));
  const sets = (phaser as unknown as { registrySets: Array<[string, unknown]> }).registrySets;
  const hooks = sets.filter(([key]) => key === FOREST_HOOKS_KEY).pop();
  if (!hooks) throw new Error('main.ts did not mount the forest');
  return hooks[1] as ForestHooks;
}

/** The boy talks to the ranger: the forest reports onRanger. */
function talkToRanger(hooks: ForestHooks): void {
  if (!hooks.onRanger) throw new Error('the forest has no ranger hook');
  hooks.onRanger();
}

/** The dialogue panel's text as the player reads it. */
const dialogueText = () =>
  document.querySelector<HTMLElement>('[data-region="dialogue"] [data-dialogue-text]')?.textContent?.trim() ?? '';

beforeEach(() => {
  localStorage.clear();
  vi.unstubAllGlobals();
  vi.stubGlobal('fetch', vi.fn(async () => ({ ok: true, status: 200, json: async () => ({}) })));
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  document.body.innerHTML = '';
  localStorage.clear();
});

describe('ranger: talking with three carrots in the forest', () => {
  it('shows the ranger line in the dialogue panel', async () => {
    seedForest(3);
    const hooks = await loadForest();
    talkToRanger(hooks);
    expect(dialogueText()).toBe(RANGER_HANDOVER_LINE);
  });

  it('leaves the backpack with no carrots and one compass, and saves it', async () => {
    seedForest(3);
    const hooks = await loadForest();
    talkToRanger(hooks);
    const state = saved();
    expect(countOf(state.inventory, 'carrot')).toBe(0);
    expect(countOf(state.inventory, 'compass')).toBe(1);
  });

  it("saves 'Find the green mark' as the current step, not done", async () => {
    seedForest(3);
    const hooks = await loadForest();
    talkToRanger(hooks);
    const state = saved();
    expect(state.rangerHandedOver).toBe(true);
    expect(GREEN_MARK_STEP.isDone(state)).toBe(false);

    const pane = createJourneyPane({ state });
    document.body.appendChild(pane.root);
    pane.open();
    const step = document.querySelector('[data-quest="find-green-mark"]');
    expect(step?.textContent).toContain('Find the green mark');
    expect(step?.getAttribute('data-status')).toBe('current');
  });
});

describe('ranger: talking with fewer than three carrots in the forest', () => {
  it.each([0, 1, 2])('with %i carrots, the line says how many are still needed', async (n) => {
    seedForest(n);
    const hooks = await loadForest();
    talkToRanger(hooks);
    const needed = 3 - n;
    expect(dialogueText()).toMatch(new RegExp(`\\b(${needed}|${WORDS[needed]})\\b`, 'i'));
    expect(dialogueText()).not.toBe(RANGER_HANDOVER_LINE);
  });

  it.each([0, 1, 2])('with %i carrots, no carrot is taken and no compass is given', async (n) => {
    seedForest(n);
    const hooks = await loadForest();
    talkToRanger(hooks);
    const state = saved();
    expect(countOf(state.inventory, 'carrot')).toBe(n);
    expect(countOf(state.inventory, 'compass')).toBe(0);
    expect(state.rangerHandedOver).toBe(false);
  });
});

describe('ranger: talking again after the handover', () => {
  it('gives no second compass when talked to twice in one visit', async () => {
    seedForest(3);
    const hooks = await loadForest();
    talkToRanger(hooks);
    talkToRanger(hooks);
    expect(countOf(saved().inventory, 'compass')).toBe(1);
    expect(dialogueText()).toBe(RANGER_REPEAT_LINE);
  });

  it('gives no second compass after a reload, even with three more carrots held', async () => {
    seedForest(3);
    const first = await loadForest();
    talkToRanger(first);

    // The boy picks up three more carrots, then comes back to the ranger after a reload.
    const state = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '{}');
    state.inventory.push(...Array.from({ length: 3 }, () => ({ ...CARROT_ITEM })));
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));

    const second = await loadForest();
    talkToRanger(second);
    expect(countOf(saved().inventory, 'compass')).toBe(1);
    expect(dialogueText()).toBe(RANGER_REPEAT_LINE);
  });
});

describe('ranger: leaving the forest', () => {
  it('clears the ranger line, so the garden does not show it', async () => {
    seedForest(3);
    const hooks = await loadForest();
    talkToRanger(hooks);
    expect(dialogueText()).toBe(RANGER_HANDOVER_LINE);

    hooks.onTrailTap?.();

    expect(document.querySelector('[data-garden-screen]')).not.toBeNull();
    expect(dialogueText()).not.toBe(RANGER_HANDOVER_LINE);
    expect(saved().dialogueLine).not.toBe(RANGER_HANDOVER_LINE);
  });
});
