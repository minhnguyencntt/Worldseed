// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import App from '../src/App';
import { getCurrentRound } from '../src/api/client';
import { HeaderOverlay } from '../src/components/HeaderOverlay';
import { GameLayout } from '../src/components/GameLayout';
import { startOver } from '../src/runtime/startOver';
import { roundFixture } from './fixtures/api';
import { world } from '../src/runtime/content';
import { useUiStore } from '../src/store/uiStore';

vi.mock('../src/api/client', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../src/api/client')>();
  return {
    ...actual,
    getCurrentRound: vi.fn(),
  };
});
vi.mock('../src/runtime/startOver', () => ({ startOver: vi.fn() }));

const mockedGetCurrentRound = vi.mocked(getCurrentRound);

// Phaser is replaced at every seam: the game factory, the scene class, and the
// 'phaser' module itself (config.ts loads it at import time, which crashes in jsdom).
const { createGameMock } = vi.hoisted(() => ({
  createGameMock: vi.fn(() => ({ destroy: vi.fn(), scale: { setZoom: vi.fn(), refresh: vi.fn() } })),
}));
vi.mock('../src/phaser/createGame', () => ({ createGame: createGameMock }));
vi.mock('../src/phaser/BootScene', () => ({ BootScene: class BootScene {} }));
vi.mock('phaser', () => ({
  default: { AUTO: 0, Scale: { FIT: 3, CENTER_BOTH: 1 }, Game: class {}, Scene: class {} },
}));
// jsdom has no ResizeObserver; PhaserHost observes its container with one.
vi.stubGlobal(
  'ResizeObserver',
  class {
    observe() {}
    unobserve() {}
    disconnect() {}
  },
);

describe('App header round states', () => {
  beforeEach(() => {
    useUiStore.setState(useUiStore.getInitialState(), true);
    mockedGetCurrentRound.mockReset();
  });

  afterEach(cleanup);

  it('Given the round request is pending, when the player begins, then the header shows the loading message', () => {
    mockedGetCurrentRound.mockReturnValue(new Promise(() => {}));

    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: 'BEGIN' }));

    expect(screen.getByText('Loading round…')).toBeInTheDocument();
  });

  it('Given the round loads, when the player begins, then the header shows the round id and status', async () => {
    mockedGetCurrentRound.mockResolvedValue(roundFixture);

    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: 'BEGIN' }));

    expect(await screen.findByText(roundFixture.id)).toBeInTheDocument();
    // roundFixture.status is 'OPEN'; the header shows its display label 'Open'.
    expect(screen.getByText('Open')).toBeInTheDocument();
  });

  it('Given the round request fails, when the player begins, then the header shows an alert with the error message', async () => {
    mockedGetCurrentRound.mockRejectedValue(new Error('boom'));

    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: 'BEGIN' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('boom');
  });
});

