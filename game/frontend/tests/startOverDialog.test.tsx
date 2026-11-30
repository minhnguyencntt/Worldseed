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

vi.mock('../src/runtime/startOver', () => ({ startOver: vi.fn() }));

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

    await user.click(screen.getByRole('button', { name: 'Menu' }));
    await user.click(screen.getByRole('button', { name: 'Start over' }));
    await user.click(screen.getByRole('button', { name: 'Cancel' }));

    expect(startOver).toHaveBeenCalledTimes(0);
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(JSON.stringify(useGameStore.getState().state)).toBe(before);
  });
});

function kitImage(el: HTMLElement): string {
  return el.style.borderImageSource || el.style.getPropertyValue('border-image-source') || el.getAttribute('style') || '';
}

describe('StartOverDialog UI kit buttons', () => {
  it('confirm and cancel render UI kit button images and only confirm resets', async () => {
    const onConfirm = vi.fn();
    const onCancel = vi.fn();
    const { rerender } = render(<StartOverDialog open onCancel={onCancel} onConfirm={onConfirm} />);
    const user = userEvent.setup();
    const confirm = screen.getByRole('button', { name: 'Start over' });
    const cancel = screen.getByRole('button', { name: 'Cancel' });
    expect(kitImage(confirm)).toContain('/assets/ui/button-normal.png');
    expect(kitImage(cancel)).toContain('/assets/ui/button-normal.png');

    // A disabled confirm shows the disabled image (prop name: confirmDisabled)
    const Dlg = StartOverDialog as unknown as (p: Record<string, unknown>) => JSX.Element;
    rerender(<Dlg open onCancel={onCancel} onConfirm={onConfirm} confirmDisabled />);
    expect(kitImage(screen.getByRole('button', { name: 'Start over' }))).toContain('/assets/ui/button-disabled.png');
    rerender(<StartOverDialog open onCancel={onCancel} onConfirm={onConfirm} />);

    await user.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(onConfirm).not.toHaveBeenCalled();
    await user.click(screen.getByRole('button', { name: 'Start over' }));
    expect(onConfirm).toHaveBeenCalledTimes(1);
  });
});

describe('StartOverDialog reset gating (REQ-022)', () => {
  it('reset runs only after confirm', async () => {
    const { startOver } = await import('../src/runtime/startOver');
    vi.mocked(startOver).mockClear();
    const onConfirm = vi.fn();
    render(<StartOverDialog open onCancel={() => {}} onConfirm={onConfirm} />);
    expect(startOver).toHaveBeenCalledTimes(0);
    await userEvent.setup().click(screen.getByRole('button', { name: 'Start over' }));
    expect(startOver).toHaveBeenCalledTimes(1);
    expect(onConfirm).toHaveBeenCalledTimes(1);
  });

  it('cancel leaves save unchanged', async () => {
    const { startOver } = await import('../src/runtime/startOver');
    vi.mocked(startOver).mockClear();
    localStorage.setItem('worldseed:session:v2', '{"a":1}');
    const before = localStorage.getItem('worldseed:session:v2');
    const onCancel = vi.fn();
    render(<StartOverDialog open onCancel={onCancel} onConfirm={vi.fn()} />);
    await userEvent.setup().click(screen.getByRole('button', { name: 'Cancel' }));
    expect(onCancel).toHaveBeenCalledTimes(1);
    expect(startOver).toHaveBeenCalledTimes(0);
    expect(localStorage.getItem('worldseed:session:v2')).toBe(before);
  });
});
