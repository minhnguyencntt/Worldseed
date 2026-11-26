// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { listMine, MAX_PROMPT_LENGTH } from '../src/api/client';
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

  it('counter shows the trimmed length over 500 for surrounding spaces (counter trimmed test)', async () => {
    // Given the contribution sheet is open
    render(<ContributionSheet open onClose={vi.fn()} roundId="ROUND-0000001" />);

    // When the player types a value with leading and trailing spaces
    await userEvent.type(screen.getByRole('textbox'), '  hello  ');

    // Then the counter shows the trimmed length, 5, over the limit
    expect(screen.getByText(`5 / ${MAX_PROMPT_LENGTH}`)).toBeTruthy();
  });

  it('counter shows 0 over 500 when the value is only spaces (counter blank test)', async () => {
    // Given the contribution sheet is open
    render(<ContributionSheet open onClose={vi.fn()} roundId="ROUND-0000001" />);

    // When the player types only spaces
    await userEvent.type(screen.getByRole('textbox'), '   ');

    // Then the counter shows 0 over the limit
    expect(screen.getByText(`0 / ${MAX_PROMPT_LENGTH}`)).toBeTruthy();
  });

  it('counter shows 500 over 500 at the exact limit (counter limit test)', async () => {
    // Given the contribution sheet is open
    render(<ContributionSheet open onClose={vi.fn()} roundId="ROUND-0000001" />);

    // When the player types 500 characters
    await userEvent.type(screen.getByRole('textbox'), 'a'.repeat(MAX_PROMPT_LENGTH));

    // Then the counter shows 500 over 500
    expect(screen.getByText(`${MAX_PROMPT_LENGTH} / ${MAX_PROMPT_LENGTH}`)).toBeTruthy();
  });

  it('counter updates on each change as the player types (counter update test)', async () => {
    // Given the contribution sheet is open
    render(<ContributionSheet open onClose={vi.fn()} roundId="ROUND-0000001" />);
    const textarea = screen.getByRole('textbox');

    // When the player types one character at a time
    // Then the counter updates after each change
    await userEvent.type(textarea, 'a');
    expect(screen.getByText(`1 / ${MAX_PROMPT_LENGTH}`)).toBeTruthy();

    await userEvent.type(textarea, 'b');
    expect(screen.getByText(`2 / ${MAX_PROMPT_LENGTH}`)).toBeTruthy();

    await userEvent.type(textarea, 'c');
    expect(screen.getByText(`3 / ${MAX_PROMPT_LENGTH}`)).toBeTruthy();
  });
});
