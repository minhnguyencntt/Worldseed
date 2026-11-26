// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { listMine, submitContribution } from '../src/api/client';
import { ContributionSheet } from '../src/components/ContributionSheet';
import { HeaderOverlay } from '../src/components/HeaderOverlay';
import { COLOR_TOKENS } from '../src/lib/tokens';
import { fireEvent, waitFor } from '@testing-library/react';
import { useUiStore } from '../src/store/uiStore';
import { contributionFixture, roundFixture } from './fixtures/api';

// All network calls are mocked: the sheet's history loader must never reach a real server.
vi.mock('../src/api/client', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../src/api/client')>()),
  submitContribution: vi.fn(async () => contributionFixture),
  listMine: vi.fn(),
}));

// The submit hook is stubbed by default. A test sets hookMocks.passthrough to run the real hook;
// the spies below still record each call before delegating to it.
const hookMocks = vi.hoisted(() => ({
  passthrough: false,
  handleSubmit: vi.fn(),
  onTextChange: vi.fn(),
}));
vi.mock('../src/components/contribution/useContributionSubmit', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../src/components/contribution/useContributionSubmit')>();
  return {
    useContributionSubmit: (...args: Parameters<typeof actual.useContributionSubmit>) => {
      if (!hookMocks.passthrough) {
        return {
          text: '',
          error: undefined,
          validation: undefined,
          success: undefined,
          remaining: 5,
          length: 11,
          overLimit: false,
          submitting: false,
          handleSubmit: hookMocks.handleSubmit,
          onTextChange: hookMocks.onTextChange,
        };
      }
      const real = actual.useContributionSubmit(...args);
      return {
        ...real,
        handleSubmit: (event: Parameters<typeof real.handleSubmit>[0]) => {
          hookMocks.handleSubmit(event);
          return real.handleSubmit(event);
        },
        onTextChange: (value: string) => {
          hookMocks.onTextChange(value);
          real.onTextChange(value);
        },
      };
    },
  };
});

const listMineMock = vi.mocked(listMine);

const NOW_ISO = '2026-01-01T00:00:00.000Z';

describe('ContributionSheet round header', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(NOW_ISO));
    listMineMock.mockReset();
    listMineMock.mockResolvedValue([contributionFixture]);
    useUiStore.setState(useUiStore.getInitialState(), true);
  });

  afterEach(() => {
    cleanup();
    vi.useRealTimers();
  });

  it('renders title, round and time left from uiStore.round', () => {
    // Given the round is round 3 and ends 1 hour, 2 minutes and 3 seconds from now
    const round = {
      ...roundFixture,
      number: 3,
      ends_at: new Date(Date.now() + 3_723_000).toISOString(),
    };
    useUiStore.setState({ round, roundLoading: false, roundError: undefined });

    // And the header shows the countdown for that same round
    const header = render(<HeaderOverlay />);
    const headerCountdown = screen.getByRole('timer').textContent;
    expect(headerCountdown).toBe('01:02:03');
    header.unmount();

    // When the contribution sheet is open
    render(<ContributionSheet open onClose={vi.fn()} roundId={round.id} />);

    // Then the title is shown
    expect(screen.getByRole('heading', { name: /suggest what happens next/i })).toBeTruthy();
    // And the round number is shown
    expect(screen.getByText('Round 3')).toBeTruthy();
    // And the time left uses the same countdown text as the header
    expect(screen.getByText(`Time left ${headerCountdown}`)).toBeTruthy();
  });

  it('omits round and time lines when uiStore.round is null', () => {
    // Given there is no round in the store
    useUiStore.setState({ round: undefined });

    // When the contribution sheet is open
    render(<ContributionSheet open onClose={vi.fn()} roundId={roundFixture.id} />);

    // Then the title is still shown
    expect(screen.getByRole('heading', { name: /suggest what happens next/i })).toBeTruthy();
    // And no round number or time left line is rendered
    expect(screen.queryByText(/^Round \d+$/)).toBeNull();
    expect(screen.queryByText(/Time left/)).toBeNull();
  });
});

