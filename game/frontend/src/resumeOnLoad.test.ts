// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { STORAGE_KEY, STATE_VERSION } from './room/gameState';
import { RAIN_LINE } from './room/interactions';

// Phaser needs a real canvas; the page structure is what these tests check.
vi.mock('phaser', () => {
  class Scene {
    constructor(_key?: string) {}
  }
  class Game {
    events = { on() {}, off() {} };
    registry = { set() {}, get() {} };
    scale = { resize() {}, refresh() {} };
    scene = { getScenes: () => [] };
    constructor(_config?: unknown) {}
    destroy() {}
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

const save = (over: Record<string, unknown> = {}) =>
  localStorage.setItem(
    STORAGE_KEY,
    JSON.stringify({
      version: STATE_VERSION,
      started: true,
      screen: 'room',
      position: { x: 123, y: 87 },
      facing: 'left',
      dialogueLine: 'HELLO THERE',
      looted: ['drawer'],
      inventory: [{ id: 'key', name: 'Key', description: 'A small key', icon: 'key' }],
      journal: ['Woke up', 'Found a key'],
      ...over,
    }),
  );

async function loadPage() {
  vi.resetModules();
  document.body.innerHTML = '<div id="game"></div>';
  vi.stubGlobal(
    'matchMedia',
    (q: string) => ({ matches: false, media: q, addEventListener() {}, removeEventListener() {} }),
  );
  await import('./main');
  await new Promise((r) => setTimeout(r, 0));
}

const startButton = () => document.querySelector('.start-button');
// The outside look (door, then view) is a [data-door-look] over the room; its BACK is the one inside it.
const lookView = () => document.querySelector<HTMLElement>('[data-door-look]');
const lookBack = () => document.querySelector<HTMLButtonElement>('[data-door-look] [data-action="back"]');

beforeEach(() => {
  localStorage.clear();
});

describe('resume the saved game on page load', () => {
  it('shows the start screen with START ADVENTURE when there is no save', async () => {
    await loadPage();
    expect(startButton()).not.toBeNull();
    expect(document.querySelector('[data-room-screen]')).toBeNull();
    expect(document.querySelector('[data-garden-screen]')).toBeNull();
  });

  it('shows the start screen when the save is corrupted', async () => {
    localStorage.setItem(STORAGE_KEY, '{not json');
    await loadPage();
    expect(startButton()).not.toBeNull();
    expect(document.querySelector('[data-room-screen]')).toBeNull();
  });

  it('shows the start screen when the save is a game that was not started', async () => {
    save({ started: false });
    await loadPage();
    expect(startButton()).not.toBeNull();
    expect(document.querySelector('[data-room-screen]')).toBeNull();
  });

  it('opens a saved room game directly on the room, without START ADVENTURE', async () => {
    save();
    await loadPage();
    expect(startButton()).toBeNull();
    expect(document.querySelector('[data-room-screen]')).not.toBeNull();
    expect(document.querySelector('[data-garden-screen]')).toBeNull();
  });

  it('opens a saved garden game directly on the garden, without START ADVENTURE', async () => {
    save({ screen: 'garden', position: { x: 150, y: 70 } });
    await loadPage();
    expect(startButton()).toBeNull();
    expect(document.querySelector('[data-garden-screen]')).not.toBeNull();
    expect(document.querySelector('[data-room-screen]')).toBeNull();
  });

  it('keeps the saved state unchanged after resuming', async () => {
    save({ screen: 'garden', position: { x: 150, y: 70 } });
    const before = JSON.parse(localStorage.getItem(STORAGE_KEY)!);
    await loadPage();
    const after = JSON.parse(localStorage.getItem(STORAGE_KEY)!);
    expect(after.started).toBe(true);
    expect(after.screen).toBe('garden');
    expect(after.inventory).toEqual(before.inventory);
    expect(after.looted).toEqual(before.looted);
    expect(after.journal).toEqual(before.journal);
    expect(after.dialogueLine).toBe(before.dialogueLine);
  });

  it('opens with the inventory pane and door choice closed', async () => {
    save();
    await loadPage();
    for (const pane of document.querySelectorAll<HTMLElement>('[data-inventory], [data-door-choice], [data-journey]')) {
      expect(pane.hidden).toBe(true);
    }
  });

  it('shows one inventory button after resuming', async () => {
    save();
    await loadPage();
    expect(document.querySelectorAll('[data-inventory-button]')).toHaveLength(1);
  });

  it('shows one screen at a time after resuming', async () => {
    save();
    await loadPage();
    expect(document.querySelectorAll('[data-room-screen]')).toHaveLength(1);
  });

  it('reopens a saved outside view with its line and BACK button', async () => {
    save({ screen: 'outside' });
    await loadPage();
    expect(startButton()).toBeNull();
    // The home garden look opens its door first; the view (and BACK) follow. The first look is rainy.
    // The map pane keeps its own hidden BACK in the page, so the look's BACK is found inside the look.
    await vi.waitFor(() => expect(lookBack()).not.toBeNull(), { timeout: 3000 });
    expect(lookBack()!.textContent).toBe('BACK');
    expect(lookView()!.textContent).toContain(RAIN_LINE);
  });

  it('returns to the room on BACK and saves the room as the screen', async () => {
    save({ screen: 'outside' });
    await loadPage();
    await vi.waitFor(() => expect(lookBack()).not.toBeNull(), { timeout: 3000 });
    lookBack()!.click();
    expect(document.querySelector('[data-door-look]')).toBeNull();
    const room = document.querySelector<HTMLElement>('[data-room-screen]');
    expect(room).not.toBeNull();
    expect(room!.hidden).toBe(false);
    expect(JSON.parse(localStorage.getItem(STORAGE_KEY)!).screen).toBe('room');
  });

  it('keeps the saved outside screen after resuming, and keeps the bag items', async () => {
    save({ screen: 'outside' });
    await loadPage();
    const after = JSON.parse(localStorage.getItem(STORAGE_KEY)!);
    expect(after.screen).toBe('outside');
    expect(after.inventory).toHaveLength(1);
  });
});
