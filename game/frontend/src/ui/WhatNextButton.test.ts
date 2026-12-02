// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createWhatNextButton, mountWhatNextButton } from './WhatNextButton';
import { createActionBar } from './ActionBar';
import { boysRoom } from '../room/rooms/boysRoom';
import { createDefaultState } from '../room/gameState';

beforeEach(() => {
  document.body.replaceChildren();
});

describe('createWhatNextButton', () => {
  it('is a real, labelled button', () => {
    const b = createWhatNextButton({ onOpen: () => {} });
    document.body.appendChild(b.root);
    expect(b.root.tagName).toBe('BUTTON');
    expect(b.root.getAttribute('type')).toBe('button');
    expect(b.root.getAttribute('aria-label')).toMatch(/what next/i);
  });

  it('declares a touch target of at least 44x44 CSS px', () => {
    const b = createWhatNextButton({ onOpen: () => {} });
    document.body.appendChild(b.root);
    const css = b.root.getAttribute('style') ?? '';
    expect(/44px|2\.75rem|--touch/.test(css) || Number(b.root.dataset.touchTarget) >= 44).toBe(true);
  });

  it('uses an image icon with empty alt and no baked-in text', () => {
    const b = createWhatNextButton({ onOpen: () => {} });
    const img = b.root.querySelector('img');
    expect(img).not.toBeNull();
    expect(img!.getAttribute('alt')).toBe('');
    expect(img!.getAttribute('src')).toMatch(/what-next-icon/);
    expect(b.root.textContent?.trim()).toBe('');
  });

  it('calls onOpen once per click and does not let the click reach the screen behind', () => {
    const onOpen = vi.fn();
    const behind = vi.fn();
    document.body.addEventListener('click', behind);
    const b = createWhatNextButton({ onOpen });
    document.body.appendChild(b.root);
    b.root.click();
    expect(onOpen).toHaveBeenCalledTimes(1);
    expect(behind).not.toHaveBeenCalled();
  });

  it('removes itself on destroy', () => {
    const b = createWhatNextButton({ onOpen: () => {} });
    document.body.appendChild(b.root);
    b.destroy();
    expect(document.body.contains(b.root)).toBe(false);
  });
});

describe('mountWhatNextButton', () => {
  it('keeps a single instance when mounted again, as on scene changes', () => {
    const first = mountWhatNextButton(document.body, { onOpen: () => {} });
    const second = mountWhatNextButton(document.body, { onOpen: () => {} });
    expect(second.root).toBe(first.root);
    expect(document.querySelectorAll('[aria-label*="what next" i]')).toHaveLength(1);
  });

  it('lives outside any screen root, like the bag and START OVER buttons', () => {
    const b = mountWhatNextButton(document.body, { onOpen: () => {} });
    expect(b.root.parentElement).toBe(document.body);
  });
});

describe('object controls WHAT NEXT?', () => {
  it('hands the opened object to onWhatNext', () => {
    const onWhatNext = vi.fn();
    const bar = createActionBar({ room: boysRoom, state: createDefaultState(), say: () => {}, onWhatNext });
    document.body.appendChild(bar.root);
    const id = boysRoom.objects[0].id;
    bar.open(id);
    bar.root.querySelector<HTMLButtonElement>('[data-action="what-next"]')!.click();
    expect(onWhatNext).toHaveBeenCalledTimes(1);
    expect(onWhatNext.mock.calls[0][0].id).toBe(id);
  });
});
