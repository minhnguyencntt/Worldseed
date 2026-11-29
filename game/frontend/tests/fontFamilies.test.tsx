// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { act, cleanup, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { IntroScreen } from '../src/components/IntroScreen';
import { HeaderOverlay } from '../src/components/HeaderOverlay';
import { StoryPanel } from '../src/components/StoryPanel';
import { ObjectOverlay } from '../src/components/ObjectOverlay';
import { StartOverDialog } from '../src/components/StartOverDialog';
import { useGameStore } from '../src/store/gameStore';
import { useUiStore } from '../src/store/uiStore';
import { roundFixture } from './fixtures/api';
import { fonts } from '../src/theme/fonts';

// Phaser is an external dependency: stubbed so no component import loads the real engine in jsdom.
vi.mock('phaser', () => ({ default: {} }));

// jsdom rewrites font-family quotes on inline styles, so the expected stack is normalised the same way.
function normaliseFontFamily(value: string): string {
  const probe = document.createElement('div');
  probe.style.fontFamily = value;
  return probe.style.fontFamily;
}

const DISPLAY = normaliseFontFamily(fonts.display);
const BODY = normaliseFontFamily(fonts.body);

function family(el: Element): string {
  return (el as HTMLElement).style.fontFamily;
}

describe('components apply bundled font families', () => {
  beforeEach(() => {
    useUiStore.setState(useUiStore.getInitialState(), true);
    useUiStore.setState({ roundLoading: false, round: roundFixture, roundError: undefined });
    useGameStore.getState().hydrate();
    useGameStore.getState().setFocusedObject(null);
  });

  afterEach(() => {
    cleanup();
  });

  it('IntroScreen: BEGIN button uses the display font and the description uses the body font', () => {
    // Given the intro screen is rendered
    render(<IntroScreen onBegin={() => {}} />);

    // Then BEGIN uses Press Start 2P and some intro text element uses VT323
    // (the intro is a Radix Dialog rendered through a Portal into document.body)
    expect(family(screen.getByRole('button', { name: 'BEGIN' }))).toContain(DISPLAY);
    const bodyEls = Array.from(document.body.querySelectorAll('*')).filter((el) => family(el).includes(BODY));
    expect(bodyEls.length).toBeGreaterThan(0);
  });

  it('HeaderOverlay: header buttons and status use the display font', () => {
    // Given the header is rendered with a ready round
    const { container } = render(<HeaderOverlay onStartOver={() => {}} worldTitle="World" />);

    // Then the buttons and the status label use Press Start 2P
    const buttons = screen.getAllByRole('button');
    expect(buttons.length).toBeGreaterThan(0);
    for (const b of buttons) {
      const own = family(b);
      const inner = Array.from(b.querySelectorAll('*')).some((el) => family(el).includes(DISPLAY));
      expect(own.includes(DISPLAY) || inner).toBe(true);
    }
    const display = Array.from(container.querySelectorAll('*')).filter((el) => family(el).includes(DISPLAY));
    expect(display.length).toBeGreaterThan(0);
  });

  it('StoryPanel: tabs use the display font and log lines use the body font', () => {
    // Given the store history holds a line
    useGameStore.getState().setState((prev) => ({ ...prev, history: ['A line of history'] }));
    const { container } = render(<StoryPanel />);

    // Then tabs use Press Start 2P
    const tabs = Array.from(container.querySelectorAll('[role="tab"]'));
    const tabEls = tabs.length > 0 ? tabs : screen.getAllByRole('button');
    for (const t of tabEls) {
      const inner = Array.from(t.querySelectorAll('*')).some((el) => family(el).includes(DISPLAY));
      expect(family(t).includes(DISPLAY) || inner).toBe(true);
    }
    // And the log line uses VT323
    const log = screen.getByRole('region', { name: 'Event log' });
    const line = within(log).getByText('A line of history');
    expect(family(line) || family(line.parentElement!) || family(log)).toContain(BODY);
  });

  it('ObjectOverlay: action menu buttons use the display font', () => {
    // Given the bookshelf is focused with a canvas layout
    useUiStore.setState({ canvasLayout: { left: 0, top: 0, zoom: 1, dpr: 1 } });
    render(<ObjectOverlay />);
    act(() => {
      useGameStore.getState().setFocusedObject('bookshelf');
    });

    // Then each action button uses Press Start 2P
    const buttons = ['Inspect Bookshelf', 'Push Bookshelf'].map((name) => screen.getByRole('button', { name }));
    for (const b of buttons) {
      const inner = Array.from(b.querySelectorAll('*')).some((el) => family(el).includes(DISPLAY));
      expect(family(b).includes(DISPLAY) || inner).toBe(true);
    }
  });

  it('StartOverDialog: title and buttons use the display font and the message uses the body font', () => {
    // Given the dialog is open
    render(<StartOverDialog open onCancel={() => {}} onConfirm={() => {}} />);
    const dialog = screen.getByRole('dialog');

    // Then the buttons use Press Start 2P
    for (const name of ['Cancel', 'Start over']) {
      expect(family(within(dialog).getByRole('button', { name }))).toContain(DISPLAY);
    }
    // And the title uses Press Start 2P and some message text uses VT323
    const all = Array.from(dialog.querySelectorAll('*'));
    expect(all.some((el) => family(el).includes(DISPLAY) && /Start over\?/.test(el.textContent ?? ''))).toBe(true);
    expect(all.some((el) => family(el).includes(BODY))).toBe(true);
  });

  it('display and body stacks', () => {
    // Given the intro screen is rendered
    render(<IntroScreen onBegin={() => {}} />);

    // Then the BEGIN button font-family equals fonts.display and some text equals fonts.body
    expect(family(screen.getByRole('button', { name: 'BEGIN' }))).toBe(DISPLAY);
    const bodyEls = Array.from(document.body.querySelectorAll('*')).filter((el) => family(el) === BODY);
    expect(bodyEls.length).toBeGreaterThan(0);
  });
});
