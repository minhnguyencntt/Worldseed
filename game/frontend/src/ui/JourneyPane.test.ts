// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import tokensCss from './tokens.css?raw';
import roomCss from './room.css?raw';
import { createJourneyPane } from './JourneyPane';
import { createDefaultState, type GameState } from '../room/gameState';

let state: GameState;

// Read the stylesheet from disk (comments stripped) so the declared-value checks do not
// depend on how the bundler transforms the ?raw import.
const roomCssSource = readFileSync(resolve(process.cwd(), 'src/ui/room.css'), 'utf8').replace(
  /\/\*[\s\S]*?\*\//g,
  '',
);

function mount(onClose?: () => void) {
  document.head.replaceChildren();
  const style = document.createElement('style');
  style.textContent = `${tokensCss}\n${roomCss}`;
  document.head.appendChild(style);
  const pane = createJourneyPane({ state, onClose });
  document.body.replaceChildren(pane.root);
  return pane;
}
const entries = (root: HTMLElement) => [...root.querySelectorAll<HTMLElement>('[data-entry]')];
const closeBtn = (root: HTMLElement) => root.querySelector<HTMLButtonElement>('button[data-action="close"]')!;

/** Resolve a computed CSS length such as "44px" to px, or NaN if unknown. */
function px(value: string): number {
  const m = /^(\d+(?:\.\d+)?)px$/.exec(value.trim());
  return m ? parseFloat(m[1]) : NaN;
}

/**
 * Declared value of `prop` in the room.css rule(s) whose selector list includes `selector`.
 * jsdom's getComputedStyle drops properties it does not implement (min-width, overflow-y,
 * overflow-wrap: anywhere), so these are read from the stylesheet source.
 */
function declared(selector: string, prop: string): string {
  const out: string[] = [];
  const ruleRe = /([^{}]+)\{([^{}]*)\}/g;
  for (const m of roomCssSource.matchAll(ruleRe)) {
    const sels = m[1].split(',').map((s) => s.trim());
    if (!sels.includes(selector)) continue;
    const d = new RegExp(`(?:^|[;\\s])${prop}\\s*:\\s*([^;]+)`).exec(m[2]);
    if (d) out.push(d[1].trim());
  }
  return out[out.length - 1] ?? '';
}

beforeEach(() => {
  state = createDefaultState();
  state.journal.push('Woke up in the room', 'Inspected the bed', 'Searched the wardrobe', 'Took the Travel Cloak');
});

