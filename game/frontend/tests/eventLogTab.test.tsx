// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { EventLogTab } from '../src/components/EventLogTab';
import { contrastRatio } from '../src/theme/contrast';
import { surfaceColors, themePairs } from '../src/theme';

// App sets --theme-text and --theme-surface from the shared surfaceColors.storyPanel tokens.
const VAR_TO_TOKEN: Record<string, string> = {
  '--theme-text': surfaceColors.storyPanel.text,
  '--theme-surface': surfaceColors.storyPanel.background,
};

describe('EventLogTab', () => {
  afterEach(() => {
    cleanup();
  });

  it('renders history entries in stored order', () => {
    // Given entries [first, second, third],
    // when EventLogTab renders,
    // then its list items read first, second, third in that order.
    render(<EventLogTab entries={['first', 'second', 'third']} />);
    const items = screen.getAllByRole('listitem').map((li) => li.textContent);
    expect(items).toEqual(['first', 'second', 'third']);
  });

  it('keeps repeated entries in place', () => {
    // Given entries [a, b, a],
    // when EventLogTab renders,
    // then the list items read a, b, a with no merge or removal.
    render(<EventLogTab entries={['a', 'b', 'a']} />);
    const items = screen.getAllByRole('listitem').map((li) => li.textContent);
    expect(items).toEqual(['a', 'b', 'a']);
  });

  it('renders no items for empty history', () => {
    // Given entries set to an empty array,
    // when EventLogTab renders,
    // then no list item is rendered.
    render(<EventLogTab entries={[]} />);
    expect(screen.queryAllByRole('listitem')).toHaveLength(0);
  });

  it('text and background use theme tokens with at least 4.5:1 contrast', () => {
    // Given EventLogTab renders one entry,
    // when its list's inline colours are read,
    // then the text and background reference theme variables (no hex literal),
    // the pair is listed in themePairs, and its contrast ratio is at least 4.5:1.
    const { container } = render(<EventLogTab entries={['x']} />);
    const ul = container.querySelector('ul') as HTMLElement;
    expect(ul.style.color).toMatch(/^var\(--/);
    expect(ul.style.backgroundColor).toMatch(/^var\(--/);
    expect(ul.style.color).not.toMatch(/#/);
    expect(ul.style.backgroundColor).not.toMatch(/#/);

    const textVar = /^var\((--[^)]+)\)$/.exec(ul.style.color)?.[1] ?? '';
    const backgroundVar = /^var\((--[^)]+)\)$/.exec(ul.style.backgroundColor)?.[1] ?? '';
    const textHex = VAR_TO_TOKEN[textVar];
    const backgroundHex = VAR_TO_TOKEN[backgroundVar];
    expect(textHex, `${textVar} maps to a surface token`).toBeDefined();
    expect(backgroundHex, `${backgroundVar} maps to a surface token`).toBeDefined();

    const pair = themePairs.find(
      (p) =>
        p.surface === 'storyPanel' &&
        p.text === 'text' &&
        p.background === 'background',
    );
    expect(pair, 'storyPanel text/background pair is listed in themePairs').toBeDefined();

    const ratio = contrastRatio(textHex, backgroundHex);
    expect(ratio, `contrast ${ratio.toFixed(2)}:1 must be at least 4.5:1`).toBeGreaterThanOrEqual(4.5);
  });
});
