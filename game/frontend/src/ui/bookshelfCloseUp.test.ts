// @vitest-environment jsdom
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createActionBar } from './ActionBar';
import { createBookshelfCloseup, type BookshelfChoice, type BookshelfCloseup } from './bookshelfCloseUp';
import { createRoomLayout } from './RoomLayout';
import { boysRoom } from '../room/rooms/boysRoom';
import { createDefaultState, createStateStore, type GameState, type StorageLike } from '../room/gameState';

// Contract (the bookshelf close-up: the crystal and the tiny dragon).
//  - The bookshelf's action bar (ActionBar.ts) shows LOOK AT CRYSTAL (data-action="look-crystal")
//    and LOOK AT DRAGON (data-action="look-dragon") after LOOT and before WHAT NEXT?. Only the
//    bookshelf shows them. Choosing one calls onLookCloseup(choice, bookshelfObject) once, says
//    nothing, and changes no saved state. INSPECT, SEARCH, LOOT and WHAT NEXT? are unchanged.
//  - RoomLayout passes onLookCloseup through to its action bar.
//  - createBookshelfCloseup({ onBack }) (bookshelfCloseUp.ts) returns { root, show(choice), hide(),
//    shownChoice() }. root is a <section> with [data-bookshelf-closeup], hidden until show(). It holds:
//    - the enlarged picture [data-closeup-picture] (role="img", an accessible name), whose sprite
//      sheet is art/closeup-<choice>.png (as a src or a background-image). Its classes are
//      bookshelf-closeup__picture and bookshelf-closeup__picture--<choice>. It is animated in CSS
//      with steps(frameCount) at frameCount / fps seconds, from closeup-<choice>.json.
//    - the panel (class bookshelf-closeup__panel) that holds the picture, the line and BACK.
//    - the boy's line [data-closeup-line], exactly the line for the choice.
//    - BACK: a button[data-action="bookshelf-back"] with the text BACK and the accessible name
//      "BACK TO THE ROOM" (the map's BACK is named "BACK", so the two never match the same name).
//  - show() sets root data-motion to "still" when prefers-reduced-motion is on, else "animated".
//    The CSS stops the picture's animation when data-motion is "still", so it shows a still frame.
//  - BACK hides the close-up and calls onBack once. Showing one choice after the other leaves one
//    close-up showing, with the second choice's picture and line.
//  - Layout (the ui CSS): the root reserves the top-right HUD button row at the top of its padding,
//    scrolls vertically, the panel and picture never exceed the screen width, the line wraps long
//    text, the picture is enlarged (at least 2x a 64 px frame) and crisp, and BACK is at least 44x44.

const uiDir = __dirname;
const artDir = join(uiDir, '../../public/art');
const CHOICES: BookshelfChoice[] = ['crystal', 'dragon'];
const LINES: Record<BookshelfChoice, string> = {
  crystal: 'IT CATCHES THE LIGHT. LIKE IT IS KEEPING A SECRET.',
  dragon: 'SUCH A TINY DRAGON. DID IT JUST BLINK AT ME?',
};

