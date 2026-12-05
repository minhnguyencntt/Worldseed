// @vitest-environment jsdom
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createMapPane, type MapPane } from './MapPane';

// Contract (MapPane.ts, createMapPane), a modal view opened from the Backpack like JourneyPane:
//  - createMapPane({ onClose? }) returns a MapPane { root, open(), close(), isOpen(), destroy() }.
//  - root is [data-map], role="dialog", aria-modal="true", style.zIndex "var(--z-L40)",
//    hidden until opened.
//  - Opened, it shows the places picture: an <img> whose src ends in art/map/places-map.png,
//    with a non-empty alt text.
//  - It names the four places as live text, one element each with [data-place], in this order:
//    Room, Garden, Winter garden, Village.
//  - CLOSE is button[data-action="close"], reads CLOSE, has an aria-label that names the map,
//    and is at least 44x44 CSS px in the stylesheets under src/ui.
//  - The root keeps pointer, touch and click events from reaching the room behind it.
//  - Escape closes it when open. It reserves the top-right HUD button row at the top of its
//    padding, as the Backpack does, so nothing it shows sits under the HUD buttons.

const uiDir = __dirname;
const uiCss = readdirSync(uiDir)
  .filter((f) => f.endsWith('.css'))
  .map((f) => readFileSync(join(uiDir, f), 'utf8').replace(/\/\*[\s\S]*?\*\//g, ''))
  .join('\n');

/**
 * Last declared value of `prop` in any ui stylesheet rule whose selector is one of the element's
 * classes. jsdom does not lay out the page, so the declared values are read from the CSS files.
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

/** Resolve a declared CSS length such as "44px" to px, or NaN if it is not a px length. */
function px(value: string): number {
  const m = /^(\d+(?:\.\d+)?)px$/.exec(value.trim());
  return m ? parseFloat(m[1]) : NaN;
}

const PLACES = ['room', 'garden', 'winter garden', 'village'];

// Every pane made in a test is destroyed afterwards, so no Escape listener leaks into the next test.
let panes: MapPane[] = [];

beforeEach(() => {
  document.body.replaceChildren();
});

afterEach(() => {
  for (const pane of panes) pane.destroy();
  panes = [];
});

function mount(onClose?: () => void) {
  const pane = createMapPane({ onClose });
  panes.push(pane);
  document.body.replaceChildren(pane.root);
  return pane;
}

const picture = (root: HTMLElement) => root.querySelector<HTMLImageElement>('img');
const places = (root: HTMLElement) => [...root.querySelectorAll<HTMLElement>('[data-place]')];
const closeBtn = (root: HTMLElement) => root.querySelector<HTMLButtonElement>('button[data-action="close"]');

describe('createMapPane', () => {
  it('is closed and hidden until opened', () => {
    const pane = mount();
    expect(pane.isOpen()).toBe(false);
    expect(pane.root.hidden).toBe(true);
    expect(pane.root.hasAttribute('data-map')).toBe(true);
  });

  it('is a modal dialog on the L40 layer', () => {
    const pane = mount();
    expect(pane.root.getAttribute('role')).toBe('dialog');
    expect(pane.root.getAttribute('aria-modal')).toBe('true');
    expect(pane.root.style.zIndex).toBe('var(--z-L40)');
  });

  it('shows the places picture when opened', () => {
    const pane = mount();
    pane.open();
    expect(pane.isOpen()).toBe(true);
    expect(pane.root.hidden).toBe(false);
    const img = picture(pane.root);
    expect(img).not.toBeNull();
    expect(img!.getAttribute('src') ?? '').toMatch(/art\/map\/places-map\.png$/);
    expect((img!.getAttribute('alt') ?? '').trim().length).toBeGreaterThan(0);
  });

  it('has the places picture file in the public art folder', () => {
    expect(existsSync(join(uiDir, '../../public/art/map/places-map.png'))).toBe(true);
  });

  it('names the four places as live text, in order', () => {
    const pane = mount();
    pane.open();
    const names = places(pane.root).map((el) => (el.textContent ?? '').trim().toLowerCase());
    expect(names).toEqual(PLACES);
  });

  it('draws each place name as its own text element, never as an image', () => {
    const pane = mount();
    pane.open();
    for (const el of places(pane.root)) {
      expect(el.tagName).not.toBe('IMG');
      expect(el.querySelector('img')).toBeNull();
      expect((el.textContent ?? '').trim().length).toBeGreaterThan(0);
    }
  });

  it('sets the place names in the game pixel font', () => {
    const pane = mount();
    expect(declaredFor(pane.root, 'font-family')).toMatch(/--font-pixel/);
  });

  it('lets long names wrap and never ellipsises or forces one line', () => {
    const pane = mount();
    expect(['anywhere', 'break-word']).toContain(declaredFor(pane.root, 'overflow-wrap'));
    expect(declaredFor(pane.root, 'white-space')).not.toBe('nowrap');
    expect(declaredFor(pane.root, 'text-overflow')).not.toBe('ellipsis');
  });

  it('scales the picture down to the screen width and keeps its pixels crisp', () => {
    const pane = mount();
    pane.open();
    const img = picture(pane.root)!;
    expect(img.className).not.toBe('');
    expect(declaredFor(img, 'max-width')).toBe('100%');
    expect(declaredFor(img, 'height')).toBe('auto');
    expect(declaredFor(img, 'image-rendering')).toBe('pixelated');
  });

  it('has a CLOSE button that names the map and is at least 44x44 CSS px', () => {
    const pane = mount();
    pane.open();
    const close = closeBtn(pane.root);
    expect(close).not.toBeNull();
    expect((close!.textContent ?? '').trim()).toBe('CLOSE');
    expect((close!.getAttribute('aria-label') ?? '').toLowerCase()).toContain('map');
    expect(px(declaredFor(close!, 'min-width'))).toBeGreaterThanOrEqual(44);
    expect(px(declaredFor(close!, 'min-height'))).toBeGreaterThanOrEqual(44);
  });

  it('closes with CLOSE, hides itself and tells the room once', () => {
    const onClose = vi.fn();
    const pane = mount(onClose);
    pane.open();
    closeBtn(pane.root)!.click();
    expect(pane.isOpen()).toBe(false);
    expect(pane.root.hidden).toBe(true);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('closes on Escape while open, once', () => {
    const onClose = vi.fn();
    const pane = mount(onClose);
    pane.open();
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    expect(pane.isOpen()).toBe(false);
    expect(pane.root.hidden).toBe(true);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('ignores Escape while closed', () => {
    const onClose = vi.fn();
    mount(onClose);
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    expect(onClose).not.toHaveBeenCalled();
  });

  it('does not let pointer, mouse, click or touch events reach the room behind it', () => {
    const behind = vi.fn();
    const types = ['pointerdown', 'pointerup', 'click', 'touchstart', 'mousedown'];
    for (const type of types) document.body.addEventListener(type, behind);
    const pane = mount();
    pane.open();
    for (const type of types) pane.root.dispatchEvent(new Event(type, { bubbles: true }));
    for (const type of types) document.body.removeEventListener(type, behind);
    expect(behind).not.toHaveBeenCalled();
  });

  it('reserves the top-right HUD button row at the top of the view, like the Backpack', () => {
    const pane = mount();
    const padTop = declaredFor(pane.root, 'padding-top');
    expect(padTop).toMatch(/--hud-button-size/);
    expect(padTop).toMatch(/--hud-button-inset/);
  });

  it('is laid over its whole screen, not in the page flow', () => {
    const pane = mount();
    expect(['absolute', 'fixed']).toContain(declaredFor(pane.root, 'position'));
  });

  it('after destroy, cannot be opened, handles no Escape and leaves the page', () => {
    const onClose = vi.fn();
    const pane = mount(onClose);
    pane.destroy();
    pane.open();
    expect(pane.isOpen()).toBe(false);
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    expect(onClose).not.toHaveBeenCalled();
    expect(document.body.contains(pane.root)).toBe(false);
  });
});
