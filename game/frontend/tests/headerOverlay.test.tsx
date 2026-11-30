import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { HeaderOverlay } from '../src/components/HeaderOverlay';
import { useUiStore } from '../src/store/uiStore';
import { world } from '../src/runtime/content';
import { roundFixture } from './fixtures/api';
import { bodyTextStyle } from '../src/theme/fonts';
import { HEADER_CONTROL_MIN_PX, HEADER_EDGE_PX } from '../src/components/headerMetrics';

describe('HeaderOverlay', () => {
  beforeEach(() => {
    useUiStore.setState(useUiStore.getInitialState(), true);
    useUiStore.setState({ roundLoading: false, round: roundFixture, roundError: undefined });
  });

  afterEach(() => {
    cleanup();
  });

  it('Suggest button: clicking the button named "Suggest what happens next" sets uiStore modal to contribution', async () => {
    // Given the header is rendered with a ready round and no modal open
    render(<HeaderOverlay />);
    const user = userEvent.setup();

    // When the player clicks the single button named "Suggest what happens next"
    await user.click(screen.getByRole('button', { name: 'Suggest what happens next' }));

    // Then the uiStore modal is 'contribution'
    expect(useUiStore.getState().modal).toBe('contribution');
  });
});

describe('HeaderOverlay round info', () => {
  beforeEach(() => {
    useUiStore.setState(useUiStore.getInitialState(), true);
    useUiStore.setState({ roundLoading: false, round: roundFixture, roundError: undefined });
  });

  afterEach(() => {
    cleanup();
  });

  it('shows logo, world, round id, status and timer', () => {
    // Given a ready round in the store for the bundled world
    render(<HeaderOverlay />);

    // Then the header shows the logo, the world title, the round id and status, and a timer
    expect(screen.getByText('StoryForge')).toBeInTheDocument();
    expect(screen.getByText(world.title)).toBeInTheDocument();
    expect(screen.getByText(roundFixture.id)).toBeInTheDocument();
    // Visible label is title-cased ("Open"); raw OPEN stays on data-status.
    expect(screen.getByText('Open')).toBeInTheDocument();
    expect(screen.getByRole('timer')).toBeInTheDocument();
  });

  it('world title and round status: shows the runtime world title and the uiStore round status', () => {
    // Given an OPEN round in uiStore for the bundled world
    // (roundFixture is a constant object in tests/fixtures/api.ts, so it is spread instead of called)
    useUiStore.setState({ round: { ...roundFixture, status: 'OPEN' } });

    // When the header is rendered
    render(<HeaderOverlay />);

    // Then the world name equals the runtime/content world title and the round status text is Open
    expect(screen.getByText(world.title)).toBeInTheDocument();
    expect(screen.getByText('Open')).toBeInTheDocument();
  });
});

function setViewport(width: number, height: number) {
  Object.defineProperty(window, 'innerWidth', { configurable: true, value: width });
  Object.defineProperty(window, 'innerHeight', { configurable: true, value: height });
}

describe('HeaderOverlay at 375x812', () => {
  beforeEach(() => {
    setViewport(375, 812);
    useUiStore.setState(useUiStore.getInitialState(), true);
    useUiStore.setState({ roundLoading: false, round: roundFixture, roundError: undefined });
  });

  afterEach(() => {
    cleanup();
  });

  it('375x812: title, round status and Suggest render', () => {
    render(<HeaderOverlay />);
    expect(screen.getByText(world.title)).toBeInTheDocument();
    expect(screen.getByTestId('header-status')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Suggest what happens next' })).toBeInTheDocument();
  });

  it('375x812: sound, settings and Start over are absent until the Menu button is opened', async () => {
    render(<HeaderOverlay />);
    const user = userEvent.setup();
    expect(screen.queryByRole('button', { name: 'Start over' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Toggle sound' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Settings' })).toBeNull();

    await user.click(screen.getByRole('button', { name: 'Menu' }));

    expect(screen.getByRole('button', { name: 'Start over' })).toBeVisible();
    expect(screen.getByRole('button', { name: 'Toggle sound' })).toBeVisible();
    expect(screen.getByRole('button', { name: 'Settings' })).toBeVisible();
  });

  it('375x812: the Menu button is at least 44x44 and header controls are 8 px apart', () => {
    render(<HeaderOverlay />);
    const menu = screen.getByRole('button', { name: 'Menu' });
    expect(parseInt(menu.style.minWidth, 10)).toBeGreaterThanOrEqual(44);
    expect(parseInt(menu.style.minHeight, 10)).toBeGreaterThanOrEqual(44);
    const bar = screen.getByTestId('header-bar');
    expect(bar.className).toContain('gap-2');
  });
});

describe('HeaderOverlay at 1440x900', () => {
  beforeEach(() => {
    setViewport(1440, 900);
    useUiStore.setState(useUiStore.getInitialState(), true);
    useUiStore.setState({ roundLoading: false, round: roundFixture, roundError: undefined });
  });

  afterEach(() => {
    cleanup();
  });

  it('1440x900: title, one status and Suggest render, and sound, settings and Start over are only in the Menu', () => {
    render(<HeaderOverlay />);
    expect(screen.getByText(world.title)).toBeInTheDocument();
    expect(screen.getByTestId('header-status')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Suggest what happens next' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Menu' })).toBeInTheDocument();
    for (const name of ['Toggle sound', 'Settings', 'Start over']) expect(screen.queryByRole('button', { name })).toBeNull();
  });
});

