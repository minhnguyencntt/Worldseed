// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// Contract for the Game Shell close-up (shellScreen.ts), reached from the table in the boy's room:
// tap the table, then LOOK AT SCREEN in its action bar.
//  - openShellScreen({ onBack }) mounts a blocking view on document.body:
//      root     [data-shell-screen]         covers the page; the only ways out are BACK or close()
//      sprouts  [data-shell-sprouts]        the Game Shell sprout sheet (shell-sprouts.png, frame
//                                           data in shell-sprouts.json); data-frame holds the frame shown
//      line     [data-shell-screen-line]    the boy's line, exactly SHELL_SCREEN_LINE, live text
//      BACK     [data-shell-screen-back]    a real button labelled BACK, at least 44x44 px
//  - The sprouts grow from the smallest frame to the grown frame and loop. The grown frame is
//    held for at least one second before the growth starts again.
//  - Under reduced motion the view shows only the grown frame, still, and nothing runs.
//  - BACK removes the view and calls onBack once. close() removes the view, its timers and its
//    listeners and does not call onBack. Both are idempotent.
//  - Pointer, mouse, touch and click input on the view never reaches the game behind it.
//  - The view reads and writes no saved state.
//  - The panel reserves the top-right HUD button row (inventory, START OVER, WHAT NEXT?) at the top
//    of its padding, and its line may wrap but is never truncated.

type ChangeHandler = (event: { matches: boolean }) => void;

function installMatchMedia(initialReduce: boolean) {
  const handlers = new Set<ChangeHandler>();
  const mql = {
    matches: initialReduce,
    media: '(prefers-reduced-motion: reduce)',
    addEventListener: (type: string, h: ChangeHandler) => {
      if (type === 'change') handlers.add(h);
    },
    removeEventListener: (type: string, h: ChangeHandler) => {
      if (type === 'change') handlers.delete(h);
    },
    addListener: (h: ChangeHandler) => handlers.add(h),
    removeListener: (h: ChangeHandler) => handlers.delete(h),
  };
  vi.stubGlobal('window', { matchMedia: vi.fn(() => mql) });
  return {
    setReduce(value: boolean) {
      mql.matches = value;
      for (const h of [...handlers]) h({ matches: value });
    },
  };
}

