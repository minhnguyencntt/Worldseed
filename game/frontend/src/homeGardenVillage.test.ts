// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { STORAGE_KEY, STATE_VERSION } from './room/gameState';
import { boysRoom } from './room/rooms/boysRoom';
import { villageRoom } from './room/rooms/villageRoom';
import { VILLAGE_ARRIVAL_LINES, VILLAGE_SUBTITLE, VILLAGE_TITLE } from './ui/VillageLayout';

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
const VILLAGE_HOOKS_KEY = 'villageHooks';
/** The Home Garden's gate, in its room pixels (the drawn gate's middle). */
const HOME_GATE = { x: 160, y: 170 };
/** The line the garden gate used to give; the gate now takes the boy into the village with no line. */
const OLD_GATE_LINE = 'EXPLORE IT ANOTHER DAY';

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
      inventory: [],
      journal: ['Woke up'],
      ...over,
    }),
  );

const saved = () => JSON.parse(localStorage.getItem(STORAGE_KEY) ?? 'null');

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
const visible = (el: Element | null) => !!el && !(el as HTMLElement).hidden && el.isConnected;
const q = <T extends Element = HTMLElement>(sel: string) => document.querySelector<T>(sel);
const norm = (s: string | null | undefined) => (s ?? '').replace(/\s+/g, ' ').toUpperCase();
const liveGames = (sceneName: string) => games.filter((g) => !g.destroyed && g.sceneName === sceneName);
const gardenHooks = () =>
  liveGames('GardenScene').at(-1)!.values.get(GARDEN_HOOKS_KEY) as { onGateTap(): void };
const villageHooks = () =>
  liveGames('VillageScene').at(-1)!.values.get(VILLAGE_HOOKS_KEY) as { onReturn(): void };

/** The boy has walked to the Home Garden's gate and the garden scene reports it. */
const walkThroughHomeGate = () => gardenHooks().onGateTap();
/** The boy has walked to the village's right gate and the village scene reports it. */
const walkBackThroughGate = () => villageHooks().onReturn();

beforeEach(() => {
  localStorage.clear();
  vi.unstubAllGlobals();
});

describe('the home garden gate goes to the village', () => {
  it('shows the village with its title, subtitle and arrival lines', async () => {
    seedHomeGarden();
    await loadPage();
    walkThroughHomeGate();
    await settle();
    const village = q('[data-village-screen]');
    expect(visible(village)).toBe(true);
    const text = norm(village!.textContent);
    expect(text).toContain(norm(VILLAGE_TITLE));
    expect(text).toContain(norm(VILLAGE_SUBTITLE));
    for (const line of VILLAGE_ARRIVAL_LINES) expect(text).toContain(norm(line));
  });

  it('takes the home garden away and saves the village as the screen', async () => {
    seedHomeGarden();
    await loadPage();
    walkThroughHomeGate();
    await settle();
    expect(q('[data-garden-screen]')).toBeNull();
    expect(liveGames('GardenScene')).toHaveLength(0);
    expect(saved().screen).toBe('village');
  });

  it('shows no "explore another day" line anywhere on the page', async () => {
    seedHomeGarden();
    await loadPage();
    walkThroughHomeGate();
    await settle();
    expect(norm(document.body.textContent)).not.toContain(OLD_GATE_LINE);
  });

  it('records the home garden as the place the boy entered the village from', async () => {
    seedHomeGarden();
    await loadPage();
    walkThroughHomeGate();
    await settle();
    expect(saved().villageFrom).toBe('home-garden');
  });
});

describe('the village return gate goes back to the home garden', () => {
  it('shows the home garden again and saves it as the screen and world', async () => {
    seedHomeGarden();
    await loadPage();
    walkThroughHomeGate();
    await settle();
    walkBackThroughGate();
    await settle();
    expect(q('[data-village-screen]')).toBeNull();
    expect(visible(q('[data-garden-screen]'))).toBe(true);
    expect(q('[data-winter-screen]')).toBeNull();
    expect(liveGames('VillageScene')).toHaveLength(0);
    expect(liveGames('GardenScene')).toHaveLength(1);
    expect(saved().screen).toBe('garden');
    expect(saved().world).toBe(boysRoom.id);
  });

  it('still goes back to the home garden after a reload while the boy is in the village', async () => {
    seedHomeGarden({ screen: 'village', position: { ...villageRoom.spawn! }, villageFrom: 'home-garden' });
    await loadPage();
    await settle();
    expect(visible(q('[data-village-screen]'))).toBe(true);
    walkBackThroughGate();
    await settle();
    expect(visible(q('[data-garden-screen]'))).toBe(true);
    expect(q('[data-winter-screen]')).toBeNull();
    expect(saved().world).toBe(boysRoom.id);
  });

  it('the home garden gate and return gate repeat without duplicating the shell buttons', async () => {
    seedHomeGarden();
    await loadPage();
    for (let i = 0; i < 3; i++) {
      walkThroughHomeGate();
      await settle();
      expect(visible(q('[data-village-screen]'))).toBe(true);
      walkBackThroughGate();
      await settle();
      expect(visible(q('[data-garden-screen]'))).toBe(true);
    }
    expect(document.querySelectorAll('[data-village-screen]')).toHaveLength(0);
    expect(document.querySelectorAll('[data-garden-screen]')).toHaveLength(1);
    expect(document.querySelectorAll('[data-start-over-button]').length).toBeLessThanOrEqual(1);
    expect(document.querySelectorAll('[data-what-next-button]').length).toBeLessThanOrEqual(1);
  });
});
