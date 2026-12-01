// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest';
import { createGardenLayout } from './GardenLayout';
import { mountInventoryButton } from './InventoryButton';

const LINES = ['WHAT A LOVELY MORNING!', 'THE HENS ARE UP EARLY.', 'LET US SEE WHAT THE GARDEN HOLDS.'];

function norm(s: string | null | undefined) {
  return (s ?? '').replace(/\s+/g, ' ').toUpperCase();
}

function build(dialogue: string[] = LINES) {
  const layout = createGardenLayout({ dialogue });
  document.body.replaceChildren(layout.root);
  return layout;
}

beforeEach(() => {
  document.body.replaceChildren();
});

describe('createGardenLayout', () => {
  it('shows the signboard text and subtitle as live text', () => {
    const { root } = build();
    const board = root.querySelector('[data-signboard]');
    expect(board).not.toBeNull();
    const text = norm(board!.textContent);
    expect(text).toContain('OUTSIDE THE COTTAGE');
    expect(text).toContain('THE HOME GARDEN • STEPPING OUT');
  });

  it('has the framed scene viewport and dialogue regions', () => {
    const { root } = build();
    expect(root.querySelectorAll('[data-region="viewport"]').length).toBe(1);
    expect(root.querySelectorAll('[data-region="dialogue"]').length).toBe(1);
  });

  it('shows every dialogue line in full', () => {
    const { root } = build();
    const text = norm(root.querySelector('[data-region="dialogue"]')!.textContent);
    for (const line of LINES) expect(text).toContain(line);
  });

  it('shows a long dialogue line without truncating it', () => {
    const long = 'THIS IS A VERY LONG LINE '.repeat(20).trim();
    const { root } = build([long]);
    expect(norm(root.querySelector('[data-region="dialogue"]')!.textContent)).toContain(long);
  });

  it('has no bag button of its own (main.ts mounts the single one)', () => {
    const { root } = build();
    expect(root.querySelectorAll('[aria-label="Open inventory"]')).toHaveLength(0);
    expect(root.querySelectorAll('[aria-label*="nventory"], [data-inventory-button]')).toHaveLength(0);
  });

  it('leaves exactly one Open inventory element when the global button is mounted', () => {
    const { root } = build();
    mountInventoryButton(document.body, { onOpen: () => {} });
    expect(document.querySelectorAll('[aria-label="Open inventory"]')).toHaveLength(1);
    expect(root.contains(document.querySelector('[aria-label="Open inventory"]'))).toBe(false);
  });

  it('has no START EXPLORING button', () => {
    const { root } = build();
    expect(norm(root.textContent)).not.toContain('START EXPLORING');
    for (const b of root.querySelectorAll('button')) {
      expect(norm(b.textContent)).not.toContain('START EXPLORING');
      expect(norm(b.getAttribute('aria-label'))).not.toContain('START EXPLORING');
    }
    expect(root.querySelector('.start-button')).toBeNull();
  });
});
