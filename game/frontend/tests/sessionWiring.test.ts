// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { createElement } from 'react';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createInitialState } from '@game/state/gameState';
import { serializeState } from '@game/state/persistence';
import { useGameStore } from '../src/store/gameStore';
import { useSessionStore } from '../src/store/sessionStore';
import { useUiStore } from '../src/store/uiStore';
import { SESSION_KEY, buildSnapshot } from '../src/runtime/sessionSnapshot';
import { SAVE_DELAY_MS, type Autosaver } from '../src/runtime/sessionAutosave';
import { STORAGE_KEY } from '../src/runtime/storage';
import { scene, world } from '../src/runtime/content';
import { chooseOption } from '../src/runtime/chooseOption';
import { StoryPanel } from '../src/components/StoryPanel';
import { GameLayout } from '../src/components/GameLayout';
import { INVENTORY_SLOT_COUNT } from '../src/lib/storyPanelData';
import { disposeTestAutosaver, registerTestAutosaver } from './helpers/testAutosaver';

// chooseOption touches the game runner; the restored UI only needs it as a click target, so it is a vi.fn.
vi.mock('../src/runtime/chooseOption', () => ({ chooseOption: vi.fn() }));
vi.mock('../src/components/PhaserHost', () => ({ PhaserHost: () => null }));
vi.mock('phaser', () => ({ default: {} }));
vi.mock('../src/phaser/createGame', () => ({ createGame: vi.fn() }));
vi.mock('../src/theme/loadFonts', () => ({ loadFonts: vi.fn(() => Promise.resolve()) }));

// The browser localStorage is the only external dependency: a Map-backed fake stands in for it.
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

function resetStores(): void {
  useGameStore.setState({ state: null, focusedObjectId: null });
  useSessionStore.getState().reset();
  useUiStore.setState({ soundEnabled: true });
}

