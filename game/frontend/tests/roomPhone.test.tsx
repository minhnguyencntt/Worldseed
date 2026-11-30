import { act, cleanup, fireEvent, render } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// Phaser is an external dependency: stubbed with the constants the config reads.
vi.mock('phaser', () => ({
  default: { AUTO: 0, Scale: { FIT: 3, CENTER_BOTH: 1 } },
}));

// The game is a fake: only the scale size and the canvas rect the overlay reads are controlled.
const gameBox: { game: unknown } = { game: null };
vi.mock('../src/phaser/createGame', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../src/phaser/createGame')>();
  return { ...actual, createGame: vi.fn(() => gameBox.game) };
});
vi.mock('../src/runtime/sfx', () => ({ play: vi.fn() }));

import Phaser from 'phaser';
import { getSceneView } from '@game/engine/scene';
import { ObjectOverlay } from '../src/components/ObjectOverlay';
import { buildGameConfig, GAME_WIDTH, GAME_HEIGHT } from '../src/phaser/config';
import { scene, sceneSpec } from '../src/runtime/content';
import { ROOM_OBJECT_SIZES, hasSpriteSize, spriteBounds } from '../src/layout/roomLayout';
import { useGameStore } from '../src/store/gameStore';
import { useUiStore } from '../src/store/uiStore';

interface CanvasRect { left: number; top: number; width: number; height: number }

function fakeGame(display: { width: number; height: number }, rect: CanvasRect) {
  return {
    scale: { displaySize: display, on: vi.fn(), off: vi.fn() },
    canvas: {
      getBoundingClientRect: () => ({
        ...rect,
        right: rect.left + rect.width,
        bottom: rect.top + rect.height,
        x: rect.left,
        y: rect.top,
      }),
    },
  };
}

function setViewport(w: number, h: number) {
  Object.defineProperty(window, 'innerWidth', { configurable: true, value: w });
  Object.defineProperty(window, 'innerHeight', { configurable: true, value: h });
}

function hitElement(container: HTMLElement, id: string): HTMLElement | null {
  return container.querySelector<HTMLElement>(`[data-testid="object-hit-${id}"]`);
}

function rectOf(el: HTMLElement) {
  const left = parseFloat(el.style.left);
  const top = parseFloat(el.style.top);
  const width = parseFloat(el.style.width);
  const height = parseFloat(el.style.height);
  return { left, top, width, height, right: left + width, bottom: top + height };
}

function visibleObjects() {
  const state = useGameStore.getState().state!;
  const ids = new Set(getSceneView(state, scene).map((o) => o.id));
  return sceneSpec.objects.filter((o) => ids.has(o.id) && hasSpriteSize(o.asset));
}

const PHONE_CANVAS: CanvasRect = { left: 0, top: 56, width: 375, height: 211 };
const DESKTOP_CANVAS: CanvasRect = { left: 288, top: 207, width: 864, height: 486 };
const CONTAINERS = ['bookshelf', 'desk', 'toy-chest', 'wardrobe', 'backpack'];

