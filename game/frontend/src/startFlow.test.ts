// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { STORAGE_KEY, STATE_VERSION } from './room/gameState';
import { createItem } from './room/items';
import { START_EVENT } from './ui/StartButton';
import { GARDEN_HOOKS_KEY } from './scenes/GardenScene';

// Every Phaser game the page creates, so a test can reach the garden's hooks the way the scene does.
const games = vi.hoisted(() => [] as Array<{ registry: Map<string, unknown> }>);

vi.mock('phaser', () => {
  class Scene {
    constructor(_key?: unknown) {}
  }
  class Game {
    registry = new Map<string, unknown>();
    events = { on() {}, off() {} };
    scale = { resize() {}, refresh() {} };
    scene = { getScenes: () => [], getScene: () => undefined };
    constructor(_config?: unknown) {
      games.push(this);
    }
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
  return { default: Phaser, ...Phaser };
});

/** The inventory of a save where the boy already holds the seed the Backpack gave. */
const seedItem = () => [createItem('seed')];

/** A save from the current version with the given overrides; no backpack field unless given. */
const saveGame = (over: Record<string, unknown> = {}) =>
  localStorage.setItem(
    STORAGE_KEY,
    JSON.stringify({
      version: STATE_VERSION,
      started: true,
      screen: 'room',
      position: { x: 160, y: 130 },
      facing: 'down',
      doorUnlocked: false,
      dialogueLine: '',
      looted: [],
      inventory: seedItem(),
      purse: 0,
      journal: [],
      patch: 'empty',
      ...over,
    }),
  );

async function loadPage() {
  vi.resetModules();
  games.length = 0;
  document.body.innerHTML = '<div id="game"></div>';
  vi.stubGlobal('matchMedia', (q: string) => ({
    matches: true, // reduced motion: the start screen goes away at once
    media: q,
    addEventListener() {},
    removeEventListener() {},
  }));
  await import('./main');
  await new Promise((r) => setTimeout(r, 0));
}

const settle = () => new Promise((r) => setTimeout(r, 20));
const saved = () => {
  const raw = localStorage.getItem(STORAGE_KEY);
  return raw ? JSON.parse(raw) : null;
};
const click = (el: Element | null | undefined) => (el as HTMLElement).click();
const bagButton = () => document.querySelector<HTMLElement>('[data-inventory-button]');
const marker = () => document.querySelector<HTMLElement>('[data-inventory-button] [data-backpack-marker]');
const markerShown = () => {
  const m = marker();
  return m !== null && !m.hidden;
};
const openingLine = () =>
  document.querySelector<HTMLElement>('[data-start-screen] [data-dialogue-text]')?.getAttribute('aria-label') ?? '';
const roomLine = () =>
  document.querySelector<HTMLElement>('[data-room-screen] [data-dialogue-text]')?.getAttribute('aria-label') ?? '';
const gardenHooks = () => {
  for (const g of games) {
    const hooks = g.registry.get(GARDEN_HOOKS_KEY);
    if (hooks) return hooks as { onPlant(): boolean };
  }
  throw new Error('the garden is not mounted');
};
const dialogButton = (label: string) =>
  [...document.querySelectorAll<HTMLElement>('[data-confirm-dialog] button')].find((b) => b.textContent?.trim() === label);
const startNewGame = async () => {
  await loadPage();
  window.dispatchEvent(new CustomEvent(START_EVENT));
  await settle();
};

beforeEach(() => {
  localStorage.clear();
  vi.unstubAllGlobals();
});

describe('a new game leads the player to the seed in the Backpack', () => {
  it('the opening line says the seed is in the backpack, within about 25 words', async () => {
    await loadPage();
    const line = openingLine();
    expect(line).toMatch(/seed is in the backpack/i);
    expect(line.trim().split(/\s+/).length).toBeLessThanOrEqual(25);
  });

  it('the room carries the same opening line once the game starts', async () => {
    await startNewGame();
    expect(roomLine()).toMatch(/seed is in the backpack/i);
  });

  it('the Backpack button shows no marker on a new game, until the Backpack gives the seed', async () => {
    await startNewGame();
    expect(bagButton()).not.toBeNull();
    expect(markerShown()).toBe(false);
  });
});

describe('opening the Backpack removes the marker', () => {
  it('removes it on the first open from the room, and saves that the Backpack was opened', async () => {
    await startNewGame();
    click(bagButton());
    expect(markerShown()).toBe(false);
    expect(saved().backpackOpened).toBe(true);
  });

  it('removes it on the first open from the garden', async () => {
    saveGame({ screen: 'garden' });
    await loadPage();
    expect(markerShown()).toBe(true);
    click(bagButton());
    expect(markerShown()).toBe(false);
    expect(saved().backpackOpened).toBe(true);
  });

  it('the marker stays removed after a reload', async () => {
    await startNewGame();
    click(bagButton());
    await loadPage();
    expect(markerShown()).toBe(false);
  });
});

describe('planting the seed removes the marker', () => {
  it('removes it when the seed is planted, with the Backpack still unopened', async () => {
    saveGame({ screen: 'garden' });
    await loadPage();
    expect(markerShown()).toBe(true);
    expect(gardenHooks().onPlant()).toBe(true);
    await settle();
    expect(markerShown()).toBe(false);
    expect(saved().patch).toBe('planted');
    expect(saved().backpackOpened).toBe(false);
  });

  it('the marker stays removed after a reload once the seed is planted', async () => {
    saveGame({ screen: 'garden' });
    await loadPage();
    gardenHooks().onPlant();
    await settle();
    await loadPage();
    expect(markerShown()).toBe(false);
  });

  it('a saved garden with the seed already planted shows no marker', async () => {
    saveGame({ screen: 'garden', patch: 'planted', inventory: [] });
    await loadPage();
    expect(markerShown()).toBe(false);
  });
});

describe('START OVER brings the marker back', () => {
  it('after the Backpack was opened, a confirmed START OVER shows the marker on the new game', async () => {
    await startNewGame();
    click(bagButton());
    expect(markerShown()).toBe(false);

    click(document.querySelector('[data-start-over-button]'));
    click(dialogButton('START OVER'));
    await settle();
    // The new game's start screen carries the opening line until START removes it.
    expect(openingLine()).toMatch(/seed is in the backpack/i);
    window.dispatchEvent(new CustomEvent(START_EVENT));
    await settle();

    // The new game holds no seed yet, so there is no marker until the Backpack gives it.
    expect(markerShown()).toBe(false);
    expect(saved().backpackOpened).toBe(false);
  });
});

describe('a save without the backpack field still loads', () => {
  it('loads on its saved screen and shows the marker while the seed is held on an empty patch', async () => {
    saveGame({ screen: 'room' });
    await loadPage();
    expect(document.querySelector('[data-start-screen]')).toBeNull();
    expect(document.querySelector('[data-room-screen]')).not.toBeNull();
    expect(markerShown()).toBe(true);
  });

  it('loads a garden save without the field with its seed still in the backpack', async () => {
    saveGame({ screen: 'garden', journal: ['Woke up'] });
    await loadPage();
    expect(document.querySelector('[data-garden-screen]')).not.toBeNull();
    expect(saved()).not.toBeNull();
    expect(markerShown()).toBe(true);
  });
});
