// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createVisitorDiary } from './visitorDiary';
import type { DiaryEntry } from '../room/visitor';

// Read the stylesheets from disk (comments stripped) so the declared-value checks do not
// depend on how the bundler transforms a ?raw import (it came back empty under vitest). jsdom has
// no layout, so the viewport rules (no overflow, STOP on screen, 44px targets) are checked as the
// declared CSS values.
const tokensCss = readFileSync(resolve(process.cwd(), 'src/ui/tokens.css'), 'utf8').replace(
  /\/\*[\s\S]*?\*\//g,
  '',
);
const diaryCss = readFileSync(resolve(process.cwd(), 'src/ui/visitorDiary.css'), 'utf8').replace(
  /\/\*[\s\S]*?\*\//g,
  '',
);

function mount(onStop = vi.fn()) {
  document.head.replaceChildren();
  const style = document.createElement('style');
  style.textContent = `${tokensCss}\n${diaryCss}`;
  document.head.appendChild(style);
  const diary = createVisitorDiary({ onStop });
  document.body.replaceChildren(diary.root);
  return { diary, onStop };
}

/** One attempt by the visitor. `n` makes each result distinct and in a known order. */
function attempt(n: number, overrides: Partial<DiaryEntry> = {}): DiaryEntry {
  return {
    objectId: 'wardrobe',
    action: 'search',
    result: `Attempt ${n}: the boy searched the old wardrobe and found a folded blanket.`,
    items: [],
    empty: false,
    remark: null,
    ...overrides,
  };
}

/** A long attempt, like the ones a visitor writes after many actions. */
function longAttempt(n: number): DiaryEntry {
  return attempt(n, {
    result: `Attempt ${n}: ${'The boy looked under the bed, lifted the rug and tried the drawer again. '.repeat(3).trim()}`,
    remark: 'Nothing here, so he tried the next thing on the list and wrote it down carefully.',
    empty: true,
  });
}

const entriesOf = (root: HTMLElement) => [...root.querySelectorAll<HTMLElement>('[data-entry]')];
const scrollOf = (root: HTMLElement) => root.querySelector<HTMLElement>('[data-scroll]')!;
const stopOf = (root: HTMLElement) => root.querySelector<HTMLButtonElement>('button[data-action="stop"]')!;

/** Resolve a computed CSS length such as "44px" to px, or NaN if unknown. */
function px(value: string): number {
  const m = /^(\d+(?:\.\d+)?)px$/.exec(value.trim());
  return m ? parseFloat(m[1]) : NaN;
}

/**
 * Declared value of `prop` in the visitorDiary.css rule(s) whose selector list includes `selector`.
 * jsdom's getComputedStyle drops properties it does not implement (min-width, overflow-y,
 * overflow-wrap: anywhere), so these are read from the stylesheet source.
 */
function declared(selector: string, prop: string): string {
  const out: string[] = [];
  const ruleRe = /([^{}]+)\{([^{}]*)\}/g;
  for (const m of diaryCss.matchAll(ruleRe)) {
    const sels = m[1].split(',').map((s) => s.trim());
    if (!sels.includes(selector)) continue;
    const d = new RegExp(`(?:^|[;\\s])${prop}\\s*:\\s*([^;]+)`).exec(m[2]);
    if (d) out.push(d[1].trim());
  }
  return out[out.length - 1] ?? '';
}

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

beforeEach(() => {
  document.body.replaceChildren();
});

