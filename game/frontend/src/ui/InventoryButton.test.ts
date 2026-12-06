// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createInventoryButton, mountInventoryButton } from './InventoryButton';
import { createGardenLayout } from './GardenLayout';
import { createRoomLayout } from './RoomLayout';
import { boysRoom } from '../room/rooms/boysRoom';
import { createDefaultState } from '../room/gameState';
import { createItem, SOIL_PATCH_PLACE } from '../room/items';
import { createInventoryPane } from './InventoryPane';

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
      room: boysRoom,
      state: createDefaultState(),
    });
    document.body.appendChild(room.root);
    expect(room.root.querySelectorAll('[aria-label*="nventory"]')).toHaveLength(0);
  });
});

describe('one bag button on every screen', () => {
  it('opens the pane from the garden and leaves exactly one Open inventory element', () => {
    const onOpen = vi.fn();
    const garden = createGardenLayout({ dialogue: ['HELLO'] });
    document.body.appendChild(garden.root);
    mountInventoryButton(document.body, { onOpen });
    const all = document.querySelectorAll('[aria-label="Open inventory"]');
    expect(all).toHaveLength(1);
    (all[0] as HTMLButtonElement).click();
    expect(onOpen).toHaveBeenCalledTimes(1);
  });

  it('has one element across room and garden mounted together', () => {
    const room = createRoomLayout({
      title: 'Journey Log',
      subtitle: 'Day 0',
      dialogue: ['Hi'],
      room: boysRoom,
      state: createDefaultState(),
    });
    document.body.append(room.root, createGardenLayout({ dialogue: ['HI'] }).root);
    mountInventoryButton(document.body, { onOpen: () => {} });
    expect(document.querySelectorAll('[aria-label="Open inventory"]')).toHaveLength(1);
  });

  it('lives outside any screen root so it is the same element on every screen', () => {
    const b = mountInventoryButton(document.body, { onOpen: () => {} });
    expect(b.root.parentElement).toBe(document.body);
  });
});

describe('backpack marker on the bag button', () => {
  const markerOf = (root: HTMLElement) => root.querySelector<HTMLElement>('[data-backpack-marker]');

  it('has a marker inside the button that is hidden until it is shown', () => {
    const b = createInventoryButton({ onOpen: () => {} });
    expect(markerOf(b.root)).not.toBeNull();
    expect(markerOf(b.root)!.hidden).toBe(true);
  });

  it('shows the marker with setMarker(true) and removes it with setMarker(false)', () => {
    const b = createInventoryButton({ onOpen: () => {} });
    document.body.appendChild(b.root);
    b.setMarker(true);
    expect(markerOf(b.root)!.hidden).toBe(false);
    b.setMarker(false);
    expect(markerOf(b.root)!.hidden).toBe(true);
  });

  it('is a decoration with no text and no effect on the button label', () => {
    const b = createInventoryButton({ onOpen: () => {} });
    b.setMarker(true);
    const marker = markerOf(b.root)!;
    expect(marker.getAttribute('aria-hidden')).toBe('true');
    expect(marker.textContent?.trim()).toBe('');
    expect(b.root.getAttribute('aria-label')).toBe('Open inventory');
  });

  it('a tap on the shown marker opens the backpack, as a tap on the button does', () => {
    const onOpen = vi.fn();
    const b = createInventoryButton({ onOpen });
    document.body.appendChild(b.root);
    b.setMarker(true);
    markerOf(b.root)!.click();
    expect(onOpen).toHaveBeenCalledTimes(1);
  });

  it('keeps the marker state on a mounted button that is mounted again', () => {
    const onOpen = vi.fn();
    const first = mountInventoryButton(document.body, { onOpen });
    first.setMarker(true);
    const again = mountInventoryButton(document.body, { onOpen });
    expect(again.root).toBe(first.root);
    expect(markerOf(again.root)!.hidden).toBe(false);
    again.setMarker(false);
  });
});

describe('backpack marker look (backpack.css)', () => {
  const css = readFileSync(join(__dirname, 'backpack.css'), 'utf8');

  it('stops the pulse under reduced motion, leaving a still dot', () => {
    expect(css).toMatch(/@media\s*\(prefers-reduced-motion:\s*reduce\)\s*\{[\s\S]*?animation:\s*none/);
  });

  it('adds no literal z-index value; the layers come from the shared scale', () => {
    expect(css).not.toMatch(/z-index:\s*-?\d/);
  });

  it('lets taps pass through the dot to the button', () => {
    expect(css).toMatch(/pointer-events:\s*none/);
  });
});

describe('USE on the seed in the Backpack', () => {
  const useSeed = () => document.querySelector<HTMLButtonElement>('[data-item="seed"] [data-action="use"]')!;

  it('in the garden, the Backpack closes before the seed is planted', () => {
    const state = createDefaultState();
    state.inventory.push(createItem('seed'));
    let openWhenUsed: boolean | undefined;
    const onUse = vi.fn();
    const pane = createInventoryPane({
      state,
      place: () => SOIL_PATCH_PLACE,
      onUse: (id) => {
        openWhenUsed = pane.isOpen();
        onUse(id);
      },
    });
    document.body.appendChild(pane.root);
    pane.open();
    useSeed().click();
    expect(openWhenUsed).toBe(false);
    expect(pane.root.hidden).toBe(true);
    expect(onUse).toHaveBeenCalledTimes(1);
    expect(onUse).toHaveBeenCalledWith('seed');
  });

  it('outside the garden, USE keeps the Backpack open, keeps the seed and plants nothing', () => {
    const state = createDefaultState();
    state.inventory.push(createItem('seed'));
    const onUse = vi.fn();
    const pane = createInventoryPane({ state, onUse });
    document.body.appendChild(pane.root);
    pane.open();
    useSeed().click();
    expect(onUse).not.toHaveBeenCalled();
    expect(pane.isOpen()).toBe(true);
    expect(state.inventory.some((i) => i.id === 'seed')).toBe(true);
    const line = pane.root.querySelector<HTMLElement>('[data-boy-line]')!;
    expect(line.hidden).toBe(false);
    expect(line.textContent).toBe("It won't grow here.");
  });
});
