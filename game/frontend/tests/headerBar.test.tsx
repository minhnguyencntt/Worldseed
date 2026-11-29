// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { HEADER_CONTROL_MIN_PX, headerLayout } from '../src/components/canvasRect';
import { HeaderOverlay } from '../src/components/HeaderOverlay';
import { GameScreen } from '../src/components/GameScreen';
import { useGameStore } from '../src/store/gameStore';
import { useUiStore } from '../src/store/uiStore';
import { startOver } from '../src/runtime/startOver';
import { surfaceColors, themePairs } from '../src/theme';
import { contrastRatio } from '../src/theme/contrast';
import { roundFixture } from './fixtures/api';

vi.mock('../src/components/PhaserHost', () => ({ PhaserHost: () => null }));
vi.mock('../src/phaser/BootScene', () => ({ BootScene: class BootScene {} }));
vi.mock('phaser', () => ({
  default: { AUTO: 0, Scale: { FIT: 3, CENTER_BOTH: 1 }, Game: class {}, Scene: class {} },
}));
vi.mock('../src/api/client', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../src/api/client')>();
  return { ...actual, getCurrentRound: vi.fn(), listMine: vi.fn() };
});
vi.mock('../src/runtime/startOver', () => ({ startOver: vi.fn() }));
vi.mock('../src/components/ContributionSheet', () => ({
  ContributionSheet: ({ open }: { open: boolean }) => (open ? <div data-testid="mock-contribution-sheet" /> : null),
}));

function setWidth(width: number) {
  vi.stubGlobal('innerWidth', width);
}

describe('header bar', () => {
  beforeEach(() => {
    useUiStore.setState({ round: roundFixture, roundLoading: false, roundError: undefined });
    vi.mocked(startOver).mockReset();
  });
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it('spans the full window', () => {
    expect(headerLayout(1920).width).toBe(1920);
    expect(headerLayout(1920).left).toBe(0);
    expect(headerLayout(360).width).toBe(360);
    expect(HEADER_CONTROL_MIN_PX).toBe(44);
  });

  it('shortens the title with an ellipsis at 360 px', () => {
    setWidth(360);
    const { unmount } = render(<HeaderOverlay worldTitle="The Boy's Room" />);
    const title = screen.getByTestId('header-world-name');
    expect(title.style.maxWidth).toBe('188px');
    expect(title.style.textOverflow).toBe('ellipsis');
    unmount();
    setWidth(1920);
    render(<HeaderOverlay worldTitle="The Boy's Room" />);
    expect(screen.getByTestId('header-world-name').style.maxWidth).toBe('');
  });

  it('gives 44 px touch targets to header controls at 360 px', () => {
    setWidth(360);
    render(<GameScreen />);
    const header = screen.getByTestId('header-bar');
    const controls = [
      within(header).getByRole('button', { name: /suggest/i }),
      within(header).getByRole('button', { name: 'Menu' }),
    ];
    const [suggest, menu] = controls;
    // Menu stays exactly 44 x 44
    expect(menu.style.minWidth).toBe('44px');
    expect(menu.style.minHeight).toBe('44px');
    // Suggest keeps a 44px height and a min width of at least 44px (it is wider on purpose)
    expect(suggest.style.minHeight).toBe('44px');
    expect(Number.parseInt(suggest.style.minWidth, 10)).toBeGreaterThanOrEqual(44);
    fireEvent.click(within(header).getByRole('button', { name: 'Menu' }));
    for (const name of [/sound/i, /settings/i, /start over/i]) {
      const control = screen.getByRole('button', { name });
      expect(control.style.minHeight).toBe('44px');
    }
  });

  it('keeps header items from overlapping at each width', () => {
    for (const width of [360, 390, 768, 1024, 1440, 1920]) {
      const { titleMaxWidth } = headerLayout(width);
      if (width < 768) {
        expect(titleMaxWidth).not.toBeNull();
        // title + Suggest + menu + two edges + two gaps
        expect((titleMaxWidth as number) + 96 + 44 + 2 * 8 + 2 * 8).toBeLessThanOrEqual(width);
      } else {
        expect(titleMaxWidth).toBeNull();
      }
    }
  });

  it('opens the Start over dialog and resets only on confirm', () => {
    render(<GameScreen />);
    const before = JSON.stringify(useGameStore.getState());
    fireEvent.click(within(screen.getByTestId('header-bar')).getByRole('button', { name: /start over/i }));
    let dialog = screen.getByRole('dialog');
    expect(dialog).toBeTruthy();
    expect(startOver).not.toHaveBeenCalled();
    fireEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }));
    expect(startOver).not.toHaveBeenCalled();
    expect(JSON.stringify(useGameStore.getState())).toBe(before);
    fireEvent.click(within(screen.getByTestId('header-bar')).getByRole('button', { name: /start over/i }));
    dialog = screen.getByRole('dialog');
    fireEvent.click(within(dialog).getByRole('button', { name: /start over/i }));
    expect(startOver).toHaveBeenCalledTimes(1);
  });

  it('opens the ContributionSheet imported by GameScreen', () => {
    render(<GameScreen />);
    expect(screen.queryByTestId('mock-contribution-sheet')).toBeNull();
    fireEvent.click(within(screen.getByTestId('header-bar')).getByRole('button', { name: /suggest/i }));
    expect(screen.getByTestId('mock-contribution-sheet')).toBeTruthy();
  });

  it('keeps header text contrast at least 4.5 to 1', () => {
    const pairs = themePairs.filter((p) => p.surface === 'header');
    expect(pairs.length).toBeGreaterThan(0);
    const header = surfaceColors.header as Record<string, string>;
    for (const pair of pairs) {
      expect(contrastRatio(header[pair.text], header[pair.background])).toBeGreaterThanOrEqual(4.5);
    }
  });
});
