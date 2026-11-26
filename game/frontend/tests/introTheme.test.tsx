// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { cleanup, render } from '@testing-library/react';
import { IntroScreen } from '../src/components/IntroScreen';
import { surfaceColors, themePairs } from '../src/theme';
import { afterEach, describe, it, expect, vi } from 'vitest';

// Radix renders the dialog through a portal into document.body, so every walk
// starts from document.body rather than the render container.

// jsdom normalises a CSS colour the same way it stores an element's inline style,
// so comparing normalised forms compares the actual colour, not the spelling.
function normaliseColour(value: string): string {
  const probe = document.createElement('div');
  probe.style.color = value;
  return probe.style.color;
}

function allSurfaceTokenColours(): Set<string> {
  const values = new Set<string>();
  for (const tokens of Object.values(surfaceColors)) {
    for (const value of Object.values(tokens)) {
      values.add(normaliseColour(value));
    }
  }
  return values;
}

function themePairKey(text: string, background: string): string {
  return `${text}|${background}`;
}

function themePairSet(): Set<string> {
  const keys = new Set<string>();
  for (const pair of themePairs) {
    const tokens = surfaceColors[pair.surface] as Record<string, string>;
    keys.add(
      themePairKey(
        normaliseColour(tokens[pair.text]),
        normaliseColour(tokens[pair.background]),
      ),
    );
  }
  return keys;
}

// Walks up from an element to the nearest one carrying an inline value for the property.
function nearestInlineColour(el: HTMLElement, prop: 'color' | 'backgroundColor'): string {
  for (let node: HTMLElement | null = el; node; node = node.parentElement) {
    const value = node.style[prop];
    if (value) return normaliseColour(value);
  }
  return '';
}

function describeElement(el: Element): string {
  const id = el.id ? `#${el.id}` : '';
  const cls = el.getAttribute('class');
  return `<${el.tagName.toLowerCase()}${id}${cls ? ` class="${cls}"` : ''}>`;
}

afterEach(() => {
  cleanup();
});

describe('IntroScreen renders only theme tokens and listed text pairs', () => {
  it('renders only theme tokens on every element', () => {
    // Given the IntroScreen is rendered,
    // when every element in the document is inspected for inline colours,
    // then each non-empty color, backgroundColor or borderColor equals a token value from surfaceColors.
    const onBegin = vi.fn();
    render(<IntroScreen onBegin={onBegin} />);

    const allowed = allSurfaceTokenColours();
    const elements = Array.from(document.body.querySelectorAll<HTMLElement>('*'));
    // The walk must reach the dialog content in the portal, not just the empty shell.
    expect(elements.length).toBeGreaterThan(5);

    const violations: string[] = [];
    for (const el of elements) {
      for (const value of [el.style.color, el.style.backgroundColor, el.style.borderColor]) {
        if (value && !allowed.has(normaliseColour(value))) {
          violations.push(`${describeElement(el)} uses ${value}`);
        }
      }
    }
    expect(violations).toEqual([]);
  });

  it('forbids colour literals and colour utility classes in the markup', () => {
    // Given the IntroScreen is rendered,
    // when the class names and the markup without style attributes are inspected,
    // then no class is a colour utility with an arbitrary value or a named colour,
    // and the markup contains no hex, rgb( or hsl( colour literal.
    const onBegin = vi.fn();
    render(<IntroScreen onBegin={onBegin} />);

    const COLOUR_CLASS = /(^|\s)(bg|text|border|ring|fill|stroke)-(\[|white|black|slate|zinc|gray|neutral|red|blue|green|yellow|amber)/;
    const classes = Array.from(document.body.querySelectorAll('[class]')).map(
      (el) => el.getAttribute('class') ?? '',
    );
    const offending = classes.filter((c) => COLOUR_CLASS.test(c));
    expect(offending).toEqual([]);

    // Style attributes hold token-normalised values (checked by the test above), so the
    // literal check runs on the markup with those attributes removed.
    const markupWithoutStyles = document.body.innerHTML.replace(/\sstyle="[^"]*"/g, '');
    expect(markupWithoutStyles).not.toMatch(/#[0-9a-fA-F]{3,6}\b/);
    expect(markupWithoutStyles).not.toMatch(/rgba?\(/i);
    expect(markupWithoutStyles).not.toMatch(/hsla?\(/i);
  });

  it('text pairs are listed in themePairs', () => {
    // Given the IntroScreen is rendered,
    // when each element with direct text is paired with its nearest text colour and background,
    // then every (text, background) pair is listed in themePairs, so the SG-1.2 contrast check covers it.
    const onBegin = vi.fn();
    render(<IntroScreen onBegin={onBegin} />);

    const listed = themePairSet();
    const textElements = Array.from(document.body.querySelectorAll<HTMLElement>('*')).filter((el) =>
      Array.from(el.childNodes).some((n) => n.nodeType === Node.TEXT_NODE && (n.textContent ?? '').trim() !== ''),
    );
    expect(textElements.length).toBeGreaterThan(0);

    const unlisted: string[] = [];
    for (const el of textElements) {
      const textColour = nearestInlineColour(el, 'color');
      const backgroundColour = nearestInlineColour(el, 'backgroundColor');
      if (!textColour || !backgroundColour) {
        unlisted.push(`${describeElement(el)} has no resolvable text or background colour`);
        continue;
      }
      if (!listed.has(themePairKey(textColour, backgroundColour))) {
        unlisted.push(`${describeElement(el)} text ${textColour} on ${backgroundColour} is not in themePairs`);
      }
    }
    expect(unlisted).toEqual([]);
  });
});
