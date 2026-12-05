// @vitest-environment jsdom
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createInventoryPane, type InventoryPane } from './InventoryPane';
import { createDefaultState, type GameState } from '../room/gameState';
import { MAP_ITEM } from '../room/items';
import { MAP_MARK_NOTE } from '../room/interactions';

// Contract (the green mark on the map, and its close-up), reached from the Backpack the way the
// player reaches it: Backpack -> map row -> map view -> green mark -> close-up.
//  - The map view ([data-map], see MapPane.ts) shows one green mark: a <button> with
//    [data-map-mark], an accessible name (aria-label), and an <img> whose src ends in
//    art/map-mark.png. It sits inside the map picture's own frame, not in the page flow beside
//    it, so it scales with the picture: its parent is positioned, the picture is inside that
//    parent, and the mark is absolutely positioned at left/top percentages of that frame.
//  - The mark is a touch target of at least 44x44 CSS px (min-width/min-height or width/height).
//  - A tap (touch or mouse: pointer events then click) on the mark opens the close-up, a view
//    with [data-map-closeup] inside the map. It shows the destination picture (an <img> whose
//    src ends in art/map-destination.webp, with alt text), the boy's line
//    "THE GREEN MARK IS THE OLD SEED TREE, WAY AT THE END OF THE LONG ROAD.", and a BACK button
//    (button[data-action="back"], text BACK, at least 44x44 CSS px).
//  - The first tap records the discovery through followMapMark: state.mapMarkFollowed is true and
//    MAP_MARK_NOTE is journaled once. Tapping again changes nothing.
//  - BACK hides the close-up (or removes it) and shows the map again. The Backpack stays open.
//  - The close-up reserves the top-right HUD button row at the top of its padding, as the map does.
//  - Taps on the mark and BACK never reach the room behind the Backpack.
//  - CLOSE on the map, Escape, and closing or destroying the Backpack leave no close-up shown.
//    Reopening the map afterwards shows the map alone.

