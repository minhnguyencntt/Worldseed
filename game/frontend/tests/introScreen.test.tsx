// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import type { CSSProperties } from 'react';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { INTRO_BODY_PX, INTRO_FRAME_KIND, INTRO_LINE_PX, INTRO_TITLE_PX, IntroScreen, introLayout } from '../src/components/IntroScreen';
import { Frame } from '../src/components/ui/Frame';
import { portraitPath } from '../src/lib/storyPanelData';
import { fontGrid, fonts, surfaceColors, themePairs } from '../src/theme';
import { pairsBelowContrast } from '../src/theme/pairs';
import { BODY_FONT_FAMILY, DISPLAY_FONT_FAMILY } from '../src/theme/fonts';
import { contrastRatio } from '../src/theme/contrast';
import { tokensToCssVars } from '../src/lib/tokens';

vi.mock('../src/components/ui/Frame', async (orig) => ({
  ...(await orig<typeof import('../src/components/ui/Frame')>()),
  Frame: vi.fn(({ kind, className, style, children }: { kind?: unknown; className?: string; style?: CSSProperties; children?: unknown }) => (
    <div data-testid="frame" data-frame={kind as string} className={className} style={style}>
      {children as never}
    </div>
  )),
}));

const SIX_WIDTHS = [360, 390, 768, 1024, 1440, 1920];

// jsdom rewrites font-family quotes on inline styles, so the expected stack is normalised the same way.
function normaliseFontFamily(value: string): string {
  const probe = document.createElement('div');
  probe.style.fontFamily = value;
  return probe.style.fontFamily;
}

