// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import App from '../src/App';
import { getCurrentRound } from '../src/api/client';
import { HeaderOverlay } from '../src/components/HeaderOverlay';
import { startOver } from '../src/runtime/startOver';
import { roundFixture } from './fixtures/api';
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
    // Desktop width so Start over is inline (menu hides it below 768).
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
    fireEvent.click(screen.getByRole('button', { name: 'Start over' }));
    const dialog = screen.getByRole('dialog');

    // When the player confirms with the dialog's Start over button
    fireEvent.click(within(dialog).getByRole('button', { name: 'Start over' }));

    // Then StartOverDialog calls startOver exactly once
    expect(startOver).toHaveBeenCalledTimes(1);
  });
});
