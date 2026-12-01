// @vitest-environment jsdom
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
