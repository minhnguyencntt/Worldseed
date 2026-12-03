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

const seed = () =>
  localStorage.setItem(
    STORAGE_KEY,
    JSON.stringify({
      version: STATE_VERSION,
      started: true,
      screen: 'garden',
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
    matches: true, // reduced motion: the start screen goes away at once
    media: q,
    addEventListener() {},
    removeEventListener() {},
  }));
  await import('./main');
  await new Promise((r) => setTimeout(r, 0));
}

const startButton = () => document.querySelector('.start-button');
const dialog = () => document.querySelector<HTMLElement>('[data-confirm-dialog]');
const click = (el: Element | null | undefined) => (el as HTMLElement).click();
const dialogButton = (label: string) =>
  [...document.querySelectorAll<HTMLElement>('[data-confirm-dialog] button')].find((b) => b.textContent?.trim() === label);
const saved = () => {
  const raw = localStorage.getItem(STORAGE_KEY);
  return raw ? JSON.parse(raw) : null;
};
const settle = () => new Promise((r) => setTimeout(r, 20));

beforeEach(() => {
  localStorage.clear();
  vi.unstubAllGlobals();
});

describe('START OVER confirm wipes the save and restarts', () => {
  it('opens the confirm dialog when START OVER is tapped, without changing the save', async () => {
    seed();
    await loadPage();
    click(document.querySelector('[data-start-over-button]'));
    expect(dialog()).not.toBeNull();
    expect(saved().inventory).toHaveLength(1);
  });

  it('keeps the game and the save when the dialog is cancelled', async () => {
    seed();
    await loadPage();
    click(document.querySelector('[data-start-over-button]'));
    click(dialogButton('CANCEL'));
    await settle();
    expect(dialog()).toBeNull();
    expect(startButton()).toBeNull();
    expect(document.querySelector('[data-garden-screen]')).not.toBeNull();
    expect(saved().started).toBe(true);
    expect(saved().inventory).toHaveLength(1);
    expect(saved().journal).toEqual(['Woke up', 'Found a key']);
  });

  it('on confirm shows the start screen with START ADVENTURE and an empty save', async () => {
    seed();
    await loadPage();
    click(document.querySelector('[data-start-over-button]'));
    click(dialogButton('START OVER'));
    await settle();
    expect(dialog()).toBeNull();
    expect(startButton()).not.toBeNull();
    const s = saved();
    if (s) {
      expect(s.started).toBe(false);
      expect(s.inventory.map((i: { id: string }) => i.id)).toEqual(['seed']);
      expect(s.journal).toEqual([]);
      expect(s.looted).toEqual([]);
    }
  });

  it('tears down the old screens, panes and HUD buttons', async () => {
    seed();
    await loadPage();
    click(document.querySelector('[data-start-over-button]'));
    click(dialogButton('START OVER'));
    await settle();
    expect(document.querySelector('[data-garden-screen]')).toBeNull();
    expect(document.querySelector('[data-room-screen]')).toBeNull();
    expect(document.querySelector('[data-inventory]')).toBeNull();
    expect(document.querySelector('[data-inventory-button]')).toBeNull();
    expect(document.querySelector('[data-start-over-button]')).toBeNull();
    expect(document.querySelectorAll('.start-button')).toHaveLength(1);
  });

  it('starting again gives an empty game with the boy at the first spawn, one HUD', async () => {
    seed();
    await loadPage();
    click(document.querySelector('[data-start-over-button]'));
    click(dialogButton('START OVER'));
    await settle();
    window.dispatchEvent(new CustomEvent(START_EVENT));
    await settle();
    expect(startButton()).toBeNull();
    expect(document.querySelectorAll('[data-room-screen]')).toHaveLength(1);
    expect(document.querySelectorAll('[data-inventory-button]')).toHaveLength(1);
    expect(document.querySelectorAll('[data-start-over-button]')).toHaveLength(1);
    const s = saved();
    const door = boysRoom.objects.find((o) => o.id === 'door')!.position;
    expect(s.screen).toBe('room');
    expect(s.position).toEqual({ x: door.x, y: door.y });
    expect(s.inventory.map((i: { id: string }) => i.id)).toEqual(['seed']);
    expect(s.journal).toEqual([]);
    expect(s.looted).toEqual([]);
  });

  it('a reload after confirming starts fresh on the start screen', async () => {
    seed();
    await loadPage();
    click(document.querySelector('[data-start-over-button]'));
    click(dialogButton('START OVER'));
    await settle();
    await loadPage();
    expect(startButton()).not.toBeNull();
    expect(document.querySelector('[data-room-screen]')).toBeNull();
    expect(document.querySelector('[data-garden-screen]')).toBeNull();
  });
});
