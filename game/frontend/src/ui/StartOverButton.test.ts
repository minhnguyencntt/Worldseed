// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createStartOverButton, mountStartOverButton } from './StartOverButton';
import { createRoomLayout } from './RoomLayout';
import { createGardenLayout } from './GardenLayout';
import { createStartLayout } from './StartLayout';
import { boysRoom } from '../room/rooms/boysRoom';
import { createDefaultState } from '../room/gameState';

beforeEach(() => {
  document.body.replaceChildren();
});

describe('createStartOverButton', () => {
  it('is a real button with a START OVER aria-label', () => {
    const b = createStartOverButton({ onStartOver: () => {} });
    document.body.appendChild(b.root);
    expect(b.root.tagName).toBe('BUTTON');
    expect(b.root.getAttribute('type')).toBe('button');
    expect(b.root.getAttribute('aria-label')).toMatch(/start over/i);
  });

  it('declares a touch target of at least 44x44 CSS px', () => {
    const b = createStartOverButton({ onStartOver: () => {} });
    document.body.appendChild(b.root);
    const css = b.root.getAttribute('style') ?? '';
    expect(/44px|2\.75rem|--touch/.test(css) || Number(b.root.dataset.touchTarget) >= 44).toBe(true);
  });

  it('uses an image icon with empty alt and no baked-in text', () => {
    const b = createStartOverButton({ onStartOver: () => {} });
    const img = b.root.querySelector('img');
    expect(img).not.toBeNull();
    expect(img!.getAttribute('alt')).toBe('');
    expect(b.root.textContent?.trim()).toBe('');
  });

  it('calls onStartOver once per click', () => {
    const onStartOver = vi.fn();
    const b = createStartOverButton({ onStartOver });
    document.body.appendChild(b.root);
    b.root.click();
    expect(onStartOver).toHaveBeenCalledTimes(1);
  });

  it('removes itself on destroy', () => {
    const b = createStartOverButton({ onStartOver: () => {} });
    document.body.appendChild(b.root);
    b.destroy();
    expect(document.body.contains(b.root)).toBe(false);
  });
});

describe('mountStartOverButton', () => {
  it('keeps a single instance when mounted again, as on scene changes', () => {
    const first = mountStartOverButton(document.body, { onStartOver: () => {} });
    const second = mountStartOverButton(document.body, { onStartOver: () => {} });
    expect(second.root).toBe(first.root);
    expect(document.querySelectorAll('[aria-label*="tart over" i]')).toHaveLength(1);
  });

  it('lives outside any screen root, like the bag button', () => {
    const b = mountStartOverButton(document.body, { onStartOver: () => {} });
    expect(b.root.parentElement).toBe(document.body);
  });
});

describe('screens', () => {
  it('room and garden layouts do not render their own START OVER button', () => {
    const room = createRoomLayout({
      title: 'Journey Log',
      subtitle: 'Day 0',
      dialogue: ['Hi'],
      room: boysRoom,
      state: createDefaultState(),
    });
    const garden = createGardenLayout({ dialogue: ['HI'] });
    document.body.append(room.root, garden.root);
    expect(document.querySelectorAll('[aria-label*="tart over" i]')).toHaveLength(0);
  });

  it('the start screen shows no START OVER button', () => {
    const start = createStartLayout({
      title: 'WORLDSEED',
      tagline: 'A TALE',
      dialogue: 'HELLO',
      button: 'START ADVENTURE',
      heroAlt: 'Hero',
    });
    document.body.appendChild(start.root);
    expect(document.querySelectorAll('[aria-label*="tart over" i]')).toHaveLength(0);
  });
});
