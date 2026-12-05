// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createDefaultState } from '../room/gameState';
import { lookOutside, RAIN_LINE, SEED_PLANT_HINT } from '../room/interactions';
import { DOOR_OPEN_MAX_MS, startDoorLook, type DoorLook, type DoorLookOptions, type GardenLook } from './doorLook';

// Contract for the LOOK OUTSIDE door look (doorLook.ts). It is a layer C overlay over the room:
//  - startDoorLook(options) mounts `[data-door-look]` into options.host and starts the door. It
//    returns the look, or null when a look is already running (a double tap starts only one).
//    options: { host, look: GardenLook, onBack(), onView?(), reducedMotion? }
//    GardenLook: { weather: 'rain' | 'sun', lines: string[], hint: string | null }, as lookOutside
//    returns it for a home garden look. reducedMotion defaults to the player's preference.
//  - The door: `[data-door-look-door]` plays the door sheet (public/art/outside/door-open.png,
//    frame data in door-open.json; data-frames and data-fps hold them). It is shown first and
//    hidden when the view appears. The view must appear within DOOR_OPEN_MAX_MS (at most 2 s).
//  - The view: `[data-door-look-view]` with data-weather 'rain' or 'sun'. It is not shown during
//    the door. onView (if given) is called once, when the view appears.
//  - Rain (rainy view only): `[data-rain]` plays the rain sheet (rain.png, rain.json; data-frames
//    and data-fps). data-motion is 'animated' while motion is allowed and 'still' under reduced
//    motion. No canvas or drawn shapes: the art is sprite frames.
//  - The boy's lines: `[data-region="dialogue"]` as live text. A rainy look shows RAIN_LINE; the
//    seed planting hint (look.hint) shows on rainy and sunny looks. A sunny look never says rain.
//  - BACK: `button[data-action="back"]`, labelled 'Back to the room', 44x44 px or larger. It is only
//    in the view. Pressing it removes the look and calls onBack once. The room is left as it was.
//  - Reduced motion: no door at all; the view shows at once with a still rain sheet, and no timers run.
//  - destroy() (leaving the room): removes the look, clears its timers and does not call onBack.
//  - Pointer, mouse, touch and click input on the look never reaches the room beneath it.

const DOOR_SHEET = JSON.parse(readFileSync(join(__dirname, '../../public/art/outside/door-open.json'), 'utf8')) as {
  frameWidth: number;
  frameHeight: number;
  frameCount: number;
  fps: number;
};
const RAIN_SHEET = JSON.parse(readFileSync(join(__dirname, '../../public/art/outside/rain.json'), 'utf8')) as {
  frameWidth: number;
  frameHeight: number;
  frameCount: number;
  fps: number;
};
const DOOR_MS = (DOOR_SHEET.frameCount / DOOR_SHEET.fps) * 1000;
const TOUCH_TARGET = 44;
const BLOCKED_INPUT = ['pointerdown', 'pointerup', 'mousedown', 'mouseup', 'touchstart', 'click'] as const;

const RAIN_LOOK: GardenLook = { weather: 'rain', lines: [RAIN_LINE], hint: null };
const SUN_LOOK: GardenLook = { weather: 'sun', lines: [], hint: null };

let host: HTMLElement;
let room: HTMLElement;
let onBack: ReturnType<typeof vi.fn>;
const started: DoorLook[] = [];

/** Starts a look on the host. Uses the explicit reduced-motion choice, else no reduced motion. */
function start(look: GardenLook, over: Partial<DoorLookOptions> = {}): DoorLook | null {
  const result = startDoorLook({ host, look, onBack, reducedMotion: false, ...over });
  if (result) started.push(result);
  return result;
}

const visibleEl = (selector: string): HTMLElement | null => {
  const el = host.querySelector<HTMLElement>(selector);
  return el && el.isConnected && !el.hidden ? el : null;
};
const doorShown = () => visibleEl('[data-door-look-door]');
const viewShown = () => visibleEl('[data-door-look-view]');
const view = () => host.querySelector<HTMLElement>('[data-door-look-view]')!;
const back = () => host.querySelector<HTMLButtonElement>('[data-door-look] button[data-action="back"]');
const dialogue = () => host.querySelector<HTMLElement>('[data-door-look] [data-region="dialogue"]')!;
const rain = () => host.querySelector<HTMLElement>('[data-door-look] [data-rain]');
const looks = () => host.querySelectorAll('[data-door-look]');

/** The look for the next home garden visit, from the same rule the game uses. */
function nextGardenLook(state: ReturnType<typeof createDefaultState>): GardenLook {
  const look = lookOutside(state, 'garden');
  return { weather: look.weather as 'rain' | 'sun', lines: look.lines, hint: look.hint };
}