const SHEET = JSON.parse(readFileSync(join(__dirname, '../../public/art/shell-sprouts.json'), 'utf8')) as {
  frameWidth: number;
  frameHeight: number;
  frameCount: number;
  fps: number;
};
const CSS = readFileSync(join(__dirname, 'shellScreen.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
const FRAME_MS = 1000 / SHEET.fps;
const LAST = SHEET.frameCount - 1;
const LINE = 'LOOK! THE LITTLE SPROUTS ARE GROWING!';
const TOUCH_TARGET = 44;
const HOLD_MS = 1000;

async function load() {
  vi.resetModules();
  return import('./shellScreen');
}

const viewEl = () => document.querySelector<HTMLElement>('[data-shell-screen]');
const sproutsEl = () => document.querySelector<HTMLElement>('[data-shell-sprouts]')!;
const lineEl = () => document.querySelector<HTMLElement>('[data-shell-screen-line]')!;
const backEl = () => document.querySelector<HTMLButtonElement>('[data-shell-screen-back]')!;
const framesShown = () => Number(sproutsEl().dataset.frame);

/** Font size in CSS px from an inline style such as "16px" or "1rem". */
function inlinePx(value: string): number {
  const m = /^\s*([\d.]+)\s*(px|rem)\s*$/.exec(value);
  if (!m) return NaN;
  return m[2] === 'rem' ? Number(m[1]) * 16 : Number(m[1]);
}

/**
 * Declared value of `prop` in the shell screen stylesheet for a plain rule whose selector is
 * exactly `selector`. jsdom does not lay out the page, so the declared values are read here.
 */
function declared(selector: string, prop: string): string {
  let value = '';
  for (const m of CSS.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    const sels = m[1].split(',').map((s) => s.trim());
    if (!sels.includes(selector)) continue;
    const d = new RegExp(`(?:^|[;\\s])${prop}\\s*:\\s*([^;]+)`).exec(m[2]);
    if (d) value = d[1].trim();
  }
  return value;
}

/** Declared px length in CSS px, or NaN if it is not a px length. */
function px(value: string): number {
  const m = /^(\d+(?:\.\d+)?)px$/.exec(value.trim());
  return m ? parseFloat(m[1]) : NaN;
}

/** Frame index shown at each sample, one sample every `step` ms, for `ms` ms of fake time. */
function sampleFrames(ms: number, step = 10): number[] {
  const out: number[] = [];
  for (let t = 0; t < ms; t += step) {
    out.push(framesShown());
    vi.advanceTimersByTime(step);
  }
  return out;
}

/** Listeners that stand in for the game world on the page body; removed after each test. */
let gameWorldListeners: Array<() => void> = [];

beforeEach(() => {
  document.body.replaceChildren();
  vi.useFakeTimers();
});

afterEach(() => {
  for (const remove of gameWorldListeners) remove();
  gameWorldListeners = [];
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  document.body.replaceChildren();
});

describe('openShellScreen: opening', () => {
  it('mounts one visible view on the page, showing the Game Shell sprout sheet', async () => {
    installMatchMedia(false);
    const { openShellScreen } = await load();
    const view = openShellScreen({ onBack: () => {} });

    expect(document.querySelectorAll('[data-shell-screen]')).toHaveLength(1);
    expect(view.root).toBe(viewEl());
    expect(view.root.isConnected).toBe(true);
    expect(view.root.hidden).toBe(false);
    expect(view.root.getAttribute('role')).toBe('dialog');
    expect(view.root.innerHTML).toContain('shell-sprouts.png');
  });

  it('opens again as one view after the earlier one was closed', async () => {
    installMatchMedia(false);
    const { openShellScreen } = await load();
    openShellScreen({ onBack: () => {} }).close();
    openShellScreen({ onBack: () => {} });
    expect(document.querySelectorAll('[data-shell-screen]')).toHaveLength(1);
  });
});

describe('openShellScreen: the boy\'s line', () => {
  it('shows exactly LOOK! THE LITTLE SPROUTS ARE GROWING! as live text', async () => {
    installMatchMedia(false);
    const { openShellScreen } = await load();
    openShellScreen({ onBack: () => {} });
    expect(lineEl().textContent?.trim()).toBe(LINE);
    expect(lineEl().querySelector('img')).toBeNull();
  });

  it('is 16 px or larger, wraps, and is never truncated', async () => {
    installMatchMedia(false);
    const { openShellScreen } = await load();
    openShellScreen({ onBack: () => {} });
    expect(inlinePx(lineEl().style.fontSize || declared('.shell-screen__line', 'font-size'))).toBeGreaterThanOrEqual(16);
    expect(declared('.shell-screen__line', 'white-space')).not.toMatch(/nowrap/);
    expect(declared('.shell-screen__line', 'text-overflow')).not.toMatch(/ellipsis/);
  });
});

describe('openShellScreen: sprouts under normal motion', () => {
  it('starts on the smallest frame, 0', async () => {
    installMatchMedia(false);
    const { openShellScreen } = await load();
    openShellScreen({ onBack: () => {} });
    expect(sproutsEl()).not.toBeNull();
    expect(framesShown()).toBe(0);
  });

  it('grows through every frame in order, from small to the grown frame', async () => {
    installMatchMedia(false);
    const { openShellScreen } = await load();
    openShellScreen({ onBack: () => {} });

    const seen: number[] = [];
    for (const f of sampleFrames(FRAME_MS * SHEET.frameCount + FRAME_MS, 10)) {
      if (seen.at(-1) !== f) seen.push(f);
    }
    expect(seen.slice(0, SHEET.frameCount)).toEqual(Array.from({ length: SHEET.frameCount }, (_, i) => i));
  });

  it('holds the grown frame for at least a second before the growth starts again', async () => {
    installMatchMedia(false);
    const { openShellScreen } = await load();
    openShellScreen({ onBack: () => {} });

    // Run up to the first time the grown frame shows (at most 5 s of fake time).
    for (let t = 0; t < 5000 && framesShown() !== LAST; t += 10) vi.advanceTimersByTime(10);
    expect(framesShown()).toBe(LAST);
    const hold = sampleFrames(HOLD_MS + 500, 10);
    const heldFor = hold.findIndex((f) => f !== LAST);
    expect(heldFor === -1 ? hold.length * 10 : heldFor * 10).toBeGreaterThanOrEqual(HOLD_MS);
    // After the hold the growth loops back to the smallest frame.
    expect(hold).toContain(0);
  });

  it('keeps every shown frame inside the sheet across several loops', async () => {
    installMatchMedia(false);
    const { openShellScreen } = await load();
    openShellScreen({ onBack: () => {} });
    const shown = sampleFrames(FRAME_MS * SHEET.frameCount * 6 + HOLD_MS * 3, 10);
    for (const f of shown) {
      expect(f).toBeGreaterThanOrEqual(0);
      expect(f).toBeLessThanOrEqual(LAST);
    }
  });
});

describe('openShellScreen: sprouts under reduced motion', () => {
  it('shows only the grown frame, still, and nothing runs', async () => {
    installMatchMedia(true);
    const { openShellScreen } = await load();
    openShellScreen({ onBack: () => {} });
    expect(framesShown()).toBe(LAST);
    expect(vi.getTimerCount()).toBe(0);

    vi.advanceTimersByTime(FRAME_MS * SHEET.frameCount * 10);
    expect(framesShown()).toBe(LAST);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('stops on the grown frame when reduced motion is switched on while the view is open', async () => {
    const media = installMatchMedia(false);
    const { openShellScreen } = await load();
    openShellScreen({ onBack: () => {} });
    vi.advanceTimersByTime(FRAME_MS * 2);
    expect(framesShown()).not.toBe(LAST);

    media.setReduce(true);
    expect(framesShown()).toBe(LAST);
    vi.advanceTimersByTime(FRAME_MS * SHEET.frameCount * 10);
    expect(framesShown()).toBe(LAST);
    expect(vi.getTimerCount()).toBe(0);
  });
});

describe('openShellScreen: BACK', () => {
  it('is a real button labelled BACK, at least 44x44 px', async () => {
    installMatchMedia(false);
    const { openShellScreen } = await load();
    openShellScreen({ onBack: () => {} });
    expect(backEl()).not.toBeNull();
    expect(backEl().tagName).toBe('BUTTON');
    expect(backEl().type).toBe('button');
    expect(backEl().textContent?.trim()).toBe('BACK');
    expect(px(declared('.shell-screen__back', 'min-width'))).toBeGreaterThanOrEqual(TOUCH_TARGET);
    expect(px(declared('.shell-screen__back', 'min-height'))).toBeGreaterThanOrEqual(TOUCH_TARGET);
  });

  it('removes the view and calls onBack exactly once', async () => {
    installMatchMedia(false);
    const { openShellScreen } = await load();
    const onBack = vi.fn();
    openShellScreen({ onBack });
    backEl().click();
    expect(onBack).toHaveBeenCalledTimes(1);
    expect(viewEl()).toBeNull();
    expect(document.querySelector('[data-shell-screen-back]')).toBeNull();
  });

  it('calls onBack once even when BACK is tapped twice', async () => {
    installMatchMedia(false);
    const { openShellScreen } = await load();
    const onBack = vi.fn();
    openShellScreen({ onBack });
    const back = backEl();
    back.click();
    back.click();
    expect(onBack).toHaveBeenCalledTimes(1);
  });

  it('stops the sprouts when BACK removes the view', async () => {
    installMatchMedia(false);
    const { openShellScreen } = await load();
    openShellScreen({ onBack: () => {} });
    backEl().click();
    expect(vi.getTimerCount()).toBe(0);
  });
});

describe('openShellScreen: close and cleanup', () => {
  it('close() removes the view, its timers and its motion listener', async () => {
    const media = installMatchMedia(false);
    const { openShellScreen } = await load();
    const view = openShellScreen({ onBack: () => {} });
    expect(vi.getTimerCount()).toBeGreaterThan(0);

    view.close();
    expect(viewEl()).toBeNull();
    expect(vi.getTimerCount()).toBe(0);

    // The motion listener is gone: a later preference change must not start anything.
    media.setReduce(true);
    media.setReduce(false);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('close() does not call onBack', async () => {
    installMatchMedia(false);
    const { openShellScreen } = await load();
    const onBack = vi.fn();
    openShellScreen({ onBack }).close();
    expect(onBack).not.toHaveBeenCalled();
  });

  it('close() is idempotent', async () => {
    installMatchMedia(false);
    const { openShellScreen } = await load();
    const view = openShellScreen({ onBack: () => {} });
    view.close();
    expect(() => view.close()).not.toThrow();
    expect(viewEl()).toBeNull();
  });

  it('BACK after close() does nothing more', async () => {
    installMatchMedia(false);
    const { openShellScreen } = await load();
    const onBack = vi.fn();
    const view = openShellScreen({ onBack });
    const back = backEl();
    view.close();
    back.click();
    expect(onBack).not.toHaveBeenCalled();
    expect(vi.getTimerCount()).toBe(0);
  });

  it('opening and closing the view writes nothing to saved state', async () => {
    installMatchMedia(false);
    const setItem = vi.spyOn(Storage.prototype, 'setItem');
    const { openShellScreen } = await load();
    const view = openShellScreen({ onBack: () => {} });
    vi.advanceTimersByTime(FRAME_MS * SHEET.frameCount);
    view.close();
    openShellScreen({ onBack: () => {} });
    backEl().click();
    expect(setItem).not.toHaveBeenCalled();
  });
});

describe('openShellScreen: blocked input', () => {
  const POINTER_TYPES = ['pointerdown', 'pointerup', 'mousedown', 'mouseup', 'touchstart', 'touchend', 'click'] as const;

  /** A stand-in for the game world: any input that reaches the page body is recorded. */
  function listenOnGameWorld() {
    const reached: string[] = [];
    for (const type of POINTER_TYPES) {
      const listener = () => reached.push(type);
      document.body.addEventListener(type, listener);
      gameWorldListeners.push(() => document.body.removeEventListener(type, listener));
    }
    return reached;
  }

  it.each([
    ['the backdrop', () => viewEl()!],
    ['the line', () => lineEl()],
    ['the sprouts', () => sproutsEl()],
  ])('a tap on %s never reaches the game world', async (_label, target) => {
    installMatchMedia(false);
    const { openShellScreen } = await load();
    openShellScreen({ onBack: () => {} });
    const reached = listenOnGameWorld();

    for (const type of POINTER_TYPES) {
      target().dispatchEvent(new Event(type, { bubbles: true, cancelable: true }));
    }
    expect(reached).toEqual([]);
  });

  it('a tap on the backdrop, line or sprouts neither closes the view nor calls onBack', async () => {
    installMatchMedia(false);
    const { openShellScreen } = await load();
    const onBack = vi.fn();
    openShellScreen({ onBack });

    viewEl()!.click();
    lineEl().click();
    sproutsEl().click();

    expect(onBack).not.toHaveBeenCalled();
    expect(viewEl()).not.toBeNull();
  });

  it('a tap on BACK calls onBack and never reaches the game world', async () => {
    installMatchMedia(false);
    const { openShellScreen } = await load();
    const onBack = vi.fn();
    openShellScreen({ onBack });
    const reached = listenOnGameWorld();

    for (const type of POINTER_TYPES) {
      if (type === 'click') continue;
      backEl().dispatchEvent(new Event(type, { bubbles: true, cancelable: true }));
    }
    backEl().click();

    expect(reached).toEqual([]);
    expect(onBack).toHaveBeenCalledTimes(1);
  });
});

describe('openShellScreen: layout', () => {
  it('reserves the whole top-right HUD button row at the top of its padding', () => {
    const top = declared('.shell-screen', 'padding-top') || declared('.shell-screen', 'padding');
    expect(top).toMatch(/--hud-button-size/);
    expect(top).toMatch(/--hud-button-inset/);
    expect(top).toMatch(/env\(safe-area-inset-top/);
  });

  it('keeps the view inside the screen: no horizontal overflow from the picture or the line', () => {
    expect(declared('.shell-screen', 'overflow')).toMatch(/hidden/);
    expect(declared('.shell-screen__line', 'overflow-wrap')).toMatch(/anywhere|break-word/);
  });
});
