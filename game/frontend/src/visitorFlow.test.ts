// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { STORAGE_KEY, STATE_VERSION } from './room/gameState';
import { boysRoom } from './room/rooms/boysRoom';

// Contract the flow is checked against (set by the ticket, built in main.ts and ui/visitorDiary.ts):
//  - The room has one button named WATCH A VISITOR. Pressing it hides the player's room, shows the
//    visitor diary (a [data-visitor-diary] region with a STOP button, data-action="stop") and runs a
//    visit on a temporary game. Nothing the visit does is written to the saved game.
//  - STOP, at any moment, ends the visit: the diary and the visit's buttons and panels go, every
//    pending visitor step and timer is cancelled, and the player's room is mounted again from the
//    untouched saved game.
//  - When the visit has reached its end, the diary shows a close control (data-action="close",
//    accessible name "Close visitor diary"). Closing it does the same as STOP.
//  - While the visit runs, the inventory, START OVER and WHAT NEXT? controls are unavailable
//    (absent, hidden or disabled).

// Phaser needs a real canvas; the page structure is what these tests check.
vi.mock('phaser', () => {
  class Scene {
    constructor(_key?: string) {}
  }
  class Game {
    events = { on() {}, off() {} };
    registry = { set() {}, get() {} };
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
  return { default: Phaser, ...Phaser };
});

/** A saved game with real progress: moved, looted, paid and carrying things. */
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
      doorUnlocked: true,
      dialogueLine: 'HELLO THERE',
      looted: ['drawer'],
      lookedUnder: ['window'],
      opened: ['window'],
      inventory: [
        { id: 'key', name: 'Key', description: 'A small key', icon: 'key' },
        { id: 'seed', name: 'Seed', description: 'A seed', icon: 'seed' },
      ],
      purse: 12,
      journal: ['Woke up', 'Found a key'],
      patch: 'planted',
      pot: 'empty',
      backpackOpened: true,
      watered: true,
      askedAboutRoad: false,
      weatherTurn: 1,
      mapMarkFollowed: false,
      questsPaid: ['water-seed'],
    }),
  );

async function loadPage() {
  vi.resetModules();
  document.body.innerHTML = '<div id="game"></div>';
  vi.stubGlobal('matchMedia', (q: string) => ({
    matches: false,
    media: q,
    addEventListener() {},
    removeEventListener() {},
  }));
  await import('./main');
  await new Promise((r) => setTimeout(r, 0));
}

const savedRaw = () => localStorage.getItem(STORAGE_KEY);
const saved = () => JSON.parse(savedRaw() ?? 'null');

/** The parts of the player's game a visit must leave alone. */
const progressOf = (s: any) => ({
  position: s.position,
  inventory: s.inventory,
  purse: s.purse,
  journal: s.journal,
  questsPaid: s.questsPaid,
});

const labelOf = (el: Element) => (el.getAttribute('aria-label') ?? el.textContent ?? '').trim();
const visible = (el: HTMLElement | null): el is HTMLElement =>
  !!el && !el.hidden && !el.closest('[hidden]');
const diaries = () => [...document.querySelectorAll<HTMLElement>('[data-visitor-diary]')];
const shownDiaries = () => diaries().filter(visible);
const diaryRoot = () => shownDiaries()[0] ?? null;
const stopButton = () => diaryRoot()?.querySelector<HTMLButtonElement>('button[data-action="stop"]') ?? null;
const closeButton = () => {
  const b = diaryRoot()?.querySelector<HTMLButtonElement>('button[data-action="close"]');
  return b && visible(b) ? b : null;
};
/** True when the player's room is hidden (during a visit it is, and it is shown again after STOP or close). */
function roomHidden(): boolean {
  const room = document.querySelector<HTMLElement>('[data-room-screen]');
  expect(room, 'the player room is in the page').not.toBeNull();
  return room!.closest('[hidden]') !== null;
}
const watchButtons = () =>
  [...document.querySelectorAll<HTMLButtonElement>('button')].filter((b) => labelOf(b) === 'WATCH A VISITOR');
