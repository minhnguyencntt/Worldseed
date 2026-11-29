import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { HeaderOverlay } from '../src/components/HeaderOverlay';
import { useUiStore } from '../src/store/uiStore';
import { world } from '../src/runtime/content';
import { roundFixture } from './fixtures/api';

describe('HeaderOverlay', () => {
  beforeEach(() => {
    useUiStore.setState(useUiStore.getInitialState(), true);
    useUiStore.setState({ roundLoading: false, round: roundFixture, roundError: undefined });
  });

  afterEach(() => {
    cleanup();
  });

  it('Suggest button: clicking the button named "Suggest what happens next" sets uiStore modal to contribution', async () => {
    // Given the header is rendered with a ready round and no modal open
    render(<HeaderOverlay />);
    const user = userEvent.setup();

    // When the player clicks the single button named "Suggest what happens next"
    await user.click(screen.getByRole('button', { name: 'Suggest what happens next' }));

    // Then the uiStore modal is 'contribution'
    expect(useUiStore.getState().modal).toBe('contribution');
  });
});

describe('HeaderOverlay round info', () => {
  beforeEach(() => {
    useUiStore.setState(useUiStore.getInitialState(), true);
    useUiStore.setState({ roundLoading: false, round: roundFixture, roundError: undefined });
  });

  afterEach(() => {
    cleanup();
  });

  it('shows logo, world, round id, status and timer', () => {
    // Given a ready round in the store for the bundled world
    render(<HeaderOverlay />);

    // Then the header shows the logo, the world title, the round id and status, and a timer
    expect(screen.getByText('StoryForge')).toBeInTheDocument();
    expect(screen.getByText(world.title)).toBeInTheDocument();
    expect(screen.getByText(roundFixture.id)).toBeInTheDocument();
    // Visible label is title-cased ("Open"); raw OPEN stays on data-status.
    expect(screen.getByText('Open')).toBeInTheDocument();
    expect(screen.getByRole('timer')).toBeInTheDocument();
  });

  it('world title and round status: shows the runtime world title and the uiStore round status', () => {
    // Given an OPEN round in uiStore for the bundled world
    // (roundFixture is a constant object in tests/fixtures/api.ts, so it is spread instead of called)
    useUiStore.setState({ round: { ...roundFixture, status: 'OPEN' } });

    // When the header is rendered
    render(<HeaderOverlay />);

    // Then the world name equals the runtime/content world title and the round status text is Open
    expect(screen.getByText(world.title)).toBeInTheDocument();
    expect(screen.getByText('Open')).toBeInTheDocument();
  });
});

function setViewport(width: number, height: number) {
  Object.defineProperty(window, 'innerWidth', { configurable: true, value: width });
  Object.defineProperty(window, 'innerHeight', { configurable: true, value: height });
}

describe('HeaderOverlay at 375x812', () => {
  beforeEach(() => {
    setViewport(375, 812);
    useUiStore.setState(useUiStore.getInitialState(), true);
    useUiStore.setState({ roundLoading: false, round: roundFixture, roundError: undefined });
  });

  afterEach(() => {
    cleanup();
  });

  it('375x812: title, round status and Suggest render with title chip maxWidth 203', () => {
    render(<HeaderOverlay />);
    expect(screen.getByTestId('header-world-name').style.maxWidth).toBe('203px');
    expect(screen.getByText(world.title)).toBeInTheDocument();
    expect(screen.getByTestId('round-pill')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Suggest what happens next' })).toBeInTheDocument();
  });

  it('375x812: sound, settings and Start over are absent until the Menu button is opened', async () => {
    render(<HeaderOverlay />);
    const user = userEvent.setup();
    expect(screen.queryByRole('button', { name: 'Start over' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Toggle sound' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Settings' })).toBeNull();

    await user.click(screen.getByRole('button', { name: 'Menu' }));

    expect(screen.getByRole('button', { name: 'Start over' })).toBeVisible();
    expect(screen.getByRole('button', { name: 'Toggle sound' })).toBeVisible();
    expect(screen.getByRole('button', { name: 'Settings' })).toBeVisible();
  });

  it('375x812: the Menu button is at least 44x44 and header controls are 8 px apart', () => {
    render(<HeaderOverlay />);
    const menu = screen.getByRole('button', { name: 'Menu' });
    expect(parseInt(menu.style.minWidth, 10)).toBeGreaterThanOrEqual(44);
    expect(parseInt(menu.style.minHeight, 10)).toBeGreaterThanOrEqual(44);
    const bar = screen.getByTestId('header-bar');
    expect(bar.className).toContain('gap-2');
  });
});

describe('HeaderOverlay at 1440x900', () => {
  beforeEach(() => {
    setViewport(1440, 900);
    useUiStore.setState(useUiStore.getInitialState(), true);
    useUiStore.setState({ roundLoading: false, round: roundFixture, roundError: undefined });
  });

  afterEach(() => {
    cleanup();
  });

  it('1440x900: title, round status, Suggest, sound, settings and Start over render inline with no Menu button', () => {
    render(<HeaderOverlay />);
    expect(screen.getByText(world.title)).toBeInTheDocument();
    expect(screen.getByTestId('round-pill')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Suggest what happens next' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Toggle sound' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Settings' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Start over' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Menu' })).toBeNull();
  });
});

describe('HeaderOverlay Start over opens the dialog without reset', () => {
  beforeEach(() => {
    useUiStore.setState(useUiStore.getInitialState(), true);
    useUiStore.setState({ roundLoading: false, round: roundFixture, roundError: undefined });
  });

  afterEach(() => {
    cleanup();
  });

  it('1440x900: inline Start over opens the dialog and startOver is not called', async () => {
    setViewport(1440, 900);
    const startOver = vi.fn();
    render(<HeaderOverlay onStartOver={startOver} />);
    const user = userEvent.setup();

    await user.click(screen.getByRole('button', { name: 'Start over' }));

    expect(screen.getByRole('dialog')).toBeVisible();
    expect(startOver).not.toHaveBeenCalled();
  });

  it('375x812: Start over from the menu opens the dialog and startOver is not called', async () => {
    setViewport(375, 812);
    const startOver = vi.fn();
    render(<HeaderOverlay onStartOver={startOver} />);
    const user = userEvent.setup();

    await user.click(screen.getByRole('button', { name: 'Menu' }));
    await user.click(screen.getByRole('button', { name: 'Start over' }));

    expect(screen.getByRole('dialog')).toBeVisible();
    expect(startOver).not.toHaveBeenCalled();
  });
});

function kitImage(el: HTMLElement): string {
  return el.style.borderImageSource || el.style.getPropertyValue('border-image-source') || el.getAttribute('style') || '';
}

describe('HeaderMenu button images', () => {
  beforeEach(() => {
    setViewport(375, 812);
    useUiStore.setState(useUiStore.getInitialState(), true);
    useUiStore.setState({ roundLoading: false, round: roundFixture, roundError: undefined });
  });

  afterEach(() => {
    cleanup();
  });

  it('HeaderMenu trigger renders UI kit button images per state', async () => {
    // Given 375 px wide and the menu closed
    render(<HeaderOverlay />);
    const user = userEvent.setup();
    const trigger = screen.getByRole('button', { name: 'Menu' });
    // Then the trigger shows the normal image
    expect(kitImage(trigger)).toContain('/assets/ui/button-normal.png');
    // When the trigger is clicked and the menu opens
    await user.click(trigger);
    // Then it shows the pressed image
    expect(kitImage(screen.getByRole('button', { name: 'Menu' }))).toContain('/assets/ui/button-pressed.png');
  });
});
