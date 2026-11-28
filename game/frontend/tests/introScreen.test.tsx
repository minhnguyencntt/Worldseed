// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { IntroScreen } from '../src/components/IntroScreen';
import { fonts, surfaceColors } from '../src/theme';
import { contrastRatio } from '../src/theme/contrast';

// jsdom rewrites font-family quotes on inline styles, so the expected stack is normalised the same way.
function normaliseFontFamily(value: string): string {
  const probe = document.createElement('div');
  probe.style.fontFamily = value;
  return probe.style.fontFamily;
}

// Converts a CSS colour (hex or rgb()) to the #RRGGBB form contrastRatio expects.
function toHexColour(value: string): string {
  const probe = document.createElement('div');
  probe.style.color = value;
  const normalised = probe.style.color;
  const rgb = normalised.match(/^rgba?\((\d+),\s*(\d+),\s*(\d+)/);
  if (!rgb) return normalised.toUpperCase();
  return (
    '#' +
    [rgb[1], rgb[2], rgb[3]]
      .map((channel) => Number(channel).toString(16).padStart(2, '0'))
      .join('')
      .toUpperCase()
  );
}

// jsdom does not apply media queries or load styles.css, so the effective intro-line size is read from the stylesheet text.
function readStylesheet(): string {
  return readFileSync(resolve(__dirname, '../src/styles.css'), 'utf8');
}

// The top-level `.intro-lines` rule: preceded by the end of the previous rule, so it is not nested in an @media block.
function introLinesBaseBody(css: string): string | undefined {
  return css.match(/(?:^|\})\s*\.intro-lines\s*\{([^}]*)\}/)?.[1];
}

// The `.intro-lines` rule inside @media (min-width: 1200px), with its position in the stylesheet.
function introLinesWideRule(css: string): { body: string; index: number } | null {
  const match = css.match(/@media\s*\(min-width:\s*1200px\)\s*\{\s*\.intro-lines\s*\{([^}]*)\}/);
  return match ? { body: match[1], index: match.index ?? -1 } : null;
}

function fontSizeIn(body: string | undefined): string | null {
  const size = body?.match(/font-size:\s*([^;]+);/);
  return size ? size[1].trim() : null;
}

describe('IntroScreen root and panel layout', () => {
  afterEach(() => {
    cleanup();
  });

  it('root and panel layout styles', () => {
    // Given the IntroScreen is rendered,
    // when the root section and the dialog panel inline styles are inspected,
    // then the root is 100vh tall, overflow hidden, a flex layout with no background image,
    // and its background differs from the panel's;
    // the panel has a non-empty border and box-shadow, and its max-height is bound to the viewport.
    const { container } = render(<IntroScreen onBegin={vi.fn()} />);
    const root = container.firstElementChild as HTMLElement;
    expect(root).not.toBeNull();
    expect(root.style.height).toBe('100vh');
    expect(root.style.overflow).toBe('hidden');
    expect(root.style.display).toBe('flex');
    expect(root.style.backgroundImage).toBe('');

    const panel = screen.getByRole('dialog');
    expect(root.style.background).not.toBe(panel.style.background);
    expect(panel.style.border).not.toBe('');
    expect(panel.style.boxShadow).not.toBe('');
    expect(panel.style.maxHeight).toContain('100vh');
  });
});