const visibleWatchButtons = () => watchButtons().filter(visible);

const HUD = {
  inventory: '[data-inventory-button]',
  startOver: '[data-start-over-button]',
  whatNext: '[data-what-next-button]',
} as const;

/** True when the control can be used: present, shown and enabled. */
function available(selector: string): boolean {
  const el = document.querySelector<HTMLButtonElement>(selector);
  return visible(el) && !el.disabled;
}

/** Calls to the suggestions service: any request whose address names it. */
const suggestionCalls = (fetchSpy: ReturnType<typeof vi.fn>) =>
  fetchSpy.mock.calls.filter(([url]) => String(url).toLowerCase().includes('suggest'));

const settle = (ms: number) => vi.advanceTimersByTimeAsync(ms);

/** Advances fake time in one-second steps until `done` holds, up to `maxMs`. */
async function advanceUntil(done: () => boolean, maxMs: number) {
  for (let t = 0; t < maxMs && !done(); t += 1000) await settle(1000);
  return done();
}

let fetchSpy: ReturnType<typeof vi.fn>;
let setItemSpy: ReturnType<typeof vi.spyOn>;
let baseline: { progress: ReturnType<typeof progressOf>; raw: string | null; timers: number };

/** Reloads the page: the game is mounted again from whatever is saved. */
async function reload() {
  vi.useRealTimers();
  await loadPage();
  vi.useFakeTimers();
}

/** Presses WATCH A VISITOR once and checks that the visit's diary is up. */
function startVisit() {
  const watch = visibleWatchButtons();
  expect(watch).toHaveLength(1);
  watch[0].click();
  expect(shownDiaries()).toHaveLength(1);
}

/** The player's game is back exactly as it was before the visit. */
function expectRestored() {
  expect(shownDiaries()).toHaveLength(0);
  expect(progressOf(saved())).toEqual(baseline.progress);
  expect(savedRaw()).toBe(baseline.raw);
  expect(suggestionCalls(fetchSpy)).toHaveLength(0);
  expect(setItemSpy.mock.calls.filter(([key]) => key === STORAGE_KEY)).toHaveLength(0);
  expect(visibleWatchButtons()).toHaveLength(1);
  expect(watchButtons()).toHaveLength(1);
  expect(available(HUD.inventory)).toBe(true);
  expect(available(HUD.startOver)).toBe(true);
  expect(available(HUD.whatNext)).toBe(true);
}

beforeEach(async () => {
  localStorage.clear();
  vi.unstubAllGlobals();
  seed();
  fetchSpy = vi.fn(async () => ({ ok: true, status: 200, json: async () => ({}) }));
  vi.stubGlobal('fetch', fetchSpy);
  await loadPage();
  baseline = { progress: progressOf(saved()), raw: savedRaw(), timers: 0 };
  vi.useFakeTimers();
  baseline.timers = vi.getTimerCount();
  setItemSpy = vi.spyOn(Storage.prototype, 'setItem');
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  document.body.innerHTML = '';
  localStorage.clear();
});

