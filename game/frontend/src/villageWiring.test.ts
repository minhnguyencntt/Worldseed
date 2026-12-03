// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { STORAGE_KEY, STATE_VERSION } from './room/gameState';
import { winterRoom } from './room/rooms/winterRoom';
import { villageRoom } from './room/rooms/villageRoom';
import { VILLAGE_ARRIVAL_LINES, VILLAGE_SUBTITLE, VILLAGE_TITLE } from './ui/VillageLayout';
import { VILLAGE_HOOKS_KEY } from './scenes/VillageScene';
import { START_EVENT } from './ui/StartButton';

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

const WINTER_HOOKS_KEY = 'winterHooks';
const GATE = { x: 160, y: 170 };

const seed = (over: Record<string, unknown> = {}) =>
  localStorage.setItem(
    STORAGE_KEY,
    JSON.stringify({
      version: STATE_VERSION,
      started: true,
      world: winterRoom.id,
      screen: 'garden',
      position: { ...GATE },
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
const winterHooks = () =>
  liveGames('WinterScene').at(-1)!.values.get(WINTER_HOOKS_KEY) as { onGateTap(): void };
const villageHooks = () =>
  liveGames('VillageScene').at(-1)!.values.get(VILLAGE_HOOKS_KEY) as { onReturn(): void };

/** The boy has walked to the winter gate and the winter scene reports it. */
const walkThroughGate = () => winterHooks().onGateTap();
/** The boy has walked to the village's winter gate and the village scene reports it. */
const walkBackThroughGate = () => villageHooks().onReturn();

beforeEach(() => {
  localStorage.clear();
  vi.unstubAllGlobals();
});

describe('the winter gate goes to the village', () => {
  it('shows the village with its title, subtitle and arrival lines', async () => {
    seed();
    await loadPage();
    walkThroughGate();
    await settle();
    const village = q('[data-village-screen]');
    expect(visible(village)).toBe(true);
    const text = norm(village!.textContent);
    expect(text).toContain(norm(VILLAGE_TITLE));
    expect(text).toContain(norm(VILLAGE_SUBTITLE));
    for (const line of VILLAGE_ARRIVAL_LINES) expect(text).toContain(norm(line));
  });

  it('takes the winter garden away and saves the village as the screen', async () => {
    seed();
    await loadPage();
    walkThroughGate();
    await settle();
    expect(q('[data-winter-screen]')).toBeNull();
    expect(liveGames('WinterScene')).toHaveLength(0);
    expect(saved().screen).toBe('village');
  });

  it('shows the village again after a reload while the boy is in it', async () => {
    seed({ screen: 'village', position: { ...villageRoom.spawn! } });
    await loadPage();
    await settle();
    expect(visible(q('[data-village-screen]'))).toBe(true);
    expect(liveGames('VillageScene')).toHaveLength(1);
  });
});

describe('the village return point goes back to the winter garden', () => {
  it('shows the winter garden again and saves it as the screen', async () => {
    seed();
    await loadPage();
    walkThroughGate();
    await settle();
    walkBackThroughGate();
    await settle();
    expect(q('[data-village-screen]')).toBeNull();
    expect(visible(q('[data-winter-screen]'))).toBe(true);
    expect(liveGames('VillageScene')).toHaveLength(0);
    expect(liveGames('WinterScene')).toHaveLength(1);
    expect(saved().screen).toBe('garden');
    expect(saved().world).toBe(winterRoom.id);
  });
});

describe('the transitions do not duplicate the HUD or the signboard', () => {
  it('keeps one signboard and one action zone through gate and return, repeated', async () => {
    seed();
    await loadPage();
    for (let i = 0; i < 3; i++) {
      walkThroughGate();
      await settle();
      expect(document.querySelectorAll('[data-signboard]')).toHaveLength(1);
      expect(document.querySelectorAll('[data-region="action"]')).toHaveLength(1);
      expect(document.querySelectorAll('[data-what-next-button]').length).toBeLessThanOrEqual(1);
      expect(document.querySelectorAll('[data-start-over-button]').length).toBeLessThanOrEqual(1);
      walkBackThroughGate();
      await settle();
      expect(document.querySelectorAll('[data-signboard]')).toHaveLength(1);
      expect(document.querySelectorAll('[data-region="action"]')).toHaveLength(1);
      expect(document.querySelectorAll('[data-what-next-button]').length).toBeLessThanOrEqual(1);
      expect(document.querySelectorAll('[data-start-over-button]').length).toBeLessThanOrEqual(1);
    }
    expect(liveGames('VillageScene')).toHaveLength(0);
    expect(liveGames('WinterScene')).toHaveLength(1);
  });

  it('leaves no winter or village overlay behind after the return', async () => {
    seed();
    await loadPage();
    walkThroughGate();
    await settle();
    walkBackThroughGate();
    await settle();
    expect(document.querySelectorAll('[data-village-screen]')).toHaveLength(0);
    expect(document.querySelectorAll('[data-winter-screen]')).toHaveLength(1);
  });
});

const ITEM_COCOA = {
  id: 'hot-cocoa',
  name: 'Hot Cocoa',
  description: 'A steaming cup of cocoa with cinnamon.',
  icon: 'hot-cocoa',
};
const inVillage = (over: Record<string, unknown> = {}) =>
  seed({ screen: 'village', position: { ...villageRoom.spawn! }, ...over });
const buttonIn = (container: string, label: string) =>
  [...document.querySelectorAll<HTMLElement>(`${container} button`)].find((b) => b.textContent?.trim() === label);

describe('the shell buttons work on the village', () => {
  it('shows one inventory, one START OVER and one WHAT NEXT? button while the boy is in the village', async () => {
    inVillage();
    await loadPage();
    expect(visible(q('[data-village-screen]'))).toBe(true);
    for (const sel of ['[data-inventory-button]', '[data-start-over-button]', '[data-what-next-button]']) {
      expect(document.querySelectorAll(sel), sel).toHaveLength(1);
      expect(visible(q(sel)), sel).toBe(true);
    }
  });

  it('the inventory button opens the backpack with the purse and the bought items', async () => {
    inVillage({ purse: 7, inventory: [ITEM_COCOA] });
    await loadPage();
    q<HTMLElement>('[data-inventory-button]')!.click();
    await settle();
    const pane = q('[data-inventory]');
    expect(visible(pane)).toBe(true);
    expect(q('[data-purse]')!.textContent?.trim()).toBe('7');
    expect(pane!.querySelector('[data-item="hot-cocoa"]')).not.toBeNull();
  });

  it('WHAT NEXT? opens the idea dialog naming the village', async () => {
    inVillage();
    await loadPage();
    q<HTMLElement>('[data-what-next-button]')!.click();
    await settle();
    const dialog = q('[data-suggestion-dialog]');
    expect(visible(dialog)).toBe(true);
    expect(norm(dialog!.textContent)).toContain(norm(villageRoom.name));
  });

  it('CANCEL closes the idea dialog and the boy stays in the village', async () => {
    inVillage();
    await loadPage();
    q<HTMLElement>('[data-what-next-button]')!.click();
    await settle();
    buttonIn('[data-suggestion-dialog]', 'CANCEL')!.click();
    await settle();
    expect(q('[data-suggestion-dialog]')).toBeNull();
    expect(visible(q('[data-village-screen]'))).toBe(true);
    expect(saved().screen).toBe('village');
  });

  it('START OVER on the village restarts in the room', async () => {
    inVillage({ purse: 9, inventory: [ITEM_COCOA] });
    await loadPage();
    q<HTMLElement>('[data-start-over-button]')!.click();
    buttonIn('[data-confirm-dialog]', 'START OVER')!.click();
    await settle();
    window.dispatchEvent(new CustomEvent(START_EVENT));
    await settle();
    expect(q('[data-village-screen]')).toBeNull();
    expect(visible(q('[data-room-screen]'))).toBe(true);
    expect(saved().screen).toBe('room');
  });

  it('after START OVER from the village the purse is empty and no bought items remain', async () => {
    inVillage({ purse: 9, inventory: [ITEM_COCOA] });
    await loadPage();
    q<HTMLElement>('[data-start-over-button]')!.click();
    buttonIn('[data-confirm-dialog]', 'START OVER')!.click();
    await settle();
    window.dispatchEvent(new CustomEvent(START_EVENT));
    await settle();
    expect(saved().purse).toBe(0);
    expect(saved().inventory.map((i: { id: string }) => i.id)).toEqual(['seed']);
    q<HTMLElement>('[data-inventory-button]')!.click();
    await settle();
    expect(q('[data-purse]')!.textContent?.trim()).toBe('0');
    expect(document.querySelectorAll('[data-item]')).toHaveLength(1);
  });
});