describe('room on a phone', () => {
  beforeEach(() => {
    useGameStore.getState().hydrate();
    useGameStore.getState().setFocusedObject(null);
  });
  afterEach(() => {
    cleanup();
    useGameStore.getState().setFocusedObject(null);
    useUiStore.setState({ game: null });
  });

  it('buildGameConfig keeps pixelArt, roundPixels and Scale.FIT at 480x270', () => {
    const config = buildGameConfig(document.createElement('div'), []);
    expect(config.pixelArt).toBe(true);
    expect(config.roundPixels).toBe(true);
    expect(config.scale?.mode).toBe(Phaser.Scale.FIT);
    expect(config.width).toBe(480);
    expect(config.height).toBe(270);
    expect(GAME_WIDTH).toBe(480);
    expect(GAME_HEIGHT).toBe(270);
  });

  it('every visible object lies inside the canvas at 375x812', () => {
    setViewport(375, 812);
    gameBox.game = fakeGame({ width: 375, height: 211 }, PHONE_CANVAS);
    const { container } = render(<ObjectOverlay game={gameBox.game as never} />);
    const objects = visibleObjects();
    for (const needed of ['door', 'plant', 'backpack', 'toy-chest']) {
      expect(objects.map((o) => o.id)).toContain(needed);
    }
    for (const o of objects) {
      const el = hitElement(container, o.id);
      expect(el, `overlay element for ${o.id}`).not.toBeNull();
      const r = rectOf(el!);
      expect(r.left, `${o.id} left`).toBeGreaterThanOrEqual(PHONE_CANVAS.left);
      expect(r.top, `${o.id} top`).toBeGreaterThanOrEqual(PHONE_CANVAS.top);
      expect(r.right, `${o.id} right`).toBeLessThanOrEqual(PHONE_CANVAS.left + PHONE_CANVAS.width);
      expect(r.bottom, `${o.id} bottom`).toBeLessThanOrEqual(PHONE_CANVAS.top + PHONE_CANVAS.height);
    }
    const bed = hitElement(container, 'bed');
    expect(bed).not.toBeNull();
    expect(rectOf(bed!).left).toBeGreaterThanOrEqual(0);
  });

  it('container hit areas are at least 44x44 and open the action menu', () => {
    setViewport(375, 812);
    gameBox.game = fakeGame({ width: 375, height: 211 }, PHONE_CANVAS);
    const { container } = render(<ObjectOverlay game={gameBox.game as never} />);
    for (const id of [...CONTAINERS, 'door', 'plant']) {
      const el = hitElement(container, id);
      expect(el, `hit area for ${id}`).not.toBeNull();
      const r = rectOf(el!);
      expect(r.width, `${id} width`).toBeGreaterThanOrEqual(44);
      expect(r.height, `${id} height`).toBeGreaterThanOrEqual(44);
      expect(r.left).toBeGreaterThanOrEqual(PHONE_CANVAS.left);
      expect(r.top).toBeGreaterThanOrEqual(PHONE_CANVAS.top);
      expect(r.right).toBeLessThanOrEqual(PHONE_CANVAS.left + PHONE_CANVAS.width);
      expect(r.bottom).toBeLessThanOrEqual(PHONE_CANVAS.top + PHONE_CANVAS.height);
      act(() => { fireEvent.click(el!); });
      const menu = container.querySelector('[data-testid="object-actions"]');
      expect(menu, `action menu for ${id}`).not.toBeNull();
      const name = sceneSpec.objects.find((o) => o.id === id)!.name;
      expect(container.textContent).toContain(name.toUpperCase());
    }
  });

  it('desktop 1440x900 layout is unchanged', () => {
    setViewport(1440, 900);
    gameBox.game = fakeGame({ width: 864, height: 486 }, DESKTOP_CANVAS);
    const { container } = render(<ObjectOverlay game={gameBox.game as never} />);
    const k = 864 / 480;
    for (const o of visibleObjects()) {
      const el = hitElement(container, o.id);
      expect(el, `overlay element for ${o.id}`).not.toBeNull();
      const b = spriteBounds(o.position, { x: 0, y: 0 }, o.scale, ROOM_OBJECT_SIZES[o.asset]);
      const r = rectOf(el!);
      const MIN = 44;
      const rawW = b.width * k, rawH = b.height * k;
      const w = Math.min(Math.max(rawW, MIN), DESKTOP_CANVAS.width);
      const h = Math.min(Math.max(rawH, MIN), DESKTOP_CANVAS.height);
      const cx = DESKTOP_CANVAS.left + b.x * k + rawW / 2;
      const cy = DESKTOP_CANVAS.top + b.y * k + rawH / 2;
      const clamp = (v: number, lo: number, hi: number) => Math.min(Math.max(v, lo), hi);
      const left = clamp(cx - w / 2, DESKTOP_CANVAS.left, DESKTOP_CANVAS.left + DESKTOP_CANVAS.width - w);
      const top = clamp(cy - h / 2, DESKTOP_CANVAS.top, DESKTOP_CANVAS.top + DESKTOP_CANVAS.height - h);
      expect(r.left, `${o.id} left`).toBeCloseTo(left, 1);
      expect(r.top, `${o.id} top`).toBeCloseTo(top, 1);
      expect(r.width, `${o.id} width`).toBeCloseTo(w, 1);
      expect(r.height, `${o.id} height`).toBeCloseTo(h, 1);
      if (rawW >= MIN && rawH >= MIN) {
        expect(r.left, `${o.id} raw left`).toBeCloseTo(DESKTOP_CANVAS.left + b.x * k, 1);
        expect(r.top, `${o.id} raw top`).toBeCloseTo(DESKTOP_CANVAS.top + b.y * k, 1);
        expect(r.width, `${o.id} raw width`).toBeCloseTo(rawW, 1);
        expect(r.height, `${o.id} raw height`).toBeCloseTo(rawH, 1);
      }
    }
  });
});
