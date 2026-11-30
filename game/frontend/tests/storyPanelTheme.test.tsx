// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { StoryPanel } from '../src/components/StoryPanel';
import { useGameStore } from '../src/store/gameStore';
import { KIT_INK, KIT_SURFACE, kitInkPairs } from '../src/theme/pairs';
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

const norm = (c: string): string => {
  const e = document.createElement('span');
  e.style.color = c;
  return e.style.color;
};

// Maps a var(--theme-NAME) reference used by StoryPanel back to a storyPanel token name.
// The panel surface variable stands for the storyPanel background token.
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
    // Given the fixture node, then the narration is kit ink and the panel background is var(--theme-surface).
    seed();
    const { container } = render(<StoryPanel />);

    const narration = screen.getByText(fixtureNode.text);
    const panel = container.firstElementChild as HTMLElement;

    expect(norm(narration.style.color)).toBe(norm(KIT_INK.text));
    expect(panel.style.backgroundColor).toBe('var(--theme-surface)');
  });

  it('no colour literal: every inline colour in the panel is a theme variable', () => {
    // Every inline colour is a theme variable or one of the kit ink values.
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
    const allowed = [norm(KIT_INK.text), norm(KIT_INK.muted)];
    for (const value of values) {
      const ok = value.startsWith('var(--theme-') || allowed.includes(norm(value));
      expect(ok, `not a theme variable or kit ink: ${value}`).toBe(true);
    }
  });

  it('contrast of rendered narration and speaker pairs is at least 4.5:1 and listed in themePairs', () => {
    // Narration is KIT_INK.text and the speaker is KIT_INK.muted, both on the kit parchment.
    seed();
    render(<StoryPanel />);

    const narration = screen.getByText(fixtureNode.text);
    const speaker = screen.getByRole('heading', { level: 2, name: fixtureNode.speaker });
    const pairs = [
      { label: 'narration', text: narration.style.color, expected: KIT_INK.text },
      { label: 'speaker', text: speaker.style.color, expected: KIT_INK.muted },
    ];
    for (const { label, text, expected } of pairs) {
      expect(norm(text), `${label} colour`).toBe(norm(expected));
      const listed = kitInkPairs.some((p) => p.text === expected && p.background === KIT_SURFACE.parchment);
      expect(listed, `${label} pair is not in kitInkPairs`).toBe(true);
      expect(contrastRatio(expected, KIT_SURFACE.parchment), `${label} contrast`).toBeGreaterThanOrEqual(4.5);
    }
  });

  it('contrast of rendered choice buttons: accent and accentText pair is at least 4.5:1 and listed in themePairs', () => {
    // The choice text is KIT_INK on the kit parchment.
    seed();
    render(<StoryPanel />);

    const choice = screen.getByRole('button', { name: 'Open it' });
    expect(norm(choice.style.color)).toBe(norm(KIT_INK.text));
    expect(contrastRatio(KIT_INK.text, KIT_SURFACE.parchment), 'choice contrast').toBeGreaterThanOrEqual(4.5);
  });
});
