// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { StoryPanel } from '../src/components/StoryPanel';
import { GameTabs } from '../src/components/GameTabs';
import { useGameStore } from '../src/store/gameStore';
import { useSessionStore } from '../src/store/sessionStore';
import { BODY_FONT_FAMILY, DISPLAY_FONT_FAMILY, bodyTextStyle, fontGrid } from '../src/theme/fonts';

vi.mock('phaser', () => ({ default: {} }));
vi.mock('../src/runtime/sessionAutosave', () => ({ notifySession: vi.fn() }));
vi.mock('../src/runtime/sfx', () => ({ play: vi.fn() }));

const MIN_LINE_HEIGHT = 1.5;
const norm = (family: string) => family.replace(/["'\s]/g, '');

function lineHeightRatio(el: HTMLElement): number {
  const cs = getComputedStyle(el);
  const lh = cs.lineHeight;
  if (lh.endsWith('px')) return parseFloat(lh) / parseFloat(cs.fontSize);
  return parseFloat(lh);
}

// Elements that directly hold visible text (own text node), excluding the given title elements.
function textElements(root: HTMLElement): HTMLElement[] {
  return Array.from(root.querySelectorAll<HTMLElement>('*')).filter((el) =>
    Array.from(el.childNodes).some((n) => n.nodeType === Node.TEXT_NODE && (n.textContent ?? '').trim() !== ''),
  );
}

function seed() {
  useGameStore.getState().hydrate();
  useGameStore.setState((s) => ({ state: s.state ? { ...s.state, history: ['The boy opened the window.'], inventory: ['key'] } : s.state }));
}

describe('body typography at 375x812', () => {
  beforeEach(() => {
    window.innerWidth = 375;
    window.innerHeight = 812;
    seed();
    useSessionStore.getState().setSession({ panelCollapsed: false, openTab: 'log' });
  });
  afterEach(cleanup);

  it('body text is BODY_FONT_FAMILY at 16px or more with line height 1.5 at 375x812', () => {
    // Given 375x812 and the dialogue, choices, journey log and labels rendered,
    // when each non-title text element is measured,
    // then fontFamily is BODY_FONT_FAMILY, fontSize >= fontGrid.body and lineHeight >= 1.5.
    const { container } = render(
      <>
        <StoryPanel />
        <GameTabs tabs={['story', 'log', 'inventory']} active="log" onChange={() => {}} />
      </>,
    );
    const titles = new Set(Array.from(container.querySelectorAll('h1')));
    const els = textElements(container).filter((el) => !titles.has(el as HTMLHeadingElement));
    expect(els.length).toBeGreaterThan(0);
    expect(screen.getAllByRole('button').length).toBeGreaterThan(0);
    for (const el of els) {
      const cs = getComputedStyle(el);
      const label = `<${el.tagName.toLowerCase()}> "${el.textContent?.trim().slice(0, 30)}"`;
      expect(norm(cs.fontFamily), `${label} fontFamily`).toBe(norm(BODY_FONT_FAMILY));
      expect(parseFloat(cs.fontSize), `${label} fontSize`).toBeGreaterThanOrEqual(fontGrid.body);
      expect(lineHeightRatio(el), `${label} lineHeight`).toBeGreaterThanOrEqual(MIN_LINE_HEIGHT);
    }
  });

  it('only title elements use DISPLAY_FONT_FAMILY at 375x812', () => {
    // Given 375x812 and the story panel and tabs rendered,
    // when every text element is checked,
    // then DISPLAY_FONT_FAMILY appears only on title (h1) elements.
    const { container } = render(
      <>
        <StoryPanel />
        <GameTabs tabs={['story', 'log', 'inventory']} active="log" onChange={() => {}} />
      </>,
    );
    const titles = Array.from(container.querySelectorAll<HTMLElement>('h1'));
    expect(titles.length).toBeGreaterThan(0);
    for (const el of textElements(container)) {
      const usesDisplay = norm(getComputedStyle(el).fontFamily) === norm(DISPLAY_FONT_FAMILY);
      expect(usesDisplay, `<${el.tagName.toLowerCase()}> "${el.textContent?.trim().slice(0, 30)}"`).toBe(titles.includes(el));
    }
  });
});

describe('bodyTypography', () => {
  beforeEach(() => {
    window.innerWidth = 375;
    window.innerHeight = 812;
    seed();
    useSessionStore.getState().setSession({ panelCollapsed: false, openTab: 'log' });
  });
  afterEach(cleanup);

  it('body text uses a non-pixel family', () => {
    // Given 375x812, then BODY_FONT_FAMILY has no VT323, body style is >= 16 px / 1.5,
    // rendered dialogue, choices and tab labels use it, and titles use DISPLAY_FONT_FAMILY at <= 20 px.
    expect(BODY_FONT_FAMILY).not.toContain('VT323');
    expect(parseFloat(String(bodyTextStyle.fontSize))).toBeGreaterThanOrEqual(16);
    expect(Number(bodyTextStyle.lineHeight)).toBeGreaterThanOrEqual(1.5);

    useSessionStore.setState({ story: { speaker: 'Mum', line: 'Time for bed.', choices: [{ id: 'c1', text: 'Go to sleep' }] as never } });
    const { container } = render(
      <>
        <StoryPanel />
        <GameTabs tabs={['story', 'log', 'inventory']} active="story" onChange={() => {}} />
      </>,
    );
    const body = (el: HTMLElement) => norm(getComputedStyle(el).fontFamily);
    expect(body(screen.getByText(/Time for bed/))).toBe(norm(BODY_FONT_FAMILY));
    expect(body(screen.getByText('Go to sleep'))).toBe(norm(BODY_FONT_FAMILY));
    for (const tab of screen.getAllByRole('tab')) expect(body(tab)).toBe(norm(BODY_FONT_FAMILY));
    const titles = Array.from(container.querySelectorAll<HTMLElement>('h1, h2'));
    expect(titles.length).toBeGreaterThan(0);
    for (const t of titles) {
      expect(norm(getComputedStyle(t).fontFamily)).toBe(norm(DISPLAY_FONT_FAMILY));
      expect(parseFloat(getComputedStyle(t).fontSize)).toBeLessThanOrEqual(20);
    }
  });
});
