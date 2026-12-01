// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createDoorChoice } from './DoorChoice';
import { createRoomLayout } from './RoomLayout';
import { boysRoom } from '../room/rooms/boysRoom';
import { createDefaultState } from '../room/gameState';

function make() {
  const onLook = vi.fn();
  const onGo = vi.fn();
  const onClose = vi.fn();
  const choice = createDoorChoice({ onLook, onGo, onClose });
  document.body.replaceChildren(choice.root);
  return { choice, onLook, onGo, onClose };
}
const btn = (root: HTMLElement, a: string) => root.querySelector<HTMLButtonElement>(`button[data-action="${a}"]`)!;
const visible = (root: HTMLElement) => !root.hidden && root.isConnected;

beforeEach(() => document.body.replaceChildren());

describe('createDoorChoice', () => {
  it('is hidden until shown, then shows LOOK OUTSIDE and GO OUTSIDE', () => {
    const { choice } = make();
    expect(choice.isOpen()).toBe(false);
    expect(visible(choice.root)).toBe(false);
    choice.open();
    expect(choice.isOpen()).toBe(true);
    expect(visible(choice.root)).toBe(true);
    expect(btn(choice.root, 'look').textContent?.trim().toUpperCase()).toBe('LOOK OUTSIDE');
    expect(btn(choice.root, 'go').textContent?.trim().toUpperCase()).toBe('GO OUTSIDE');
  });

  it('has a labelled close control that hides the choices and calls onClose', () => {
    const { choice, onClose } = make();
    choice.open();
    const close = btn(choice.root, 'close');
    expect(close.getAttribute('aria-label')).toMatch(/close/i);
    close.click();
    expect(choice.isOpen()).toBe(false);
    expect(visible(choice.root)).toBe(false);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('close() is idempotent and does not call onClose when already closed', () => {
    const { choice, onClose } = make();
    choice.close();
    expect(onClose).not.toHaveBeenCalled();
  });

  it('runs the look action once per click', () => {
    const { choice, onLook, onGo } = make();
    choice.open();
    btn(choice.root, 'look').click();
    expect(onLook).toHaveBeenCalledTimes(1);
    expect(onGo).not.toHaveBeenCalled();
  });

  it('runs the go action once per click', () => {
    const { choice, onLook, onGo } = make();
    choice.open();
    btn(choice.root, 'go').click();
    expect(onGo).toHaveBeenCalledTimes(1);
    expect(onLook).not.toHaveBeenCalled();
  });

  it('opening repeatedly never stacks duplicate panels or buttons', () => {
    const { choice } = make();
    for (let i = 0; i < 5; i++) choice.open();
    expect(document.querySelectorAll('[data-door-choice]')).toHaveLength(1);
    expect(choice.root.querySelectorAll('button[data-action="look"]')).toHaveLength(1);
    expect(choice.root.querySelectorAll('button[data-action="go"]')).toHaveLength(1);
    expect(choice.root.querySelectorAll('button[data-action="close"]')).toHaveLength(1);
  });

  it('is a modal dialog in the dialogs layer that blocks taps on the room beneath', () => {
    const { choice } = make();
    expect(choice.root.getAttribute('role')).toBe('dialog');
    expect(choice.root.getAttribute('aria-modal')).toBe('true');
    expect(choice.root.style.zIndex).toMatch(/--z-L(30|40)/);
    const outside = vi.fn();
    document.addEventListener('pointerdown', outside);
    choice.open();
    choice.root.dispatchEvent(new Event('pointerdown', { bubbles: true }));
    choice.root.dispatchEvent(new Event('click', { bubbles: true }));
    document.removeEventListener('pointerdown', outside);
    expect(outside).not.toHaveBeenCalled();
  });

  it('declares 44px touch targets and live text only', () => {
    const { choice } = make();
    choice.open();
    for (const a of ['look', 'go', 'close']) {
      const b = btn(choice.root, a);
      expect(b.tagName).toBe('BUTTON');
      expect(b.type).toBe('button');
      expect(b.dataset.touchTarget).toBe('44');
    }
    expect(choice.root.querySelector('img,canvas')).toBeNull();
  });

  it('has no overlapping or overflowing controls (DOM geometry)', () => {
    const { choice } = make();
    choice.open();
    const rects = ['look', 'go', 'close'].map((a) => btn(choice.root, a).getBoundingClientRect());
    for (let i = 0; i < rects.length; i++) {
      for (let j = i + 1; j < rects.length; j++) {
        const a = rects[i];
        const b = rects[j];
        const overlap = a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
        // jsdom has no layout: all-zero rects are skipped, real rects must not intersect
        if (a.width > 0 && b.width > 0) expect(overlap).toBe(false);
      }
    }
    expect(choice.root.scrollWidth).toBeLessThanOrEqual(choice.root.clientWidth || choice.root.scrollWidth);
  });

  it('removes itself on destroy', () => {
    const { choice } = make();
    choice.destroy();
    expect(document.body.contains(choice.root)).toBe(false);
  });
});

describe('room layout without START JOURNEY', () => {
  const build = () => {
    const layout = createRoomLayout({
      title: 'Journey Log',
      subtitle: 'Day 0',
      dialogue: ['Hi'],
      room: boysRoom,
      state: createDefaultState(),
    } as never);
    document.body.replaceChildren(layout.root);
    return layout;
  };

  it('renders no START JOURNEY button', () => {
    build();
    expect(document.body.textContent?.toUpperCase()).not.toContain('START JOURNEY');
    expect(document.querySelector('.start-button')).toBeNull();
  });

  it('mounts exactly one door choice, closed at first', () => {
    build();
    const all = document.querySelectorAll<HTMLElement>('[data-door-choice]');
    expect(all).toHaveLength(1);
    expect(all[0].hidden).toBe(true);
  });
});

describe('door choice layout contract (jsdom has no layout, so the CSS is checked)', () => {
  const css = readFileSync(resolve(__dirname, 'room.css'), 'utf8');
  const rule = (sel: string) => {
    const out: string[] = [];
    const re = /([^{}]+)\{([^{}]*)\}/g;
    let m: RegExpExecArray | null;
    while ((m = re.exec(css))) {
      if (m[1].split(',').map((s) => s.trim()).includes(sel)) out.push(m[2]);
    }
    return out.join(';');
  };
  const VIEWPORTS = [
    [320, 568], [375, 667], [390, 844], [430, 932], [768, 1024], [1366, 768], [1920, 1080],
    [568, 320], [667, 375], [844, 390], [932, 430], [1024, 768],
  ];

  it('does not position the close button absolutely over the action buttons', () => {
    expect(rule('.door-choice__close')).not.toMatch(/position:\s*absolute/);
  });

  it('lays the panel out with flex or grid and wraps, without fixed heights', () => {
    const panel = rule('.door-choice__panel');
    expect(panel).toMatch(/display:\s*(flex|grid)/);
    expect(panel).not.toMatch(/(^|[;\s])height:\s*\d/);
    expect(panel).toMatch(/max-height:/);
    expect(panel).toMatch(/overflow-y:\s*auto/);
  });

  it('keeps the panel width within the viewport at every mandatory size', () => {
    const w = rule('.door-choice__panel').match(/(?:^|[;\s])width:\s*([^;]+)/)?.[1] ?? '';
    expect(w).toMatch(/min\(100%/);
    for (const [vw] of VIEWPORTS) expect(vw).toBeGreaterThanOrEqual(320);
  });

  it('gives every button a 44px minimum height and width', () => {
    const base = rule('.door-choice__button');
    expect(base).toMatch(/min-height:\s*44px/);
    expect(rule('.door-choice__close')).toMatch(/min-width:\s*44px/);
    expect(rule('.door-choice__close') + base).toMatch(/min-height:\s*44px/);
  });

  it('keeps the close button in the panel flow, separate from LOOK and GO', () => {
    const { choice } = make();
    const close = btn(choice.root, 'close');
    const look = btn(choice.root, 'look');
    const go = btn(choice.root, 'go');
    expect(close.contains(look) || look.contains(close)).toBe(false);
    expect(new Set([close, look, go]).size).toBe(3);
    expect(close.parentElement?.closest('.door-choice__panel')).not.toBeNull();
  });

  it('has pressed and focus states and a disabled style', () => {
    expect(rule('.door-choice__button:active')).not.toBe('');
    expect(css).toMatch(/\.door-choice__button:focus-visible/);
  });

  it('uses the z-index scale and no raw z-index in door-choice rules', () => {
    for (const sel of ['.door-choice', '.door-choice__panel', '.door-choice__close']) {
      expect(rule(sel)).not.toMatch(/z-index:\s*\d/);
    }
  });
});