const uiCss = readdirSync(uiDir)
  .filter((f) => f.endsWith('.css'))
  .map((f) => readFileSync(join(uiDir, f), 'utf8').replace(/\/\*[\s\S]*?\*\//g, ''))
  .join('\n');

/** Every declared value of `prop` in any ui stylesheet rule whose selector is one of the element's classes. */
function allDeclared(el: Element, prop: string): string[] {
  const classes = Array.from(el.classList).map((c) => `.${c}`);
  const out: string[] = [];
  for (const m of uiCss.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    const sels = m[1].split(',').map((s) => s.trim());
    if (!sels.some((s) => classes.includes(s))) continue;
    const d = new RegExp(`(?:^|[;\\s])${prop}\\s*:\\s*([^;]+)`).exec(m[2]);
    if (d) out.push(d[1].trim());
  }
  return out;
}

/** Last declared value of `prop` for the element's classes, or '' when none. An inline style wins. */
function valueOf(el: HTMLElement, prop: string): string {
  return el.style.getPropertyValue(prop).trim() || (allDeclared(el, prop).at(-1) ?? '');
}

/** A declared CSS length such as "44px" in px, or NaN if it is not a px length. */
function px(value: string): number {
  const m = /^(\d+(?:\.\d+)?)px$/.exec(value.trim());
  return m ? parseFloat(m[1]) : NaN;
}

/** The largest px number written in a declared value (for example min(100%, 128px) gives 128), or NaN. */
function largestPx(value: string): number {
  const nums = [...value.matchAll(/(\d+(?:\.\d+)?)px\b/g)].map((m) => parseFloat(m[1]));
  return nums.length ? Math.max(...nums) : NaN;
}

/** The largest declared px size among min-width/width (or min-height/height), or NaN if none. */
function touchSize(el: HTMLElement, axis: 'width' | 'height'): number {
  const sizes = [px(valueOf(el, `min-${axis}`)), px(valueOf(el, axis))].filter((n) => !Number.isNaN(n));
  return sizes.length ? Math.max(...sizes) : NaN;
}

/** Bodies of the stylesheet rules whose selector contains `part`. */
function rulesWith(part: string): string[] {
  return [...uiCss.matchAll(/([^{}]+)\{([^{}]*)\}/g)].filter((m) => m[1].includes(part)).map((m) => m[2]);
}

function sheet(choice: BookshelfChoice): { frameWidth: number; frameHeight: number; frameCount: number; fps: number } {
  return JSON.parse(readFileSync(join(artDir, `closeup-${choice}.json`), 'utf8'));
}

const bookshelf = boysRoom.objects.find((o) => o.id === 'bookshelf')!;
const btn = (root: ParentNode, action: string) =>
  root.querySelector<HTMLButtonElement>(`button[data-action="${action}"]`);
const snapshot = (s: GameState) => JSON.stringify(s, (_k, v) => (v instanceof Set ? [...v] : v));
const pictureOf = (root: HTMLElement) => root.querySelector<HTMLElement>('[data-closeup-picture]');
const lineOf = (root: HTMLElement) => root.querySelector<HTMLElement>('[data-closeup-line]');
const backOf = (root: HTMLElement) => root.querySelector<HTMLButtonElement>('button[data-action="bookshelf-back"]');
const closeupsInPage = () => document.querySelectorAll('[data-bookshelf-closeup]').length;

function memoryStorage(): StorageLike {
  const data = new Map<string, string>();
  return {
    getItem: (k) => data.get(k) ?? null,
    setItem: (k, v) => void data.set(k, String(v)),
    removeItem: (k) => void data.delete(k),
  };
}

/** Reduced motion on or off for every matchMedia call the close-up makes. */
const realMatchMedia = (window as unknown as { matchMedia?: unknown }).matchMedia;
function setReducedMotion(reduce: boolean) {
  (window as unknown as { matchMedia: unknown }).matchMedia = (query: string) => ({
    matches: reduce && /prefers-reduced-motion/.test(query),
    media: query,
    onchange: null,
    addListener() {},
    removeListener() {},
    addEventListener() {},
    removeEventListener() {},
    dispatchEvent: () => false,
  });
}

let state: GameState;
let said: string[];
let closeups: BookshelfCloseup[] = [];

function mountCloseup(onBack?: () => void): BookshelfCloseup {
  const closeup = createBookshelfCloseup({ onBack });
  closeups.push(closeup);
  document.body.replaceChildren(closeup.root);
  return closeup;
}

/** The bookshelf's action bar, with the close-up wired the way the room screen wires it. */
function mountBar(closeup?: BookshelfCloseup, store?: ReturnType<typeof createStateStore>) {
  const bar = createActionBar({
    room: boysRoom,
    ...(store ? { store } : { state }),
    say: (t: string) => said.push(t),
    onLookCloseup: (choice: BookshelfChoice) => closeup?.show(choice),
  });
  document.body.replaceChildren(bar.root, ...(closeup ? [closeup.root] : []));
  return bar;
}

beforeEach(() => {
  document.body.replaceChildren();
  state = createDefaultState();
  said = [];
  closeups = [];
  setReducedMotion(false);
});

afterEach(() => {
  for (const c of closeups) c.hide();
  document.body.replaceChildren();
  (window as unknown as { matchMedia?: unknown }).matchMedia = realMatchMedia;
});

describe('the bookshelf action bar offers the crystal and the tiny dragon', () => {
  it('shows LOOK AT CRYSTAL and LOOK AT DRAGON after LOOT and before WHAT NEXT?', () => {
    const bar = mountBar();
    bar.open('bookshelf');
    const labels = [...bar.root.querySelectorAll('button')].map((b) => (b.textContent ?? '').trim());
    expect(labels).toEqual(['INSPECT', 'SEARCH', 'LOOT', 'LOOK AT CRYSTAL', 'LOOK AT DRAGON', 'WHAT NEXT?']);
    expect(btn(document.body, 'look-crystal')).not.toBeNull();
    expect(btn(document.body, 'look-dragon')).not.toBeNull();
  });

  it.each(boysRoom.objects.filter((o) => o.id !== 'bookshelf').map((o) => o.id))(
    '%s shows neither LOOK AT CRYSTAL nor LOOK AT DRAGON',
    (id) => {
      const bar = mountBar();
      bar.open(id);
      expect(btn(document.body, 'look-crystal')).toBeNull();
      expect(btn(document.body, 'look-dragon')).toBeNull();
    },
  );

  it.each(['crystal', 'dragon'] as BookshelfChoice[])(
    'choosing %s calls onLookCloseup once with the choice and the bookshelf, and says nothing',
    (choice) => {
      const onLookCloseup = vi.fn();
      const bar = createActionBar({ room: boysRoom, state, say: (t: string) => said.push(t), onLookCloseup });
      document.body.replaceChildren(bar.root);
      bar.open('bookshelf');
      btn(document.body, `look-${choice}`)!.click();
      expect(onLookCloseup).toHaveBeenCalledTimes(1);
      expect(onLookCloseup).toHaveBeenCalledWith(choice, bookshelf);
      expect(said).toEqual([]);
      expect(bar.openObjectId()).toBe('bookshelf');
    },
  );

  it.each(CHOICES)('choosing %s changes no saved state', (choice) => {
    const store = createStateStore(memoryStorage());
    const closeup = mountCloseup();
    const bar = mountBar(closeup, store);
    bar.open('bookshelf');
    const before = snapshot(store.state);
    btn(document.body, `look-${choice}`)!.click();
    expect(snapshot(store.state)).toBe(before);
  });
});

describe('the room screen passes the bookshelf choice through', () => {
  it('the bookshelf action bar of the room screen reaches onLookCloseup with the choice', () => {
    const onLookCloseup = vi.fn();
    const layout = createRoomLayout({
      title: 'Journey Log',
      subtitle: 'Day 0 • The Departure',
      dialogue: 'HELLO',
      room: boysRoom,
      state: createDefaultState(),
      onLookCloseup,
    });
    document.body.replaceChildren(layout.root);
    layout.actions!.open('bookshelf');
    btn(document.body, 'look-dragon')!.click();
    expect(onLookCloseup).toHaveBeenCalledTimes(1);
    expect(onLookCloseup).toHaveBeenCalledWith('dragon', bookshelf);
  });
});

describe('the close-up for each choice', () => {
  it.each(CHOICES)('shows the %s picture, its own line and BACK', (choice) => {
    const closeup = mountCloseup();
    expect(closeup.root.hidden).toBe(true);
    closeup.show(choice);
    expect(closeup.root.hidden).toBe(false);
    expect(closeup.shownChoice()).toBe(choice);
    const pic = pictureOf(closeup.root);
    expect(pic).not.toBeNull();
    const src = pic!.getAttribute('src') ?? pic!.style.backgroundImage;
    expect(src).toContain(`closeup-${choice}.png`);
    expect(lineOf(closeup.root)).not.toBeNull();
    expect(backOf(closeup.root)).not.toBeNull();
  });

  it.each(CHOICES)('the %s line is exactly the boy line, as live text', (choice) => {
    const closeup = mountCloseup();
    closeup.show(choice);
    const text = (lineOf(closeup.root)!.textContent ?? '').replace(/\s+/g, ' ').trim();
    expect(text).toBe(LINES[choice]);
  });

  it('the crystal line and the dragon line are the two lines from the ticket', () => {
    expect(LINES.crystal).toBe('IT CATCHES THE LIGHT. LIKE IT IS KEEPING A SECRET.');
    expect(LINES.dragon).toBe('SUCH A TINY DRAGON. DID IT JUST BLINK AT ME?');
  });

  it('the picture has an accessible name', () => {
    const closeup = mountCloseup();
    closeup.show('crystal');
    const pic = pictureOf(closeup.root)!;
    expect(pic.getAttribute('role')).toBe('img');
    expect((pic.getAttribute('aria-label') ?? pic.getAttribute('alt') ?? '').trim().length).toBeGreaterThan(0);
  });

  it('choosing the other object replaces the picture and the line: one close-up only', () => {
    const closeup = mountCloseup();
    closeup.show('crystal');
    closeup.show('dragon');
    expect(closeupsInPage()).toBe(1);
    expect(closeup.shownChoice()).toBe('dragon');
    const src = pictureOf(closeup.root)!.getAttribute('src') ?? pictureOf(closeup.root)!.style.backgroundImage;
    expect(src).toContain('closeup-dragon.png');
    expect(src).not.toContain('closeup-crystal.png');
    expect((lineOf(closeup.root)!.textContent ?? '').trim()).toBe(LINES.dragon);
  });

  it('hide() hides the close-up and shows no choice', () => {
    const closeup = mountCloseup();
    closeup.show('dragon');
    closeup.hide();
    expect(closeup.root.hidden).toBe(true);
    expect(closeup.shownChoice()).toBeNull();
  });
});

describe('the sprite sheets of the close-ups', () => {
  it.each(CHOICES)('%s has a sheet file whose size matches its frame data', (choice) => {
    const file = join(artDir, `closeup-${choice}.png`);
    expect(existsSync(file)).toBe(true);
    const bytes = readFileSync(file);
    // PNG signature, then the IHDR width and height.
    expect(bytes.subarray(1, 4).toString('ascii')).toBe('PNG');
    const data = sheet(choice);
    expect(bytes.readUInt32BE(16)).toBe(data.frameWidth * data.frameCount);
    expect(bytes.readUInt32BE(20)).toBe(data.frameHeight);
  });

  it.each(CHOICES)('%s has a prompt file next to its sheet', (choice) => {
    expect(existsSync(join(artDir, `closeup-${choice}.prompt.txt`))).toBe(true);
  });
});

describe('BACK on the close-up', () => {
  it.each(CHOICES)('BACK after the %s hides the close-up and calls onBack once', (choice) => {
    const onBack = vi.fn();
    const closeup = mountCloseup(onBack);
    closeup.show(choice);
    backOf(closeup.root)!.click();
    expect(onBack).toHaveBeenCalledTimes(1);
    expect(closeup.root.hidden).toBe(true);
    expect(closeup.shownChoice()).toBeNull();
  });

  it('BACK is a button with the text BACK and a name no other BACK button has', () => {
    const closeup = mountCloseup();
    closeup.show('crystal');
    const back = backOf(closeup.root)!;
    expect(back.tagName).toBe('BUTTON');
    expect((back.textContent ?? '').trim()).toBe('BACK');
    expect((back.getAttribute('aria-label') ?? '').trim()).toBe('BACK TO THE ROOM');
  });

  it('BACK is a touch target of at least 44x44 CSS px', () => {
    const closeup = mountCloseup();
    closeup.show('crystal');
    const back = backOf(closeup.root)!;
    expect(touchSize(back, 'width')).toBeGreaterThanOrEqual(44);
    expect(touchSize(back, 'height')).toBeGreaterThanOrEqual(44);
  });

  it('the BACK tap does not reach the room behind the close-up', () => {
    const behind = vi.fn();
    const closeup = mountCloseup();
    closeup.show('dragon');
    document.body.addEventListener('click', behind);
    backOf(closeup.root)!.click();
    document.body.removeEventListener('click', behind);
    expect(behind).not.toHaveBeenCalled();
  });
});

describe('the room after BACK', () => {
  it('the bookshelf stays selected after BACK, and INSPECT, SEARCH and LOOT behave as they do without the close-up', () => {
    const run = (visit: boolean) => {
      const store = createStateStore(memoryStorage());
      const said: string[] = [];
      const closeup = createBookshelfCloseup();
      closeups.push(closeup);
      const bar = createActionBar({
        room: boysRoom,
        store,
        say: (t: string) => said.push(t),
        onLookCloseup: (choice: BookshelfChoice) => closeup.show(choice),
      });
      document.body.replaceChildren(bar.root, closeup.root);
      bar.open('bookshelf');
      if (visit) {
        btn(document.body, 'look-crystal')!.click();
        backOf(closeup.root)!.click();
        btn(document.body, 'look-dragon')!.click();
        backOf(closeup.root)!.click();
        expect(bar.openObjectId()).toBe('bookshelf');
      }
      btn(document.body, 'inspect')!.click();
      btn(document.body, 'loot')!.click();
      btn(document.body, 'search')!.click();
      btn(document.body, 'loot')!.click();
      btn(document.body, 'search')!.click();
      return {
        said,
        inventory: store.state.inventory.map((i) => i.id),
        looted: [...store.state.looted],
        journal: store.state.journal,
      };
    };
    expect(run(true)).toEqual(run(false));
  });

  it('opening either close-up and going BACK changes no inventory', () => {
    const store = createStateStore(memoryStorage());
    const closeup = mountCloseup();
    const bar = mountBar(closeup, store);
    bar.open('bookshelf');
    const before = JSON.stringify(store.state.inventory);
    for (const choice of CHOICES) {
      btn(document.body, `look-${choice}`)!.click();
      backOf(closeup.root)!.click();
    }
    expect(JSON.stringify(store.state.inventory)).toBe(before);
  });
});

describe('the picture under reduced motion', () => {
  it.each(CHOICES)('%s is marked still and is shown, not hidden', (choice) => {
    setReducedMotion(true);
    const closeup = mountCloseup();
    closeup.show(choice);
    expect(closeup.root.getAttribute('data-motion')).toBe('still');
    expect(closeup.root.hidden).toBe(false);
    expect(pictureOf(closeup.root)).not.toBeNull();
    expect(pictureOf(closeup.root)!.closest('[hidden]')).toBeNull();
  });

  it('the stylesheet stops the picture animation for the still state', () => {
    const stillRules = rulesWith('data-motion="still"');
    expect(stillRules.some((body) => /animation\s*:\s*none/.test(body))).toBe(true);
  });

  it('without reduced motion the picture is marked animated', () => {
    const closeup = mountCloseup();
    closeup.show('crystal');
    expect(closeup.root.getAttribute('data-motion')).toBe('animated');
  });
});

describe('the animated picture', () => {
  it.each(CHOICES)('%s steps through its sheet frames at the sheet frame rate', (choice) => {
    const data = sheet(choice);
    const closeup = mountCloseup();
    closeup.show(choice);
    const pic = pictureOf(closeup.root)!;
    const values = allDeclared(pic, 'animation').join(' ');
    expect(values).toMatch(new RegExp(`steps\\(${data.frameCount}\\)`));
    const expected = data.frameCount / data.fps;
    const seconds = [...values.matchAll(/(\d*\.?\d+)s\b/g)].map((m) => parseFloat(m[1]));
    expect(seconds.some((s) => Math.abs(s - expected) < 0.01)).toBe(true);
  });
});

describe('layout: fits 320x568 and 568x320 without sideways scroll or HUD overlap', () => {
  it('the close-up reserves the top-right HUD button row at the top of its padding', () => {
    const closeup = mountCloseup();
    closeup.show('crystal');
    const padTop = valueOf(closeup.root, 'padding-top');
    expect(padTop).toMatch(/--hud-button-size/);
    expect(padTop).toMatch(/--hud-button-inset/);
  });

  it('the close-up scrolls vertically when its content is taller than the screen', () => {
    const closeup = mountCloseup();
    closeup.show('crystal');
    expect(['auto', 'scroll']).toContain(valueOf(closeup.root, 'overflow-y'));
  });

  it('the panel and the picture never exceed the screen width', () => {
    const closeup = mountCloseup();
    closeup.show('dragon');
    const panel = closeup.root.querySelector<HTMLElement>('.bookshelf-closeup__panel');
    expect(panel).not.toBeNull();
    if (panel === null) throw new Error('the close-up has no .bookshelf-closeup__panel');
    expect(valueOf(panel, 'max-width')).toBe('100%');
    expect(valueOf(panel, 'min-width')).toMatch(/^0(px)?$/);
    expect(valueOf(pictureOf(closeup.root)!, 'max-width')).toBe('100%');
  });

  it('the line wraps long text instead of running out of the panel', () => {
    const closeup = mountCloseup();
    closeup.show('crystal');
    expect(['anywhere', 'break-word']).toContain(valueOf(lineOf(closeup.root)!, 'overflow-wrap'));
  });

  it('the picture is enlarged (at least 2x its 64 px frame) and drawn crisp', () => {
    const closeup = mountCloseup();
    closeup.show('crystal');
    const pic = pictureOf(closeup.root)!;
    expect(largestPx(valueOf(pic, 'width'))).toBeGreaterThanOrEqual(128);
    expect(valueOf(pic, 'image-rendering')).toMatch(/pixelated|crisp-edges/);
  });
});
