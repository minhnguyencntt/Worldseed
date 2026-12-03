// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import { createSignboard } from './Signboard';
import { createRoomLayout } from './RoomLayout';

const LINES = 'HELLO, TRAVELER! I FOUND A TINY SEED. WILL YOU HELP ME GROW A WORLD?';

function build(dialogue = LINES) {
  const layout = createRoomLayout({
    title: 'Journey Log',
    subtitle: 'Day 0 • The Departure',
    dialogue,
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

  it('has no START JOURNEY button', () => {
    const { root } = build();
    expect((root.textContent ?? '').toUpperCase()).not.toContain('START JOURNEY');
    expect(root.querySelector('.start-button')).toBeNull();
  });

  it('has no extra HUD icons or buttons beyond the one button', () => {
    const { root } = build();
    expect(root.querySelectorAll('[data-hud], [data-icon], [data-status-bar]').length).toBe(0);
  });

  it('builds the layout from regions, not absolutely positioned primary content', () => {
    const { root } = build();
    for (const sel of ['[data-signboard]', '[data-region="viewport"]', '[data-region="dialogue"]']) {
      const el = root.querySelector(sel) as HTMLElement;
      expect(el.style.position).not.toBe('absolute');
    }
  });
});

describe('createRoomLayout Inspect', () => {
  async function load() {
    const { boysRoom } = await import('../room/rooms/boysRoom');
    const { createDefaultState } = await import('../room/gameState');
    return { boysRoom, createDefaultState };
  }

  it('has interactive objects, including the map', async () => {
    const { boysRoom } = await load();
    expect(boysRoom.objects.length).toBeGreaterThan(0);
    expect(boysRoom.objects.some((o) => o.id === 'map')).toBe(true);
  });

  it('shows each object\'s inspect text in the Dialogue panel after Inspect is pressed', async () => {
    const { boysRoom, createDefaultState } = await load();
    expect(boysRoom.objects.length).toBeGreaterThan(0);
    for (const object of boysRoom.objects) {
      const layout = createRoomLayout({
        title: 'Journey Log',
        subtitle: 'Day 0 • The Departure',
        dialogue: LINES,
        room: boysRoom,
        state: createDefaultState(),
      });
      document.body.replaceChildren(layout.root);
      layout.actions!.open(object.id);
      const button = layout.root.querySelector('[data-action="inspect"]') as HTMLButtonElement;
      expect(button, `Inspect button for ${object.id}`).not.toBeNull();
      button.click();
      const dialogue = layout.root.querySelector('[data-region="dialogue"]')!;
      const text = (dialogue.textContent ?? '').replace(/\s+/g, ' ');
      expect(text, object.id).toContain(object.inspect.replace(/\s+/g, ' '));
      layout.destroy();
    }
  });
});

describe('the opening line on a short screen', () => {
  it('scrolls the scene on mount so the whole dialogue panel shows above the action bar', () => {
    const frames: FrameRequestCallback[] = [];
    vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => frames.push(cb));
    try {
      const layout = createRoomLayout({
        title: 'Journey Log',
        subtitle: 'Day 0 • The Departure',
        dialogue: LINES,
      });
      document.body.replaceChildren(layout.root);
      const scene = layout.root.querySelector<HTMLElement>('.room__scene')!;
      const dialogue = layout.root.querySelector<HTMLElement>('[data-region="dialogue"]')!;
      // Scene visible bottom at 500px; the panel ends at 615px, as on a 320x568 phone.
      scene.getBoundingClientRect = () => ({ top: 0, bottom: 500 }) as DOMRect;
      dialogue.getBoundingClientRect = () => ({ top: 351, bottom: 615 }) as DOMRect;
      scene.scrollTop = 0;
      for (const cb of frames) cb(0);
      expect(scene.scrollTop).toBe(115);
      layout.destroy();
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('leaves the scene alone when the panel already fits', () => {
    const frames: FrameRequestCallback[] = [];
    vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => frames.push(cb));
    try {
      const layout = build();
      const scene = layout.root.querySelector<HTMLElement>('.room__scene')!;
      const dialogue = layout.root.querySelector<HTMLElement>('[data-region="dialogue"]')!;
      scene.getBoundingClientRect = () => ({ top: 0, bottom: 500 }) as DOMRect;
      dialogue.getBoundingClientRect = () => ({ top: 300, bottom: 450 }) as DOMRect;
      scene.scrollTop = 0;
      for (const cb of frames) cb(0);
      expect(scene.scrollTop).toBe(0);
      layout.destroy();
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