describe('IntroScreen title and readable intro lines', () => {
  afterEach(() => {
    cleanup();
  });

  it('renders title block in display font', () => {
    // Given the IntroScreen is rendered,
    // when the level-1 and level-2 headings are queried,
    // then the h1 reads STORYFORGE in the display font at 32px or more,
    // and the h2 "The Boy's Room" follows it in document order at a smaller size in the display font.
    render(<IntroScreen onBegin={vi.fn()} />);

    const h1 = screen.getByRole('heading', { level: 1 });
    const h2 = screen.getByRole('heading', { level: 2 });
    expect(h1).toHaveTextContent('STORYFORGE');
    expect(h1.style.fontFamily).toContain(normaliseFontFamily(fonts.display));
    expect(parseFloat(h1.style.fontSize)).toBeGreaterThanOrEqual(32);

    expect(h2).toHaveTextContent("The Boy's Room");
    expect(h2.style.fontFamily).toContain(normaliseFontFamily(fonts.display));
    expect(parseFloat(h2.style.fontSize)).toBeLessThan(parseFloat(h1.style.fontSize));

    const position = h1.compareDocumentPosition(h2);
    expect(position & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('intro lines are readable', () => {
    // Given the IntroScreen is rendered,
    // when the intro lines, their font and size, the wide-window style rule and the colours are inspected,
    // then every intro line keeps its words, the body font is at least 20px,
    // the 22px rule applies from 1200px wide, and text and muted colours reach 4.5:1 against the panel.
    render(<IntroScreen onBegin={vi.fn()} />);

    expect(screen.getByText('Every great adventure begins with a question.')).toBeInTheDocument();
    expect(screen.getByText("I'm just a boy in my room. I don't know what happens next.")).toBeInTheDocument();
    expect(screen.getByText('You decide.')).toBeInTheDocument();
    expect(screen.getByText('What should I do?')).toBeInTheDocument();

    const lines = document.querySelector<HTMLElement>('.intro-lines');
    expect(lines).not.toBeNull();
    expect(lines!.style.fontFamily).toContain(normaliseFontFamily(fonts.body));
    expect(lines!.style.fontSize).toBe('');

    const css = readStylesheet();
    expect(fontSizeIn(introLinesBaseBody(css))).toBe('20px');
    expect(fontSizeIn(introLinesWideRule(css)?.body)).toBe('22px');

    const panel = screen.getByRole('dialog');
    const panelBackground = toHexColour(panel.style.background);
    const text = toHexColour(surfaceColors.intro.text);
    const muted = toHexColour(surfaceColors.intro.textMuted);
    expect(contrastRatio(text, panelBackground)).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(muted, panelBackground)).toBeGreaterThanOrEqual(4.5);
  });
});

describe('intro lines', () => {
  afterEach(() => {
    cleanup();
  });

  it('has no inline font-size and uses the body font', () => {
    // Given the IntroScreen is rendered,
    // when the .intro-lines element's inline style is read,
    // then it sets no font-size (the stylesheet decides) and its font-family contains the body font.
    render(<IntroScreen onBegin={vi.fn()} />);
    const lines = document.querySelector<HTMLElement>('.intro-lines');
    expect(lines).not.toBeNull();
    expect(lines!.style.fontSize).toBe('');
    expect(lines!.style.fontFamily).toContain(normaliseFontFamily(fonts.body));
  });

  it('stylesheet gives the .intro-lines base rule a 20px font-size', () => {
    // Given src/styles.css is read,
    // when the top-level .intro-lines rule is parsed,
    // then its font-size is 20px.
    expect(fontSizeIn(introLinesBaseBody(readStylesheet()))).toBe('20px');
  });

  it('stylesheet sets 22px for .intro-lines inside @media (min-width: 1200px), after the base rule', () => {
    // Given src/styles.css is read,
    // when the @media (min-width: 1200px) block is parsed,
    // then it contains a .intro-lines rule with font-size 22px that comes after the base rule.
    const css = readStylesheet();
    const wide = introLinesWideRule(css);
    expect(wide).not.toBeNull();
    expect(fontSizeIn(wide!.body)).toBe('22px');

    const baseIndex = css.search(/(?:^|\})\s*\.intro-lines\s*\{/);
    expect(baseIndex).toBeGreaterThanOrEqual(0);
    expect(wide!.index).toBeGreaterThan(baseIndex);
  });

  it('keeps every intro line with its exact words', () => {
    // Given the IntroScreen is rendered,
    // when the intro lines are queried,
    // then each of the four existing line strings is in the document.
    render(<IntroScreen onBegin={vi.fn()} />);
    expect(screen.getByText('Every great adventure begins with a question.')).toBeInTheDocument();
    expect(screen.getByText("I'm just a boy in my room. I don't know what happens next.")).toBeInTheDocument();
    expect(screen.getByText('You decide.')).toBeInTheDocument();
    expect(screen.getByText('What should I do?')).toBeInTheDocument();
  });

  it('text and muted intro colours reach 4.5:1 against the panel background', () => {
    // Given the IntroScreen dialog panel is rendered,
    // when contrastRatio is computed for intro text and textMuted against the panel background,
    // then both ratios are at least 4.5.
    render(<IntroScreen onBegin={vi.fn()} />);
    const panel = screen.getByRole('dialog');
    const panelBackground = toHexColour(panel.style.background);
    expect(contrastRatio(toHexColour(surfaceColors.intro.text), panelBackground)).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(toHexColour(surfaceColors.intro.textMuted), panelBackground)).toBeGreaterThanOrEqual(4.5);
  });
});

describe('IntroScreen styled', () => {
  afterEach(() => {
    cleanup();
  });

  it('renders a full-screen backdrop section', () => {
    // Given the IntroScreen is rendered,
    // when its container is inspected,
    // then the root section carries the intro-screen class and no longer uses the tiled wall class.
    const onBegin = vi.fn();
    const { container } = render(<IntroScreen onBegin={onBegin} />);
    const section = container.querySelector('section');
    expect(section).not.toBeNull();
    expect(section).toHaveClass('intro-screen');
    expect(section).not.toHaveClass('sf-fullscreen-bg');
  });

  it('shows the intro as a dialog named "Introduction" containing the story text', () => {
    // Given the IntroScreen is rendered,
    // when the dialog is queried by its role,
    // then it is accessibly named "Introduction" and contains "You decide.".
    const onBegin = vi.fn();
    render(<IntroScreen onBegin={onBegin} />);
    const dialog = screen.getByRole('dialog');
    expect(dialog).toHaveAccessibleName('Introduction');
    expect(dialog).toHaveTextContent('You decide.');
  });

  it('calls onBegin exactly once when the Begin button is clicked', () => {
    // Given the IntroScreen is rendered with an onBegin callback,
    // when the "BEGIN" button is clicked,
    // then the callback is invoked exactly once.
    const onBegin = vi.fn();
    render(<IntroScreen onBegin={onBegin} />);
    fireEvent.click(screen.getByRole('button', { name: 'BEGIN' }));
    expect(onBegin).toHaveBeenCalledTimes(1);
  });

  it('calls onBegin once when Escape is pressed', async () => {
    // Given the IntroScreen dialog is open,
    // when Escape is pressed inside the dialog,
    // then onBegin is called exactly once.
    const onBegin = vi.fn();
    render(<IntroScreen onBegin={onBegin} />);
    fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' });
    await waitFor(() => expect(onBegin).toHaveBeenCalledTimes(1));
  });

  it('keeps focus inside the dialog', async () => {
    // Given the IntroScreen dialog is open beside an outside button,
    // when Tab is pressed on Begin, focus stays on Begin (the only tabbable control),
    // and when focus is moved to the outside button, it is pulled back into the dialog.
    const onBegin = vi.fn();
    render(
      <>
        <button type="button">Outside</button>
        <IntroScreen onBegin={onBegin} />
      </>,
    );
    const dialog = screen.getByRole('dialog');
    const begin = within(dialog).getByRole('button', { name: 'BEGIN' });
    expect(within(dialog).getAllByRole('button')).toEqual([begin]);

    begin.focus();
    fireEvent.keyDown(begin, { key: 'Tab' });
    expect(document.activeElement).toBe(begin);

    const outside = screen.getByText('Outside');
    outside.focus();
    await waitFor(() => expect(dialog.contains(document.activeElement)).toBe(true));
    expect(document.activeElement).not.toBe(outside);
  });
});

describe('IntroScreen BEGIN button activation and styling', () => {
  afterEach(() => {
    cleanup();
  });

  it('BEGIN activates by click, Enter and Space', async () => {
    // Given the IntroScreen is rendered with an onBegin callback,
    // when BEGIN is clicked, then onBegin is called exactly once;
    // when a fresh render's BEGIN button is focused and Enter is pressed, then onBegin is called exactly once;
    // when a fresh render's BEGIN button is focused and Space is pressed, then onBegin is called exactly once.
    const user = userEvent.setup();

    const onClick = vi.fn();
    const first = render(<IntroScreen onBegin={onClick} />);
    await user.click(screen.getByRole('button', { name: 'BEGIN' }));
    expect(onClick).toHaveBeenCalledTimes(1);
    first.unmount();

    const onEnter = vi.fn();
    render(<IntroScreen onBegin={onEnter} />);
    const enterButton = screen.getByRole('button', { name: 'BEGIN' });
    enterButton.focus();
    await user.keyboard('{Enter}');
    expect(onEnter).toHaveBeenCalledTimes(1);
    cleanup();

    const onSpace = vi.fn();
    render(<IntroScreen onBegin={onSpace} />);
    const spaceButton = screen.getByRole('button', { name: 'BEGIN' });
    spaceButton.focus();
    await user.keyboard(' ');
    expect(onSpace).toHaveBeenCalledTimes(1);
  });

  it('BEGIN has size and state styles', () => {
    // Given the IntroScreen is rendered,
    // when the component's style element text is read,
    // then .intro-begin sets min-width 160px and min-height 44px,
    // and defines :hover, :active and :focus-visible rules,
    // with the focus-visible outline at least 2px wide.
    render(<IntroScreen onBegin={vi.fn()} />);

    // The BEGIN rules live in src/styles.css (the component no longer carries them in its <style> block).
    const styleText = readFileSync(resolve(__dirname, '../src/styles.css'), 'utf8');

    const baseRule = styleText.match(/\.intro-begin\s*\{([^}]*)\}/);
    expect(baseRule).not.toBeNull();
    expect(baseRule![1]).toMatch(/min-width:\s*160px/);
    expect(baseRule![1]).toMatch(/min-height:\s*44px/);

    expect(styleText).toMatch(/\.intro-begin:hover\s*\{[^}]*\}/);
    expect(styleText).toMatch(/\.intro-begin:active\s*\{[^}]*\}/);

    const focusRule = styleText.match(/\.intro-begin:focus-visible\s*\{([^}]*)\}/);
    expect(focusRule).not.toBeNull();
    const outline = focusRule![1].match(/outline:\s*(\d+)px/);
    expect(outline).not.toBeNull();
    expect(Number(outline![1])).toBeGreaterThanOrEqual(2);
  });
});

