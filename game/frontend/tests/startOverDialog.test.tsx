// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { StartOverDialog } from '../src/components/StartOverDialog';
import { HeaderOverlay } from '../src/components/HeaderOverlay';
import { useGameStore } from '../src/store/gameStore';
import { useUiStore } from '../src/store/uiStore';
import { roundFixture } from './fixtures/api';

afterEach(() => {
  cleanup();
});

function Harness({ startOver }: { startOver: () => void }) {
  const [open, setOpen] = useState(true);
  return (
    <StartOverDialog
      open={open}
      onCancel={() => setOpen(false)}
      onConfirm={() => {
        setOpen(false);
        startOver();
      }}
    />
  );
}

describe('StartOverDialog confirm and cancel', () => {
  it('confirming calls startOver exactly once and closes the dialog', async () => {
    const startOver = vi.fn();
    render(<Harness startOver={startOver} />);
    const user = userEvent.setup();

    await user.click(screen.getByRole('button', { name: 'Start over' }));

    expect(startOver).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('cancelling calls startOver zero times and leaves the serialized game state unchanged', async () => {
    const startOver = vi.fn();
    useUiStore.setState(useUiStore.getInitialState(), true);
    useUiStore.setState({ roundLoading: false, round: roundFixture, roundError: undefined });
    window.innerWidth = 1440;
    const before = JSON.stringify(useGameStore.getState().state);
    render(<HeaderOverlay onStartOver={startOver} />);
    const user = userEvent.setup();

    await user.click(screen.getByRole('button', { name: 'Start over' }));
    await user.click(screen.getByRole('button', { name: 'Cancel' }));

    expect(startOver).toHaveBeenCalledTimes(0);
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(JSON.stringify(useGameStore.getState().state)).toBe(before);
  });
});
