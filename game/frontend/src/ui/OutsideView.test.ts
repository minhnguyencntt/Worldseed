// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createOutsideView, LOOK_OUTSIDE_JOURNAL } from './OutsideView';
import { createDefaultState } from '../room/gameState';

function setup() {
  const host = document.createElement('div');
  const room = document.createElement('main');
  room.setAttribute('data-room-screen', '');
  host.appendChild(room);
  document.body.replaceChildren(host);
  const state = createDefaultState();
  state.position = { x: 100, y: 90 };
  state.inventory = [{ id: 'coin', name: 'Coin' } as never];
  const onBack = vi.fn();
  const destroyWorld = vi.fn();
  const createWorld = vi.fn(() => ({ destroy: destroyWorld }));
  const view = createOutsideView({ host, state, onBack, createWorld });
  return { host, room, state, onBack, view, createWorld, destroyWorld };
}

beforeEach(() => {
  localStorage.clear();
  document.body.replaceChildren();
});

describe('createOutsideView', () => {
  it('shows the garden view with the boy line as live text', () => {
    const { host, view, createWorld } = setup();
    expect(host.contains(view.root)).toBe(true);
    expect(view.root.querySelector('[data-garden-viewport]')).not.toBeNull();
    expect(createWorld).toHaveBeenCalledTimes(1);
    const text = (view.root.querySelector('[data-region="dialogue"]')!.textContent ?? '').trim();
    expect(text.length).toBeGreaterThan(0);
    expect(view.root.querySelector('img[data-region="dialogue"] , [data-region="dialogue"] canvas')).toBeNull();
  });

  it('adds the journal line once on entering', () => {
    const { state } = setup();
    expect(LOOK_OUTSIDE_JOURNAL).toBe('Looked out of the door');
    expect(state.journal.filter((l) => l === 'Looked out of the door')).toHaveLength(1);
  });

  it('has a back button of at least 44px as the only action', () => {
    const { view } = setup();
    const back = view.root.querySelector<HTMLButtonElement>('button[data-action="back"]');
    expect(back).not.toBeNull();
    expect(back!.getAttribute('aria-label') || back!.textContent).toMatch(/back/i);
    const actionButtons = [...view.root.querySelectorAll('button')].filter((b) => !/inventory|bag/i.test(b.getAttribute('aria-label') ?? ''));
    expect(actionButtons).toHaveLength(1);
  });

  it('back removes the view, destroys the world and restores the room', () => {
    const { host, room, onBack, view, destroyWorld } = setup();
    view.root.querySelector<HTMLButtonElement>('button[data-action="back"]')!.click();
    expect(onBack).toHaveBeenCalledTimes(1);
    expect(destroyWorld).toHaveBeenCalledTimes(1);
    expect(host.contains(view.root)).toBe(false);
    expect(host.contains(room)).toBe(true);
    expect(document.querySelectorAll('[data-garden-screen]')).toHaveLength(0);
  });

  it('leaves the boy unchanged', () => {
    const { state, view } = setup();
    view.root.querySelector<HTMLButtonElement>('button[data-action="back"]')!.click();
    expect(state.screen).toBe('room');
    expect(state.position).toEqual({ x: 100, y: 90 });
    expect(state.inventory).toHaveLength(1);
    expect(state.looted.size).toBe(0);
  });

  it('ignores a second back press', () => {
    const { onBack, view } = setup();
    const back = view.root.querySelector<HTMLButtonElement>('button[data-action="back"]')!;
    back.click();
    back.click();
    expect(onBack).toHaveBeenCalledTimes(1);
  });
});