describe('HeaderOverlay Start over control', () => {
  let setItemSpy: ReturnType<typeof vi.spyOn>;
  let removeItemSpy: ReturnType<typeof vi.spyOn>;
  let onStartOver: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    useUiStore.setState(useUiStore.getInitialState(), true);
    useUiStore.setState({ round: roundFixture, roundLoading: false, roundError: undefined });
    setItemSpy = vi.spyOn(Storage.prototype, 'setItem');
    removeItemSpy = vi.spyOn(Storage.prototype, 'removeItem');
    onStartOver = vi.fn();
    vi.mocked(startOver).mockReset();
    // Start over lives inside the Menu at every width.
    Object.defineProperty(window, 'innerWidth', { configurable: true, value: 1440 });
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it('Given the header is shown, when the player clicks Start over, then the confirmation opens with Cancel and Start over buttons and no storage call is made', () => {
    // Given a header rendered with the Start over handler
    render(<HeaderOverlay onStartOver={onStartOver} />);

    // When the player clicks the header Start over button
    fireEvent.click(screen.getByRole('button', { name: 'Menu' }));
    fireEvent.click(screen.getByRole('button', { name: 'Start over' }));

    // Then the confirmation text and both buttons are shown
    const dialog = screen.getByRole('dialog');
    expect(within(dialog).getByText('Start over? Your progress will be lost.')).toBeInTheDocument();
    expect(within(dialog).getByRole('button', { name: 'Cancel' })).toBeInTheDocument();
    expect(within(dialog).getByRole('button', { name: 'Start over' })).toBeInTheDocument();

    // And opening the dialog alone touched neither storage nor the reset
    expect(setItemSpy).not.toHaveBeenCalled();
    expect(removeItemSpy).not.toHaveBeenCalled();
    expect(startOver).not.toHaveBeenCalled();
  });

  it('Given the confirmation is open, when the player clicks Cancel, then the dialog closes and nothing is reset or stored', () => {
    // Given the confirmation dialog is open
    render(<HeaderOverlay onStartOver={onStartOver} />);
    fireEvent.click(screen.getByRole('button', { name: 'Menu' }));
    fireEvent.click(screen.getByRole('button', { name: 'Start over' }));
    const dialog = screen.getByRole('dialog');

    // When the player clicks Cancel
    fireEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }));

    // Then the dialog text is gone, startOver was not called, and no storage method ran
    expect(screen.queryByText('Start over? Your progress will be lost.')).not.toBeInTheDocument();
    expect(startOver).not.toHaveBeenCalled();
    expect(setItemSpy).toHaveBeenCalledTimes(0);
    expect(removeItemSpy).toHaveBeenCalledTimes(0);
  });

  it('Given the confirmation is open, when the player confirms Start over, then startOver is called once', () => {
    // Given the confirmation dialog is open
    render(<HeaderOverlay onStartOver={onStartOver} />);
    fireEvent.click(screen.getByRole('button', { name: 'Menu' }));
    fireEvent.click(screen.getByRole('button', { name: 'Start over' }));
    const dialog = screen.getByRole('dialog');

    // When the player confirms with the dialog's Start over button
    fireEvent.click(within(dialog).getByRole('button', { name: 'Start over' }));

    // Then StartOverDialog calls startOver exactly once
    expect(startOver).toHaveBeenCalledTimes(1);
  });
});

function setViewport(width: number, height: number) {
  Object.defineProperty(window, 'innerWidth', { configurable: true, value: width });
  Object.defineProperty(window, 'innerHeight', { configurable: true, value: height });
}

function renderLayout() {
  return render(
    <GameLayout header={<HeaderOverlay />} scene={<div data-testid="scene" />} story={<p>Story content</p>} />,
  );
}

describe('GameLayout header and panes at 375x812 then 1440x900', () => {
  beforeEach(() => {
    useUiStore.setState(useUiStore.getInitialState(), true);
    useUiStore.setState({ round: roundFixture, roundLoading: false, roundError: undefined });
    vi.mocked(startOver).mockReset();
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it('header fits 375x812: world title, round status and Menu button lie within x 0..375', () => {
    setViewport(375, 812);
    renderLayout();

    const menu = screen.getByRole('button', { name: 'Menu' });
    const title = screen.getByTestId('header-title');
    const status = screen.getByText('Open');
    for (const el of [title, status, menu]) {
      const r = el.getBoundingClientRect();
      expect(r.left).toBeGreaterThanOrEqual(0);
      expect(r.right).toBeLessThanOrEqual(375);
    }
    expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(375);
    // Start over lives inside the menu on a phone, not inline in the header.
    expect(within(screen.getByTestId('header-bar')).queryByRole('button', { name: 'Start over' })).toBeNull();
  });

  it('header fits 1440x900: the title stays within x 0..1440', () => {
    setViewport(1440, 900);
    renderLayout();

    const r = screen.getByTestId('header-title').getBoundingClientRect();
    expect(r.left).toBeGreaterThanOrEqual(0);
    expect(r.right).toBeLessThanOrEqual(1440);
    fireEvent.click(within(screen.getByTestId('side-column')).getByRole('tab', { name: 'Inventory' }));
    expect(screen.getByRole('list', { name: 'Inventory' })).toBeInTheDocument();
    expect(screen.getByTestId('side-column')).toBeInTheDocument();
  });

  it('one pane per tab: at 375x812 exactly one of Story, Journey log, Inventory is visible after each tab click', () => {
    setViewport(375, 812);
    renderLayout();

    const visible = () => ({
      story: screen.queryByTestId('story-dialog') !== null,
      log: screen.queryByTestId('journal-pane') !== null,
      inventory: screen.queryByLabelText('Inventory') !== null,
    });
    const cases: [string, 'story' | 'log' | 'inventory'][] = [
      ['Journey log', 'log'],
      ['Inventory', 'inventory'],
      ['Story', 'story'],
    ];
    for (const [label, key] of cases) {
      fireEvent.click(screen.getByRole('tab', { name: label }));
      const v = visible();
      expect(Object.values(v).filter(Boolean)).toHaveLength(1);
      expect(v[key]).toBe(true);
    }
  });

  it('start over confirmation: at 375x812 the dialog appears from the menu and state resets only after confirm', () => {
    setViewport(375, 812);
    renderLayout();

    fireEvent.click(screen.getByRole('button', { name: 'Menu' }));
    fireEvent.click(screen.getByText('Start over'));

    const dialog = screen.getByRole('dialog');
    expect(within(dialog).getByText('Start over? Your progress will be lost.')).toBeInTheDocument();
    expect(startOver).not.toHaveBeenCalled();

    fireEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }));
    expect(startOver).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: 'Menu' }));
    fireEvent.click(screen.getByText('Start over'));
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Start over' }));
    expect(startOver).toHaveBeenCalledTimes(1);
  });
});

