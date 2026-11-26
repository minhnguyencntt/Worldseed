// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { listMine } from '../src/api/client';
import { ContributionSheet } from '../src/components/ContributionSheet';
import { contributionFixture } from './fixtures/api';

// Keep the real constants (MAX_PROMPT_LENGTH, ...) and replace only the network calls.
vi.mock('../src/api/client', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../src/api/client')>()),
  submitContribution: vi.fn(),
  listMine: vi.fn(),
}));

const listMineMock = vi.mocked(listMine);

describe('ContributionSheet prompt textarea', () => {
  beforeEach(() => {
    listMineMock.mockReset();
    listMineMock.mockResolvedValue([contributionFixture]);
  });

  afterEach(() => {
    cleanup();
  });

  it('textarea reports rows of 4 or more (rows test)', () => {
    // Given the contribution sheet is open
    render(<ContributionSheet open onClose={vi.fn()} roundId="ROUND-0000001" />);

    // When the only textbox is queried
    const textarea = screen.getByRole('textbox');

    // Then its rows attribute is 4 or more
    expect(Number(textarea.getAttribute('rows'))).toBeGreaterThanOrEqual(4);
  });
});
