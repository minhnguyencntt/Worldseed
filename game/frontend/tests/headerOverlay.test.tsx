import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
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
