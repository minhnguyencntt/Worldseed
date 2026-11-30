// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { StoryPanel } from '../src/components/StoryPanel';
import { useGameStore } from '../src/store/gameStore';
import { useSessionStore } from '../src/store/sessionStore';
import { contrastRatio } from '../src/theme/contrast';
import { surfaceColors } from '../src/theme';
import { BODY_FONT_FAMILY, bodyTextStyle } from '../src/theme/fonts';

vi.mock('phaser', () => ({ default: { AUTO: 0, Scale: { FIT: 3, CENTER_BOTH: 1 }, Game: class {}, Scene: class {} } }));
const normFont = (s: string) => s.replace(/['"\s]/g, '').toLowerCase();

describe('StoryPanel dialogue readability', () => {
  beforeEach(() => {
    useGameStore.getState().hydrate();
    useSessionStore.setState({ story: { speaker: 'Mum', line: 'Time for bed.', choices: [] }, panelCollapsed: false });
  });
  afterEach(cleanup);

  it.each([[375, 812], [1440, 900]])('dialogue and speaker reach 4.5:1 in the body font at 16 px at %i x %i', (w, h) => {
    // Given the story panel showing a line, then dialogue and speaker colours meet 4.5:1 on the card
    // and both use the bodyText font at 16 px or more.
    window.innerWidth = w;
    window.innerHeight = h;
    const card = surfaceColors.storyPanel.background;
    expect(contrastRatio(surfaceColors.storyPanel.text, card)).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(surfaceColors.storyPanel.textMuted, card)).toBeGreaterThanOrEqual(4.5);
    expect(bodyTextStyle.fontSize).toBeGreaterThanOrEqual(16);
    render(<StoryPanel />);
    const speaker = screen.getByText('Mum');
    expect(normFont(speaker.style.fontFamily)).toBe(normFont(BODY_FONT_FAMILY));
    expect(parseFloat(speaker.style.fontSize)).toBeGreaterThanOrEqual(16);
    const line = screen.getByText(/Time for bed/);
    expect(normFont(line.style.fontFamily)).toBe(normFont(BODY_FONT_FAMILY));
    expect(parseFloat(line.style.fontSize)).toBeGreaterThanOrEqual(16);
  });
});