/** Opens the door and runs it to the view. */
function runDoor(): void {
  vi.advanceTimersByTime(DOOR_OPEN_MAX_MS);
}

function installMatchMedia(reduce: boolean) {
  vi.stubGlobal('matchMedia', (q: string) => ({
    matches: reduce,
    media: q,
    addEventListener() {},
    removeEventListener() {},
    addListener() {},
    removeListener() {},
  }));
}

beforeEach(() => {
  vi.useFakeTimers();
  installMatchMedia(false);
  document.body.replaceChildren();
  host = document.createElement('div');
  room = document.createElement('main');
  room.setAttribute('data-room-screen', '');
  host.appendChild(room);
  document.body.appendChild(host);
  onBack = vi.fn();
});

afterEach(() => {
  for (const look of started.splice(0)) look.destroy();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  document.body.replaceChildren();
});

describe('door transition length', () => {
  it('the door sheet itself plays for at most 2 seconds, and the look never waits longer', () => {
    expect(DOOR_MS).toBeLessThanOrEqual(2000);
    expect(DOOR_OPEN_MAX_MS).toBeLessThanOrEqual(2000);
    expect(DOOR_OPEN_MAX_MS).toBeGreaterThanOrEqual(DOOR_MS);
  });

  it('starts with the door showing and no view', () => {
    start(RAIN_LOOK);
    expect(doorShown()).not.toBeNull();
    expect(viewShown()).toBeNull();
    expect(back()).toBeNull();
  });

  it('keeps the door until its sheet has played, then the view is not shown before it', () => {
    start(RAIN_LOOK);
    vi.advanceTimersByTime(DOOR_MS - 50);
    expect(doorShown()).not.toBeNull();
    expect(viewShown()).toBeNull();
  });

  it('shows the view within 2 seconds and hides the door', () => {
    start(RAIN_LOOK);
    vi.advanceTimersByTime(DOOR_OPEN_MAX_MS);
    expect(viewShown()).not.toBeNull();
    expect(doorShown()).toBeNull();
    expect(back()).not.toBeNull();
  });

  it('plays the door with the frame count and fps of its sheet', () => {
    start(RAIN_LOOK);
    const door = host.querySelector<HTMLElement>('[data-door-look-door]')!;
    expect(door.dataset.frames).toBe(String(DOOR_SHEET.frameCount));
    expect(door.dataset.fps).toBe(String(DOOR_SHEET.fps));
    expect(door.style.backgroundImage).toContain('art/outside/door-open.png');
  });

  it('calls onView once, when the view appears and not during the door', () => {
    const onView = vi.fn();
    start(RAIN_LOOK, { onView });
    vi.advanceTimersByTime(DOOR_MS - 50);
    expect(onView).not.toHaveBeenCalled();
    vi.advanceTimersByTime(DOOR_OPEN_MAX_MS);
    expect(onView).toHaveBeenCalledTimes(1);
  });
});

describe('rainy then sunny, with BACK after each', () => {
  it('the first look is rainy: animated rain from the rain sheet and the boy rain line', () => {
    start(RAIN_LOOK);
    runDoor();
    expect(view().dataset.weather).toBe('rain');
    const r = rain()!;
    expect(r).not.toBeNull();
    expect(r.dataset.motion).toBe('animated');
    expect(r.dataset.frames).toBe(String(RAIN_SHEET.frameCount));
    expect(r.dataset.fps).toBe(String(RAIN_SHEET.fps));
    expect(r.style.backgroundImage).toContain('art/outside/rain.png');
    expect(dialogue().textContent).toContain(RAIN_LINE);
  });

  it('the second look is sunny: no rain layer and no rain line', () => {
    const state = createDefaultState();
    const first = start(nextGardenLook(state));
    runDoor();
    back()!.click();
    expect(first).not.toBeNull();

    const second = start(nextGardenLook(state));
    expect(second).not.toBeNull();
    runDoor();
    expect(view().dataset.weather).toBe('sun');
    expect(rain()).toBeNull();
    expect(dialogue().textContent ?? '').not.toMatch(/rain/i);
  });

  it('rainy then sunny come in that order across two looks from the saved rule', () => {
    const state = createDefaultState();
    const weathers: string[] = [];
    for (let i = 0; i < 2; i++) {
      const look = start(nextGardenLook(state))!;
      expect(look).not.toBeNull();
      runDoor();
      weathers.push(view().dataset.weather!);
      back()!.click();
    }
    expect(weathers).toEqual(['rain', 'sun']);
  });

  it('BACK returns to the room both times: the look is gone and the room is not hidden', () => {
    const state = createDefaultState();
    for (let i = 0; i < 2; i++) {
      start(nextGardenLook(state));
      runDoor();
      back()!.click();
      expect(looks()).toHaveLength(0);
      expect(room.hidden).toBe(false);
      expect(room.isConnected).toBe(true);
    }
    expect(onBack).toHaveBeenCalledTimes(2);
  });

  it('each door opens for at most 2 seconds on both looks', () => {
    const state = createDefaultState();
    for (let i = 0; i < 2; i++) {
      start(nextGardenLook(state));
      expect(doorShown()).not.toBeNull();
      vi.advanceTimersByTime(DOOR_OPEN_MAX_MS);
      expect(viewShown()).not.toBeNull();
      back()!.click();
    }
  });
});