describe('useGameStore hydrate restores the session snapshot', () => {
  let fake: ReturnType<typeof createFakeLocalStorage>;

  beforeEach(() => {
    fake = createFakeLocalStorage();
    vi.stubGlobal('localStorage', fake);
    resetStores();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('hydrate applies a valid v2 snapshot: core state from the snapshot, session fields and sound from their stores', () => {
    // Given a valid v2 snapshot with non-default values
    const core = { ...createInitialState(world, scene), inventory: ['key'] };
    const snapshot = buildSnapshot({
      started: true,
      boy: { x: 120, facing: 'left' },
      storyLog: [{ speaker: 'Mum', text: 'Dinner is ready.' }],
      story: { speaker: 'Mum', line: 'Dinner is ready.', choices: ['Coming'] },
      openTab: 'log',
      panelCollapsed: true,
      soundEnabled: false,
      state: core,
    });
    fake.setItem(SESSION_KEY, JSON.stringify(snapshot));

    // When the game store hydrates at boot
    useGameStore.getState().hydrate();

    // Then the core state and the session store match the snapshot
    expect(useGameStore.getState().state?.currentScene).toBe(snapshot.currentScene);
    expect(useGameStore.getState().state?.inventory).toEqual(['key']);
    expect(useSessionStore.getState().started).toBe(true);
    expect(useSessionStore.getState().openTab).toBe('log');
    expect(useSessionStore.getState().panelCollapsed).toBe(true);
    expect(useSessionStore.getState().boy).toEqual({ x: 120, facing: 'left' });
    expect(useSessionStore.getState().storyLog).toEqual([{ speaker: 'Mum', text: 'Dinner is ready.' }]);
    expect(useUiStore.getState().soundEnabled).toBe(false);
  });

  it('hydrate upgrades a v1-only save: started is true and the core state is restored', () => {
    // Given only the legacy v1 envelope is in storage
    const core = { ...createInitialState(world, scene), inventory: ['key'] };
    fake.setItem(STORAGE_KEY, serializeState(core));

    // When the game store hydrates
    useGameStore.getState().hydrate();

    // Then the upgraded session is started and the saved inventory is restored
    expect(useSessionStore.getState().started).toBe(true);
    expect(useGameStore.getState().state?.inventory).toEqual(['key']);
  });

  it('hydrate falls back to a fresh state and removes the key when the v2 value is corrupt', () => {
    // Given a corrupt string under the v2 session key
    fake.setItem(SESSION_KEY, '{bad');

    // When the game store hydrates
    useGameStore.getState().hydrate();

    // Then the state is the fresh initial state, the session is not started, and the corrupt key is gone
    expect(useGameStore.getState().state).toEqual(createInitialState(world, scene));
    expect(useSessionStore.getState().started).toBe(false);
    expect(fake.getItem(SESSION_KEY)).toBeNull();
  });
});

describe('useGameStore setState writes once after SAVE_DELAY_MS', () => {
  let fake: ReturnType<typeof createFakeLocalStorage>;
  let autosaver: Autosaver;

  beforeEach(() => {
    vi.useFakeTimers();
    fake = createFakeLocalStorage();
    vi.stubGlobal('localStorage', fake);
    resetStores();
    autosaver = registerTestAutosaver();
    useGameStore.getState().hydrate();
  });

  afterEach(() => {
    disposeTestAutosaver(autosaver);
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('Given three setState calls at t=0s, 2s and 4s, when t=8.999s, then no session write has happened yet', () => {
    const setItem = vi.spyOn(fake, 'setItem');

    useGameStore.getState().setState((prev) => ({ ...prev, inventory: [...prev.inventory, 'a'] }));
    vi.advanceTimersByTime(2000);
    useGameStore.getState().setState((prev) => ({ ...prev, inventory: [...prev.inventory, 'b'] }));
    vi.advanceTimersByTime(2000);
    useGameStore.getState().setState((prev) => ({ ...prev, inventory: [...prev.inventory, 'c'] }));

    vi.advanceTimersByTime(SAVE_DELAY_MS - 1);

    expect(setItem).not.toHaveBeenCalledWith(SESSION_KEY, expect.anything());
  });

  it('Given three setState calls at t=0s, 2s and 4s, when t=9s, then the session key is written exactly once with the latest state and the v1 key is never written', () => {
    const setItem = vi.spyOn(fake, 'setItem');

    useGameStore.getState().setState((prev) => ({ ...prev, inventory: [...prev.inventory, 'a'] }));
    vi.advanceTimersByTime(2000);
    useGameStore.getState().setState((prev) => ({ ...prev, inventory: [...prev.inventory, 'b'] }));
    vi.advanceTimersByTime(2000);
    useGameStore.getState().setState((prev) => ({ ...prev, inventory: [...prev.inventory, 'c'] }));

    vi.advanceTimersByTime(SAVE_DELAY_MS);

    const sessionWrites = setItem.mock.calls.filter(([key]) => key === SESSION_KEY);
    expect(sessionWrites).toHaveLength(1);
    expect(setItem).not.toHaveBeenCalledWith(STORAGE_KEY, expect.anything());
    const saved = JSON.parse(fake.getItem(SESSION_KEY) as string);
    expect(saved.version).toBe(2);
    expect(saved.state.inventory).toEqual(['a', 'b', 'c']);
  });
});

describe('restored UI', () => {
  let fake: ReturnType<typeof createFakeLocalStorage>;

  // A v2 snapshot with the restored values from the spec: speaker Boy, line Hi, two choices,
  // Log tab open, log a, b, c, panel collapsed, sound off.
  function fullSnapshot() {
    return buildSnapshot({
      started: true,
      boy: { x: 120, facing: 'left' },
      storyLog: [
        { speaker: 'Mum', text: 'a' },
        { speaker: 'Mum', text: 'b' },
        { speaker: 'Mum', text: 'c' },
      ],
      story: { speaker: 'Boy', line: 'Hi', choices: ['First choice', 'Second choice'] },
      openTab: 'log',
      panelCollapsed: true,
      soundEnabled: false,
      state: createInitialState(world, scene),
    });
  }

  // Stores the value under the v2 key and hydrates the stores the way the app does at boot.
  function hydrateFrom(raw: unknown): void {
    fake.setItem(SESSION_KEY, JSON.stringify(raw));
    useGameStore.getState().hydrate();
  }

  beforeEach(() => {
    fake = createFakeLocalStorage();
    vi.stubGlobal('localStorage', fake);
    resetStores();
    vi.mocked(chooseOption).mockClear();
  });

  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('Given a snapshot with the panel collapsed, when the story panel renders, then the header offers Expand and the dialogue body is hidden', () => {
    // Given the restored session has the panel collapsed
    hydrateFrom(fullSnapshot());

    // When the story panel renders
    render(createElement(StoryPanel));

    // Then the panel reports collapsed and its body is not shown
    expect(useSessionStore.getState().panelCollapsed).toBe(true);
    expect(screen.getByRole('button', { name: 'Expand' })).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByLabelText('Dialogue')).toBeNull();
  });

  it('Given an expanded restored session, when the story panel renders, then it shows the speaker Boy, the line Hi and both choices', () => {
    // Given the restored session with the panel expanded
    hydrateFrom(fullSnapshot());
    useSessionStore.getState().setSession({ panelCollapsed: false });

    // When the story panel renders
    render(createElement(StoryPanel));

    // Then the speaker, line and both choices come from the restored session
    const dialogue = screen.getByLabelText('Dialogue');
    expect(within(dialogue).getByRole('heading', { name: 'Boy' })).toBeInTheDocument();
    expect(within(dialogue).getByText('Hi')).toBeInTheDocument();
    const choices = within(screen.getByRole('group', { name: 'Dialogue choices' })).getAllByRole('button');
    expect(choices.map((b) => b.textContent)).toEqual(['First choice', 'Second choice']);
  });

  it('Given a restored choice, when the first choice is clicked, then chooseOption is called with 0', () => {
    // Given the restored session with the panel expanded
    hydrateFrom(fullSnapshot());
    useSessionStore.getState().setSession({ panelCollapsed: false });
    render(createElement(StoryPanel));

    // When the first choice is clicked
    fireEvent.click(screen.getByRole('button', { name: 'First choice' }));

    // Then the dialogue continues through chooseOption with index 0
    expect(chooseOption).toHaveBeenCalledTimes(1);
    expect(chooseOption).toHaveBeenCalledWith(0);
  });

  it('Given a restored Log tab, when the tabs render, then the Log tab is selected and lists c, b, a newest first with speaker prefixes', () => {
    // Given the restored session opens on the Log tab, at the mobile width
    hydrateFrom(fullSnapshot());
    Object.defineProperty(window, 'innerWidth', { configurable: true, value: 390 });
    Object.defineProperty(window, 'innerHeight', { configurable: true, value: 844 });

    // When the layout renders with its tabs and journal
    render(createElement(GameLayout, { scene: createElement('div'), story: createElement('div') }));

    // Then the Journey log tab is selected and its rows list the entries newest first (the JournalPane order),
    // so the last saved entry c is on top; each row keeps its speaker prefix
    expect(screen.getByRole('tab', { name: 'Journey log' })).toHaveAttribute('aria-selected', 'true');
    const rows = within(screen.getByTestId('journal-pane')).getAllByTestId('event-row');
    expect(rows.map((row) => row.querySelector('span')?.textContent)).toEqual(['Mum: c', 'Mum: b', 'Mum: a']);
  });

  it('Given a restored sound setting of off, when the session hydrates, then uiStore.soundEnabled is false', () => {
    // Given the restored session has sound off
    hydrateFrom(fullSnapshot());

    // Then the shared UI store reflects the restored sound setting
    expect(useUiStore.getState().soundEnabled).toBe(false);
  });

  it('Given a snapshot with only the core state, when the session hydrates and renders, then the defaults apply: Inventory tab, panel expanded, sound on, empty log and no restored dialogue', () => {
    // Given a v2 snapshot that carries only the core state (every optional field is absent)
    const core = createInitialState(world, scene);
    hydrateFrom({ version: 2, state: core });

    // When the stores are read and the layout renders at the desktop width
    expect(useSessionStore.getState().openTab).toBe('inventory');
    expect(useSessionStore.getState().panelCollapsed).toBe(false);
    expect(useSessionStore.getState().storyLog).toEqual([]);
    expect(useSessionStore.getState().story).toEqual({ speaker: '', line: '', choices: [] });
    expect(useUiStore.getState().soundEnabled).toBe(true);

    Object.defineProperty(window, 'innerWidth', { configurable: true, value: 1440 });
    Object.defineProperty(window, 'innerHeight', { configurable: true, value: 900 });
    render(createElement(GameLayout, { scene: createElement('div'), story: createElement(StoryPanel) }));

    // Then the Inventory tab is selected, the panel shows its expanded body, and the inventory shows empty slots
    // (the panel falls back to the active game-state node, so only the restored speaker, line and choices are checked as absent)
    expect(screen.getByRole('tab', { name: 'Story' })).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByRole('button', { name: 'Collapse' })).toHaveAttribute('aria-expanded', 'true');
    fireEvent.click(screen.getByRole('tab', { name: 'Inventory' }));
    const slots = screen.getAllByTestId('inventory-slot');
    expect(slots).toHaveLength(INVENTORY_SLOT_COUNT);
    for (const slot of slots) expect(slot).toHaveAttribute('data-empty', 'true');
    expect(screen.queryByRole('heading', { name: 'Boy' })).toBeNull();
    expect(screen.queryByText('Hi')).toBeNull();
    expect(screen.queryByRole('button', { name: 'First choice' })).toBeNull();
  });
});
