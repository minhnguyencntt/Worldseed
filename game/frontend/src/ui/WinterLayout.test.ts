// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest';
import { createWinterLayout, WINTER_SUBTITLE, WINTER_TITLE } from './WinterLayout';
import winterPortraitUrl from '../art/winter-boy-portrait.png';

const LINES = ['SNOW ON THE ROOF AND LIGHTS ON THE PATH.', 'THE SNOWMAN IS WAITING FOR YOU.'];

function norm(s: string | null | undefined) {
  return (s ?? '').replace(/\s+/g, ' ').toUpperCase();
}

function build(dialogue: string[] = LINES) {
  const layout = createWinterLayout({ dialogue });
  document.body.replaceChildren(layout.root);
  return layout;
}

beforeEach(() => {
  document.body.replaceChildren();
});

describe('createWinterLayout', () => {
  it('shows the winter title and subtitle as live text on the signboard', () => {
    const { root } = build();
    const board = root.querySelector('[data-signboard]');
    expect(board).not.toBeNull();
    expect(norm(board!.textContent)).toContain(norm(WINTER_TITLE));
    expect(norm(board!.textContent)).toContain(norm(WINTER_SUBTITLE));
    expect(WINTER_TITLE.trim().length).toBeGreaterThan(0);
    expect(WINTER_SUBTITLE.trim().length).toBeGreaterThan(0);
  });

  it('marks the screen as the winter screen and reuses the room frame classes', () => {
    const { root } = build();
    expect(root.hasAttribute('data-winter-screen')).toBe(true);
    expect(root.classList.contains('room')).toBe(true);
    expect(root.classList.contains('winter')).toBe(true);
  });

  it('has the wooden-framed scene viewport as the game world host', () => {
    const { root, viewport } = build();
    const region = root.querySelector('[data-region="viewport"]');
    expect(region).not.toBeNull();
    expect(root.querySelectorAll('[data-region="viewport"]')).toHaveLength(1);
    expect(viewport.hasAttribute('data-winter-viewport')).toBe(true);
    expect(region!.contains(viewport)).toBe(true);
  });

  it('shows the boy portrait of the winter screen in the dialogue', () => {
    const { root } = build();
    const dialogue = root.querySelector('[data-region="dialogue"]');
    expect(dialogue).not.toBeNull();
    const portrait = dialogue!.querySelector<HTMLImageElement>('img[data-dialogue-portrait]');
    expect(portrait).not.toBeNull();
    expect(portrait!.getAttribute('src')).toBe(winterPortraitUrl);
  });

  it('shows every dialogue line in full', () => {
    const { root } = build();
    const text = norm(root.querySelector('[data-region="dialogue"]')!.textContent);
    for (const line of LINES) expect(text).toContain(line);
  });

  it('shows a long dialogue line without truncating it', () => {
    const long = 'THIS IS A VERY LONG WINTER LINE '.repeat(20).trim();
    const { root } = build([long]);
    expect(norm(root.querySelector('[data-region="dialogue"]')!.textContent)).toContain(long);
  });

  it('replaces the dialogue text with a new line in full', () => {
    const layout = build();
    layout.say('THE TREE IS FURRED WITH SNOW.');
    const text = norm(layout.root.querySelector('[data-region="dialogue"]')!.textContent);
    expect(text).toContain('THE TREE IS FURRED WITH SNOW.');
    expect(text).not.toContain(LINES[0]);
  });

  it('has exactly one action zone', () => {
    const { root } = build();
    expect(root.querySelectorAll('[data-region="action"]')).toHaveLength(1);
  });

  it('has no gold call-to-action button of its own', () => {
    const { root } = build();
    expect(root.querySelector('.start-button')).toBeNull();
    expect(root.querySelector('[class*="gold"], [class*="cta"], [data-cta]')).toBeNull();
  });
});
