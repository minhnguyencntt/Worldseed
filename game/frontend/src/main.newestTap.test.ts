// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as phaser from 'phaser';
import { STATE_VERSION, STORAGE_KEY } from './room/gameState';
import { boysRoom } from './room/rooms/boysRoom';
import { ROOM_HOOKS_KEY } from './scenes/RoomScene';

// The room hooks main.ts gives the room scene. The scene calls them the way the real room does:
//  - each tap carries its own tap id. A tap on an object first calls onLeaveObject with its id (the
//    old menu and line go), then, once the boy reaches the object, onObjectReady with that object's id
//    and the same tap id (its menu opens and its line shows).
//  - a callback from a tap that is not the newest one (an older tap whose walk ends late) changes nothing.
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
  onObjectReady(id: string, tapId: number): void;
  onLeaveObject(tapId: number): void;
  onDoorReady(tapId: number): void;
};

/** Tap ids the scene gives each tap, in the order the taps start. */
const TAP_A = 1;
const TAP_B = 2;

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

/** The door choice is open when its modal is shown. */
const doorChoiceOpen = () => {
  const door = document.querySelector<HTMLElement>('[data-door-choice]');
  if (!door) throw new Error('the room has no door choice');
  return !door.hidden;
};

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
    bedHooks.onLeaveObject(TAP_A);
    bedHooks.onObjectReady('bed', TAP_A);
    const bedMenu = menuActions();
    expect(bedMenu.length).toBeGreaterThan(0);
    expect(dialogueText()).toBe(objectById('bed').inspect);

    // The room with the table line and menu on screen, then the bed tap.
    const hooks = await loadPage();
    hooks.onLeaveObject(TAP_A);
    hooks.onObjectReady('table', TAP_A);
    expect(menuActions()).toContain('look-at-screen');
    expect(dialogueText()).toBe(objectById('table').inspect);

    hooks.onLeaveObject(TAP_B);
    hooks.onObjectReady('bed', TAP_B);

    expect(dialogueText()).toBe(objectById('bed').inspect);
    expect(menuActions()).toEqual(bedMenu);
    expect(menuActions()).not.toContain('look-at-screen');
    expect(document.querySelectorAll('[data-action="look-at-screen"]')).toHaveLength(0);
    expect(dialogueText()).not.toContain(objectById('table').inspect);
  });

  it('a new tap clears the table menu and line before the walk to the bed ends', async () => {
    const hooks = await loadPage();
    hooks.onLeaveObject(TAP_A);
    hooks.onObjectReady('table', TAP_A);
    expect(menuActions()).toContain('look-at-screen');

    hooks.onLeaveObject(TAP_B);

    expect(menuActions()).toEqual([]);
    expect(document.querySelectorAll('[data-action="look-at-screen"]')).toHaveLength(0);
    expect(dialogueText()).not.toBe(objectById('table').inspect);
  });
});

describe('a late callback from an older tap never shows its line or menu', () => {
  it('the older tap arrives after the newer tap started: no table line or menu, the bed arrival still shows', async () => {
    const hooks = await loadPage();
    hooks.onLeaveObject(TAP_A);
    hooks.onLeaveObject(TAP_B);

    // Tap A's walk ends late, after tap B started.
    hooks.onObjectReady('table', TAP_A);
    expect(menuActions()).toEqual([]);
    expect(document.querySelectorAll('[data-action="look-at-screen"]')).toHaveLength(0);
    expect(dialogueText()).toBe('');

    // Tap B arrives: its own line and its non-empty menu, with no table text.
    hooks.onObjectReady('bed', TAP_B);
    expect(dialogueText()).toBe(objectById('bed').inspect);
    expect(menuActions().length).toBeGreaterThan(0);
    expect(menuActions()).not.toContain('look-at-screen');
    expect(dialogueText()).not.toContain(objectById('table').inspect);
  });

  it('the older tap arrives after the newer tap has arrived: the bed line and menu stay', async () => {
    const reference = await loadPage();
    reference.onLeaveObject(TAP_B);
    reference.onObjectReady('bed', TAP_B);
    const bedMenu = menuActions();

    const hooks = await loadPage();
    hooks.onLeaveObject(TAP_A);
    hooks.onLeaveObject(TAP_B);
    hooks.onObjectReady('bed', TAP_B);

    hooks.onObjectReady('table', TAP_A);

    expect(dialogueText()).toBe(objectById('bed').inspect);
    expect(menuActions()).toEqual(bedMenu);
    expect(menuActions()).not.toContain('look-at-screen');
    expect(dialogueText()).not.toContain(objectById('table').inspect);
  });

  it('a leave from the older tap does not clear the newer tap line or menu', async () => {
    const reference = await loadPage();
    reference.onLeaveObject(TAP_B);
    reference.onObjectReady('bed', TAP_B);
    const bedMenu = menuActions();

    const hooks = await loadPage();
    hooks.onLeaveObject(TAP_A);
    hooks.onLeaveObject(TAP_B);
    hooks.onObjectReady('bed', TAP_B);

    hooks.onLeaveObject(TAP_A);

    expect(dialogueText()).toBe(objectById('bed').inspect);
    expect(menuActions()).toEqual(bedMenu);
  });

  it('a door arrival from an older tap does not open the door choice over the newer tap', async () => {
    const hooks = await loadPage();
    hooks.onLeaveObject(TAP_A);
    hooks.onLeaveObject(TAP_B);
    hooks.onObjectReady('bed', TAP_B);
    const bedMenu = menuActions();

    hooks.onDoorReady(TAP_A);

    expect(doorChoiceOpen()).toBe(false);
    expect(menuActions()).toEqual(bedMenu);
    expect(dialogueText()).toBe(objectById('bed').inspect);
  });

  it('the newest tap door arrival still opens the door choice', async () => {
    const hooks = await loadPage();
    hooks.onLeaveObject(TAP_A);
    hooks.onLeaveObject(TAP_B);

    hooks.onDoorReady(TAP_B);

    expect(doorChoiceOpen()).toBe(true);
  });
});