describe('createJourneyPane', () => {
  it('is closed and lists nothing until opened', () => {
    const pane = mount();
    expect(pane.isOpen()).toBe(false);
    expect(pane.root.hidden).toBe(true);
    expect(entries(pane.root)).toHaveLength(0);
  });

  it('lists every journal entry in order when opened', () => {
    const pane = mount();
    pane.open();
    expect(pane.isOpen()).toBe(true);
    expect(pane.root.hidden).toBe(false);
    const list = entries(pane.root);
    expect(list.map((e) => e.textContent)).toEqual(state.journal);
    const scroll = pane.root.querySelector<HTMLElement>('[data-scroll]')!;
    list.forEach((e) => expect(scroll.contains(e)).toBe(true));
  });

  it('keeps long entries whole and wraps them', () => {
    const long = 'A very long journal entry '.repeat(40).trim();
    const unbroken = 'x'.repeat(300);
    state.journal.push(long, unbroken);
    const pane = mount();
    pane.open();
    const list = entries(pane.root);
    expect(list[list.length - 2].textContent).toBe(long);
    expect(list[list.length - 1].textContent).toBe(unbroken);
    expect(list[list.length - 1].className).toBe('journey__entry');
    expect(declared('.journey__entry', 'overflow-wrap')).toBe('anywhere');
    expect(declared('.journey__entry', 'text-overflow')).not.toBe('ellipsis');
    expect(declared('.journey__entry', 'white-space')).not.toBe('nowrap');
  });

  it('shows entries added since the last opening', () => {
    const pane = mount();
    pane.open();
    pane.close();
    state.journal.push('Walked to the door');
    pane.open();
    const list = entries(pane.root);
    expect(list[list.length - 1].textContent).toBe('Walked to the door');
  });

  it('has a labelled close control of at least 44x44px', () => {
    const pane = mount();
    pane.open();
    const btn = closeBtn(pane.root);
    expect(btn).not.toBeNull();
    expect(btn.getAttribute('aria-label')).toBeTruthy();
    expect(btn.className).toBe('journey__close');
    expect(px(declared('.journey__close', 'min-width'))).toBeGreaterThanOrEqual(44);
    expect(px(declared('.journey__close', 'min-height'))).toBeGreaterThanOrEqual(44);
  });

  it('scrolls inside itself with its own overflow', () => {
    const pane = mount();
    pane.open();
    const scroll = pane.root.querySelector<HTMLElement>('[data-scroll]')!;
    expect(scroll.className).toBe('journey__scroll');
    expect(['auto', 'scroll']).toContain(declared('.journey__scroll', 'overflow-y'));
  });

  it('is a modal dialog on the L40 layer', () => {
    const pane = mount();
    expect(pane.root.getAttribute('role')).toBe('dialog');
    expect(pane.root.getAttribute('aria-modal')).toBe('true');
    expect(pane.root.style.zIndex).toBe('var(--z-L40)');
  });

  it('closing hides the pane and tells the room', () => {
    const onClose = vi.fn();
    const pane = mount(onClose);
    pane.open();
    closeBtn(pane.root).click();
    expect(pane.isOpen()).toBe(false);
    expect(pane.root.hidden).toBe(true);
    expect(getComputedStyle(pane.root).display).toBe('none');
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('closes on Escape', () => {
    const onClose = vi.fn();
    const pane = mount(onClose);
    pane.open();
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    expect(pane.isOpen()).toBe(false);
    expect(pane.root.hidden).toBe(true);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('does not let pointer events reach the room behind it', () => {
    const behind = vi.fn();
    document.body.addEventListener('pointerdown', behind);
    const pane = mount();
    pane.open();
    pane.root.dispatchEvent(new Event('pointerdown', { bubbles: true }));
    document.body.removeEventListener('pointerdown', behind);
    expect(behind).not.toHaveBeenCalled();
  });

  it('ignores open and Escape after destroy', () => {
    const onClose = vi.fn();
    const pane = mount(onClose);
    pane.destroy();
    pane.open();
    expect(pane.isOpen()).toBe(false);
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    expect(onClose).not.toHaveBeenCalled();
  });
});

// Contract (the quest chain in the Journey Log):
//  - The three quests show in order, each with what to do, its coin reward (2, 3, 3) and one
//    status: done, current (the first unfinished one) or upcoming.
//  - The chain shows on a new game, even with an empty journal.
//  - Quest 1 is "water the planted seed", quest 2 "take the map from under the bed", quest 3
//    "ask the neighbour about the long road".
//  - At 320x568 and 568x320 the quest text is reachable inside the pane's own scroll area, wraps,
//    keeps the body font size, and the pane still clears the top-right HUD button row.

const quests = (root: HTMLElement) => [...root.querySelectorAll<HTMLElement>('[data-quest]')];
const STATUS_WORDS = ['done', 'current', 'upcoming'] as const;

/** The one status word shown on a quest row, lower-cased. Fails if none or several are shown. */
function statusOf(el: HTMLElement): string {
  const text = el.textContent ?? '';
  const found = STATUS_WORDS.filter((word) => new RegExp(`\\b${word}\\b`, 'i').test(text));
  expect(found).toHaveLength(1);
  return found[0];
}

/** The coin reward shown on a quest row, as a number. */
function coinsOf(el: HTMLElement): number {
  const m = /(\d+)\s*coins?\b/i.exec(el.textContent ?? '');
  return m ? Number(m[1]) : NaN;
}

const statuses = (root: HTMLElement) => quests(root).map(statusOf);
const rewards = (root: HTMLElement) => quests(root).map(coinsOf);

/** A `--token: 16px` value from tokens.css, or NaN. */
function tokenPx(name: string): number {
  const m = new RegExp(`--${name}:\\s*(\\d+(?:\\.\\d+)?)px`).exec(tokensCss);
  return m ? parseFloat(m[1]) : NaN;
}

/** Font size in px for a selector, following a var(--token) reference when one is declared. */
function fontSizePx(selector: string): number {
  const value = declared(selector, 'font-size');
  const token = /^var\(--([\w-]+)\)$/.exec(value);
  return token ? tokenPx(token[1]) : px(value);
}

describe('quest chain in the journey log', () => {
  it('shows three quests in order on a new game, with quest 1 current', () => {
    state.journal = [];
    const pane = mount();
    pane.open();
    const rows = quests(pane.root);
    expect(rows).toHaveLength(3);
    expect(statuses(pane.root)).toEqual(['current', 'upcoming', 'upcoming']);
    expect(rewards(pane.root)).toEqual([2, 3, 3]);
  });

  it('gives each quest its instruction, in order', () => {
    const pane = mount();
    pane.open();
    const [water, bed, neighbour] = quests(pane.root).map((el) => el.textContent ?? '');
    expect(water).toMatch(/water/i);
    expect(bed).toMatch(/bed/i);
    expect(neighbour).toMatch(/neighbou?r/i);
  });

  it('shows quest 1 done and quest 2 current once quest 1 is done', () => {
    state.watered = true;
    const pane = mount();
    pane.open();
    expect(statuses(pane.root)).toEqual(['done', 'current', 'upcoming']);
    expect(rewards(pane.root)).toEqual([2, 3, 3]);
  });

  it('shows all three quests done once all are done', () => {
    state.watered = true;
    state.lookedUnder.add('bed');
    state.askedAboutRoad = true;
    const pane = mount();
    pane.open();
    expect(statuses(pane.root)).toEqual(['done', 'done', 'done']);
    expect(rewards(pane.root)).toEqual([2, 3, 3]);
  });

  it('shows the status as of the last opening', () => {
    const pane = mount();
    pane.open();
    pane.close();
    state.watered = true;
    pane.open();
    expect(statuses(pane.root)).toEqual(['done', 'current', 'upcoming']);
  });

  it('keeps the quest rows inside the pane scroll area', () => {
    const pane = mount();
    pane.open();
    const scroll = pane.root.querySelector<HTMLElement>('[data-scroll]')!;
    quests(pane.root).forEach((el) => expect(scroll.contains(el)).toBe(true));
  });

  it('wraps quest text at 16px or larger with no fixed height and no nowrap', () => {
    expect(fontSizePx('.journey__quest')).toBeGreaterThanOrEqual(16);
    expect(declared('.journey__quest', 'overflow-wrap')).toBe('anywhere');
    expect(declared('.journey__quest', 'white-space')).not.toBe('nowrap');
    expect(declared('.journey__quest', 'text-overflow')).not.toBe('ellipsis');
    const height = declared('.journey__quest', 'height');
    expect(height === '' || height === 'auto').toBe(true);
  });

  it('keeps the pane head clear of the top-right HUD button row', () => {
    const padding = declared('.journey', 'padding-top');
    expect(padding).toContain('var(--hud-button-size)');
    expect(padding).toContain('var(--hud-button-inset)');
  });
});