describe('double tap starts only one look', () => {
  it('a second start while the first runs returns null and adds no second look or timer', () => {
    const first = start(RAIN_LOOK);
    expect(first).not.toBeNull();
    const timers = vi.getTimerCount();
    const second = start(RAIN_LOOK);
    expect(second).toBeNull();
    expect(looks()).toHaveLength(1);
    expect(vi.getTimerCount()).toBe(timers);
  });

  it('a double tap during the door still gives one view and one onView call', () => {
    const onView = vi.fn();
    start(RAIN_LOOK, { onView });
    start(RAIN_LOOK, { onView });
    vi.advanceTimersByTime(DOOR_OPEN_MAX_MS);
    expect(onView).toHaveBeenCalledTimes(1);
    expect(host.querySelectorAll('[data-door-look-view]')).toHaveLength(1);
  });

  it('a double tap on BACK calls onBack once', () => {
    start(RAIN_LOOK);
    runDoor();
    const b = back()!;
    b.click();
    b.click();
    expect(onBack).toHaveBeenCalledTimes(1);
    expect(looks()).toHaveLength(0);
  });

  it('a new look can start after BACK', () => {
    start(RAIN_LOOK);
    runDoor();
    back()!.click();
    const again = start(SUN_LOOK);
    expect(again).not.toBeNull();
    expect(looks()).toHaveLength(1);
  });
});

