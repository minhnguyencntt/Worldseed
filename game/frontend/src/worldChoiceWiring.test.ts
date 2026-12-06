// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { STORAGE_KEY, STATE_VERSION } from './room/gameState';
import { boysRoom } from './room/rooms/boysRoom';
import { winterRoom } from './room/rooms/winterRoom';
import { START_EVENT } from './ui/StartButton';
import { LOOK_OUTSIDE_JOURNAL } from './ui/OutsideView';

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

const ROOM_HOOKS_KEY = 'roomHooks';
const doorPosition = boysRoom.objects.find((o) => o.id === 'door')!.position;

const seed = (over: Record<string, unknown> = {}) =>
  localStorage.setItem(
    STORAGE_KEY,
    JSON.stringify({
      version: STATE_VERSION,
      started: true,
      world: boysRoom.id,
      screen: 'room',
      position: { ...doorPosition },
      facing: 'down',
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
const click = (sel: string) => q<HTMLButtonElement>(sel)!.click();
const liveGames = (sceneName: string) => games.filter((g) => !g.destroyed && g.sceneName === sceneName);
const roomHooks = () =>
  liveGames('RoomScene').at(-1)!.values.get(ROOM_HOOKS_KEY) as {
    onDoorReady(tapId: number): void;
    onLeaveObject(tapId: number): void;
  };

/** Opens the door choice from the boy standing at the door, as the room scene reports it: the door tap starts, then he arrives. */
function standAtDoor() {
  roomHooks().onLeaveObject(1);
  roomHooks().onDoorReady(1);
}

const WORLD_CHOICE = '[data-world-choice]';
const pickWorld = (world: 'garden' | 'winter') => click(`${WORLD_CHOICE} button[data-action="${world}"]`);
const cancelWorldChoice = () => click(`${WORLD_CHOICE} button[data-action="cancel"]`);

beforeEach(() => {
  localStorage.clear();
  vi.unstubAllGlobals();
});

describe('LOOK OUTSIDE and GO OUTSIDE open the world choice', () => {
  it('LOOK OUTSIDE with the door unlocked shows the choice with both worlds and CANCEL', async () => {
    seed();
    await loadPage();
    standAtDoor();
    click('[data-door-choice] button[data-action="look"]');
    expect(visible(q(WORLD_CHOICE))).toBe(true);
    expect(q(`${WORLD_CHOICE} button[data-action="garden"]`)!.textContent).toContain('THE HOME GARDEN');
    expect(q(`${WORLD_CHOICE} button[data-action="winter"]`)!.textContent).toContain('THE WINTER FESTIVAL');
    expect(q(`${WORLD_CHOICE} button[data-action="cancel"]`)).not.toBeNull();
  });

  it('GO OUTSIDE with the door unlocked shows the same choice', async () => {
    seed();
    await loadPage();
    standAtDoor();
    click('[data-door-choice] button[data-action="go"]');
    expect(visible(q(WORLD_CHOICE))).toBe(true);
    expect(q(`${WORLD_CHOICE} button[data-action="winter"]`)).not.toBeNull();
  });

  it('the choice is not offered while the room is still showing the locked door', async () => {
    seed({ doorUnlocked: false });
    await loadPage();
    standAtDoor();
    // Locked: the door panel offers no LOOK OUTSIDE or GO OUTSIDE, only the locked line.
    expect(visible(q('[data-door-choice]'))).toBe(true);
    expect(q('[data-door-choice] button[data-action="go"]')).toBeNull();
    expect(q('[data-door-choice] button[data-action="look"]')).toBeNull();
    expect(q('[data-door-choice] [data-locked-line]')).not.toBeNull();
    expect(visible(q(WORLD_CHOICE))).toBe(false);
    expect(q('[data-room-screen]')!.hidden).toBe(false);
  });
});

describe('CANCEL on the world choice keeps the room', () => {
  it('leaves the room shown with no world opened and the save still on the room', async () => {
    seed();
    await loadPage();
    standAtDoor();
    click('[data-door-choice] button[data-action="look"]');
    cancelWorldChoice();
    await settle();
    expect(visible(q(WORLD_CHOICE))).toBe(false);
    expect(q('[data-room-screen]')!.hidden).toBe(false);
    expect(q('[data-outside-view]')).toBeNull();
    expect(q('[data-winter-screen]')).toBeNull();
    expect(q('[data-garden-screen]')).toBeNull();
    expect(liveGames('WinterScene')).toHaveLength(0);
    expect(saved().screen).toBe('room');
  });

  it('does not add the looked-outside journal line when the choice is cancelled', async () => {
    seed();
    await loadPage();
    standAtDoor();
    click('[data-door-choice] button[data-action="look"]');
    cancelWorldChoice();
    await settle();
    expect(saved().journal).not.toContain(LOOK_OUTSIDE_JOURNAL);
  });
});

describe('picking a world opens it', () => {
  it('LOOK OUTSIDE then THE WINTER FESTIVAL shows the winter view over the room', async () => {
    seed();
    await loadPage();
    standAtDoor();
    click('[data-door-choice] button[data-action="look"]');
    pickWorld('winter');
    await settle();
    expect(visible(q(WORLD_CHOICE))).toBe(false);
    expect(q('[data-outside-view] [data-winter-screen]')).not.toBeNull();
    expect(q('[data-room-screen]')!.hidden).toBe(true);
    expect(liveGames('WinterScene')).toHaveLength(1);
    expect(saved().world).toBe(winterRoom.id);
  });

  it('LOOK OUTSIDE then THE HOME GARDEN opens the door look over the room', async () => {
    seed();
    await loadPage();
    standAtDoor();
    click('[data-door-choice] button[data-action="look"]');
    pickWorld('garden');
    await settle();
    expect(q('[data-door-look]')).not.toBeNull();
    expect(q('[data-garden-screen]')).toBeNull();
    expect(q('[data-winter-screen]')).toBeNull();
    expect(q('[data-room-screen]')!.hidden).toBe(false);
    expect(saved().world).toBe(boysRoom.id);
  });

  it('GO OUTSIDE then THE WINTER FESTIVAL opens the winter walkable screen and leaves the room', async () => {
    seed();
    await loadPage();
    standAtDoor();
    click('[data-door-choice] button[data-action="go"]');
    pickWorld('winter');
    await settle();
    expect(q('[data-winter-screen]')).not.toBeNull();
    expect(q('[data-room-screen]')).toBeNull();
    expect(liveGames('RoomScene')).toHaveLength(0);
    expect(liveGames('WinterScene')).toHaveLength(1);
    expect(saved().world).toBe(winterRoom.id);
  });

  it('GO OUTSIDE then THE HOME GARDEN opens the garden screen as before', async () => {
    seed();
    await loadPage();
    standAtDoor();
    click('[data-door-choice] button[data-action="go"]');
    pickWorld('garden');
    await settle();
    expect(q('[data-garden-screen]')).not.toBeNull();
    expect(q('[data-winter-screen]')).toBeNull();
    expect(saved().screen).toBe('garden');
  });
});

describe('the winter world keeps the shell working', () => {
  const enterWinterScreen = async () => {
    seed();
    await loadPage();
    standAtDoor();
    click('[data-door-choice] button[data-action="go"]');
    pickWorld('winter');
    await settle();
  };

  it('WHAT NEXT? in the winter world names the winter screen', async () => {
    await enterWinterScreen();
    click('[data-what-next-button]');
    await settle();
    const target = q('[data-suggestion-target]');
    expect(target).not.toBeNull();
    expect(target!.textContent).toContain(winterRoom.name);
  });

  it('START OVER in the winter world confirms, then the room is shown again after START', async () => {
    await enterWinterScreen();
    click('[data-start-over-button]');
    const confirm = [...document.querySelectorAll<HTMLButtonElement>('[data-confirm-dialog] button')].find(
      (b) => b.textContent?.trim() === 'START OVER',
    );
    confirm!.click();
    await settle();
    expect(q('[data-winter-screen]')).toBeNull();
    window.dispatchEvent(new Event(START_EVENT));
    await settle();
    expect(q('[data-room-screen]')).not.toBeNull();
    expect(q('[data-room-screen]')!.hidden).toBe(false);
    expect(q('[data-winter-screen]')).toBeNull();
    expect(saved().world).toBe(boysRoom.id);
  });
});

describe('reload in the winter world', () => {
  it('puts the boy back in the winter world at his saved position', async () => {
    seed();
    await loadPage();
    standAtDoor();
    click('[data-door-choice] button[data-action="go"]');
    pickWorld('winter');
    await settle();

    // The saved position the winter world stores for the boy.
    const state = saved();
    state.position = { x: 120, y: 100 };
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));

    await loadPage();
    expect(q('[data-winter-screen]')).not.toBeNull();
    expect(q('[data-room-screen]')).toBeNull();
    const winter = liveGames('WinterScene').at(-1);
    expect(winter).toBeDefined();
    const placed = [...winter!.values.values()].some((v) => {
      const p = (v as { position?: { x: number; y: number } } | null)?.position;
      return p?.x === 120 && p?.y === 100;
    });
    expect(placed).toBe(true);
  });
});
