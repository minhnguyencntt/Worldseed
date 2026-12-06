// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as phaser from 'phaser';
import { STATE_VERSION, STORAGE_KEY } from './room/gameState';
import { boysRoom } from './room/rooms/boysRoom';
import { ROOM_HOOKS_KEY } from './scenes/RoomScene';

// The room hooks main.ts gives the room scene. The scene calls them the way the real room does:
//  - a tap on an object first calls onLeaveObject (the old menu and line go), then, once the boy
//    reaches the object, onObjectReady with that object's id (its menu opens and its line shows).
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
    Scenes: { Events: { SHUTDOWN: 'shutdown' } },
    Core: { Events: { POST_RENDER: 'postrender' } },
    GameObjects: { Sprite: class {}, GameObject: class {} },
    Input: { Pointer: class {} },
  };
  return { default: Phaser, ...Phaser, registrySets };
});

/** A started save with the boy in his room: the table's line and menu are not on screen yet. */
const seed = () =>
  localStorage.setItem(
    STORAGE_KEY,
    JSON.stringify({
      version: STATE_VERSION,
      started: true,
      world: boysRoom.id,
      screen: 'room',
      position: { x: 123, y: 87 },
      facing: 'left',
      doorUnlocked: false,
      dialogueLine: '',
      looted: ['drawer'],
      lookedUnder: [],
      opened: [],
      inventory: [],
      purse: 0,
      journal: [],
      patch: 'empty',
      pot: 'empty',
      backpackOpened: false,
      watered: false,
      askedAboutRoad: false,
      weatherTurn: 0,
      mapMarkFollowed: false,
      questsPaid: [],
    }),
  );

/** The room hooks of the room game main.ts mounted last. */
type RoomHooks = {
  onObjectReady(id: string): void;
  onLeaveObject(): void;
  onDoorReady(): void;
};

async function loadPage(): Promise<RoomHooks> {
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
  const hooks = sets.filter(([key]) => key === ROOM_HOOKS_KEY).pop();
  if (!hooks) throw new Error('main.ts did not mount the room');
  return hooks[1] as RoomHooks;
}

const objectById = (id: string) => boysRoom.objects.find((o) => o.id === id)!;

/** The dialogue panel's text as the player reads it. */
const dialogueText = () =>
  document.querySelector<HTMLElement>('[data-region="dialogue"] [data-dialogue-text]')?.textContent?.trim() ?? '';

/** The action menu's buttons the player can use, in order (empty when no menu is open). */
function menuActions(): string[] {
  const bar = document.querySelector<HTMLElement>('[data-action-bar]');
  if (!bar || bar.hidden || bar.closest('[hidden]')) return [];
  return [...bar.querySelectorAll<HTMLButtonElement>('button[data-action]')]
    .filter((b) => !b.hidden)
    .map((b) => b.getAttribute('data-action') ?? '');
}

beforeEach(() => {
  localStorage.clear();
  vi.unstubAllGlobals();
  seed();
  vi.stubGlobal('fetch', vi.fn(async () => ({ ok: true, status: 200, json: async () => ({}) })));
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  document.body.innerHTML = '';
  localStorage.clear();
});

describe('room hooks show only the newest tapped object', () => {
  it('after the table, a bed tap whose walk ends shows the bed line and only the bed menu', async () => {
    // The menu a bed shows when it is the only tap: the reference for the bed's own actions.
    const bedHooks = await loadPage();
    bedHooks.onObjectReady('bed');
    const bedMenu = menuActions();
    expect(bedMenu.length).toBeGreaterThan(0);
    expect(dialogueText()).toBe(objectById('bed').inspect);

    // The room with the table line and menu on screen, then the bed tap.
    const hooks = await loadPage();
    hooks.onObjectReady('table');
    expect(menuActions()).toContain('look-at-screen');
    expect(dialogueText()).toBe(objectById('table').inspect);

    hooks.onLeaveObject();
    hooks.onObjectReady('bed');

    expect(dialogueText()).toBe(objectById('bed').inspect);
    expect(menuActions()).toEqual(bedMenu);
    expect(menuActions()).not.toContain('look-at-screen');
    expect(document.querySelectorAll('[data-action="look-at-screen"]')).toHaveLength(0);
    expect(dialogueText()).not.toContain(objectById('table').inspect);
  });

  it('a new tap clears the table menu and line before the walk to the bed ends', async () => {
    const hooks = await loadPage();
    hooks.onObjectReady('table');
    expect(menuActions()).toContain('look-at-screen');

    hooks.onLeaveObject();

    expect(menuActions()).toEqual([]);
    expect(document.querySelectorAll('[data-action="look-at-screen"]')).toHaveLength(0);
    expect(dialogueText()).not.toBe(objectById('table').inspect);
  });
});