describe('createVisitorDiary', () => {
  it('lists nothing before entries are appended, and is shown after show()', () => {
    const { diary } = mount();
    diary.show();
    expect(diary.root.hidden).toBe(false);
    expect(getComputedStyle(diary.root).display).not.toBe('none');
    expect(entriesOf(diary.root)).toHaveLength(0);
  });

  it('lists each attempt with its result and its remark, in order', () => {
    const { diary } = mount();
    diary.show();
    diary.append(attempt(1));
    diary.append(attempt(2, { remark: 'Nothing useful in the drawer.', empty: true }));
    diary.append(attempt(3));
    const list = entriesOf(diary.root);
    expect(list).toHaveLength(3);
    expect(list[0].textContent).toContain('Attempt 1');
    expect(list[1].textContent).toContain('Attempt 2');
    expect(list[1].textContent).toContain('Nothing useful in the drawer.');
    expect(list[2].textContent).toContain('Attempt 3');
  });

  it('keeps long entries whole and wraps them instead of cutting them off', () => {
    const long = 'A very long visitor note '.repeat(40).trim();
    const unbroken = 'x'.repeat(300);
    const { diary } = mount();
    diary.show();
    diary.append(attempt(1, { result: long }));
    diary.append(attempt(2, { result: unbroken }));
    const list = entriesOf(diary.root);
    expect(list[0].textContent).toContain(long);
    expect(list[1].textContent).toContain(unbroken);
    expect(declared('.visitor-diary__entry', 'overflow-wrap')).toBe('anywhere');
    expect(declared('.visitor-diary__entry', 'text-overflow')).not.toBe('ellipsis');
    expect(declared('.visitor-diary__entry', 'white-space')).not.toBe('nowrap');
  });

  it('keeps the body font size on entries', () => {
    const { diary } = mount();
    diary.show();
    diary.append(attempt(1));
    expect(fontSizePx('.visitor-diary__entry')).toBeGreaterThanOrEqual(16);
  });

  it('shows twelve long entries and keeps every one reachable inside the scroll area (320x568 and 568x320)', () => {
    const { diary } = mount();
    diary.show();
    for (let n = 1; n <= 12; n++) diary.append(longAttempt(n));
    const list = entriesOf(diary.root);
    expect(list).toHaveLength(12);
    const scroll = scrollOf(diary.root);
    expect(scroll).not.toBeNull();
    list.forEach((e, i) => {
      expect(scroll.contains(e)).toBe(true);
      expect(e.textContent).toContain(`Attempt ${i + 1}:`);
    });
    expect(['auto', 'scroll']).toContain(declared('.visitor-diary__scroll', 'overflow-y'));
    expect(px(declared('.visitor-diary__scroll', 'min-height'))).toBe(0);
  });

  it('has no horizontal overflow: the scroll area clips sideways and only one area scrolls', () => {
    const { diary } = mount();
    diary.show();
    diary.append(longAttempt(1));
    expect(['hidden', 'clip']).toContain(declared('.visitor-diary__scroll', 'overflow-x'));
    expect(['auto', 'scroll']).not.toContain(declared('.visitor-diary', 'overflow-y'));
    expect(['auto', 'scroll']).not.toContain(declared('.visitor-diary__panel', 'overflow-y'));
    expect(['auto', 'scroll']).not.toContain(declared('.visitor-diary__panel', 'overflow-x'));
  });

  it('reserves the top-right HUD button row so the panel does not cover it', () => {
    const { diary } = mount();
    diary.show();
    expect(declared('.visitor-diary', 'padding-top')).toMatch(/hud-button-size/);
    expect(declared('.visitor-diary', 'padding-top')).toMatch(/hud-button-inset/);
  });

  it('keeps STOP outside the scroll area, labelled STOP, and at least 44x44px', () => {
    const { diary } = mount();
    diary.show();
    for (let n = 1; n <= 12; n++) diary.append(longAttempt(n));
    const stop = stopOf(diary.root);
    expect(stop).not.toBeNull();
    expect(stop.textContent?.trim()).toBe('STOP');
    expect(stop.type).toBe('button');
    expect(scrollOf(diary.root).contains(stop)).toBe(false);
    expect(diary.root.contains(stop)).toBe(true);
    expect(px(declared('.visitor-diary__stop', 'min-width'))).toBeGreaterThanOrEqual(44);
    expect(px(declared('.visitor-diary__stop', 'min-height'))).toBeGreaterThanOrEqual(44);
  });

  it('calls its handler once per press, not again for the pointer and touch events of the same press', () => {
    const { diary, onStop } = mount();
    diary.show();
    diary.append(attempt(1));
    const stop = stopOf(diary.root);
    // One press: pointer, touch and mouse events, then the click.
    stop.dispatchEvent(new Event('pointerdown', { bubbles: true }));
    stop.dispatchEvent(new Event('pointerup', { bubbles: true }));
    stop.dispatchEvent(new Event('mousedown', { bubbles: true }));
    stop.dispatchEvent(new Event('mouseup', { bubbles: true }));
    stop.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    expect(onStop).toHaveBeenCalledTimes(1);
    // A second press is a second call.
    stop.click();
    expect(onStop).toHaveBeenCalledTimes(2);
  });

  it('does not move a reader who has scrolled up to older entries when entries are appended', () => {
    const { diary } = mount();
    diary.show();
    for (let n = 1; n <= 12; n++) diary.append(longAttempt(n));
    const scroll = scrollOf(diary.root);
    scroll.scrollTop = 120;
    diary.append(attempt(13));
    diary.append(attempt(14));
    expect(scrollOf(diary.root)).toBe(scroll);
    expect(scroll.scrollTop).toBe(120);
    const list = entriesOf(diary.root);
    expect(list).toHaveLength(14);
    expect(list[13].textContent).toContain('Attempt 14');
  });

  it('stays on a layer of the z-index scale, not an arbitrary value', () => {
    const { diary } = mount();
    const z = diary.root.style.zIndex || declared('.visitor-diary', 'z-index');
    expect(z).toMatch(/^var\(--z-L\d+\)$/);
    const token = /var\(--(z-L\d+)\)/.exec(z)![1];
    expect(tokensCss).toContain(`--${token}:`);
  });
});

// Contract (the visitor diary panel):
//  - The panel lists every attempt the visitor makes, in order, with its result and any remark,
//    and wraps long text rather than truncating it.
//  - Entries live in their own scroll area. STOP sits outside that area, so it stays visible and
//    tappable while the diary scrolls.
//  - At 320x568 and 568x320 there is no horizontal overflow, and the panel keeps the HUD button row
//    free (the same rule as the Journey Log and Map panes).
//  - STOP is labelled STOP, at least 44x44 CSS pixels, and calls its handler once per press.
//  - Appending an entry never moves a reader who has scrolled up to older entries.