describe('ContributionSheet colour tokens', () => {
  beforeEach(() => {
    listMineMock.mockReset();
    listMineMock.mockResolvedValue([contributionFixture]);
    hookMocks.handleSubmit.mockReset();
    hookMocks.onTextChange.mockReset();
    useUiStore.setState(useUiStore.getInitialState(), true);
  });

  afterEach(() => {
    cleanup();
  });

  it('rendered sheet has no hex or rgb literal and uses the text token', () => {
    // Given the round fixture is set in the real uiStore
    useUiStore.setState({ round: roundFixture, roundLoading: false, roundError: undefined });

    // When the contribution sheet is rendered open
    render(<ContributionSheet open onClose={vi.fn()} roundId={roundFixture.id} />);

    // Then no element in the rendered sheet (the Radix dialog portals into document.body) carries a hex or rgb colour literal
    const nodes = Array.from(document.body.querySelectorAll('*'));
    expect(nodes.length).toBeGreaterThan(0);
    const hexOrRgb = /#[0-9a-fA-F]{3,8}|rgb\(/;
    for (const node of nodes) {
      const className = node.getAttribute('class') ?? '';
      const style = node.getAttribute('style') ?? '';
      expect(hexOrRgb.test(className), `className literal on <${node.tagName.toLowerCase()}>: ${className}`).toBe(false);
      expect(className.includes('[#'), `arbitrary hex class on <${node.tagName.toLowerCase()}>: ${className}`).toBe(false);
      expect(hexOrRgb.test(style), `style literal on <${node.tagName.toLowerCase()}>: ${style}`).toBe(false);
    }

    // And the dialog title text colour equals the COLOR_TOKENS.text token
    const title = screen.getByRole('heading', { name: /suggest what happens next/i });
    const textToken = (COLOR_TOKENS as unknown as { readonly text: string }).text;
    expect(window.getComputedStyle(title).color).toBe(textToken);
  });
});

describe('ContributionSheet send and close', () => {
  beforeEach(() => {
    listMineMock.mockReset();
    listMineMock.mockResolvedValue([contributionFixture]);
    vi.mocked(submitContribution).mockClear();
    hookMocks.passthrough = false;
    hookMocks.handleSubmit.mockReset();
    hookMocks.onTextChange.mockReset();
    useUiStore.setState(useUiStore.getInitialState(), true);
  });

  afterEach(() => {
    cleanup();
  });

  it('Send submits the trimmed textarea value once', async () => {
    // Given the idea "  hello world  " is typed into the textarea
    hookMocks.passthrough = true;
    const onClose = vi.fn();
    render(<ContributionSheet open onClose={onClose} roundId={roundFixture.id} />);
    const textarea = screen.getByRole('textbox', { name: /your idea/i });
    fireEvent.change(textarea, { target: { value: '  hello world  ' } });
    expect(hookMocks.onTextChange).toHaveBeenCalledWith('  hello world  ');

    // When Send is clicked
    fireEvent.click(screen.getByRole('button', { name: 'Send' }));

    // Then the submit of the hook is called exactly once
    expect(hookMocks.handleSubmit).toHaveBeenCalledTimes(1);

    // And the API client receives the trimmed text exactly once
    await waitFor(() => expect(submitContribution).toHaveBeenCalledTimes(1));
    expect(submitContribution).toHaveBeenCalledWith('hello world');
  });

  it('Close sets uiStore modal to null', () => {
    // Given the contribution modal is open in the real uiStore
    useUiStore.setState({ modal: 'contribution' });
    const onClose = vi.fn();
    render(<ContributionSheet open onClose={onClose} roundId={roundFixture.id} />);

    // When Close is clicked
    fireEvent.click(screen.getByRole('button', { name: 'Close' }));

    // Then the modal is cleared and the sheet asks its parent to close
    expect(useUiStore.getState().modal).toBeNull();
    expect(onClose).toHaveBeenCalled();
  });
});
