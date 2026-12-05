// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// Contract for the open-window view (windowView.ts):
//  - openWindowView({ line, onBack }) mounts a blocking view on document.body:
//      root      [data-window-view]   covers the page; the only way out is BACK or close()
//      art       window-view.png      the window art
//      birds     [data-window-birds]  the bird sprite sheet (window-birds.png, frame data in
//                                     window-birds.json); data-frame holds the shown frame index
//      line      [data-window-line]   the boy's line as live text, 16 px or larger
//      BACK      [data-window-back]   a real button, 44x44 px or larger, labelled BACK
//  - Birds loop their frames at the sheet's fps while motion is allowed. Under reduced motion
//    they show frame 0 and nothing runs.
//  - BACK removes the view and calls onBack once. It changes nothing else: the boy's position
//    is the caller's state and onBack is the only hook.
//  - close() removes the view, its timers and its listeners. It does not call onBack.
//  - Pointer, mouse, touch and click input on the view never reaches the game behind it.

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

const SHEET = JSON.parse(readFileSync(join(__dirname, '../../public/art/window-birds.json'), 'utf8')) as {
  frameWidth: number;
  frameHeight: number;
  frameCount: number;
  fps: number;
};
const FRAME_MS = 1000 / SHEET.fps;
const LINE = 'I opened the window. Look at all those birds!';
const TOUCH_TARGET = 44;

async function load() {
  vi.resetModules();
  return import('./windowView');
}

const viewEl = () => document.querySelector<HTMLElement>('[data-window-view]');
const birdsEl = () => document.querySelector<HTMLElement>('[data-window-birds]')!;
const lineEl = () => document.querySelector<HTMLElement>('[data-window-line]')!;
const backEl = () => document.querySelector<HTMLButtonElement>('[data-window-back]')!;
const framesShown = () => Number(birdsEl().dataset.frame);

/** Font size in CSS px from an inline style such as "16px" or "1rem". */
function inlinePx(value: string): number {
  const m = /^\s*([\d.]+)\s*(px|rem)\s*$/.exec(value);
  if (!m) return NaN;
  return m[2] === 'rem' ? Number(m[1]) * 16 : Number(m[1]);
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
  document.body.replaceChildren();
});

describe('openWindowView: opening', () => {
  it('mounts one visible view on the page showing the window art', async () => {
    installMatchMedia(false);
    const { openWindowView } = await load();
    const view = openWindowView({ line: LINE, onBack: () => {} });

    expect(document.querySelectorAll('[data-window-view]')).toHaveLength(1);
    expect(view.root).toBe(viewEl());
    expect(view.root.hidden).toBe(false);
    expect(view.root.isConnected).toBe(true);
    expect(view.root.innerHTML).toContain('window-view.png');
  });

  it('opens a second time only as a new view when the first was closed', async () => {
    installMatchMedia(false);
    const { openWindowView } = await load();
    openWindowView({ line: LINE, onBack: () => {} }).close();
    openWindowView({ line: LINE, onBack: () => {} });
    expect(document.querySelectorAll('[data-window-view]')).toHaveLength(1);
  });
});

describe('openWindowView: the line', () => {
  it('shows the line as live text, exactly as given', async () => {
    installMatchMedia(false);
    const { openWindowView } = await load();
    openWindowView({ line: LINE, onBack: () => {} });
    expect(lineEl().textContent).toBe(LINE);
    expect(lineEl().querySelector('img')).toBeNull();
  });

  it('is 16 px or larger', async () => {
    installMatchMedia(false);
    const { openWindowView } = await load();
    openWindowView({ line: LINE, onBack: () => {} });
    expect(inlinePx(lineEl().style.fontSize)).toBeGreaterThanOrEqual(16);
  });

  it('wraps and is never truncated', async () => {
    installMatchMedia(false);
    const { openWindowView } = await load();
    const long = `${LINE} ${'Another bird, and another, and another. '.repeat(6)}`.trim();
    openWindowView({ line: long, onBack: () => {} });
    expect(lineEl().textContent).toBe(long);
    expect(lineEl().style.whiteSpace).not.toBe('nowrap');
    expect(lineEl().style.textOverflow).not.toBe('ellipsis');
  });
});

describe('openWindowView: birds under normal motion', () => {
  it('shows the bird sheet and starts on frame 0', async () => {
    installMatchMedia(false);
    const { openWindowView } = await load();
    openWindowView({ line: LINE, onBack: () => {} });
    expect(birdsEl()).not.toBeNull();
    expect(birdsEl().hidden).toBe(false);
    expect(birdsEl().innerHTML).toContain('window-birds.png');
    expect(framesShown()).toBe(0);
  });

  it('advances frames at the sheet fps and loops back to frame 0', async () => {
    installMatchMedia(false);
    const { openWindowView } = await load();
    openWindowView({ line: LINE, onBack: () => {} });

    vi.advanceTimersByTime(FRAME_MS);
    expect(framesShown()).toBe(1);
    vi.advanceTimersByTime(FRAME_MS * (SHEET.frameCount - 1));
    expect(framesShown()).toBe(0);
    vi.advanceTimersByTime(FRAME_MS);
    expect(framesShown()).toBe(1);
  });

  it('keeps every shown frame inside the sheet', async () => {
    installMatchMedia(false);
    const { openWindowView } = await load();
    openWindowView({ line: LINE, onBack: () => {} });
    const seen = new Set<number>();
    for (let i = 0; i < SHEET.frameCount * 3; i++) {
      seen.add(framesShown());
      vi.advanceTimersByTime(FRAME_MS);
    }
    expect([...seen].sort()).toEqual(Array.from({ length: SHEET.frameCount }, (_, i) => i));
  });
});