// Replaces var(--name) references with the token value; unknown names are left unchanged.
const tokenMap = tokensToCssVars();
function resolveVar(value: string): string {
  return value.replace(/var\((--[\w-]+)\)/g, (match, name: string) => tokenMap[name] ?? match);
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

// The smallest px a font-size can take: the minimum of a clamp(min, preferred, max), or the plain px value.
function minimumPx(value: string): number {
  const clamp = value.match(/^clamp\(\s*([\d.]+)px/);
  return clamp ? Number(clamp[1]) : parseFloat(value);
}

// The top-level rule body for an exact selector in styles.css (not a nested or pseudo-class rule).
function ruleBody(css: string, selector: string): string | undefined {
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return css.match(new RegExp(`(?:^|\\})\\s*${escaped}\\s*\\{([^}]*)\\}`))?.[1];
}

// The panel is the .intro-panel element inside the Radix dialog; the dialog element itself is the full-screen wrapper.
function introPanel(): HTMLElement {
  const panel = screen.getByRole('dialog').querySelector<HTMLElement>('.intro-panel');
  if (!panel) throw new Error('intro panel is not rendered inside the dialog');
  return panel;
}

describe('IntroScreen root and panel layout', () => {
  afterEach(() => {
    cleanup();
  });

  it('root and panel layout styles', () => {
    // Given the IntroScreen is rendered,
    // when the root section and the .intro-panel element are inspected,
    // then the root carries the intro-root class and no background image,
    // and the panel carries the intro-panel class with the intro surface fill.
    // Sizing, overflow and border/shadow rules live in src/styles.css and are checked in the "title and layout" block.
    const { container } = render(<IntroScreen onBegin={vi.fn()} />);
    const root = container.firstElementChild as HTMLElement;
    expect(root).not.toBeNull();
    expect(root).toHaveClass('intro-root');
    expect(root.style.backgroundImage).toBe('');

    const panel = introPanel();
    expect(panel).toHaveClass('intro-panel');
    expect(toHexColour(panel.style.background)).toBe(toHexColour(surfaceColors.intro.background));
  });
});

describe('title and layout', () => {
  afterEach(() => {
    cleanup();
  });

  it('title: STORYFORGE h1 uses the display font at 28px or more', () => {
    // Given the IntroScreen is rendered,
    // when the level-1 heading is inspected,
    // then it reads STORYFORGE, its font-family is fonts.display,
    // and its font-size (the minimum of its clamp(28px, 5vw, 56px)) is at least 28px.
    render(<IntroScreen onBegin={vi.fn()} />);
    const h1 = screen.getByRole('heading', { level: 1 });
    expect(h1).toHaveTextContent('STORYFORGE');
    expect(h1.style.fontFamily).toContain(normaliseFontFamily(fonts.display));
    expect(minimumPx(h1.style.fontSize)).toBeGreaterThanOrEqual(28);
  });

  it("title: \"The Boy's Room\" sits directly under STORYFORGE in the display font", () => {
    // Given the IntroScreen is rendered,
    // when the element that directly follows the h1 is inspected,
    // then it reads "The Boy's Room", uses fonts.display, and is smaller than the h1.
    render(<IntroScreen onBegin={vi.fn()} />);
    const h1 = screen.getByRole('heading', { level: 1 });
    const subtitle = h1.nextElementSibling as HTMLElement | null;
    expect(subtitle).not.toBeNull();
    expect(subtitle!).toHaveTextContent("The Boy's Room");
    expect(subtitle!.style.fontFamily).toContain(normaliseFontFamily(fonts.display));
    expect(minimumPx(subtitle!.style.fontSize)).toBeLessThan(minimumPx(h1.style.fontSize));
  });

  it('title: the header is anchored near the top by a viewport-height clamp and centred', () => {
    // Given the IntroScreen is rendered,
    // when the title header that wraps the h1 is inspected,
    // then it is not absolutely anchored (the content is one centred flex column),
    // Header height ends at the subtitle bottom computed by introLayout.
    // and it spans the full width with its text centred.
    render(<IntroScreen onBegin={vi.fn()} />);
    const header = screen.getByRole('heading', { level: 1 }).parentElement as HTMLElement;
    expect(header.style.top).toBe('');
    expect(header.style.width).toBe('100%');
    expect(header.style.height).toBe(`${introLayout(window.innerWidth, window.innerHeight).subtitleBottomPx}px`);
    expect(header.style.textAlign).toBe('center');
  });

  it('title: .intro-root is 100dvh, overflow hidden, and centres its content with flex', () => {
    // Given src/styles.css is read,
    // when the top-level .intro-root rule is parsed,
    // then it sets height 100dvh, overflow hidden, display flex, and centres its children on both axes.
    const body = ruleBody(readStylesheet(), '.intro-root') ?? '';
    expect(body).toMatch(/height:\s*100dvh/);
    expect(body).toMatch(/overflow:\s*hidden/);
    expect(body).toMatch(/display:\s*flex/);
    expect(body).toMatch(/align-items:\s*center/);
    expect(body).toMatch(/justify-content:\s*center/);
  });

  it('title: .intro-panel has a background, no CSS line border, and a max-height bounded by the viewport', () => {
    // Given src/styles.css is read,
    // when the top-level .intro-panel rule is parsed,
    // then it sets a background and a max-height of calc(100dvh - <n>px),
    // and no CSS line border, because the panel is drawn through Frame.
    const body = ruleBody(readStylesheet(), '.intro-panel') ?? '';
    expect(body).toMatch(/background:/);
    expect(body).not.toMatch(/(^|[\s;{])border(-[a-z]+)?:\s*\d+px\s+solid/);
    expect(body).toMatch(/max-height:\s*calc\(100dvh\s*-\s*\d+px\)/);
  });

  it('title: the root backdrop is not the wall texture', () => {
    // Given the IntroScreen is rendered,
    // when the root section's inline background and the .intro-root stylesheet rule are inspected,
    // then neither references the wall texture asset or any url(), and the root has no background image.
    const { container } = render(<IntroScreen onBegin={vi.fn()} />);
    const root = container.firstElementChild as HTMLElement;
    expect(root).toHaveClass('intro-root');
    expect(root.style.backgroundImage).toBe('');
    expect(root.style.background).not.toMatch(/url\(|wall/);
    expect(ruleBody(readStylesheet(), '.intro-root') ?? '').not.toMatch(/url\(|wall/);
  });
});

describe('IntroScreen title and readable intro lines', () => {
  afterEach(() => {
    cleanup();
  });

  it('renders title block in display font', () => {
    // Given the IntroScreen is rendered,
    // when the level-1 heading and the element after it are queried,
    // then the h1 reads STORYFORGE in the display font at 28px or more,
    // and the subtitle "The Boy's Room" directly follows it in document order, in the display font, and is smaller.
    render(<IntroScreen onBegin={vi.fn()} />);

    const h1 = screen.getByRole('heading', { level: 1 });
    expect(h1).toHaveTextContent('STORYFORGE');
    expect(h1.style.fontFamily).toContain(normaliseFontFamily(fonts.display));
    expect(minimumPx(h1.style.fontSize)).toBeGreaterThanOrEqual(28);

    const subtitle = h1.nextElementSibling as HTMLElement | null;
    expect(subtitle).not.toBeNull();
    expect(subtitle!).toHaveTextContent("The Boy's Room");
    expect(subtitle!.style.fontFamily).toContain(normaliseFontFamily(fonts.display));
    expect(minimumPx(subtitle!.style.fontSize)).toBeLessThan(minimumPx(h1.style.fontSize));
  });

  it('intro lines are readable', () => {
    // Given the IntroScreen is rendered,
    // when the intro lines, their font and size, the wide-window style rule and the colours are inspected,
    // then every intro line keeps its words, the body font is 16px on a 24px line,
    // the 22px rule applies from 1200px wide, and text and muted colours reach 4.5:1 against the panel.
    render(<IntroScreen onBegin={vi.fn()} />);

    expect(screen.getByText('Every great adventure begins with a question.')).toBeInTheDocument();
    expect(screen.getByText("I'm just a boy in my room. I don't know what happens next.")).toBeInTheDocument();
    expect(screen.getByText('You decide.')).toBeInTheDocument();
    expect(screen.getByText('What should I do?')).toBeInTheDocument();

    const lines = document.querySelector<HTMLElement>('.intro-lines');
    expect(lines).not.toBeNull();
    expect(lines!.style.fontFamily).toContain(normaliseFontFamily(fonts.body));
    expect(parseFloat(lines!.style.fontSize)).toBe(INTRO_BODY_PX);
    expect(parseFloat(lines!.style.lineHeight)).toBe(INTRO_LINE_PX);

    const css = readStylesheet();
    expect(fontSizeIn(introLinesBaseBody(css))).toBe('16px');
    expect(introLinesBaseBody(css)).toMatch(/line-height:\s*24px/);
    expect(fontSizeIn(introLinesWideRule(css)?.body)).toBe('22px');

    const panel = introPanel();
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

  it('has an inline 16px font-size on a 24px line and uses the body font', () => {
    // Given the IntroScreen is rendered,
    // when the .intro-lines element's inline style is read,
    // then its inline font-size is 16px, its line-height is 24px and its font-family contains the body font.
    render(<IntroScreen onBegin={vi.fn()} />);
    const lines = document.querySelector<HTMLElement>('.intro-lines');
    expect(lines).not.toBeNull();
    expect(parseFloat(lines!.style.fontSize)).toBe(INTRO_BODY_PX);
    expect(parseFloat(lines!.style.lineHeight)).toBe(INTRO_LINE_PX);
    expect(lines!.style.fontFamily).toContain(normaliseFontFamily(fonts.body));
  });

  it('stylesheet gives the .intro-lines base rule a 16px font-size and 24px line height', () => {
    // Given src/styles.css is read,
    // when the top-level .intro-lines rule is parsed,
    // then its font-size is 16px and its line-height is 24px.
    const base = introLinesBaseBody(readStylesheet());
    expect(fontSizeIn(base)).toBe('16px');
    expect(base).toMatch(/line-height:\s*24px/);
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
    const panel = introPanel();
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
    // then the root section carries the intro-root class and no longer uses the tiled wall class.
    const onBegin = vi.fn();
    const { container } = render(<IntroScreen onBegin={onBegin} />);
    const section = container.querySelector('section');
    expect(section).not.toBeNull();
    expect(section).toHaveClass('intro-root');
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

describe('new: IntroScreen BEGIN button', () => {
  afterEach(() => {
    cleanup();
  });

  it('exposes exactly one BEGIN button sized at least 160x44 px and centred', () => {
    // Given the IntroScreen is rendered,
    // when the buttons named BEGIN are queried,
    // then exactly one exists, with inline min-width 160px, min-height 44px, margin 0 auto and display block.
    render(<IntroScreen onBegin={vi.fn()} />);
    const buttons = screen.getAllByRole('button', { name: 'BEGIN' });
    expect(buttons).toHaveLength(1);
    const begin = buttons[0];
    expect(begin.tagName).toBe('BUTTON');
    expect(begin).toHaveAttribute('type', 'button');
    expect(begin.style.minWidth).toBe('160px');
    expect(begin.style.minHeight).toBe('44px');
    expect(begin.style.margin).toBe('0px auto');
    expect(begin.style.display).toBe('block');
  });

  it('fireEvent.click calls onBegin once', () => {
    // Given the IntroScreen is rendered with onBegin as a vi.fn(),
    // when BEGIN is clicked, then onBegin is called exactly once.
    const onBegin = vi.fn();
    render(<IntroScreen onBegin={onBegin} />);
    fireEvent.click(screen.getByRole('button', { name: 'BEGIN' }));
    expect(onBegin).toHaveBeenCalledTimes(1);
  });

  it('keyboard Enter on the focused BEGIN calls onBegin once', async () => {
    // Given the IntroScreen is rendered with onBegin as a vi.fn(),
    // when BEGIN is focused and Enter is pressed, then onBegin is called exactly once.
    // userEvent is used because jsdom does not turn a bare keyDown event into the click a native button fires.
    const user = userEvent.setup();
    const onBegin = vi.fn();
    render(<IntroScreen onBegin={onBegin} />);
    const begin = screen.getByRole('button', { name: 'BEGIN' });
    begin.focus();
    await user.keyboard('{Enter}');
    expect(onBegin).toHaveBeenCalledTimes(1);
  });

  it('keyboard Space on the focused BEGIN calls onBegin once', async () => {
    // Given the IntroScreen is rendered with onBegin as a vi.fn(),
    // when BEGIN is focused and Space is pressed, then onBegin is called exactly once.
    const user = userEvent.setup();
    const onBegin = vi.fn();
    render(<IntroScreen onBegin={onBegin} />);
    const begin = screen.getByRole('button', { name: 'BEGIN' });
    begin.focus();
    await user.keyboard(' ');
    expect(onBegin).toHaveBeenCalledTimes(1);
  });

  it('mouseEnter changes the BEGIN style attribute (hover)', () => {
    // Given the IntroScreen is rendered,
    // when the mouse enters BEGIN, then its style attribute changes.
    render(<IntroScreen onBegin={vi.fn()} />);
    const begin = screen.getByRole('button', { name: 'BEGIN' });
    const before = begin.getAttribute('style');
    fireEvent.mouseEnter(begin);
    expect(begin.getAttribute('style')).not.toBe(before);
  });

  it('mouseDown changes the BEGIN style attribute (pressed)', () => {
    // Given the IntroScreen is rendered,
    // when the mouse button is pressed on BEGIN, then its style attribute changes.
    render(<IntroScreen onBegin={vi.fn()} />);
    const begin = screen.getByRole('button', { name: 'BEGIN' });
    const before = begin.getAttribute('style');
    fireEvent.mouseDown(begin);
    expect(begin.getAttribute('style')).not.toBe(before);
  });

  it('focus changes the BEGIN style attribute (focus ring)', () => {
    // Given the IntroScreen is rendered,
    // when BEGIN receives focus, then its style attribute changes.
    render(<IntroScreen onBegin={vi.fn()} />);
    const begin = screen.getByRole('button', { name: 'BEGIN' });
    // Radix may already focus BEGIN on mount, so blur first to take a true unfocused baseline.
    act(() => begin.blur());
    const before = begin.getAttribute('style');
    act(() => begin.focus());
    expect(begin.getAttribute('style')).not.toBe(before);
  });
});

describe('IntroScreen layout', () => {
  afterEach(() => {
    cleanup();
  });

  it('renders the STORYFORGE title and The Boy\'s Room subtitle', () => {
    // Given the IntroScreen is rendered,
    // when the title text is queried,
    // then the text STORYFORGE and the text "The Boy's Room" are both in the document.
    render(<IntroScreen onBegin={vi.fn()} />);
    expect(screen.getByText('STORYFORGE')).toBeInTheDocument();
    expect(screen.getByText("The Boy's Room")).toBeInTheDocument();
  });

  it('gives the intro text at least 4.5:1 contrast against the panel background (WCAG formula)', () => {
    // Given the IntroScreen is rendered,
    // when the colour of the intro text element and the panel's backgroundColor are read,
    // then the WCAG contrast ratio between them is at least 4.5.
    render(<IntroScreen onBegin={vi.fn()} />);
    const lines = document.querySelector<HTMLElement>('.intro-lines');
    expect(lines).not.toBeNull();
    const panel = introPanel();
    const textColour = toHexColour(lines!.style.color);
    const panelBackground = toHexColour(panel.style.backgroundColor);
    expect(panelBackground).toMatch(/^#[0-9A-F]{6}$/);
    expect(textColour).toMatch(/^#[0-9A-F]{6}$/);
    expect(contrastRatio(textColour, panelBackground)).toBeGreaterThanOrEqual(4.5);
  });

  it('gives the root overflow hidden, width 100vw, height 100vh and no background image', () => {
    // Given the IntroScreen is rendered,
    // when the root section's inline style is inspected,
    // then overflow is hidden, width is 100vw, height is 100vh, and backgroundImage is empty.
    const { container } = render(<IntroScreen onBegin={vi.fn()} />);
    const root = container.firstElementChild as HTMLElement;
    expect(root).not.toBeNull();
    expect(root.style.overflow).toBe('hidden');
    expect(root.style.width).toBe('100vw');
    expect(root.style.height).toBe('100dvh');
    expect(root.style.backgroundImage).toBe('');
  });
});

describe('introLayout, Frame and portrait', () => {
  afterEach(() => {
    cleanup();
    vi.mocked(Frame).mockClear();
  });

  it('keeps the content within 640 px at six widths', () => {
    // Given the six widths and a 640 px viewport height, when introLayout runs, then contentHeight is at most 640.
    for (const w of SIX_WIDTHS) expect(introLayout(w, 640).contentHeight).toBeLessThanOrEqual(640);
  });

  it('leaves at least 16 px above BEGIN at six widths', () => {
    // Given the six widths, when introLayout runs, then beginTopGap is at least 16.
    for (const w of SIX_WIDTHS) expect(introLayout(w, 640).beginTopGap).toBeGreaterThanOrEqual(16);
  });

  it('centres the title and panel group at 1024 by 640', () => {
    // Given a 1024 by 640 viewport, when introLayout runs, then top and bottom gaps differ by at most 8 px.
    const l = introLayout(1024, 640);
    expect(Math.abs(l.topGap - l.bottomGap)).toBeLessThanOrEqual(8);
  });

  it('puts the portrait above the text below 768 px', () => {
    // Given widths 360, 390 and 768, when introLayout runs, then portraitAbove is true, true and false.
    expect(introLayout(360, 640).portraitAbove).toBe(true);
    expect(introLayout(390, 640).portraitAbove).toBe(true);
    expect(introLayout(768, 640).portraitAbove).toBe(false);
  });

  it('draws the intro panel through Frame with the panel kind and no CSS border', () => {
    // Given the IntroScreen is rendered with Frame mocked, then Frame gets INTRO_FRAME_KIND
    // and the panel element has no inline border.
    render(<IntroScreen onBegin={vi.fn()} />);
    expect(vi.mocked(Frame)).toHaveBeenCalled();
    const props = vi.mocked(Frame).mock.calls[0][0] as { kind: string };
    expect(props.kind).toBe(INTRO_FRAME_KIND);
    expect(['panel', 'parchment']).toContain(INTRO_FRAME_KIND);
    const panel = introPanel();
    expect(panel.style.border).toBe('');
    expect(panel.style.borderWidth).toBe('');
    expect(panel.style.borderStyle).toBe('');
  });

  it('shows the boy portrait inside the intro panel', () => {
    // Given the IntroScreen is rendered, then an image named "The boy" with the boy portrait path sits in the panel.
    render(<IntroScreen onBegin={vi.fn()} />);
    const img = screen.getByRole('img', { name: 'The boy' });
    expect(img).toHaveAttribute('src', portraitPath('character:boy'));
    expect(introPanel()).toContainElement(img);
  });
});

describe('IntroScreen type, line height and contrast', () => {
  afterEach(() => {
    cleanup();
  });

  function bodyEl(): HTMLElement {
    const el = document.querySelector<HTMLElement>('.intro-lines');
    if (!el) throw new Error('intro body text is not rendered');
    return el;
  }

  it('intro body text is a non-pixel family at 16px or more on the font grid', () => {
    // Given the IntroScreen is rendered, when the body text element is inspected,
    // then it uses a non-pixel family at 16px or more, a whole multiple of fontGrid.body.
    render(<IntroScreen onBegin={vi.fn()} />);
    const style = getComputedStyle(bodyEl());
    expect(style.fontFamily).toContain(normaliseFontFamily(fonts.body));
    expect(style.fontFamily).not.toContain('VT323');
    const size = parseFloat(style.fontSize);
    expect(size).toBeGreaterThanOrEqual(16);
    expect(size % fontGrid.body).toBe(0);
    expect(INTRO_BODY_PX).toBe(size);
  });

  it('intro body line height is at least 1.5 times font size', () => {
    // Given the IntroScreen is rendered, when the body text line height is read,
    // then it is at least 1.5x the font size and INTRO_LINE_PX is at least 24.
    render(<IntroScreen onBegin={vi.fn()} />);
    const style = getComputedStyle(bodyEl());
    expect(parseFloat(style.lineHeight)).toBeGreaterThanOrEqual(1.5 * parseFloat(style.fontSize));
    expect(INTRO_LINE_PX).toBeGreaterThanOrEqual(24);
  });

  it('intro body renders at exactly 16px with a 24px line height', () => {
    // Given the IntroScreen is rendered, when the body element style is read,
    // then font size is 16px and line height is 24px, equal to the exported constants.
    render(<IntroScreen onBegin={vi.fn()} />);
    const style = getComputedStyle(bodyEl());
    expect(style.fontSize).toBe('16px');
    expect(style.lineHeight).toBe('24px');
    expect(INTRO_BODY_PX).toBe(16);
    expect(INTRO_LINE_PX).toBe(24);
  });

  it('intro body size is a whole multiple of fontGrid', () => {
    // Given the theme fontGrid, when INTRO_BODY_PX is divided by it,
    // then there is no remainder and the size is 16.
    expect(INTRO_BODY_PX % fontGrid.body).toBe(0);
    expect(INTRO_BODY_PX).toBe(16);
  });

  it('intro .intro-lines base rule declares 16px and 24px', () => {
    // Given the stylesheet, when the .intro-lines base rule is read,
    // then font-size is 16px and line-height is 24px.
    const body = introLinesBaseBody(readStylesheet());
    expect(body).toBeDefined();
    expect(body).toMatch(/font-size:\s*16px/);
    expect(body).toMatch(/line-height:\s*24px/);
  });

  it('title keeps Press Start 2P at INTRO_TITLE_PX', () => {
    // Given the IntroScreen is rendered, when the title is inspected,
    // then it uses Press Start 2P and the title block keeps its INTRO_TITLE_PX height.
    // (INTRO_TITLE_PX is the title block height; the h1 itself uses a clamp() size.)
    render(<IntroScreen onBegin={vi.fn()} />);
    const h1 = screen.getByRole('heading', { level: 1 });
    expect(getComputedStyle(h1).fontFamily).toContain('Press Start 2P');
    const header = h1.closest('header') as HTMLElement;
    expect(parseFloat(header.style.height)).toBe(introLayout(window.innerWidth, window.innerHeight).subtitleBottomPx);
  });

  it('body text contrast is at least 4.5 and registered in themePairs', () => {
    // Given the IntroScreen is rendered, when body colour and panel background are read,
    // then their contrast is at least 4.5 and themePairs has an entry for that pair.
    render(<IntroScreen onBegin={vi.fn()} />);
    const body = toHexColour(getComputedStyle(bodyEl()).color);
    const panel = toHexColour(introPanel().style.backgroundColor);
    expect(contrastRatio(body, panel)).toBeGreaterThanOrEqual(4.5);
    const registered = themePairs.some(
      (pair) =>
        toHexColour((surfaceColors[pair.surface] as Record<string, string>)[pair.text]) === body &&
        toHexColour((surfaceColors[pair.surface] as Record<string, string>)[pair.background]) === panel,
    );
    expect(registered).toBe(true);
  });

  it('title and BEGIN label contrast is at least 4.5', () => {
    // Given the IntroScreen is rendered, when title and BEGIN label colours are read against their backgrounds,
    // then each ratio is at least 4.5.
    render(<IntroScreen onBegin={vi.fn()} />);
    const panelBg = toHexColour(introPanel().style.backgroundColor);
    const h1 = screen.getByRole('heading', { level: 1 });
    expect(contrastRatio(toHexColour(getComputedStyle(h1).color), panelBg)).toBeGreaterThanOrEqual(4.5);
    const begin = screen.getByRole('button', { name: /begin/i });
    const beginStyle = getComputedStyle(begin);
    const beginBg = toHexColour(beginStyle.backgroundColor);
    expect(contrastRatio(toHexColour(beginStyle.color), beginBg)).toBeGreaterThanOrEqual(4.5);
  });
});

describe('intro body type and title font from the stylesheet', () => {
  afterEach(() => {
    cleanup();
  });

  it('intro body text uses body font on pixel grid with 1.5 line height', () => {
    // Given the intro constants and styles.css,
    // when the .intro-lines base rule is read,
    // then body is at least 16px on fontGrid.body, line height is at least 1.5x, and the family is fonts.body.
    const base = introLinesBaseBody(readStylesheet());
    expect(base).toBeDefined();
    expect(INTRO_BODY_PX).toBeGreaterThanOrEqual(16);
    expect(INTRO_BODY_PX % fontGrid.body).toBe(0);
    expect(INTRO_LINE_PX).toBeGreaterThanOrEqual(1.5 * INTRO_BODY_PX);
    const family = base!.match(/font-family:\s*([^;]+);/)?.[1].trim();
    expect(family).toBeDefined();
    expect(normaliseFontFamily(resolveVar(family!))).toBe(normaliseFontFamily(fonts.body));
  });

  it('intro title keeps display font', () => {
    // Given the IntroScreen is rendered,
    // when the title is inspected,
    // then it uses fonts.display and INTRO_TITLE_PX is still 96.
    render(<IntroScreen onBegin={vi.fn()} />);
    const h1 = screen.getByRole('heading', { level: 1 });
    expect(h1.style.fontFamily).toContain(normaliseFontFamily(fonts.display));
    expect(INTRO_TITLE_PX).toBe(96);
  });
});

describe('intro bundled font families', () => {
  afterEach(() => {
    cleanup();
  });

  it('intro text uses bundled body and display fonts', () => {
    // Given the IntroScreen is rendered,
    // when the body lines element and the title element are read,
    // then the body font-family contains BODY_FONT_FAMILY (a non-pixel family),
    // and the title font-family contains DISPLAY_FONT_FAMILY (Press Start 2P) at INTRO_TITLE_PX px.
    const { baseElement } = render(<IntroScreen onBegin={vi.fn()} />);
    const body = baseElement.querySelector<HTMLElement>('.intro-lines');
    expect(body).not.toBeNull();
    expect(body!.style.fontFamily).toContain(normaliseFontFamily(BODY_FONT_FAMILY));
    expect(body!.style.fontFamily).not.toContain('VT323');

    const title = screen.getByRole('heading', { level: 1 });
    expect(title.style.fontFamily).toContain(normaliseFontFamily(DISPLAY_FONT_FAMILY));
    expect(title.style.fontFamily).toContain('Press Start 2P');
    expect(title.style.fontSize).toBe(`${INTRO_TITLE_PX}px`);
  });
});

describe('intro body 16px on a 24px line (REQ-008)', () => {
  afterEach(() => {
    cleanup();
  });

  it('intro body is 16px on a 24px line and the title keeps its font', () => {
    // Given the IntroScreen is rendered,
    // when the body and title elements are inspected,
    // then the body computes to 16px / 24px (ratio 1.5) and the title keeps Press Start 2P at INTRO_TITLE_PX.
    render(<IntroScreen onBegin={vi.fn()} />);
    const body = document.querySelector<HTMLElement>('.intro-lines');
    expect(body).not.toBeNull();
    const style = getComputedStyle(body!);
    expect(style.fontSize).toBe('16px');
    expect(style.lineHeight).toBe('24px');
    expect(INTRO_BODY_PX).toBe(16);
    expect(INTRO_LINE_PX).toBe(24);
    expect(INTRO_LINE_PX / INTRO_BODY_PX).toBe(1.5);

    const h1 = screen.getByRole('heading', { level: 1 });
    expect(getComputedStyle(h1).fontFamily).toContain('Press Start 2P');
    const header = h1.closest('header') as HTMLElement;
    expect(parseFloat(header.style.height)).toBe(introLayout(window.innerWidth, window.innerHeight).subtitleBottomPx);
  });

  it('intro-lines rule matches the intro constants', () => {
    // Given styles.css is read as text,
    // when the .intro-lines base rule is parsed,
    // then its font-size equals INTRO_BODY_PX px and its line-height equals INTRO_LINE_PX px.
    const base = introLinesBaseBody(readStylesheet());
    expect(base).toBeDefined();
    expect(fontSizeIn(base)).toBe(`${INTRO_BODY_PX}px`);
    expect(base!.match(/line-height:\s*([^;]+);/)?.[1].trim()).toBe(`${INTRO_LINE_PX}px`);
  });
});

describe('UNIT-020 intro body size, line height, fontGrid multiple and title font', () => {
  afterEach(() => {
    cleanup();
  });

  it('IntroScreen body text is 16px with a 24px line height from the constants', () => {
    // Given the IntroScreen is rendered, when the body text element style is read,
    // then fontSize is INTRO_BODY_PX (16px) and lineHeight is INTRO_LINE_PX (24px).
    render(<IntroScreen onBegin={vi.fn()} />);
    const body = document.querySelector<HTMLElement>('.intro-lines');
    expect(body).not.toBeNull();
    expect(INTRO_BODY_PX).toBe(16);
    expect(INTRO_LINE_PX).toBe(24);
    const style = getComputedStyle(body!);
    expect(style.fontSize).toBe(`${INTRO_BODY_PX}px`);
    expect(style.lineHeight).toBe(`${INTRO_LINE_PX}px`);
    expect(style.fontSize).toBe('16px');
    expect(style.lineHeight).toBe('24px');
  });

  it('intro-lines base rule matches INTRO_BODY_PX and INTRO_LINE_PX', () => {
    // Given styles.css read as text, when the .intro-lines base rule is extracted,
    // then font-size is `${INTRO_BODY_PX}px` and line-height is `${INTRO_LINE_PX}px`.
    const base = introLinesBaseBody(readStylesheet());
    expect(base).toBeDefined();
    expect(fontSizeIn(base)).toBe(`${INTRO_BODY_PX}px`);
    expect(base!.match(/line-height:\s*([^;]+);/)?.[1].trim()).toBe(`${INTRO_LINE_PX}px`);
  });

  it('intro body font size is a whole multiple of fontGrid', () => {
    // Given fontGrid from theme/fonts, when INTRO_BODY_PX is divided by it, then the remainder is 0.
    expect(INTRO_BODY_PX % fontGrid.body).toBe(0);
  });

  it('intro title keeps Press Start 2P at INTRO_TITLE_PX with unchanged colour', () => {
    // Given the IntroScreen is rendered, when the title element is read,
    // then it is Press Start 2P at INTRO_TITLE_PX and its inline colour is the intro text theme token.
    render(<IntroScreen onBegin={vi.fn()} />);
    const h1 = screen.getByRole('heading', { level: 1 });
    expect(h1.style.fontFamily).toContain('Press Start 2P');
    expect(h1.style.fontSize).toBe(`${INTRO_TITLE_PX}px`);
    expect(toHexColour(h1.style.color)).toBe(toHexColour(surfaceColors.intro.text));
  });
});

const FIT_SIZES: Array<[number, number]> = [[360, 640], [375, 812], [800, 1000], [1024, 768], [1440, 900], [1920, 1080]];

describe('UNIT-022 Begin screen title, subtitle, text size and group fit', () => {
  const origW = window.innerWidth;
  const origH = window.innerHeight;
  afterEach(() => {
    cleanup();
    Object.defineProperty(window, 'innerWidth', { configurable: true, writable: true, value: origW });
    Object.defineProperty(window, 'innerHeight', { configurable: true, writable: true, value: origH });
  });

  it('test title fits the window at each width', () => {
    // Given widths 360 to 1920 at height 900, when introLayout runs,
    // then titlePx is a multiple of 8, at most 96 and ten glyphs fit in the width minus 32.
    for (const vw of [360, 375, 800, 1024, 1440, 1920]) {
      const l = introLayout(vw, 900);
      expect(l.titlePx % 8).toBe(0);
      expect(l.titlePx).toBeLessThanOrEqual(96);
      expect(l.titlePx * 10).toBeLessThanOrEqual(vw - 32);
    }
  });

  it('test subtitle sits above the panel', () => {
    // Given the six tested sizes, when introLayout runs, then the subtitle bottom is at or above the panel top.
    for (const [vw, vh] of FIT_SIZES) {
      const l = introLayout(vw, vh);
      expect(l.subtitleBottomPx).toBeLessThanOrEqual(l.panelTopPx);
    }
  });

  it('test intro body text size and line height', () => {
    // Given each window width, when IntroScreen renders, then intro-body has font size >= 16px and line height >= 24px.
    for (const [vw, vh] of [[360, 900], [375, 900], [800, 900], [1024, 900], [1440, 900], [1920, 900]]) {
      Object.defineProperty(window, 'innerWidth', { configurable: true, writable: true, value: vw });
      Object.defineProperty(window, 'innerHeight', { configurable: true, writable: true, value: vh });
      render(<IntroScreen onBegin={vi.fn()} />);
      const el = screen.getByTestId('intro-body');
      expect(parseFloat(el.style.fontSize)).toBeGreaterThanOrEqual(16);
      expect(parseFloat(el.style.lineHeight)).toBeGreaterThanOrEqual(24);
      cleanup();
    }
  });

  it('test title, subtitle and panel group fits the height', () => {
    // Given the six tested sizes, when introLayout runs, then contentHeight is at most the window height.
    for (const [vw, vh] of FIT_SIZES) {
      expect(introLayout(vw, vh).contentHeight).toBeLessThanOrEqual(vh);
    }
  });

  it('test wording, portrait, BEGIN and frame kept', () => {
    // Given the IntroScreen is rendered, then title, subtitle, BEGIN and the boy portrait show and the frame kind is panel.
    render(<IntroScreen onBegin={vi.fn()} />);
    expect(screen.getByText('STORYFORGE')).toBeTruthy();
    expect(screen.getByText("The Boy's Room")).toBeTruthy();
    expect(screen.getByText('BEGIN')).toBeTruthy();
    expect(screen.getByRole('img', { name: 'The boy' })).toBeTruthy();
    expect(INTRO_FRAME_KIND).toBe('panel');
  });
});

const SG1_SIZES: Array<[number, number]> = [[375, 812], [360, 640], [390, 844], [800, 1000], [1024, 768], [1440, 900], [1920, 1080]];

function setViewport(vw: number, vh: number) {
  Object.defineProperty(window, 'innerWidth', { configurable: true, writable: true, value: vw });
  Object.defineProperty(window, 'innerHeight', { configurable: true, writable: true, value: vh });
}

describe('IntroScreen SG-1', () => {
  const origW = window.innerWidth;
  const origH = window.innerHeight;
  afterEach(() => {
    cleanup();
    setViewport(origW, origH);
  });

  it('SG-1 title fits the window and shrinks on narrow widths', () => {
    // Given each size starting at 375x812, when introLayout runs, then the title is on the 8 px grid and leaves 16 px each side.
    for (const [vw, vh] of SG1_SIZES) {
      const l = introLayout(vw, vh);
      expect(l.titlePx % 8).toBe(0);
      expect(l.titlePx).toBeGreaterThanOrEqual(8);
      expect(10 * l.titlePx).toBeLessThanOrEqual(vw - 32);
    }
    const wide = introLayout(1024, 768).titlePx;
    for (const [vw, vh] of [[360, 640], [375, 812], [800, 1000]]) {
      expect(introLayout(vw, vh).titlePx).toBeLessThan(wide);
    }
  });

  it('SG-1 subtitle sits above the intro panel', () => {
    // Given each size starting at 375x812, when IntroScreen renders, then the header height is subtitleBottomPx and the panel starts below it.
    for (const [vw, vh] of [[375, 812], [360, 640], [800, 1000], [1024, 768], [1440, 900], [1920, 1080]]) {
      setViewport(vw, vh);
      render(<IntroScreen onBegin={vi.fn()} />);
      const l = introLayout(vw, vh);
      const header = screen.getByRole('heading', { level: 1 }).closest('header') as HTMLElement;
      expect(parseFloat(header.style.height)).toBe(l.subtitleBottomPx);
      expect(l.panelTopPx).toBeGreaterThanOrEqual(l.subtitleBottomPx);
      cleanup();
    }
  });

  it('SG-1 intro body is at least 16 px with 24 px line height', () => {
    // Given each width starting at 375, when IntroScreen renders, then intro-body is 16px / 24px or larger.
    for (const [vw, vh] of SG1_SIZES) {
      setViewport(vw, vh);
      render(<IntroScreen onBegin={vi.fn()} />);
      const el = screen.getByTestId('intro-body');
      expect(parseFloat(el.style.fontSize)).toBeGreaterThanOrEqual(16);
      expect(parseFloat(el.style.lineHeight)).toBeGreaterThanOrEqual(24);
      cleanup();
    }
  });

  it('SG-1 intro body colour keeps 4.5:1 on the panel', () => {
    // Given the intro-body theme pairs, when contrast is checked at 4.5, then none is below.
    const filtered = themePairs.filter((p) => p.id === 'intro-body');
    expect(filtered.length).toBeGreaterThan(0);
    expect(pairsBelowContrast(filtered, 4.5)).toEqual([]);
  });

  it('SG-1 group fits without scrolling at six sizes', () => {
    // Given each size starting at 375x812, when IntroScreen renders, then the group fits and the root is 100dvh with overflowY hidden.
    for (const [vw, vh] of [[375, 812], [360, 640], [800, 1000], [1024, 768], [1440, 900], [1920, 1080]]) {
      setViewport(vw, vh);
      const { container } = render(<IntroScreen onBegin={vi.fn()} />);
      const l = introLayout(vw, vh);
      expect(l.contentHeight).toBeLessThanOrEqual(vh);
      expect(l.topGap).toBeGreaterThanOrEqual(0);
      expect(l.bottomGap).toBeGreaterThanOrEqual(0);
      const root = container.querySelector<HTMLElement>('.intro-root') as HTMLElement;
      expect(root.style.height).toBe('100dvh');
      expect(root.style.overflowY).toBe('hidden');
      cleanup();
    }
  });
});