const uiDir = __dirname;
const uiCss = readdirSync(uiDir)
  .filter((f) => f.endsWith('.css'))
  .map((f) => readFileSync(join(uiDir, f), 'utf8').replace(/\/\*[\s\S]*?\*\//g, ''))
  .join('\n');

/**
 * Last declared value of `prop` in any ui stylesheet rule whose selector is one of the element's
 * classes. jsdom does not lay out the page, so declared values are read from the CSS files.
 */
function declaredFor(el: Element, prop: string): string {
  const classes = Array.from(el.classList).map((c) => `.${c}`);
  const out: string[] = [];
  for (const m of uiCss.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    const sels = m[1].split(',').map((s) => s.trim());
    if (!sels.some((s) => classes.includes(s))) continue;
    const d = new RegExp(`(?:^|[;\\s])${prop}\\s*:\\s*([^;]+)`).exec(m[2]);
    if (d) out.push(d[1].trim());
  }
  return out[out.length - 1] ?? '';
}

/** A declared value: an inline style first, then the stylesheets. */
function valueOf(el: HTMLElement, prop: string): string {
  return el.style.getPropertyValue(prop).trim() || declaredFor(el, prop);
}

/** A declared CSS length such as "44px" in px, or NaN if it is not a px length. */
function px(value: string): number {
  const m = /^(\d+(?:\.\d+)?)px$/.exec(value.trim());
  return m ? parseFloat(m[1]) : NaN;
}

/** A declared CSS percentage such as "62%" as a number, or NaN. */
function pct(value: string): number {
  const m = /^(\d+(?:\.\d+)?)%$/.exec(value.trim());
  return m ? parseFloat(m[1]) : NaN;
}

/** The largest declared px size among min-width/width (or min-height/height), or NaN if none. */
function touchSize(el: HTMLElement, axis: 'width' | 'height'): number {
  const sizes = [px(valueOf(el, `min-${axis}`)), px(valueOf(el, axis))].filter((n) => !Number.isNaN(n));
  return sizes.length ? Math.max(...sizes) : NaN;
}

let state: GameState;
// Every pane made in a test is destroyed afterwards, so no Escape listener or view leaks into the next test.
let panes: InventoryPane[] = [];

const mapView = () => document.querySelector<HTMLElement>('[data-map]');
const mapRow = (root: HTMLElement) => root.querySelector<HTMLElement>('[data-item="map"]');
const mapMark = () => mapView()?.querySelector<HTMLElement>('[data-map-mark]') ?? null;
const closeup = () => document.querySelector<HTMLElement>('[data-map-closeup]');
const closeupBack = () => closeup()?.querySelector<HTMLButtonElement>('button[data-action="back"]') ?? null;
const mapClose = () => mapView()?.querySelector<HTMLButtonElement>('button[data-action="close"]') ?? null;
const countOfNote = () => state.journal.filter((line) => line === MAP_MARK_NOTE).length;

/** The close-up is shown when it is in the page and no part of it is hidden. */
function closeupShown(): boolean {
  const el = closeup();
  return !!el && el.isConnected && el.closest('[hidden]') === null;
}

function mount(onClose?: () => void): InventoryPane {
  const pane = createInventoryPane({ state, onClose });
  panes.push(pane);
  document.body.replaceChildren(pane.root);
  return pane;
}

/** A tap as the browser sends it: touch and pointer events, then the click. */
function tap(el: HTMLElement) {
  for (const type of ['touchstart', 'pointerdown', 'touchend', 'pointerup']) {
    el.dispatchEvent(new Event(type, { bubbles: true, cancelable: true }));
  }
  el.click();
}

function pressEscape() {
  document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
}

/** Backpack open, map opened from its row, so the map view is showing. */
function openMapFromBackpack(onClose?: () => void): InventoryPane {
  const pane = mount(onClose);
  pane.open();
  mapRow(pane.root)!.click();
  return pane;
}

beforeEach(() => {
  document.body.replaceChildren();
  state = createDefaultState();
  state.inventory = [{ ...MAP_ITEM }];
  state.journal = [];
});

afterEach(() => {
  for (const pane of panes) pane.destroy();
  panes = [];
  document.querySelectorAll('[data-map], [data-map-closeup]').forEach((el) => el.remove());
});

describe('the green mark on the map', () => {
  it('is a button on the map view, with an accessible name and the map mark picture', () => {
    const pane = openMapFromBackpack();
    const mark = mapMark();
    expect(mark).not.toBeNull();
    expect(mark!.tagName).toBe('BUTTON');
    expect((mark!.getAttribute('aria-label') ?? '').trim().length).toBeGreaterThan(0);
    expect(mark!.closest('[data-map]')).toBe(mapView());
    const img = mark!.querySelector<HTMLImageElement>('img');
    expect(img).not.toBeNull();
    expect(img!.getAttribute('src') ?? '').toMatch(/art\/map-mark\.png$/);
    expect(pane.isOpen()).toBe(true);
  });

  it('is visible while the map is open', () => {
    openMapFromBackpack();
    const mark = mapMark()!;
    expect(mapView()!.hidden).toBe(false);
    expect(mark.closest('[hidden]')).toBeNull();
  });

  it('has the map mark picture file in the public art folder', () => {
    expect(existsSync(join(uiDir, '../../public/art/map-mark.png'))).toBe(true);
  });

  it('is a touch target of at least 44x44 CSS px', () => {
    openMapFromBackpack();
    const mark = mapMark()!;
    expect(touchSize(mark, 'width')).toBeGreaterThanOrEqual(44);
    expect(touchSize(mark, 'height')).toBeGreaterThanOrEqual(44);
  });

  it('is anchored to the map picture: a positioned frame holds both, and the mark scales with it', () => {
    openMapFromBackpack();
    const mark = mapMark()!;
    const frame = mark.parentElement!;
    const picture = mapView()!.querySelector<HTMLImageElement>('img.map__picture');
    expect(picture).not.toBeNull();
    expect(frame.contains(picture!)).toBe(true);
    expect(['relative', 'absolute']).toContain(valueOf(frame, 'position'));
    expect(valueOf(mark, 'position')).toBe('absolute');
  });

  it('sits at percentage positions inside the picture frame, not at fixed pixels', () => {
    openMapFromBackpack();
    const mark = mapMark()!;
    const left = pct(valueOf(mark, 'left'));
    const top = pct(valueOf(mark, 'top'));
    expect(left).toBeGreaterThanOrEqual(0);
    expect(left).toBeLessThan(100);
    expect(top).toBeGreaterThanOrEqual(0);
    expect(top).toBeLessThan(100);
  });
});

describe('tapping the green mark', () => {
  it('opens the close-up with a touch-style tap, from the map', () => {
    openMapFromBackpack();
    expect(closeupShown()).toBe(false);
    tap(mapMark()!);
    expect(closeupShown()).toBe(true);
  });

  it('opens the close-up with a mouse click on the mark', () => {
    openMapFromBackpack();
    mapMark()!.click();
    expect(closeupShown()).toBe(true);
  });

  it('shows the destination picture, with alt text', () => {
    openMapFromBackpack();
    tap(mapMark()!);
    const img = closeup()!.querySelector<HTMLImageElement>('img');
    expect(img).not.toBeNull();
    expect(img!.getAttribute('src') ?? '').toMatch(/art\/map-destination\.webp$/);
    expect((img!.getAttribute('alt') ?? '').trim().length).toBeGreaterThan(0);
  });

  it('has the destination picture file in the public art folder', () => {
    expect(existsSync(join(uiDir, '../../public/art/map-destination.webp'))).toBe(true);
  });

  it('shows the boy line as live text, exactly', () => {
    openMapFromBackpack();
    tap(mapMark()!);
    const text = (closeup()!.textContent ?? '').replace(/\s+/g, ' ').trim();
    expect(text).toContain('THE GREEN MARK IS THE OLD SEED TREE, WAY AT THE END OF THE LONG ROAD.');
  });

  it('shows a BACK button of at least 44x44 CSS px', () => {
    openMapFromBackpack();
    tap(mapMark()!);
    const back = closeupBack();
    expect(back).not.toBeNull();
    expect((back!.textContent ?? '').trim()).toBe('BACK');
    expect(touchSize(back!, 'width')).toBeGreaterThanOrEqual(44);
    expect(touchSize(back!, 'height')).toBeGreaterThanOrEqual(44);
  });

  it('reserves the top-right HUD button row at the top of the close-up', () => {
    openMapFromBackpack();
    tap(mapMark()!);
    const padTop = valueOf(closeup()!, 'padding-top');
    expect(padTop).toMatch(/--hud-button-size/);
    expect(padTop).toMatch(/--hud-button-inset/);
  });

  it('records the discovery once, through the map mark interaction', () => {
    openMapFromBackpack();
    expect(state.mapMarkFollowed).toBe(false);
    expect(countOfNote()).toBe(0);
    tap(mapMark()!);
    expect(state.mapMarkFollowed).toBe(true);
    expect(countOfNote()).toBe(1);
  });

  it('does not record the discovery again on a later tap', () => {
    openMapFromBackpack();
    tap(mapMark()!);
    closeupBack()!.click();
    tap(mapMark()!);
    tap(mapMark()!);
    expect(state.mapMarkFollowed).toBe(true);
    expect(countOfNote()).toBe(1);
  });

  it('does not let the tap reach the room behind the Backpack', () => {
    const behind = vi.fn();
    const types = ['pointerdown', 'pointerup', 'click', 'touchstart', 'touchend'];
    for (const type of types) document.body.addEventListener(type, behind);
    openMapFromBackpack();
    behind.mockClear();
    tap(mapMark()!);
    for (const type of types) document.body.removeEventListener(type, behind);
    expect(behind).not.toHaveBeenCalled();
  });
});

describe('BACK on the close-up', () => {
  it('shows the map again, with the Backpack still open and the map still in it', () => {
    const pane = openMapFromBackpack();
    tap(mapMark()!);
    tap(closeupBack()!);
    expect(closeupShown()).toBe(false);
    expect(mapView()!.hidden).toBe(false);
    expect(mapMark()).not.toBeNull();
    expect(pane.isOpen()).toBe(true);
    expect(mapRow(pane.root)).not.toBeNull();
  });

  it('lets the mark open the close-up again, with one close-up only', () => {
    openMapFromBackpack();
    tap(mapMark()!);
    tap(closeupBack()!);
    tap(mapMark()!);
    expect(closeupShown()).toBe(true);
    expect(document.querySelectorAll('[data-map-closeup]').length).toBeLessThanOrEqual(1);
  });

  it('does not let the BACK tap reach the room behind the Backpack', () => {
    const behind = vi.fn();
    openMapFromBackpack();
    tap(mapMark()!);
    document.body.addEventListener('click', behind);
    tap(closeupBack()!);
    document.body.removeEventListener('click', behind);
    expect(behind).not.toHaveBeenCalled();
  });
});

describe('closing leaves no close-up behind', () => {
  it('CLOSE on the map, after BACK, closes the map and leaves no close-up shown', () => {
    const onClose = vi.fn();
    const pane = openMapFromBackpack(onClose);
    tap(mapMark()!);
    tap(closeupBack()!);
    mapClose()!.click();
    expect(mapView()!.hidden).toBe(true);
    expect(closeupShown()).toBe(false);
    expect(pane.isOpen()).toBe(true);
    expect(onClose).not.toHaveBeenCalled();
  });

  it('Escape while the close-up is showing closes the map and leaves no close-up shown', () => {
    const onClose = vi.fn();
    const pane = openMapFromBackpack(onClose);
    tap(mapMark()!);
    expect(closeupShown()).toBe(true);
    pressEscape();
    expect(mapView()!.hidden).toBe(true);
    expect(closeupShown()).toBe(false);
    expect(pane.isOpen()).toBe(true);
    expect(onClose).not.toHaveBeenCalled();
  });

  it('after the map is closed, reopening the map shows the map alone', () => {
    const pane = openMapFromBackpack();
    tap(mapMark()!);
    tap(closeupBack()!);
    mapClose()!.click();
    mapRow(pane.root)!.click();
    expect(mapView()!.hidden).toBe(false);
    expect(closeupShown()).toBe(false);
    expect(mapMark()).not.toBeNull();
  });

  it('closing the Backpack with its own CLOSE, after the close-up, closes it once and leaves no close-up shown', () => {
    const onClose = vi.fn();
    const pane = openMapFromBackpack(onClose);
    tap(mapMark()!);
    tap(closeupBack()!);
    mapClose()!.click();
    pane.root.querySelector<HTMLButtonElement>('button[data-action="close"]')!.click();
    expect(pane.isOpen()).toBe(false);
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(closeupShown()).toBe(false);
  });

  it('destroying the Backpack while the close-up is showing removes the close-up from the page', () => {
    const pane = openMapFromBackpack();
    tap(mapMark()!);
    expect(closeup()).not.toBeNull();
    pane.destroy();
    expect(closeup()).toBeNull();
    expect(mapView()).toBeNull();
  });
});