describe('HeaderOverlay Start over opens the dialog without reset', () => {
  beforeEach(() => {
    useUiStore.setState(useUiStore.getInitialState(), true);
    useUiStore.setState({ roundLoading: false, round: roundFixture, roundError: undefined });
  });

  afterEach(() => {
    cleanup();
  });

  it('1440x900: Start over from the Menu opens the dialog and startOver is not called', async () => {
    setViewport(1440, 900);
    const startOver = vi.fn();
    render(<HeaderOverlay onStartOver={startOver} />);
    const user = userEvent.setup();

    await user.click(screen.getByRole('button', { name: 'Menu' }));
    await user.click(screen.getByRole('button', { name: 'Start over' }));

    expect(screen.getByRole('dialog')).toBeVisible();
    expect(startOver).not.toHaveBeenCalled();
  });

  it('375x812: Start over from the menu opens the dialog and startOver is not called', async () => {
    setViewport(375, 812);
    const startOver = vi.fn();
    render(<HeaderOverlay onStartOver={startOver} />);
    const user = userEvent.setup();

    await user.click(screen.getByRole('button', { name: 'Menu' }));
    await user.click(screen.getByRole('button', { name: 'Start over' }));

    expect(screen.getByRole('dialog')).toBeVisible();
    expect(startOver).not.toHaveBeenCalled();
  });
});

function kitImage(el: HTMLElement): string {
  return el.style.borderImageSource || el.style.getPropertyValue('border-image-source') || el.getAttribute('style') || '';
}

describe('HeaderMenu button images', () => {
  beforeEach(() => {
    setViewport(375, 812);
    useUiStore.setState(useUiStore.getInitialState(), true);
    useUiStore.setState({ roundLoading: false, round: roundFixture, roundError: undefined });
  });

  afterEach(() => {
    cleanup();
  });

  it('HeaderMenu trigger renders UI kit button images per state', async () => {
    // Given 375 px wide and the menu closed
    render(<HeaderOverlay />);
    const user = userEvent.setup();
    const trigger = screen.getByRole('button', { name: 'Menu' });
    // Then the trigger shows the normal image
    expect(kitImage(trigger)).toContain('/assets/ui/button-normal.png');
    // When the trigger is clicked and the menu opens
    await user.click(trigger);
    // Then it shows the pressed image
    expect(kitImage(screen.getByRole('button', { name: 'Menu' }))).toContain('/assets/ui/button-pressed.png');
  });
});

async function openMenuIfPhone(width: number) {
  if (width > 0) await userEvent.setup().click(screen.getByRole('button', { name: 'Menu' }));
}

async function checkHeaderLabels16(w: number, h: number) {
  // Given an OPEN round at this viewport
  setViewport(w, h);
  useUiStore.setState({ roundLoading: false, round: { ...roundFixture, status: 'OPEN' }, roundError: undefined });
  render(<HeaderOverlay />);
  await openMenuIfPhone(w);
  // Then each label computes to 16px. Below the pane breakpoint the StoryForge logo is not rendered
  // (UNIT-041 hides it so the controls fit at 375 px), so it is only expected at 1440 px.
  expect(screen.queryByText('StoryForge')).toBeNull();
  const labels = [
    screen.getByTestId('header-status'),
    screen.getByRole('timer'),
    screen.getByRole('button', { name: 'Suggest what happens next' }),
    screen.getByRole('button', { name: 'Start over' }),
  ];
  for (const el of labels) expect(getComputedStyle(el).fontSize).toBe('16px');
}

