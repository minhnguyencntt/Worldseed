// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { StoryPanel } from '../src/components/StoryPanel';
import { useGameStore } from '../src/store/gameStore';
import { surfaceColors, themePairs } from '../src/theme';
import { contrastRatio } from '../src/theme/contrast';
import type { GameState } from '../../src/state/types';

// The scene is replaced with one dialogue node that matches DialogueNode in game/src/state/types.ts:
// { id, speaker, text, choices: [{ text, next? }] }. The node is the only one in the scene, so the
// store's activeDialogue pointer selects it. Phaser is not imported by StoryPanel, so it is not mocked.
// Note: the ticket fixture had `next: null`; DialogueChoice types `next` as optional string, so it is omitted.
const fixtureNode = {
  id: 'n1',
  speaker: 'boy',
  text: 'The door is shut.',
  choices: [{ text: 'Open it' }],
};

vi.mock('../src/runtime/content', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../src/runtime/content')>();
  return {
    ...actual,
    scene: {
      ...actual.scene,
      dialogue: [
        {
          id: 'n1',
          speaker: 'boy',
          text: 'The door is shut.',
          choices: [{ text: 'Open it' }],
        },
      ],
    },
  };
});

// Seeds the shared game store the way the app does: hydrate a fresh state, then point it at node n1.
function seed(patch: Partial<GameState> = {}) {
  useGameStore.getState().hydrate();
  useGameStore.getState().setState((prev) => ({ ...prev, activeDialogue: 'n1', ...patch }));
}

// Maps a var(--theme-NAME) reference used by StoryPanel back to a storyPanel token name.
// The panel surface variable stands for the storyPanel background token.
function tokenNameFor(cssVar: string): string {
  const match = /^var\(--theme-([A-Za-z]+)\)$/.exec(cssVar);
  if (!match) throw new Error(`not a theme variable reference: ${cssVar}`);
  const name = match[1];
  return name === 'surface' ? 'background' : name;
}

// REQ-SG15-4: no outline colour in StoryPanel refers to the undefined --theme-focus variable.
describe('StoryPanel focus outline uses no undefined theme variable', () => {
  afterEach(() => {
    cleanup();
  });

  it('outline: the root panel does not set outlineColor to var(--theme-focus)', () => {
    // Given the store's active node is the fixture node,
    // when StoryPanel renders,
    // then the root element's inline outlineColor is not var(--theme-focus)
    // and its style attribute does not mention --theme-focus.
    seed();
    const { container } = render(<StoryPanel />);

    const panel = container.firstElementChild as HTMLElement;
    expect(panel.style.outlineColor).not.toBe('var(--theme-focus)');
    expect(panel.getAttribute('style') ?? '').not.toContain('--theme-focus');
  });

  it('outline: no element in StoryPanel sets outlineColor to var(--theme-focus)', () => {
    // Given StoryPanel rendered with the fixture node,
    // when every element in the container is read for inline outlineColor,
    // then none of them is var(--theme-focus).
    seed();
    const { container } = render(<StoryPanel />);

    const elements = [container, ...Array.from(container.querySelectorAll<HTMLElement>('*'))];
    for (const el of elements) {
      expect(el.style.outlineColor, `outlineColor on <${el.tagName.toLowerCase()}>`).not.toBe('var(--theme-focus)');
      expect(el.getAttribute('style') ?? '', `theme-focus in <${el.tagName.toLowerCase()}> style`).not.toContain('--theme-focus');
    }
  });
});

