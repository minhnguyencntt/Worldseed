// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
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
    expect(parseFloat(lines!.style.fontSize)).toBeGreaterThanOrEqual(20);

    const styleText = Array.from(document.querySelectorAll('style'))
      .map((el) => el.textContent ?? '')
      .join('\n');
    expect(styleText).toMatch(/@media\s*\(min-width:\s*1200px\)\s*\{[^}]*font-size:\s*22px/);

    const panel = screen.getByRole('dialog');
    const panelBackground = toHexColour(panel.style.background);
    const text = toHexColour(surfaceColors.intro.text);
    const muted = toHexColour(surfaceColors.intro.textMuted);
    expect(contrastRatio(text, panelBackground)).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(muted, panelBackground)).toBeGreaterThanOrEqual(4.5);
  });
});

describe('IntroScreen styled', () => {
  afterEach(() => {
    cleanup();
  });

  it('renders a full-screen backdrop section', () => {
    // Given the IntroScreen is rendered,
    // when its container is inspected,
    // then the root section carries the fullscreen backdrop class.
    const onBegin = vi.fn();
    const { container } = render(<IntroScreen onBegin={onBegin} />);
    const section = container.querySelector('section');
    expect(section).not.toBeNull();
    expect(section).toHaveClass('sf-fullscreen-bg');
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
    // when the "Begin" button is clicked,
    // then the callback is invoked exactly once.
    const onBegin = vi.fn();
    render(<IntroScreen onBegin={onBegin} />);
    fireEvent.click(screen.getByRole('button', { name: 'Begin' }));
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
    const begin = within(dialog).getByRole('button', { name: 'Begin' });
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
