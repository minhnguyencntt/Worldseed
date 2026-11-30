import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createInitialState } from '@game/state/gameState';
import type { GameState } from '@game/state/types';
import { chooseOption } from '../src/runtime/chooseOption';
import { SAVE_DELAY_MS } from '../src/runtime/sessionAutosave';
import { SESSION_KEY } from '../src/runtime/sessionSnapshot';
import { performObjectAction } from '../src/runtime/objectActions';
import { scene, world } from '../src/runtime/content';
import { useGameStore } from '../src/store/gameStore';
import { useSessionStore } from '../src/store/sessionStore';
import { useUiStore } from '../src/store/uiStore';

// react-dom/client is mocked so main.tsx can be imported without mounting the app into a DOM.
vi.mock('react-dom/client', () => ({
  createRoot: vi.fn(() => ({ render: vi.fn() })),
}));

// The React shell is not under test here; main.tsx only needs the components to exist.
vi.mock('../src/App', () => ({ default: () => null }));
vi.mock('../src/components/AdminApp', () => ({ AdminApp: () => null }));

// The bundled bedroom has no `say` events yet. The bookshelf push action gets one here so the
// object-action flow can be checked for a say line; every other content value stays the real bundle.
vi.mock('../src/runtime/content', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../src/runtime/content')>();
  const scene = {
    ...actual.scene,
    objects: actual.scene.objects.map((o) =>
      o.id !== 'bookshelf'
        ? o
        : {
            ...o,
            actions: o.actions.map((a) =>
              a.id !== 'push'
                ? a
                : {
                    ...a,
                    events: [{ type: 'say' as const, character: 'boy', text: 'The bookshelf is heavy.' }],
                  },
            ),
          },
    ),
  };
  return { ...actual, scene };
});

// Browser localStorage is the only external dependency: a Map-backed fake stands in for it.
function createFakeLocalStorage() {
  const map = new Map<string, string>();
  return {
    getItem: (key: string) => (map.has(key) ? (map.get(key) as string) : null),
    setItem: (key: string, value: string) => {
      map.set(key, String(value));
    },
    removeItem: (key: string) => {
      map.delete(key);
    },
    clear: () => map.clear(),
    key: (index: number) => Array.from(map.keys())[index] ?? null,
    get length() {
      return map.size;
    },
  };
}

const EMPTY_STORY = { speaker: '', line: '', choices: [] };
const OPENING_LINE = "I don't know what to do next. What should we do?";

function resetStores(): void {
  useGameStore.setState({ state: null, focusedObjectId: null });
  useSessionStore.getState().reset();
  useUiStore.setState({ soundEnabled: true });
}

// Runs the flow the ticket names: a say action, then the first dialogue choice, then the last choice.
function runStoryFlow(): void {
  performObjectAction('bookshelf', 'push');
  chooseOption(0);
  chooseOption(0);
}

let fake: ReturnType<typeof createFakeLocalStorage>;

beforeAll(async () => {
  // main.tsx mounts into #root and wires the real autosaver, collector and store subscriptions.
  document.body.innerHTML = '<div id="root"></div>';
  fake = createFakeLocalStorage();
  vi.stubGlobal('localStorage', fake);
  await import('../src/main');
});

beforeEach(() => {
  vi.useFakeTimers();
  fake = createFakeLocalStorage();
  vi.stubGlobal('localStorage', fake);
  resetStores();
  useGameStore.getState().hydrate();
});

afterEach(() => {
  vi.clearAllTimers();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('session store story log', () => {
  it('story log and story are written by chooseOption and performObjectAction', () => {
    // Given a fresh dialogue state with no line on screen yet
    expect(useSessionStore.getState().storyLog).toEqual([]);
    expect(useSessionStore.getState().story).toEqual(EMPTY_STORY);

    // When a say action runs on the bookshelf
    performObjectAction('bookshelf', 'push');

    // Then the last log entry is the say text and the story shows its speaker and the active opening line
    const afterAction = useSessionStore.getState();
    expect(afterAction.storyLog[afterAction.storyLog.length - 1]).toEqual({
      speaker: 'boy',
      text: 'The bookshelf is heavy.',
    });
    expect(afterAction.story.speaker).toBe('boy');
    expect(afterAction.story.line).toBe(OPENING_LINE);
    expect(afterAction.story.choices).toEqual(['Look around the room', "Let's explore"]);

    // When the first dialogue choice is picked
    chooseOption(0);

    // Then the picked choice is appended and the story moves to the next line with its choices
    const afterChoice = useSessionStore.getState();
    expect(afterChoice.storyLog[afterChoice.storyLog.length - 1]).toEqual({
      speaker: 'boy',
      text: 'Look around the room',
    });
    expect(afterChoice.story).toEqual({
      speaker: 'boy',
      line: 'There is a bookshelf, a computer, a bed, a nightstand, a wardrobe, a toy chest, a backpack, a window and a door.',
      choices: ['Okay'],
    });

    // When the last choice of the dialogue is picked
    chooseOption(0);

    // Then the choice is appended and the story is empty because the dialogue has ended
    expect(useSessionStore.getState().storyLog).toEqual([
      { speaker: 'boy', text: 'The bookshelf is heavy.' },
      { speaker: 'boy', text: 'Look around the room' },
      { speaker: 'boy', text: 'Okay' },
    ]);
    expect(useSessionStore.getState().story).toEqual(EMPTY_STORY);
  });
});

describe('snapshot round-trips storyLog and story', () => {
  it('snapshot round-trips storyLog and story', () => {
    // Given the story flow has run and the autosave delay has passed
    runStoryFlow();
    const expectedLog = useSessionStore.getState().storyLog;
    const expectedStory = useSessionStore.getState().story;
    vi.advanceTimersByTime(SAVE_DELAY_MS);

    // Then the snapshot written by the main.tsx builder holds storyLog and story
    const saved = JSON.parse(fake.getItem(SESSION_KEY) as string);
    expect(saved.storyLog).toEqual(expectedLog);
    expect(saved.story).toEqual(expectedStory);

    // When the stores are reset and the game hydrates from that snapshot
    resetStores();
    expect(useSessionStore.getState().storyLog).toEqual([]);
    useGameStore.getState().hydrate();

    // Then storyLog and story are restored
    expect(useSessionStore.getState().storyLog).toEqual(expectedLog);
    expect(useSessionStore.getState().story).toEqual(expectedStory);
  });

  it('snapshot round-trips: a snapshot without storyLog or story hydrates with storyLog [] and empty story', () => {
    // Given an old v2 snapshot that has neither storyLog nor story
    const state: GameState = createInitialState(world, scene);
    fake.setItem(
      SESSION_KEY,
      JSON.stringify({
        version: 2,
        started: true,
        boy: null,
        openTab: 'inventory',
        panelCollapsed: false,
        soundEnabled: true,
        state,
      }),
    );

    // When the game hydrates from it
    resetStores();
    useGameStore.getState().hydrate();

    // Then storyLog is [] and story is empty
    expect(useSessionStore.getState().started).toBe(true);
    expect(useSessionStore.getState().storyLog).toEqual([]);
    expect(useSessionStore.getState().story).toEqual(EMPTY_STORY);
  });
});