describe('WATCH A VISITOR starts and STOP ends a visit', () => {
  it.each([
    ['right after it starts', 0],
    ['after 3 seconds of visit', 3_000],
    ['after 90 seconds of visit', 90_000],
  ])('STOP %s restores the player game unchanged', async (_when, wait) => {
    startVisit();
    await settle(wait);
    stopButton()!.click();

    expectRestored();
    expect(vi.getTimerCount()).toBeLessThanOrEqual(baseline.timers);

    await settle(10 * 60_000);
    expectRestored();
  });

  it('the visit has one room of its own while it runs, and STOP removes it', async () => {
    const visitRooms = () => document.querySelectorAll('[data-visit-room]');
    expect(visitRooms()).toHaveLength(0);

    startVisit();
    await settle(2_000);
    expect(visitRooms()).toHaveLength(1);
    expect(roomHidden()).toBe(true);

    stopButton()!.click();
    expect(visitRooms()).toHaveLength(0);
    expectRestored();
  });

  it('closing a finished visit removes its room, and the player room is shown again', async () => {
    startVisit();
    await advanceUntil(() => closeButton() !== null, 15 * 60_000);
    closeButton()!.click();

    expect(document.querySelectorAll('[data-visit-room]')).toHaveLength(0);
    expect(roomHidden()).toBe(false);
    expectRestored();
  });

  it('STOP leaves no visitor step to fire later', async () => {
    startVisit();
    await settle(5_000);
    stopButton()!.click();
    await settle(10 * 60_000);

    expect(shownDiaries()).toHaveLength(0);
    expect(document.querySelectorAll('[data-entry]')).toHaveLength(0);
    expect(setItemSpy.mock.calls.filter(([key]) => key === STORAGE_KEY)).toHaveLength(0);
  });

  it('a visit that reaches its end is closed without changing the player game', async () => {
    startVisit();
    const finished = await advanceUntil(() => closeButton() !== null, 15 * 60_000);
    expect(finished).toBe(true);

    closeButton()!.click();

    expectRestored();
    await settle(10 * 60_000);
    expectRestored();
  });

  it('closing a finished visit cancels its timers', async () => {
    startVisit();
    await advanceUntil(() => closeButton() !== null, 15 * 60_000);
    closeButton()!.click();

    expect(vi.getTimerCount()).toBeLessThanOrEqual(baseline.timers);
  });

  it('the inventory, START OVER and WHAT NEXT? controls are unavailable during the visit', async () => {
    startVisit();
    await settle(3_000);
    expect(available(HUD.inventory)).toBe(false);
    expect(available(HUD.startOver)).toBe(false);
    expect(available(HUD.whatNext)).toBe(false);

    stopButton()!.click();
    expect(available(HUD.inventory)).toBe(true);
    expect(available(HUD.startOver)).toBe(true);
    expect(available(HUD.whatNext)).toBe(true);
  });

  it('a reload after STOP shows the same saved game', async () => {
    startVisit();
    await settle(3_000);
    stopButton()!.click();

    await reload();

    expect(progressOf(saved())).toEqual(baseline.progress);
    expect(shownDiaries()).toHaveLength(0);
    expect(visibleWatchButtons()).toHaveLength(1);
    expect(suggestionCalls(fetchSpy)).toHaveLength(0);
  });

  it('a reload after closing a finished visit shows the same saved game', async () => {
    startVisit();
    await advanceUntil(() => closeButton() !== null, 15 * 60_000);
    closeButton()!.click();

    await reload();

    expect(progressOf(saved())).toEqual(baseline.progress);
    expect(shownDiaries()).toHaveLength(0);
    expect(visibleWatchButtons()).toHaveLength(1);
  });

  it('starting again after STOP creates no duplicate buttons or panels', async () => {
    for (let round = 0; round < 3; round++) {
      startVisit();
      await settle(2_000);
      expect(diaries()).toHaveLength(1);
      expect(document.querySelectorAll(HUD.inventory)).toHaveLength(1);
      expect(document.querySelectorAll(HUD.startOver)).toHaveLength(1);
      expect(document.querySelectorAll(HUD.whatNext)).toHaveLength(1);

      stopButton()!.click();
      expectRestored();
      expect(document.querySelectorAll('[data-room-screen]').length).toBeLessThanOrEqual(1);
    }
  });

  it('starting again after closing a finished visit creates no duplicate panels', async () => {
    startVisit();
    await advanceUntil(() => closeButton() !== null, 15 * 60_000);
    closeButton()!.click();

    startVisit();
    expect(diaries()).toHaveLength(1);
    stopButton()!.click();

    expectRestored();
  });
});