describe('reduced motion', () => {
  it('shows the view at once with no door', () => {
    start(RAIN_LOOK, { reducedMotion: true });
    expect(doorShown()).toBeNull();
    expect(viewShown()).not.toBeNull();
    expect(back()).not.toBeNull();
  });

  it('shows the rain still, with no timers running', () => {
    start(RAIN_LOOK, { reducedMotion: true });
    expect(rain()!.dataset.motion).toBe('still');
    expect(dialogue().textContent).toContain(RAIN_LINE);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('follows the player preference when no choice is given', () => {
    installMatchMedia(true);
    const look = startDoorLook({ host, look: RAIN_LOOK, onBack });
    if (look) started.push(look);
    expect(look).not.toBeNull();
    expect(doorShown()).toBeNull();
    expect(viewShown()).not.toBeNull();
    expect(rain()!.dataset.motion).toBe('still');
  });

  it('shows a sunny look at once too, with no rain', () => {
    start(SUN_LOOK, { reducedMotion: true });
    expect(view().dataset.weather).toBe('sun');
    expect(rain()).toBeNull();
  });

  it('BACK still returns to the room under reduced motion', () => {
    start(RAIN_LOOK, { reducedMotion: true });
    back()!.click();
    expect(onBack).toHaveBeenCalledTimes(1);
    expect(looks()).toHaveLength(0);
  });
});

describe('BACK and cleanup', () => {
  it('destroy removes the look, clears its timers and never calls onBack', () => {
    const look = start(RAIN_LOOK)!;
    look.destroy();
    expect(vi.getTimerCount()).toBe(0);
    expect(look.root.isConnected).toBe(false);
    vi.advanceTimersByTime(5000);
    expect(host.querySelector('[data-door-look-view]')).toBeNull();
    expect(onBack).not.toHaveBeenCalled();
  });

  it('destroy during the door cancels the pending view', () => {
    const onView = vi.fn();
    const look = start(RAIN_LOOK, { onView })!;
    vi.advanceTimersByTime(300);
    look.destroy();
    vi.advanceTimersByTime(5000);
    expect(onView).not.toHaveBeenCalled();
    expect(host.querySelector('[data-door-look-view]')).toBeNull();
    expect(host.querySelector('[data-door-look-door]')).toBeNull();
  });

  it('destroy after the view removes the rain and the view too', () => {
    const look = start(RAIN_LOOK)!;
    runDoor();
    look.destroy();
    expect(host.querySelector('[data-door-look]')).toBeNull();
    expect(host.querySelector('[data-rain]')).toBeNull();
    expect(vi.getTimerCount()).toBe(0);
  });

  it('destroy twice is safe', () => {
    const look = start(RAIN_LOOK)!;
    look.destroy();
    expect(() => look.destroy()).not.toThrow();
  });

  it('after destroy a new look can start', () => {
    start(RAIN_LOOK)!.destroy();
    expect(start(SUN_LOOK)).not.toBeNull();
  });

  it('BACK after the view removes the whole look, not only the view', () => {
    start(RAIN_LOOK);
    runDoor();
    back()!.click();
    expect(host.querySelector('[data-door-look]')).toBeNull();
    expect(host.querySelector('[data-rain]')).toBeNull();
    expect(vi.getTimerCount()).toBe(0);
  });

  it('keeps taps on the look from reaching the room beneath', () => {
    const beneath = vi.fn();
    host.addEventListener('pointerdown', beneath);
    host.addEventListener('click', beneath);
    start(RAIN_LOOK);
    const root = host.querySelector('[data-door-look]')!;
    for (const type of BLOCKED_INPUT) root.dispatchEvent(new Event(type, { bubbles: true }));
    runDoor();
    for (const type of BLOCKED_INPUT) view().dispatchEvent(new Event(type, { bubbles: true }));
    expect(beneath).not.toHaveBeenCalled();
  });
});

describe('the seed holder hint', () => {
  it('shows the planting hint on a rainy look', () => {
    start({ ...RAIN_LOOK, hint: SEED_PLANT_HINT });
    runDoor();
    expect(view().textContent).toContain(SEED_PLANT_HINT);
    expect(view().textContent).toContain(RAIN_LINE);
  });

  it('shows the planting hint on a sunny look too', () => {
    start({ ...SUN_LOOK, hint: SEED_PLANT_HINT });
    runDoor();
    expect(view().textContent).toContain(SEED_PLANT_HINT);
    expect(view().dataset.weather).toBe('sun');
  });

  it('shows no planting hint when the look has none', () => {
    start(RAIN_LOOK);
    runDoor();
    expect(view().textContent).not.toContain(SEED_PLANT_HINT);
  });

  it('the seed hint is shown from lookOutside when a seed is held and the patch is empty', () => {
    const state = createDefaultState();
    state.inventory = [{ id: 'seed', name: 'Seed' } as never];
    start(nextGardenLook(state));
    runDoor();
    expect(view().textContent).toContain(SEED_PLANT_HINT);
  });
});

describe('view content and layout contract', () => {
  it('the boy lines are live text and the look has no canvas or image elements', () => {
    start(RAIN_LOOK);
    runDoor();
    expect(dialogue().querySelector('img,canvas')).toBeNull();
    expect(host.querySelector('[data-door-look] canvas')).toBeNull();
    expect(host.querySelector('[data-door-look] img')).toBeNull();
  });

  it('BACK is a real labelled button of at least 44x44 px', () => {
    start(RAIN_LOOK);
    runDoor();
    const b = back()!;
    expect(b.tagName).toBe('BUTTON');
    expect(b.type).toBe('button');
    expect(b.getAttribute('aria-label') || b.textContent).toMatch(/back/i);
    expect(b.dataset.touchTarget).toBe(String(TOUCH_TARGET));
    expect(parseFloat(getComputedStyle(b).minWidth)).toBeGreaterThanOrEqual(TOUCH_TARGET);
    expect(parseFloat(getComputedStyle(b).minHeight)).toBeGreaterThanOrEqual(TOUCH_TARGET);
  });

  it('the look sits in the dialogs layer', () => {
    const look = start(RAIN_LOOK)!;
    expect(look.root.getAttribute('role')).toBe('dialog');
    expect(look.root.getAttribute('aria-modal')).toBe('true');
    expect(look.root.style.zIndex).toMatch(/var\(--z-L(40|50|60)\)/);
  });

  it.each([
    [320, 568],
    [568, 320],
  ])('at %ix%i the rain view keeps its text wrapping and BACK at least 44x44', (w, h) => {
    // jsdom does no layout: the wrapping and the minimum size are checked from the computed style.
    start(RAIN_LOOK);
    runDoor();
    const region = dialogue();
    expect(getComputedStyle(region).overflowWrap).toMatch(/anywhere|break-word/);
    expect(getComputedStyle(region).overflow).not.toBe('hidden');
    const b = back()!;
    const bw = parseFloat(getComputedStyle(b).minWidth);
    const bh = parseFloat(getComputedStyle(b).minHeight);
    expect(bw).toBeGreaterThanOrEqual(TOUCH_TARGET);
    expect(bh).toBeGreaterThanOrEqual(TOUCH_TARGET);
    expect(bw).toBeLessThanOrEqual(w);
    expect(bh).toBeLessThanOrEqual(h);
  });
});