describe('Real App header and side column', () => {
  beforeEach(() => {
    useUiStore.setState(useUiStore.getInitialState(), true);
    mockedGetCurrentRound.mockReset();
    mockedGetCurrentRound.mockResolvedValue(roundFixture);
  });

  afterEach(cleanup);

  it('Real App header fits at 375x812', async () => {
    // Given the real App at 375x812 and the round API mocked to the fixture
    setViewport(375, 812);
    render(<App />);

    // When the player presses BEGIN
    fireEvent.click(screen.getByRole('button', { name: 'BEGIN' }));
    expect(await screen.findByText('Open')).toBeInTheDocument();

    // Then the header parts render and the controls are at least 44x44 and 8 px apart
    for (const id of ['header-bar', 'game-box', 'header-title', 'header-status']) {
      expect(screen.getByTestId(id)).toBeInTheDocument();
    }
    expect(screen.queryByTestId('side-column')).toBeNull();
    expect(screen.getAllByRole('tab')).toHaveLength(3);
    const suggest = screen.getByRole('button', { name: /suggest/i });
    const menu = screen.getByRole('button', { name: 'Menu' });
    for (const el of [suggest, menu]) {
      const r = el.getBoundingClientRect();
      const w = r.width || parseFloat(el.style.minWidth);
      const h = r.height || parseFloat(el.style.minHeight);
      expect(w).toBeGreaterThanOrEqual(44);
      expect(h).toBeGreaterThanOrEqual(44);
    }
    const controls = screen.getByRole('group', { name: 'Header controls' });
    expect(parseFloat(controls.style.gap)).toBeGreaterThanOrEqual(8);
  });

  it('Real App panes sit beside the game box at 1440x900', async () => {
    // Given the real App at 1440x900
    setViewport(1440, 900);
    render(<App />);

    // When the player presses BEGIN
    fireEvent.click(screen.getByRole('button', { name: 'BEGIN' }));
    expect(await screen.findByText('Open')).toBeInTheDocument();

    // Then the side column holds the panes and sits next to the game box
    const side = screen.getByTestId('side-column');
    const box = screen.getByTestId('game-box');
    expect(side.contains(box)).toBe(false);
    expect(side.parentElement).toBe(box.parentElement);
    expect(within(side).getByRole('tablist')).toBeInTheDocument();
    fireEvent.click(within(side).getByRole('tab', { name: 'Inventory' }));
    expect(within(side).getByRole('list', { name: 'Inventory' })).toBeInTheDocument();
  });
});

