// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createInventoryButton, mountInventoryButton } from './InventoryButton';
import { createRoomLayout } from './RoomLayout';
import { boysRoom } from '../room/rooms/boysRoom';
import { createDefaultState } from '../room/gameState';

beforeEach(() => {
  document.body.replaceChildren();
});

describe('createInventoryButton', () => {
  it('is a real button with an accessible label', () => {
    const b = createInventoryButton({ onOpen: () => {} });
    document.body.appendChild(b.root);
    expect(b.root.tagName).toBe('BUTTON');
    expect(b.root.getAttribute('aria-label')).toMatch(/inventory/i);
    expect(b.root.getAttribute('type')).toBe('button');
  });

  it('has a touch target of at least 44x44 CSS px declared', () => {
    const b = createInventoryButton({ onOpen: () => {} });
    document.body.appendChild(b.root);
    const css = b.root.getAttribute('style') ?? '';
    const sizeFromVar = /44px|2\.75rem|--touch/.test(css) || b.root.dataset.touchTarget !== undefined;
    expect(sizeFromVar).toBe(true);
  });

  it('uses an image icon with no baked-in text and no alt text duplicating the label', () => {
    const b = createInventoryButton({ onOpen: () => {} });
    const img = b.root.querySelector('img');
    expect(img).not.toBeNull();
    expect(img!.getAttribute('alt')).toBe('');
    expect(b.root.textContent?.trim()).toBe('');
  });

  it('opens the inventory once per click', () => {
    const onOpen = vi.fn();
    const b = createInventoryButton({ onOpen });
    document.body.appendChild(b.root);
    b.root.click();
    expect(onOpen).toHaveBeenCalledTimes(1);
  });

  it('does not open when disabled, and exposes the disabled state', () => {
    const onOpen = vi.fn();
    const b = createInventoryButton({ onOpen });
    document.body.appendChild(b.root);
    b.setDisabled(true);
    expect(b.root.disabled).toBe(true);
    b.root.click();
    expect(onOpen).not.toHaveBeenCalled();
    b.setDisabled(false);
    expect(b.root.disabled).toBe(false);
  });

  it('reflects the pressed state with aria-pressed', () => {
    const b = createInventoryButton({ onOpen: () => {} });
    b.setPressed(true);
    expect(b.root.getAttribute('aria-pressed')).toBe('true');
    b.setPressed(false);
    expect(b.root.getAttribute('aria-pressed')).toBe('false');
  });

  it('removes itself on destroy', () => {
    const b = createInventoryButton({ onOpen: () => {} });
    document.body.appendChild(b.root);
    b.destroy();
    expect(document.body.contains(b.root)).toBe(false);
  });
});

describe('mountInventoryButton', () => {
  it('keeps a single instance when mounted again, as on scene changes', () => {
    const onOpen = vi.fn();
    const first = mountInventoryButton(document.body, { onOpen });
    const second = mountInventoryButton(document.body, { onOpen });
    expect(second.root).toBe(first.root);
    expect(document.querySelectorAll('[aria-label*="nventory"]')).toHaveLength(1);
    document.querySelector<HTMLButtonElement>('[aria-label*="nventory"]')!.click();
    expect(onOpen).toHaveBeenCalledTimes(1);
  });
});

describe('room layout', () => {
  it('does not render its own inventory button (main.ts owns the single one)', () => {
    const room = createRoomLayout({
      title: 'Journey Log',
      subtitle: 'Day 0',
      dialogue: ['Hi'],
      button: 'Start journey',
      room: boysRoom,
      state: createDefaultState(),
      onStart: () => {},
    });
    document.body.appendChild(room.root);
    expect(room.root.querySelectorAll('[aria-label*="nventory"]')).toHaveLength(0);
  });
});
