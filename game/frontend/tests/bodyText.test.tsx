// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { StoryPanel } from '../src/components/StoryPanel';
import { GameTabs } from '../src/components/GameTabs';
import { JournalPane } from '../src/components/JournalPane';
import { useGameStore } from '../src/store/gameStore';
import { useSessionStore } from '../src/store/sessionStore';
import { KIT_INK, KIT_SURFACE } from '../src/theme/pairs';
import { contrastRatio } from '../src/theme/contrast';
import { themeVariables } from '../src/theme/cssVariables';
import { BODY_FONT_FAMILY, DISPLAY_FONT_FAMILY, bodyTextStyle } from '../src/theme/fonts';

vi.mock('phaser', () => ({ default: {} }));
vi.mock('../src/runtime/sessionAutosave', () => ({ notifySession: vi.fn() }));
vi.mock('../src/runtime/sfx', () => ({ play: vi.fn() }));

function ratio(el: HTMLElement): number {
  const cs = getComputedStyle(el);
  return cs.lineHeight.endsWith('px') ? parseFloat(cs.lineHeight) / parseFloat(cs.fontSize) : parseFloat(cs.lineHeight);
}
// jsdom does not resolve CSS variables, so map `var(--theme-x)` to its token value first.
function resolveVar(value: string): string {
  const m = /^var\((--[\w-]+)\)$/.exec(value.trim());
  if (!m) return value;
  const token = (themeVariables as unknown as Record<string, string>)[m[1]];
  if (!token) throw new Error(`no theme token for ${m[1]}`);
  return token;
}
function hex(rgb: string): string {
  const resolved = resolveVar(rgb);
  if (resolved.startsWith('#')) return resolved;
  const nums = resolved.match(/\d+/g);
  if (!nums || nums.length < 3) throw new Error(`cannot parse colour: ${rgb}`);
  const [r, g, b] = nums.map(Number);
  return '#' + [r, g, b].map((n) => n.toString(16).padStart(2, '0')).join('');
}
function backgroundOf(el: HTMLElement): string {
  for (let n: HTMLElement | null = el; n; n = n.parentElement) {
    if (n.classList.contains('sf-frame-parchment')) return KIT_SURFACE.parchment;
    const bg = getComputedStyle(n).backgroundColor;
    if (bg && bg !== 'transparent' && !bg.includes('rgba(0, 0, 0, 0)')) return hex(resolveVar(bg));
  }
  throw new Error('no background colour found');
}

describe('rendered body text at 375x812', () => {
  beforeEach(() => {
    window.innerWidth = 375;
    window.innerHeight = 812;
    useGameStore.getState().hydrate();
    useSessionStore.getState().setSession({ panelCollapsed: false, openTab: 'log' });
  });
  afterEach(cleanup);

  it('body text is at least 16px and line height 1.5 at 375x812', () => {
    const { container } = render(
      <>
        <StoryPanel />
        <GameTabs tabs={['story', 'log', 'inventory']} active="log" onChange={() => {}} />
        <JournalPane events={[{ kind: 'action', at: '2026-01-01T10:00:00.000Z', text: 'opened the window' }]} />
      </>,
    );
    const els = Array.from(container.querySelectorAll<HTMLElement>('*')).filter(
      (el) => el.tagName !== 'H1' && Array.from(el.childNodes).some((n) => n.nodeType === Node.TEXT_NODE && (n.textContent ?? '').trim() !== ''),
    );
    expect(els.length).toBeGreaterThan(0);
    expect(screen.getByText('opened the window')).toBeInTheDocument();
    for (const el of els) {
      expect(parseFloat(getComputedStyle(el).fontSize)).toBeGreaterThanOrEqual(16);
      expect(ratio(el)).toBeGreaterThanOrEqual(1.5);
    }
  });

  it('body text uses a non-pixel family', () => {
    const norm = (family: string) => family.replace(/["'\s]/g, '');
    expect(BODY_FONT_FAMILY).not.toContain('VT323');
    expect(parseFloat(String(bodyTextStyle.fontSize))).toBeGreaterThanOrEqual(16);
    expect(Number(bodyTextStyle.lineHeight)).toBeGreaterThanOrEqual(1.5);

    useSessionStore.setState({ story: { speaker: 'Mum', line: 'Time for bed.', choices: ['Go to sleep'] } });
    const { container } = render(
      <>
        <StoryPanel />
        <GameTabs tabs={['story', 'log', 'inventory']} active="story" onChange={() => {}} />
      </>,
    );
    const family = (el: HTMLElement) => norm(getComputedStyle(el).fontFamily);
    expect(family(screen.getByText(/Time for bed/))).toBe(norm(BODY_FONT_FAMILY));
    expect(family(screen.getByText('Go to sleep'))).toBe(norm(BODY_FONT_FAMILY));
    for (const tab of screen.getAllByRole('tab')) expect(family(tab)).toBe(norm(BODY_FONT_FAMILY));
    const titles = Array.from(container.querySelectorAll<HTMLElement>('h1, h2'));
    expect(titles.length).toBeGreaterThan(0);
    for (const t of titles) {
      expect(family(t)).toBe(norm(DISPLAY_FONT_FAMILY));
      expect(parseFloat(getComputedStyle(t).fontSize)).toBeLessThanOrEqual(20);
    }
  });

  it('speaker and boy label contrast is at least 4.5:1', () => {
    const { container } = render(<StoryPanel />);
    const speaker = container.querySelector<HTMLElement>('.narration-speaker');
    expect(speaker).not.toBeNull();
    const fg = hex(getComputedStyle(speaker!).color);
    expect(fg).toBe(KIT_INK.muted);
    expect(contrastRatio(fg, backgroundOf(speaker!))).toBeGreaterThanOrEqual(4.5);
  });
});