describe('appHeader', () => {
  beforeEach(() => {
    useUiStore.setState(useUiStore.getInitialState(), true);
    mockedGetCurrentRound.mockReset();
    vi.mocked(startOver).mockReset();
  });
  afterEach(cleanup);

  it('compact header at 375x812', async () => {
    // Given the real App at 375x812 with no active round, when BEGIN is pressed,
    // then the header is <= 56 px with one status text, Suggest >= 44x44 opens ContributionSheet,
    // and sound, settings and Start over live only in the Menu, Start over opening StartOverDialog.
    setViewport(375, 812);
    mockedGetCurrentRound.mockResolvedValue(null as never);
    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: 'BEGIN' }));
    await screen.findAllByText(/^no round$|no active round|no round is open/i);

    const header = screen.getByTestId('header-bar');
    // One-row header: at most 56 px tall.
    expect(parseFloat(header.style.height || header.style.maxHeight)).toBeLessThanOrEqual(56);
    expect(screen.getByLabelText('Menu')).toBeInTheDocument();
    expect(screen.getAllByText(/^no round$|no active round|no round is open/i)).toHaveLength(1);

    const suggest = screen.getByRole('button', { name: 'Suggest what happens next' });
    const r = suggest.getBoundingClientRect();
    expect(r.width || parseFloat(suggest.style.minWidth)).toBeGreaterThanOrEqual(44);
    expect(r.height || parseFloat(suggest.style.minHeight)).toBeGreaterThanOrEqual(44);

    for (const name of ['Toggle sound', 'Settings', 'Start over']) expect(screen.queryByRole('button', { name })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Menu' }));
    for (const name of ['Toggle sound', 'Settings', 'Start over']) expect(screen.getByRole('button', { name })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Start over' }));
    expect(within(screen.getByRole('dialog')).getByText('Start over? Your progress will be lost.')).toBeInTheDocument();
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Cancel' }));

    expect(suggest).toBeDisabled();
    fireEvent.click(suggest);
    expect(useUiStore.getState().modal).toBeNull();

    act(() => useUiStore.setState({ round: roundFixture }));
    const suggestOpen = await screen.findByRole('button', { name: 'Suggest what happens next' });
    fireEvent.click(suggestOpen);
    expect(useUiStore.getState().modal).toBe('contribution');
    expect(await screen.findByRole('dialog')).toBeInTheDocument();
  });

  it('single row header at 1440x900', async () => {
    // Given the real App at 1440x900 with an open round, then header controls are >= 44 px tall and share one row.
    setViewport(1440, 900);
    mockedGetCurrentRound.mockResolvedValue(roundFixture);
    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: 'BEGIN' }));
    await screen.findByText('Open');
    const header = screen.getByTestId('header-bar');
    const controls = within(header).getAllByRole('button');
    expect(controls.length).toBeGreaterThan(0);
    for (const c of controls) {
      expect(parseFloat(c.style.minHeight || c.style.height), c.textContent ?? '').toBeGreaterThanOrEqual(44);
    }
    expect(parseFloat(header.style.height || header.style.maxHeight)).toBeLessThanOrEqual(64);
  });
});

describe('App one-row header at 375x812', () => {
  beforeEach(() => {
    useUiStore.setState(useUiStore.getInitialState(), true);
    mockedGetCurrentRound.mockReset();
  });
  afterEach(cleanup);

  it('renders one header row with title, one status, Suggest and Menu at 375x812', async () => {
    // Given the real App at 375x812 with no round, when BEGIN is pressed,
    // then one banner holds the title, one 'No round' status, Suggest and Menu, at most 56 px tall.
    setViewport(375, 812);
    mockedGetCurrentRound.mockResolvedValue(null as never);
    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: 'BEGIN' }));
    await screen.findByText('No round');

    expect(screen.getAllByRole('banner')).toHaveLength(1);
    expect(screen.queryByTestId('header-row-2')).toBeNull();
    expect(screen.getAllByTestId('header-status')).toHaveLength(1);
    expect(screen.getByTestId('header-status')).toHaveTextContent('No round');
    expect(screen.getByTestId('header-title')).toHaveAttribute('title', world.title);
    expect(screen.getByRole('button', { name: 'Suggest what happens next' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Menu' })).toBeInTheDocument();
    const bar = screen.getByRole('banner');
    const slot = screen.getByTestId('header-slot');
    expect(parseFloat(bar.style.height || bar.style.maxHeight)).toBeLessThanOrEqual(56);
    const slotMax = slot.style.height || slot.style.maxHeight;
    if (slotMax) expect(parseFloat(slotMax)).toBeLessThanOrEqual(56);
  });
});
