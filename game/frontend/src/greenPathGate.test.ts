// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { STORAGE_KEY, STATE_VERSION } from './room/gameState';
import { boysRoom } from './room/rooms/boysRoom';

// Every Phaser game the page creates, with its scene name and the registry values it was given.
const { games } = vi.hoisted(() => ({
  games: [] as Array<{ sceneName: string; values: Map<string, unknown>; destroyed: boolean }>,
}));

vi.mock('phaser', () => {
  class Scene {
    constructor(_key?: string) {}
  }
  class Game {
    destroyed = false;
    sceneName: string;
    values = new Map<string, unknown>();
    events = { on() {}, off() {} };
    registry = {
      set: (key: string, value: unknown) => {
        this.values.set(key, value);
      },
      get: (key: string) => this.values.get(key),
    };
    scale = { resize() {}, refresh() {} };
    scene = { getScenes: () => [] };
    constructor(config: { scene: Array<{ name: string }> }) {
      this.sceneName = config.scene[0]?.name ?? '';
      games.push(this);
    }
    destroy() {
      this.destroyed = true;
    }
  }
  const Phaser = {
    Scene,
    Game,
    CANVAS: 0,
    Scale: { RESIZE: 'RESIZE', Events: { RESIZE: 'resize' } },
    Scenes: { Events: { SHUTDOWN: 'shutdown' } },
    Core: { Events: { POST_RENDER: 'postrender' } },
    GameObjects: { Sprite: class {}, GameObject: class {} },
    Input: { Pointer: class {} },
  };
  return { default: Phaser, ...Phaser };
});

const GARDEN_HOOKS_KEY = 'gardenHooks';
/** The Home Garden's gate, in its room pixels (the drawn gate's middle). */
const HOME_GATE = { x: 160, y: 170 };
/** The boy's line at the gate once the green path is open. */
const GREEN_PATH_LINE = "I have the map, let's go.";

const seedHomeGarden = (over: Record<string, unknown> = {}) =>
  localStorage.setItem(
    STORAGE_KEY,
    JSON.stringify({
      version: STATE_VERSION,
      started: true,
      world: boysRoom.id,
      screen: 'garden',
      position: { ...HOME_GATE },
      facing: 'up',
      doorUnlocked: true,
      dialogueLine: '',
      looted: [],
      lookedUnder: [],
      inventory: [],
      journal: ['Woke up'],
      askedAboutRoad: false,
      ...over,
    }),
  );

async function loadPage() {
  vi.resetModules();
  games.splice(0);
  document.body.innerHTML = '<div id="game"></div>';
  vi.stubGlobal('matchMedia', (q: string) => ({
    matches: true, // reduced motion: transitions finish at once
    media: q,
    addEventListener() {},
    removeEventListener() {},
  }));
  vi.stubGlobal('fetch', vi.fn(async () => ({ ok: true, json: async () => [] }) as unknown as Response));
  await import('./main');
  await settle();
}

const settle = () => new Promise((r) => setTimeout(r, 20));
const q = <T extends Element = HTMLElement>(sel: string) => document.querySelector<T>(sel);
const norm = (s: string | null | undefined) => (s ?? '').replace(/\s+/g, ' ').toUpperCase();
const liveGames = (sceneName: string) => games.filter((g) => !g.destroyed && g.sceneName === sceneName);
const gardenHooks = () =>
  liveGames('GardenScene').at(-1)!.values.get(GARDEN_HOOKS_KEY) as { onGateTap(): void };

/** Whether an element is on the page and not inside anything hidden. */
const isShown = (el: Element | null): boolean => !!el && el.isConnected && !el.closest('[hidden]');
/** The visible button whose label matches, or undefined when no such choice is offered. */
const shownButton = (label: RegExp): HTMLButtonElement | undefined =>
  Array.from(document.querySelectorAll<HTMLButtonElement>('button')).find(
    (b) => label.test(b.textContent ?? '') && isShown(b),
  );

/** The boy has walked to the Home Garden's gate and the garden scene reports it. */
const walkThroughHomeGate = () => gardenHooks().onGateTap();

beforeEach(() => {
  localStorage.clear();
  vi.unstubAllGlobals();
});

describe('the home garden gate with only one of the map and the directions', () => {
  it('a new game goes straight to the village and offers no Green Forest', async () => {
    seedHomeGarden();
    await loadPage();
    walkThroughHomeGate();
    await settle();
    expect(isShown(q('[data-village-screen]'))).toBe(true);
    expect(shownButton(/green forest/i)).toBeUndefined();
    expect(norm(document.body.textContent)).not.toContain(norm(GREEN_PATH_LINE));
  });

  it('the map without the directions goes straight to the village and offers no Green Forest', async () => {
    seedHomeGarden({ lookedUnder: ['bed'], askedAboutRoad: false });
    await loadPage();
    walkThroughHomeGate();
    await settle();
    expect(isShown(q('[data-village-screen]'))).toBe(true);
    expect(shownButton(/green forest/i)).toBeUndefined();
    expect(norm(document.body.textContent)).not.toContain(norm(GREEN_PATH_LINE));
  });

  it('the directions without the map goes straight to the village and offers no Green Forest', async () => {
    seedHomeGarden({ lookedUnder: [], askedAboutRoad: true });
    await loadPage();
    walkThroughHomeGate();
    await settle();
    expect(isShown(q('[data-village-screen]'))).toBe(true);
    expect(shownButton(/green forest/i)).toBeUndefined();
    expect(norm(document.body.textContent)).not.toContain(norm(GREEN_PATH_LINE));
  });
});

describe('the home garden gate with both the map and the directions', () => {
  const bothFacts = { lookedUnder: ['bed'], askedAboutRoad: true };

  it('says the boy line and waits, offering Green Forest and Village without leaving the garden', async () => {
    seedHomeGarden(bothFacts);
    await loadPage();
    walkThroughHomeGate();
    await settle();
    const garden = q('[data-garden-screen]');
    expect(norm(garden?.textContent)).toContain(norm(GREEN_PATH_LINE));
    expect(shownButton(/green forest/i)).toBeDefined();
    expect(shownButton(/village/i)).toBeDefined();
    expect(isShown(q('[data-village-screen]'))).toBe(false);
  });

  it('the Green Forest choice opens the Green Forest screen', async () => {
    seedHomeGarden(bothFacts);
    await loadPage();
    walkThroughHomeGate();
    await settle();
    shownButton(/green forest/i)!.click();
    await settle();
    expect(isShown(q('[data-forest-screen]'))).toBe(true);
    expect(isShown(q('[data-village-screen]'))).toBe(false);
  });

  it('the Village choice opens the village', async () => {
    seedHomeGarden(bothFacts);
    await loadPage();
    walkThroughHomeGate();
    await settle();
    shownButton(/village/i)!.click();
    await settle();
    expect(isShown(q('[data-village-screen]'))).toBe(true);
    expect(isShown(q('[data-forest-screen]'))).toBe(false);
  });

  it('Green Forest is listed before Village, as the primary choice', async () => {
    seedHomeGarden(bothFacts);
    await loadPage();
    walkThroughHomeGate();
    await settle();
    const forest = shownButton(/green forest/i)!;
    const village = shownButton(/village/i)!;
    expect(forest.compareDocumentPosition(village) & Node.DOCUMENT_POSITION_FOLLOWING).not.toBe(0);
  });
});