function checkRetry16(w: number, h: number) {
  // Given a round error so Retry shows
  setViewport(w, h);
  useUiStore.setState({ roundLoading: false, round: undefined, roundError: 'boom' });
  render(<HeaderOverlay />);
  expect(getComputedStyle(screen.getByRole('button', { name: 'Retry' })).fontSize).toBe('16px');
}

function normalizeFontFamily(value: string): string {
  return value.replace(/["']/g, '').replace(/\s+/g, ' ').trim();
}

async function checkBodyFont(w: number, h: number) {
  setViewport(w, h);
  useUiStore.setState({ roundLoading: false, round: { ...roundFixture, status: 'OPEN' }, roundError: undefined });
  const { unmount } = render(<HeaderOverlay />);
  await openMenuIfPhone(w);
  const status = screen.getByTestId('header-status');
  for (const el of [
    screen.getByRole('button', { name: 'Suggest what happens next' }),
    screen.getByRole('button', { name: 'Start over' }),
    status,
  ]) {
    expect(normalizeFontFamily(getComputedStyle(el).fontFamily)).toBe(normalizeFontFamily(bodyTextStyle.fontFamily));
  }
  unmount();

  // Retry shows only in the error state
  useUiStore.setState({ round: undefined, roundError: 'boom' });
  render(<HeaderOverlay />);
  expect(normalizeFontFamily(getComputedStyle(screen.getByRole('button', { name: 'Retry' })).fontFamily)).toBe(normalizeFontFamily(bodyTextStyle.fontFamily));
}

describe('header_labels_are_16px', () => {
  beforeEach(() => {
    useUiStore.setState(useUiStore.getInitialState(), true);
  });
  afterEach(() => {
    cleanup();
  });

  it('header_labels_are_16px: logo, round pill, countdown, Suggest, Start over compute to 16px at 375x812', () => checkHeaderLabels16(375, 812));
  it('header_labels_are_16px: logo, round pill, countdown, Suggest, Start over compute to 16px at 1440x900', () => checkHeaderLabels16(1440, 900));
  it('header_labels_are_16px: Retry computes to 16px at 375x812', () => checkRetry16(375, 812));
  it('header_labels_are_16px: Retry computes to 16px at 1440x900', () => checkRetry16(1440, 900));
});

describe('ordinary_labels_use_body_font', () => {
  beforeEach(() => {
    useUiStore.setState(useUiStore.getInitialState(), true);
  });
  afterEach(() => {
    cleanup();
  });

  it('ordinary_labels_use_body_font: Suggest, Start over, round status and Retry use the body font at 375x812', () => checkBodyFont(375, 812));
  it('ordinary_labels_use_body_font: Suggest, Start over, round status and Retry use the body font at 1440x900', () => checkBodyFont(1440, 900));
});

describe('headerOverlay', () => {
  beforeEach(() => {
    setViewport(375, 812);
    useUiStore.setState(useUiStore.getInitialState(), true);
    useUiStore.setState({ roundLoading: false, round: { ...roundFixture, status: 'OPEN' }, roundError: undefined });
  });
  afterEach(cleanup);

  it('renders one status text and compact Suggest at 375', () => {
    // Given an OPEN round at width 375, then one status node, a world title <= 20 px and a 44x44 Suggest button show.
    render(<HeaderOverlay />);
    expect(screen.getAllByTestId('header-status')).toHaveLength(1);
    expect(screen.getAllByText('Open')).toHaveLength(1);
    const title = screen.getByTestId('header-title');
    expect(parseFloat(title.style.fontSize)).toBeLessThanOrEqual(20);
    const suggest = screen.getByRole('button', { name: 'Suggest what happens next' });
    const r = suggest.getBoundingClientRect();
    expect(r.width || parseFloat(suggest.style.minWidth)).toBeGreaterThanOrEqual(44);
    expect(r.height || parseFloat(suggest.style.minHeight)).toBeGreaterThanOrEqual(44);
  });
  it('375x812 one-row header does not clip the title or the round pill', () => {
    // Given the compact header with no round, then neither text overflows its box and the title is not empty.
    setViewport(375, 812);
    useUiStore.setState({ roundLoading: false, round: undefined, roundError: undefined });
    render(<HeaderOverlay />);
    const header = screen.getByTestId('header-bar');
    expect(parseFloat(header.style.height || header.style.maxHeight)).toBeLessThanOrEqual(56);
    const title = screen.getByTestId('header-title');
    const pill = screen.getByTestId('header-status');
    expect(title.textContent).not.toBe('');
    expect(title.scrollWidth).toBeLessThanOrEqual(title.clientWidth);
    expect(pill.scrollWidth).toBeLessThanOrEqual(pill.clientWidth);
  });
});

function rectOf(el: HTMLElement, left: number): DOMRect {
  const w = parseFloat(el.style.minWidth) || 0;
  const h = parseFloat(el.style.minHeight) || 0;
  return { left, right: left + w, top: 0, bottom: h, width: w, height: h, x: left, y: 0, toJSON: () => ({}) } as DOMRect;
}

describe('HeaderOverlay one row', () => {
  beforeEach(() => {
    useUiStore.setState(useUiStore.getInitialState(), true);
    useUiStore.setState({ roundLoading: false, round: { ...roundFixture, status: 'OPEN' }, roundError: undefined });
  });
  afterEach(cleanup);

  it('Suggest and Menu are at least 44x44, 8px apart and inside 375x812', () => {
    // Given 375x812, then both controls keep the 44 px minimum, are 8 px apart and sit inside the viewport.
    setViewport(375, 812);
    render(<HeaderOverlay />);
    const suggest = screen.getByRole('button', { name: 'Suggest what happens next' });
    const menu = screen.getByRole('button', { name: 'Menu' });
    for (const el of [suggest, menu]) {
      expect(parseFloat(el.style.minWidth)).toBeGreaterThanOrEqual(HEADER_CONTROL_MIN_PX);
      expect(parseFloat(el.style.minHeight)).toBeGreaterThanOrEqual(HEADER_CONTROL_MIN_PX);
    }
    // jsdom has no layout: place the controls side by side separated by the rendered flex gap.
    const gap = parseFloat((suggest.parentElement as HTMLElement).style.gap);
    expect(gap).toBeGreaterThanOrEqual(HEADER_EDGE_PX);
    const s = rectOf(suggest, 375 - 2 * HEADER_EDGE_PX - 2 * 120 - gap);
    const m = rectOf(menu, s.right + gap);
    expect(m.left - s.right).toBeGreaterThanOrEqual(HEADER_EDGE_PX);
    for (const r of [s, m]) {
      expect(r.left).toBeGreaterThanOrEqual(0);
      expect(r.right).toBeLessThanOrEqual(375);
      expect(r.top).toBeGreaterThanOrEqual(0);
      expect(r.bottom).toBeLessThanOrEqual(812);
    }
  });

  it('desktop 1440x900 header is one row with the full title and one status', () => {
    // Given 1440x900, then the header is <= 64 px, shows the whole title, one status and no old texts.
    setViewport(1440, 900);
    render(<HeaderOverlay worldTitle="The Boy's Room" />);
    const bar = screen.getByTestId('header-bar');
    expect(parseFloat(bar.style.height || bar.style.maxHeight)).toBeLessThanOrEqual(64);
    const title = screen.getByTestId('header-title');
    expect(title).toHaveTextContent("The Boy's Room");
    expect(title.textContent).not.toContain('…');
    expect(title.scrollWidth).toBeLessThanOrEqual(title.clientWidth);
    expect(screen.getAllByTestId('header-status')).toHaveLength(1);
    for (const t of ['No active round', 'No round is open', 'STORYFORGE', 'Suggest what happens next']) expect(screen.queryByText(t)).toBeNull();
    expect(screen.queryByText(/storyforge/i)).toBeNull();
    const suggest = screen.getByRole('button', { name: 'Suggest what happens next' });
    expect(parseFloat(suggest.style.minWidth)).toBeGreaterThanOrEqual(44);
    expect(parseFloat(suggest.style.minHeight)).toBeGreaterThanOrEqual(44);
  });
});
