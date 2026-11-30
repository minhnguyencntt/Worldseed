// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { StoryPanel } from '../src/components/StoryPanel';
import { useGameStore } from '../src/store/gameStore';
import { useSessionStore } from '../src/store/sessionStore';
import { contrastRatio } from '../src/theme/contrast';
import { surfaceColors } from '../src/theme';
import { BODY_FONT_FAMILY, DISPLAY_FONT_FAMILY, bodyTextStyle } from '../src/theme/fonts';
import { kitInkPairs } from '../src/theme/pairs';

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
    expect(normFont(speaker.style.fontFamily)).toBe(normFont(DISPLAY_FONT_FAMILY));
    expect(parseFloat(speaker.style.fontSize)).toBeGreaterThanOrEqual(16);
    const line = screen.getByText(/Time for bed/);
    expect(normFont(line.style.fontFamily)).toBe(normFont(BODY_FONT_FAMILY));
    expect(parseFloat(line.style.fontSize)).toBeGreaterThanOrEqual(16);
  });
});

describe('storyPanelContrast', () => {
  beforeEach(() => {
    useGameStore.getState().hydrate();
    useSessionStore.setState({ story: { speaker: 'Mum', line: 'Time for bed.', choices: [] }, panelCollapsed: false });
  });
  afterEach(cleanup);

  it('rendered dialogue and speaker colours reach 4.5:1', () => {
    // Given the theme pairs for dialogue and speaker, then neither is below 4.5:1,
    // and StoryPanel at 375x812 renders both in those pair colours on the card.
    window.innerWidth = 375;
    window.innerHeight = 812;
    const dialoguePair = kitInkPairs.find((p) => p.id === 'dialogue-text-on-kit-card')!;
    const speakerPair = kitInkPairs.find((p) => p.id === 'speaker-name-on-card')!;
    expect(dialoguePair).toBeDefined();
    expect(speakerPair).toBeDefined();

    render(<StoryPanel />);
    const rgb = (c: string) => {
      const d = document.createElement('div');
      d.style.color = c;
      return d.style.color;
    };
    const line = screen.getByText(/Time for bed/);
    const speaker = screen.getByText('Mum');
    expect(rgb(getComputedStyle(line).color)).toBe(rgb(dialoguePair.text));
    expect(rgb(getComputedStyle(speaker).color)).toBe(rgb(speakerPair.text));
    expect(contrastRatio(dialoguePair.text, dialoguePair.background)).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(speakerPair.text, speakerPair.background)).toBeGreaterThanOrEqual(4.5);
  });
});
