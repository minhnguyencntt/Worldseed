// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Header } from '../src/components/Header';
import { useUiStore } from '../src/store/uiStore';
import { roundFixture } from './fixtures/api';

vi.mock('phaser', () => ({ default: {} }));
vi.mock('../src/runtime/startOver', () => ({ startOver: vi.fn() }));

const LONG_TITLE = 'The Very Long Adventures of a Boy and His Remarkably Untidy Bedroom';

function setWidth(w: number, h: number) {
  window.innerWidth = w;
  window.innerHeight = h;
}

describe('Header', () => {
  beforeEach(() => {
    useUiStore.setState(useUiStore.getInitialState(), true);
    useUiStore.setState({ roundLoading: false, round: roundFixture, roundError: undefined });
  });
  afterEach(cleanup);

  it('header at 375 px shows the long title and status untruncated, with 44 px controls', () => {
    // Given 375x812 and a long world title, then title and status are not truncated and Suggest/Menu are 44 px.
    setWidth(375, 812);
    render(<Header worldTitle={LONG_TITLE} />);
    const bar = screen.getByTestId('header-bar');
    const title = within(bar).getByTestId('header-world-name');
    expect(title).toHaveTextContent(LONG_TITLE);
    expect(title.className).not.toMatch(/truncate/);
    expect(title.style.textOverflow).not.toBe('ellipsis');
    const pill = within(bar).getByTestId('round-pill');
    expect(pill.className).not.toMatch(/truncate/);
    expect(pill.style.textOverflow).not.toBe('ellipsis');
    for (const name of ['Suggest what happens next', 'Menu']) {
      const b = within(bar).getByRole('button', { name });
      expect(parseFloat(b.style.minWidth)).toBeGreaterThanOrEqual(44);
      expect(parseFloat(b.style.minHeight)).toBeGreaterThanOrEqual(44);
    }
    expect(parseFloat(bar.style.gap)).toBeGreaterThanOrEqual(8);
  });

  it('menu lists sound, settings and Start over and Start over opens StartOverDialog at 375 px', () => {
    // Given 375x812, when the menu is opened, then its three items show and Start over opens the dialog.
    setWidth(375, 812);
    render(<Header />);
    expect(screen.queryByText(/Your progress will be lost/)).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Menu' }));
    expect(screen.getByRole('button', { name: /sound/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Settings' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Start over' }));
    expect(screen.getByText(/Your progress will be lost/)).toBeInTheDocument();
  });

  it('header at 1440 px keeps the title untruncated and Suggest at least 44 px', () => {
    // Given 1440x900, then the title is untruncated and Suggest keeps the 44 px minimum.
    setWidth(1440, 900);
    render(<Header worldTitle={LONG_TITLE} />);
    const bar = screen.getByTestId('header-bar');
    const title = within(bar).getByTestId('header-world-name');
    expect(title).toHaveTextContent(LONG_TITLE);
    expect(title.className).not.toMatch(/truncate/);
    expect(title.style.textOverflow).not.toBe('ellipsis');
    const suggest = within(bar).getByRole('button', { name: 'Suggest what happens next' });
    expect(parseFloat(suggest.style.minWidth)).toBeGreaterThanOrEqual(44);
    expect(parseFloat(suggest.style.minHeight)).toBeGreaterThanOrEqual(44);
  });
});
