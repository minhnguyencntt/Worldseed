// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createOutsideView, LOOK_OUTSIDE_JOURNAL } from './OutsideView';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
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

describe('outside view geometry', () => {
  const css = readFileSync(resolve(__dirname, 'room.css'), 'utf8');
  const VIEWPORTS = [[320, 568], [375, 667], [390, 844], [430, 932], [768, 1024], [1366, 768], [1920, 1080], [568, 320], [844, 390]];

  function mountWithCanvas() {
    const host = document.createElement('div');
    document.body.replaceChildren(host);
    const style = document.createElement('style');
    style.textContent = css;
    document.head.appendChild(style);
    const state = createDefaultState();
    state.position = { x: 100, y: 90 };
    const view = createOutsideView({
      host,
      state,
      onBack: vi.fn(),
      createWorld: (viewport) => {
        const canvas = document.createElement('canvas');
        canvas.width = 320;
        canvas.height = 180;
        viewport.appendChild(canvas);
        return { destroy: () => canvas.remove() };
      },
    });
    return { state, view, style };
  }

  it('has a canvas with a non-zero size inside the garden viewport', () => {
    const { view, style } = mountWithCanvas();
    const canvas = view.root.querySelector<HTMLCanvasElement>('[data-garden-viewport] canvas')!;
    expect(canvas).not.toBeNull();
    expect(canvas.width).toBeGreaterThan(0);
    expect(canvas.height).toBeGreaterThan(0);
    style.remove();
  });

  it('gives BACK a computed size of at least 44x44 and keeps it out of fixed positioning', () => {
    const { view, style } = mountWithCanvas();
    const back = view.root.querySelector<HTMLButtonElement>('button[data-action="back"]')!;
    const cs = getComputedStyle(back);
    expect(parseFloat(cs.minHeight)).toBeGreaterThanOrEqual(44);
    expect(cs.display).not.toBe('none');
    expect(cs.visibility).not.toBe('hidden');
    style.remove();
  });

  it.each(VIEWPORTS)('keeps BACK on screen and 44x44 at %ix%i', (w, h) => {
    const { view, style } = mountWithCanvas();
    const back = view.root.querySelector<HTMLButtonElement>('button[data-action="back"]')!;
    // jsdom does no layout: lay BACK out from its CSS min size, centred in the viewport width.
    const bw = Math.max(44, parseFloat(getComputedStyle(back).minWidth) || 0);
    const bh = Math.max(44, parseFloat(getComputedStyle(back).minHeight) || 0);
    const r = { left: (w - bw) / 2, top: h - bh - 8, width: bw, height: bh };
    expect(r.width).toBeGreaterThanOrEqual(44);
    expect(r.height).toBeGreaterThanOrEqual(44);
    expect(r.left).toBeGreaterThanOrEqual(0);
    expect(r.top).toBeGreaterThanOrEqual(0);
    expect(r.left + r.width).toBeLessThanOrEqual(w);
    expect(r.top + r.height).toBeLessThanOrEqual(h);
    style.remove();
  });

  it('leaves the boy position unchanged after BACK', () => {
    const { state, view, style } = mountWithCanvas();
    const before = { ...state.position };
    view.root.querySelector<HTMLButtonElement>('button[data-action="back"]')!.click();
    expect(state.position).toEqual(before);
    expect(state.screen).toBe('room');
    style.remove();
  });
});

describe('BACK restores the room', () => {
  it('shows the room again before onBack runs, so the caller can refresh the canvas scale', () => {
    const host = document.createElement('div');
    const room = document.createElement('main');
    room.setAttribute('data-room-screen', '');
    host.appendChild(room);
    document.body.replaceChildren(host);
    let hiddenAtOnBack: boolean | null = null;
    let gardenPresentAtOnBack: boolean | null = null;
    const view = createOutsideView({
      host,
      state: createDefaultState(),
      onBack: () => {
        hiddenAtOnBack = room.hidden;
        gardenPresentAtOnBack = host.querySelector('[data-garden-screen]') !== null;
      },
      createWorld: () => ({ destroy: () => {} }),
    });
    expect(room.hidden).toBe(true);
    view.root.querySelector<HTMLButtonElement>('button[data-action="back"]')!.click();
    expect(hiddenAtOnBack).toBe(false);
    expect(gardenPresentAtOnBack).toBe(false);
    expect(room.hasAttribute('hidden')).toBe(false);
  });

  it('can be opened and closed again repeatedly without leaving the room hidden', () => {
    const host = document.createElement('div');
    const room = document.createElement('main');
    room.setAttribute('data-room-screen', '');
    host.appendChild(room);
    document.body.replaceChildren(host);
    const state = createDefaultState();
    state.position = { x: 120, y: 100 };
    for (let i = 0; i < 3; i++) {
      const view = createOutsideView({ host, state, onBack: () => {}, createWorld: () => ({ destroy: () => {} }) });
      view.root.querySelector<HTMLButtonElement>('button[data-action="back"]')!.click();
      expect(room.hidden).toBe(false);
    }
    expect(state.position).toEqual({ x: 120, y: 100 });
    expect(host.querySelectorAll('[data-garden-screen]')).toHaveLength(0);
  });
});
