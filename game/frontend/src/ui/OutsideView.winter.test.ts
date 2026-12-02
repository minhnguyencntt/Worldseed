// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createOutsideView } from './OutsideView';
import { WINTER_TITLE } from './WinterLayout';
import { createDefaultState } from '../room/gameState';

function setup() {
  const host = document.createElement('div');
  const room = document.createElement('main');
  room.setAttribute('data-room-screen', '');
  host.appendChild(room);
  document.body.replaceChildren(host);
  const state = createDefaultState();
  state.position = { x: 100, y: 90 };
  const onBack = vi.fn();
  const destroyWorld = vi.fn();
  const createWorld = vi.fn((_viewport: HTMLElement) => ({ destroy: destroyWorld }));
  const view = createOutsideView({ host, state, onBack, createWorld, world: 'winter' });
  return { host, room, state, onBack, view, createWorld, destroyWorld };
}

beforeEach(() => {
  localStorage.clear();
  document.body.replaceChildren();
});

describe('LOOK OUTSIDE over the winter world', () => {
  it('shows the winter view in the game frame instead of the garden', () => {
    const { host, view } = setup();
    expect(host.contains(view.root)).toBe(true);
    expect(view.root.querySelector('[data-winter-screen]')).not.toBeNull();
    expect(view.root.querySelector('[data-winter-viewport]')).not.toBeNull();
    expect(view.root.querySelector('[data-garden-screen]')).toBeNull();
  });

  it('shows the winter signboard title', () => {
    const { view } = setup();
    expect(view.root.querySelector('[data-signboard]')!.textContent).toContain(WINTER_TITLE);
  });

  it('mounts the winter world into the winter viewport', () => {
    const { view, createWorld } = setup();
    expect(createWorld).toHaveBeenCalledTimes(1);
    const viewport = createWorld.mock.calls[0][0];
    expect(viewport.hasAttribute('data-winter-viewport')).toBe(true);
    expect(view.root.contains(viewport)).toBe(true);
  });

  it('shows the boy line as live text', () => {
    const { view } = setup();
    const text = (view.root.querySelector('[data-region="dialogue"]')!.textContent ?? '').trim();
    expect(text.length).toBeGreaterThan(0);
  });

  it('has one action zone holding a single BACK button and no other button', () => {
    const { view } = setup();
    const zones = view.root.querySelectorAll('[data-region="action"]');
    expect(zones).toHaveLength(1);
    const back = zones[0].querySelector<HTMLButtonElement>('button[data-action="back"]');
    expect(back).not.toBeNull();
    expect(back!.getAttribute('aria-label') || back!.textContent).toMatch(/back/i);
    const buttons = [...view.root.querySelectorAll('button')].filter((b) => !/inventory|bag/i.test(b.getAttribute('aria-label') ?? ''));
    expect(buttons).toHaveLength(1);
  });

  it('BACK removes the winter view, destroys the world and shows the room again', () => {
    const { host, room, onBack, view, destroyWorld } = setup();
    view.root.querySelector<HTMLButtonElement>('button[data-action="back"]')!.click();
    expect(onBack).toHaveBeenCalledTimes(1);
    expect(destroyWorld).toHaveBeenCalledTimes(1);
    expect(host.contains(view.root)).toBe(false);
    expect(room.hidden).toBe(false);
    expect(document.querySelectorAll('[data-winter-screen]')).toHaveLength(0);
  });

  it('BACK leaves the boy where he was and saves the room as the screen', () => {
    const { state, view } = setup();
    view.root.querySelector<HTMLButtonElement>('button[data-action="back"]')!.click();
    expect(state.screen).toBe('room');
    expect(state.position).toEqual({ x: 100, y: 90 });
  });
});
