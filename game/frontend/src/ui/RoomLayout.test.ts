// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import { createSignboard } from './Signboard';
import { createRoomLayout } from './RoomLayout';

const LINES = 'HELLO, TRAVELER! I FOUND A TINY SEED. WILL YOU HELP ME GROW A WORLD?';

function build(dialogue = LINES, onStart: () => void = () => {}) {
  const layout = createRoomLayout({
    title: 'Journey Log',
    subtitle: 'Day 0 • The Departure',
    dialogue,
    button: 'Start journey',
    onStart,
  });
  document.body.replaceChildren(layout.root);
  return layout;
}

describe('createSignboard', () => {
  it('shows the title and subtitle as live uppercase-able text', () => {
    const { root } = createSignboard('Journey Log', 'Day 0 • The Departure');
    document.body.replaceChildren(root);
    const text = (root.textContent ?? '').replace(/\s+/g, ' ').toUpperCase();
    expect(text).toContain('JOURNEY LOG');
    expect(text).toContain('DAY 0 • THE DEPARTURE');
    expect(root.querySelector('img[src*="text"]')).toBeNull();
  });

  it('is marked as the signboard region', () => {
    const { root } = createSignboard('Journey Log', 'Day 0 • The Departure');
    expect(root.hasAttribute('data-signboard') || root.querySelector('[data-signboard]')).toBeTruthy();
  });
});

describe('createRoomLayout', () => {
  it('is the room screen root with signboard, viewport and dialogue regions', () => {
    const { root } = build();
    expect(root.hasAttribute('data-room-screen')).toBe(true);
    expect(root.querySelectorAll('[data-signboard]').length).toBe(1);
    expect(root.querySelectorAll('[data-region="viewport"]').length).toBe(1);
    expect(root.querySelectorAll('[data-region="dialogue"]').length).toBe(1);
  });

  it('shows JOURNEY LOG and DAY 0 • THE DEPARTURE on the signboard', () => {
    const { root } = build();
    const board = root.querySelector('[data-signboard]')!;
    const text = (board.textContent ?? '').replace(/\s+/g, ' ').toUpperCase();
    expect(text).toContain('JOURNEY LOG');
    expect(text).toContain('DAY 0 • THE DEPARTURE');
  });

  it('exposes the room viewport element it returns', () => {
    const layout = build();
    expect(layout.viewport).toBeInstanceOf(HTMLElement);
    expect(layout.root.querySelector('[data-region="viewport"]')!.contains(layout.viewport)).toBe(true);
  });

  it('puts the boy portrait (1:1 image) and his lines in the dialogue panel', () => {
    const { root } = build();
    const dialogue = root.querySelector('[data-region="dialogue"]')!;
    const portrait = dialogue.querySelector('img[data-dialogue-portrait]') as HTMLImageElement | null;
    expect(portrait).not.toBeNull();
    expect(portrait!.getAttribute('src')).toBeTruthy();
    const text = dialogue.querySelector('[data-dialogue-text]')!;
    // Dialogue types out; the full line is always available as the accessible label.
    expect(text.getAttribute('aria-label')).toBe(LINES);
  });

  it('keeps long dialogue in the dialogue panel without truncation', () => {
    const long = 'THE ROAD IS LONG AND THE NIGHT IS DARK. '.repeat(12).trim();
    const { root } = build(long);
    const text = root.querySelector('[data-dialogue-text]')!;
    expect(text.getAttribute('aria-label')).toBe(long);
  });

  it('has exactly one primary button, labelled START JOURNEY', () => {
    const { root, button } = build();
    const buttons = root.querySelectorAll('button');
    expect(buttons.length).toBe(1);
    expect(buttons[0]).toBe(button);
    expect((button.textContent ?? '').trim().toUpperCase()).toBe('START JOURNEY');
    expect(root.querySelectorAll('[role="button"], a[href], input[type="button"]').length).toBe(0);
  });

  it('has no extra HUD icons or buttons beyond the one button', () => {
    const { root } = build();
    expect(root.querySelectorAll('[data-hud], [data-icon], [data-status-bar]').length).toBe(0);
  });

  it('calls onStart when START JOURNEY is clicked', () => {
    const onStart = vi.fn();
    const { button } = build(LINES, onStart);
    button.click();
    expect(onStart).toHaveBeenCalledTimes(1);
  });

  it('builds the layout from regions, not absolutely positioned primary content', () => {
    const { root } = build();
    for (const sel of ['[data-signboard]', '[data-region="viewport"]', '[data-region="dialogue"]', 'button']) {
      const el = root.querySelector(sel) as HTMLElement;
      expect(el.style.position).not.toBe('absolute');
    }
  });
});
