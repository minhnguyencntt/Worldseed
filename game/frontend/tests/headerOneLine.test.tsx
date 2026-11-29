import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { HeaderOverlay } from '../src/components/HeaderOverlay';
import { useUiStore } from '../src/store/uiStore';
import { roundFixture } from './fixtures/api';

// All network calls are mocked: the round store's loader must never reach a real server.
vi.mock('../src/api/client');

// The world title is deliberately long so that, at 375px, it must be truncated rather than wrap.
vi.mock('../src/runtime/content', () => ({
  world: { title: 'An extremely long world title that must truncate at 375px' },
}));

describe('HeaderOverlay one line layout at 375px', () => {
  beforeEach(() => {
    useUiStore.setState(useUiStore.getInitialState(), true);
    // Given a loaded round, so the header shows every row element
    useUiStore.setState({ roundLoading: false, round: roundFixture, roundError: undefined });
  });

  afterEach(() => {
    cleanup();
  });

  it('renders the header inside a 375px wide container as one line without throwing', () => {
    // Given a 375px wide container
    const { container } = render(
      <div style={{ width: '375px' }}>
        <HeaderOverlay />
      </div>,
    );

    // When the header is rendered, then the world name and the header bar are present
    expect(screen.getByTestId('header-world-name')).toBeInTheDocument();
    expect(screen.getByTestId('header-bar')).toBeInTheDocument();
    expect(container.firstElementChild).not.toBeNull();
  });

  it('row is one line and the world name truncates', () => {
    // Given a 375px wide header with a long world title
    render(
      <div style={{ width: '375px' }}>
        <HeaderOverlay />
      </div>,
    );

    // When the header row is inspected through its class contract
    const name = screen.getByTestId('header-world-name');
    const row = screen.getByTestId('header-bar');
    const titleBlock = name.parentElement!;
    expect(titleBlock).not.toBeNull();

    // Then the row keeps its children on one line and clips overflow
    expect(row.classList).toContain('flex-nowrap');
    expect(row.classList).toContain('overflow-hidden');
    expect(row.classList).not.toContain('flex-wrap');

    // And the world name truncates with a single line and can shrink below its content width
    expect(Array.from(name.classList)).toEqual(expect.arrayContaining(['truncate', 'whitespace-nowrap', 'min-w-0']));

    // And every other child of the row refuses to shrink and does not wrap its text
    const others = Array.from(row.children).filter((child) => child !== titleBlock);
    expect(others.length).toBeGreaterThan(0);
    for (const child of others) {
      expect(child.className).toMatch(/shrink-0/);
      expect(child.className).toMatch(/whitespace-nowrap/);
    }
  });
});
