// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import tailwindConfig from '../tailwind.config';
import { ContributionSheet } from '../src/components/ContributionSheet';
import { listMine } from '../src/api/client';
import { useUiStore } from '../src/store/uiStore';

// Keep the real constants (MAX_PROMPT_LENGTH, MAX_PER_PLAYER, ...) and replace only the network calls.
vi.mock('../src/api/client', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../src/api/client')>()),
  submitContribution: vi.fn(),
  listMine: vi.fn().mockResolvedValue([]),
}));

describe('ContributionSheet responsive layout', () => {
  beforeEach(() => {
    // tests/setup.ts calls vi.restoreAllMocks() after each test, which clears the factory's
    // resolved value, so the empty history response is set again for every test.
    vi.mocked(listMine).mockResolvedValue([]);
    useUiStore.setState({ modal: 'contribution' });
  });

  afterEach(() => {
    cleanup();
    useUiStore.setState({ modal: null });
  });

  function renderOpenSheet(): HTMLElement {
    render(<ContributionSheet open onClose={vi.fn()} roundId="round-1" />);
    return screen.getByRole('dialog');
  }

  it('gives the dialog content the centred sm classes from ui/dialog.tsx', () => {
    const dialog = renderOpenSheet();

    // ui/dialog.tsx centres the content from the sm breakpoint up with these tokens.
    expect(dialog.classList).toContain('sm:left-1/2');
    expect(dialog.classList).toContain('sm:top-1/2');
    expect(dialog.classList).toContain('sm:-translate-x-1/2');
    expect(dialog.classList).toContain('sm:-translate-y-1/2');
  });

  it('gives the dialog content full-width bottom-anchored classes below 640px', () => {
    const dialog = renderOpenSheet();

    // Below sm the sheet is anchored to the bottom edge across the full width.
    expect(dialog.classList).toContain('inset-x-0');
    expect(dialog.classList).toContain('bottom-0');
    expect(dialog.classList).toContain('w-full');
    expect(dialog.classList).toContain('rounded-t-lg');
    // From sm up the bottom anchor is released so the centred dialog takes over.
    expect(dialog.classList).toContain('sm:bottom-auto');
  });

  it('uses the Tailwind sm breakpoint, which is 640px', () => {
    const sm = tailwindConfig.theme?.screens?.sm ?? '640px';
    expect(sm).toBe('640px');
  });
});
