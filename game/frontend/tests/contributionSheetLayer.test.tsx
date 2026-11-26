// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ContributionSheet } from '../src/components/ContributionSheet';
import { listMine } from '../src/api/client';
import { useUiStore } from '../src/store/uiStore';

// Keep the real constants the sheet imports (MAX_PROMPT_LENGTH, MAX_PER_PLAYER) and replace only the network calls.
vi.mock('../src/api/client', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../src/api/client')>()),
  submitContribution: vi.fn(),
  listMine: vi.fn().mockResolvedValue([]),
}));

// Every other component source file, read as raw text at build time. The sheet itself is excluded below.
const componentSources = import.meta.glob('../src/components/**/*.tsx', {
  query: '?raw',
  import: 'default',
  eager: true,
}) as Record<string, string>;

const Z_CLASS_PATTERN = /z-\[(\d+)\]|z-(\d+)\b/g;

function zValues(source: string): number[] {
  return [...source.matchAll(Z_CLASS_PATTERN)].map((match) => Number(match[1] ?? match[2]));
}

describe('ContributionSheet overlay layering', () => {
  beforeEach(() => {
    // tests/setup.ts calls vi.restoreAllMocks() after each test, so the empty history is set again here.
    vi.mocked(listMine).mockResolvedValue([]);
    useUiStore.setState({ modal: 'contribution' });
  });

  afterEach(() => {
    cleanup();
    useUiStore.setState({ modal: null });
  });

  it('gives the role=dialog element a z-index that is greater than every other component overlay z-index', () => {
    render(<ContributionSheet open onClose={vi.fn()} roundId="round-1" />);
    const dialog = screen.getByRole('dialog');

    const otherSources = Object.entries(componentSources)
      .filter(([path]) => !path.endsWith('ContributionSheet.tsx'))
      .map(([, source]) => source);
    const otherZValues = otherSources.flatMap(zValues);
    expect(otherZValues.length).toBeGreaterThan(0);
    const max = Math.max(...otherZValues);

    const sheetMatch = dialog.className.match(/z-\[(\d+)\]/);
    expect(sheetMatch).not.toBeNull();
    const sheetZ = Number(sheetMatch?.[1]);

    expect(sheetZ).toBeGreaterThan(max);
  });
});
