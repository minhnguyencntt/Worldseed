// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { STORAGE_KEY, STATE_VERSION } from './room/gameState';
import { START_EVENT } from './ui/StartButton';
import { boysRoom } from './room/rooms/boysRoom';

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

const save = (screen: string) =>
  localStorage.setItem(
    STORAGE_KEY,
    JSON.stringify({
      version: STATE_VERSION,
      started: true,
      screen,
      position: { x: 150, y: 70 },
      facing: 'left',
      dialogueLine: 'HELLO THERE',
      looted: ['drawer'],
      inventory: [{ id: 'key', name: 'Key', description: 'A small key', icon: 'key' }],
      journal: ['Woke up', 'Found a key'],
    }),
  );

async function loadPage() {
  vi.resetModules();
  document.body.innerHTML = '<div id="game"></div>';
  vi.stubGlobal('matchMedia', (q: string) => ({
    matches: true,
    media: q,
    addEventListener() {},
    removeEventListener() {},
  }));
  await import('./main');
  await new Promise((r) => setTimeout(r, 0));
}

const dialog = () => document.querySelector<HTMLElement>('[data-confirm-dialog]');
const raw = () => localStorage.getItem(STORAGE_KEY);
const settle = () => new Promise((r) => setTimeout(r, 20));

const cancelWays: Record<string, () => void> = {
  CANCEL: () =>
    [...document.querySelectorAll<HTMLElement>('[data-confirm-dialog] button')]
      .find((b) => b.textContent?.trim() === 'CANCEL')!
      .click(),
  Escape: () => void document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })),
  'a tap outside': () => dialog()!.click(),
};

beforeEach(() => {
  localStorage.clear();
  vi.unstubAllGlobals();
});

describe('cancelling START OVER leaves the saved game unchanged', () => {
  for (const screen of ['room', 'outside', 'garden']) {
    for (const [way, cancel] of Object.entries(cancelWays)) {
      it(`${screen}: ${way} keeps the save identical, facing left`, async () => {
        save(screen);
        await loadPage();
        await settle();
        const before = raw();
        expect(JSON.parse(before!).facing).toBe('left');
        (document.querySelector('[data-start-over-button]') as HTMLElement).click();
        expect(dialog()).not.toBeNull();
        expect(raw()).toBe(before);
        cancel();
        await settle();
        expect(dialog()).toBeNull();
        expect(raw()).toBe(before);
        expect(JSON.parse(raw()!).facing).toBe('left');
      });
    }
  }
});
