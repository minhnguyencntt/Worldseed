// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as phaser from 'phaser';
import { createDefaultState, STATE_VERSION, STORAGE_KEY } from './room/gameState';
import { villageRoom } from './room/rooms/villageRoom';
import { villageHint } from './room/villageHint';

// Acceptance: in the village, tapping SHELL shows the village hint for the saved state.
//  - with coins in the purse, the shop hint shows;
//  - with an empty purse, the coin-earning hint shows;
//  - the old placeholder ('no ideas for the village') never shows.
// The page is mounted as main.ts mounts it; Phaser needs a real canvas, so the game is mocked.

vi.mock('phaser', () => {
  class Scene {
    constructor(_key?: string) {}
  }
  class Game {
    events = { on() {}, off() {} };
    registry = {
      set() {},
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
  return { default: Phaser, ...Phaser };
});

/** A started save with the boy standing in the village, with the given purse and no quest steps done. */
const seedVillage = (purse: number) =>
  localStorage.setItem(
    STORAGE_KEY,
    JSON.stringify({
      version: STATE_VERSION,
      started: true,
      world: villageRoom.id,
      screen: 'village',
      position: { ...villageRoom.spawn! },
      facing: 'down',
      doorUnlocked: false,
      dialogueLine: '',
      looted: [],
      lookedUnder: [],
      opened: [],
      inventory: [],
      purse,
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

async function loadPage(): Promise<void> {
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

/** The village dialogue's text as the player reads it. */
const villageDialogue = () =>
  document.querySelector<HTMLElement>('[data-village-screen] [data-region="dialogue"] [data-dialogue-text]')?.textContent?.trim() ?? '';

/** Taps the SHELL button of the village action zone. */
function tapShell(): void {
  const button = document.querySelector<HTMLButtonElement>('[data-village-screen] [data-region="action"] button[data-action="shell"]');
  if (!button) throw new Error('the village has no SHELL button');
  button.click();
}

const norm = (s: string) => s.replace(/\s+/g, ' ').trim().toUpperCase();

const PLACEHOLDER = /no ideas for the village/i;

beforeEach(() => {
  localStorage.clear();
  vi.unstubAllGlobals();
  vi.stubGlobal('fetch', vi.fn(async () => ({ ok: true, status: 200, json: async () => ({}) })));
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  document.body.innerHTML = '';
  localStorage.clear();
});

describe('village SHELL tap shows the village hint', () => {
  it('shows the shop hint when the player has coins in the purse', async () => {
    seedVillage(5);
    await loadPage();
    tapShell();

    const expected = villageHint({ ...createDefaultState(), purse: 5 });
    expect(norm(villageDialogue())).toBe(norm(expected));
  });

  it('shows the coin-earning hint when the purse is empty', async () => {
    seedVillage(0);
    await loadPage();
    tapShell();

    const expected = villageHint({ ...createDefaultState(), purse: 0 });
    expect(norm(villageDialogue())).toBe(norm(expected));
  });

  it('never shows the old placeholder line after a SHELL tap, with coins or with an empty purse', async () => {
    seedVillage(5);
    await loadPage();
    tapShell();
    expect(villageDialogue()).not.toMatch(PLACEHOLDER);

    document.body.innerHTML = '';
    localStorage.clear();
    seedVillage(0);
    await loadPage();
    tapShell();
    expect(villageDialogue()).not.toMatch(PLACEHOLDER);
  });
});