describe('StoryPanel renders narration and choices with theme tokens', () => {
  afterEach(() => {
    cleanup();
  });

  it('narration uses theme text and the panel uses the theme surface', () => {
    // Given the store's active node is the fixture node spoken by 'boy' with the text 'The door is shut.',
    // when StoryPanel renders it,
    // then the narration element's inline colour is var(--theme-text)
    // and the panel container's inline background is var(--theme-surface).
    seed();
    const { container } = render(<StoryPanel />);

    const narration = screen.getByText(fixtureNode.text);
    const panel = container.firstElementChild as HTMLElement;

    expect(narration.style.color).toBe('var(--theme-text)');
    expect(panel.style.backgroundColor).toBe('var(--theme-surface)');
  });

  it('no colour literal: every inline colour in the panel is a theme variable', () => {
    // Given StoryPanel rendered with the fixture node,
    // when every element in the container is read for inline color, backgroundColor and borderColor,
    // then no value contains a hex, rgb or hsl literal,
    // and every value set starts with var(--theme-).
    seed();
    const { container } = render(<StoryPanel />);

    const elements = [container, ...Array.from(container.querySelectorAll<HTMLElement>('*'))];
    const values: string[] = [];
    for (const el of elements) {
      for (const prop of ['color', 'backgroundColor', 'borderColor'] as const) {
        const value = el.style[prop];
        if (value) values.push(value);
      }
    }

    expect(values.length).toBeGreaterThan(0);
    for (const value of values) {
      expect(value, `literal colour found: ${value}`).not.toMatch(/#|rgb|hsl/);
      expect(value.startsWith('var(--theme-'), `not a theme variable: ${value}`).toBe(true);
    }
  });

  it('contrast of rendered narration and speaker pairs is at least 4.5:1 and listed in themePairs', () => {
    // Given the narration uses var(--theme-text) and the speaker heading uses var(--theme-textMuted),
    // both on the panel surface var(--theme-surface),
    // when each variable is mapped back to its storyPanel token value,
    // then each (text, background) pair is listed in themePairs
    // and its WCAG contrast ratio against the background is at least 4.5.
    seed();
    const { container } = render(<StoryPanel />);

    const narration = screen.getByText(fixtureNode.text);
    const speaker = screen.getByRole('heading', { level: 2, name: fixtureNode.speaker });
    const panel = container.firstElementChild as HTMLElement;
    const backgroundName = tokenNameFor(panel.style.backgroundColor);
    const backgroundHex = surfaceColors.storyPanel[backgroundName as 'background'];
    expect(backgroundHex, `no storyPanel token for ${backgroundName}`).toBeDefined();

    const pairs = [
      { label: 'narration', text: narration.style.color },
      { label: 'speaker', text: speaker.style.color },
    ];
    for (const { label, text } of pairs) {
      const textName = tokenNameFor(text);
      const textHex = surfaceColors.storyPanel[textName as 'text' | 'textMuted'];
      expect(textHex, `no storyPanel token for ${textName}`).toBeDefined();

      const listed = themePairs.some(
        (p) => p.surface === 'storyPanel' && p.text === textName && p.background === backgroundName,
      );
      expect(listed, `${label} pair ${textName} on ${backgroundName} is not in themePairs`).toBe(true);
      expect(contrastRatio(textHex, backgroundHex), `${label} contrast`).toBeGreaterThanOrEqual(4.5);
    }
  });

  it('contrast of rendered choice buttons: accent and accentText pair is at least 4.5:1 and listed in themePairs', () => {
    // Given each choice button uses var(--theme-accentText) on var(--theme-accent),
    // when each variable is mapped back to a storyPanel token value,
    // then the choice pair is listed in themePairs
    // and its WCAG contrast ratio is at least 4.5.
    seed();
    render(<StoryPanel />);

    const choice = screen.getByRole('button', { name: 'Open it' });
    const textName = tokenNameFor(choice.style.color);
    const backgroundName = tokenNameFor(choice.style.backgroundColor);
    const textHex = surfaceColors.storyPanel[textName as 'text'];
    const backgroundHex = surfaceColors.storyPanel[backgroundName as 'background'];

    expect(textHex, `no storyPanel token for ${textName}; surfaceColors.storyPanel has text, textMuted, background only`).toBeDefined();
    expect(backgroundHex, `no storyPanel token for ${backgroundName}`).toBeDefined();

    const listed = themePairs.some(
      (p) => p.surface === 'storyPanel' && p.text === textName && p.background === backgroundName,
    );
    expect(listed, `choice pair ${textName} on ${backgroundName} is not in themePairs`).toBe(true);
    expect(contrastRatio(textHex, backgroundHex), 'choice contrast').toBeGreaterThanOrEqual(4.5);
  });
});
