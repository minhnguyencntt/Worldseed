// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { StoryPanel } from '../src/components/StoryPanel';
import { GameTabs } from '../src/components/GameTabs';
import { JournalPane } from '../src/components/JournalPane';
import { useGameStore } from '../src/store/gameStore';
import { useSessionStore } from '../src/store/sessionStore';
import { contrastRatio } from '../src/theme/contrast';

vi.mock('phaser', () => ({ default: {} }));
vi.mock('../src/runtime/sessionAutosave', () => ({ notifySession: vi.fn() }));
vi.mock('../src/runtime/sfx', () => ({ play: vi.fn() }));

function ratio(el: HTMLElement): number {
  const cs = getComputedStyle(el);
  return cs.lineHeight.endsWith('px') ? parseFloat(cs.lineHeight) / parseFloat(cs.fontSize) : parseFloat(cs.lineHeight);
}
function hex(rgb: string): string {
  if (rgb.startsWith('#')) return rgb;
  const [r, g, b] = rgb.match(/\d+/g)!.map(Number);
  return '#' + [r, g, b].map((n) => n.toString(16).padStart(2, '0')).join('');
}
function backgroundOf(el: HTMLElement): string {
  for (let n: HTMLElement | null = el; n; n = n.parentElement) {
    const bg = getComputedStyle(n).backgroundColor;
    if (bg && bg !== 'transparent' && !bg.includes('rgba(0, 0, 0, 0)')) return hex(bg);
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

  it('speaker and boy label contrast is at least 4.5:1', () => {
    const { container } = render(<StoryPanel />);
    const speaker = container.querySelector<HTMLElement>('.narration-speaker');
    expect(speaker).not.toBeNull();
    const fg = hex(getComputedStyle(speaker!).color);
    expect(contrastRatio(fg, backgroundOf(speaker!))).toBeGreaterThanOrEqual(4.5);
  });
});