describe('BEGIN button', () => {
  afterEach(() => {
    cleanup();
  });

  it('resolves its --intro-begin-bg and --intro-begin-border variables from an ancestor', () => {
    // Given the IntroScreen is rendered inside a portal,
    // when the BEGIN button's ancestors are walked upward,
    // then at least one ancestor has a non-empty --intro-begin-bg and a non-empty --intro-begin-border.
    render(<IntroScreen onBegin={vi.fn()} />);
    const begin = screen.getByRole('button', { name: 'BEGIN' });

    const ancestorValues = (name: string): string[] => {
      const values: string[] = [];
      for (let el: HTMLElement | null = begin; el; el = el.parentElement) {
        values.push(getComputedStyle(el).getPropertyValue(name).trim());
      }
      return values;
    };

    expect(ancestorValues('--intro-begin-bg').some((value) => value !== '')).toBe(true);
    expect(ancestorValues('--intro-begin-border').some((value) => value !== '')).toBe(true);
  });

  it('calls onBegin once each for click, Enter and Space', async () => {
    // Given the IntroScreen is rendered with onBegin as a vi.fn(),
    // when BEGIN is clicked, then focused and Enter is pressed, then focused and Space is pressed,
    // then onBegin has been called exactly once after each step (1, 2, 3 in total).
    const user = userEvent.setup();
    const onBegin = vi.fn();
    render(<IntroScreen onBegin={onBegin} />);
    const begin = screen.getByRole('button', { name: 'BEGIN' });

    await user.click(begin);
    expect(onBegin).toHaveBeenCalledTimes(1);

    begin.focus();
    await user.keyboard('{Enter}');
    expect(onBegin).toHaveBeenCalledTimes(2);

    begin.focus();
    await user.keyboard(' ');
    expect(onBegin).toHaveBeenCalledTimes(3);
  });

  it('has min size, and hover, active and focus-visible rules that differ from the default', () => {
    // Given src/styles.css is read,
    // when the .intro-begin rules are parsed,
    // then the base rule has min-width 160px and min-height 44px,
    // the :hover, :active and :focus-visible rule bodies each differ from the base body,
    // and the focus-visible outline is at least 2px wide.
    const css = readFileSync(resolve(__dirname, '../src/styles.css'), 'utf8');
    const body = (selector: string): string | null => {
      const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const match = css.match(new RegExp(`${escaped}\\s*\\{([^}]*)\\}`));
      return match ? match[1].replace(/\s+/g, ' ').trim() : null;
    };

    const base = body('.intro-begin');
    expect(base).not.toBeNull();
    expect(base).toMatch(/min-width:\s*160px/);
    expect(base).toMatch(/min-height:\s*44px/);

    const hover = body('.intro-begin:hover');
    const active = body('.intro-begin:active');
    const focus = body('.intro-begin:focus-visible');
    expect(hover).not.toBeNull();
    expect(active).not.toBeNull();
    expect(focus).not.toBeNull();
    expect(hover).not.toBe(base);
    expect(active).not.toBe(base);
    expect(focus).not.toBe(base);

    const outline = focus!.match(/outline:\s*(\d+)px/);
    expect(outline).not.toBeNull();
    expect(Number(outline![1])).toBeGreaterThanOrEqual(2);
  });
});