describe('openWindowView: birds under reduced motion', () => {
  it('shows the birds as a still frame 0 and never advances', async () => {
    installMatchMedia(true);
    const { openWindowView } = await load();
    openWindowView({ line: LINE, onBack: () => {} });
    expect(birdsEl()).not.toBeNull();
    expect(birdsEl().hidden).toBe(false);
    expect(birdsEl().innerHTML).toContain('window-birds.png');
    expect(framesShown()).toBe(0);

    vi.advanceTimersByTime(FRAME_MS * SHEET.frameCount * 10);
    expect(framesShown()).toBe(0);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('stops on frame 0 when reduced motion is switched on while the view is open', async () => {
    const media = installMatchMedia(false);
    const { openWindowView } = await load();
    openWindowView({ line: LINE, onBack: () => {} });
    vi.advanceTimersByTime(FRAME_MS * 2);
    expect(framesShown()).not.toBe(0);

    media.setReduce(true);
    expect(framesShown()).toBe(0);
    vi.advanceTimersByTime(FRAME_MS * SHEET.frameCount * 10);
    expect(framesShown()).toBe(0);
    expect(vi.getTimerCount()).toBe(0);
  });
});

describe('openWindowView: BACK', () => {
  it('is a real button labelled BACK, at least 44x44 px', async () => {
    installMatchMedia(false);
    const { openWindowView } = await load();
    openWindowView({ line: LINE, onBack: () => {} });
    expect(backEl()).not.toBeNull();
    expect(backEl().tagName).toBe('BUTTON');
    expect(backEl().type).toBe('button');
    expect(backEl().textContent?.trim()).toBe('BACK');
    expect(Number(backEl().dataset.touchTarget)).toBeGreaterThanOrEqual(TOUCH_TARGET);
  });

  it('removes the view and calls onBack exactly once', async () => {
    installMatchMedia(false);
    const { openWindowView } = await load();
    const onBack = vi.fn();
    openWindowView({ line: LINE, onBack });
    backEl().click();
    expect(onBack).toHaveBeenCalledTimes(1);
    expect(viewEl()).toBeNull();
    expect(document.querySelector('[data-window-back]')).toBeNull();
  });

  it('calls onBack once even when BACK is tapped twice', async () => {
    installMatchMedia(false);
    const { openWindowView } = await load();
    const onBack = vi.fn();
    openWindowView({ line: LINE, onBack });
    const back = backEl();
    back.click();
    back.click();
    expect(onBack).toHaveBeenCalledTimes(1);
  });

  it('stops the birds when BACK removes the view', async () => {
    installMatchMedia(false);
    const { openWindowView } = await load();
    openWindowView({ line: LINE, onBack: () => {} });
    backEl().click();
    expect(vi.getTimerCount()).toBe(0);
  });
});

describe('openWindowView: cleanup', () => {
  it('close() removes the view, its timers and its motion listener', async () => {
    const media = installMatchMedia(false);
    const { openWindowView } = await load();
    const view = openWindowView({ line: LINE, onBack: () => {} });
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
    const { openWindowView } = await load();
    const onBack = vi.fn();
    openWindowView({ line: LINE, onBack }).close();
    expect(onBack).not.toHaveBeenCalled();
  });

  it('close() is idempotent', async () => {
    installMatchMedia(false);
    const { openWindowView } = await load();
    const view = openWindowView({ line: LINE, onBack: () => {} });
    view.close();
    expect(() => view.close()).not.toThrow();
    expect(viewEl()).toBeNull();
  });

  it('BACK after close() does nothing more', async () => {
    installMatchMedia(false);
    const { openWindowView } = await load();
    const onBack = vi.fn();
    const view = openWindowView({ line: LINE, onBack });
    const back = backEl();
    view.close();
    back.click();
    expect(onBack).not.toHaveBeenCalled();
    expect(vi.getTimerCount()).toBe(0);
  });
});

describe('openWindowView: blocked input', () => {
  const POINTER_TYPES = [
    'pointerdown',
    'pointerup',
    'mousedown',
    'mouseup',
    'touchstart',
    'touchend',
    'click',
  ] as const;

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
    ['the birds', () => birdsEl()],
  ])('a tap on %s never reaches the game world', async (_label, target) => {
    installMatchMedia(false);
    const { openWindowView } = await load();
    const onBack = vi.fn();
    openWindowView({ line: LINE, onBack });
    const reached = listenOnGameWorld();

    for (const type of POINTER_TYPES) {
      target().dispatchEvent(new Event(type, { bubbles: true, cancelable: true }));
    }
    expect(reached).toEqual([]);
  });

  it('a tap on the backdrop, line or birds neither closes the view nor calls onBack', async () => {
    installMatchMedia(false);
    const { openWindowView } = await load();
    const onBack = vi.fn();
    openWindowView({ line: LINE, onBack });

    viewEl()!.click();
    lineEl().click();
    birdsEl().click();

    expect(onBack).not.toHaveBeenCalled();
    expect(viewEl()).not.toBeNull();
  });

  it('a tap on BACK calls onBack and never reaches the game world', async () => {
    installMatchMedia(false);
    const { openWindowView } = await load();
    const onBack = vi.fn();
    openWindowView({ line: LINE, onBack });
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
