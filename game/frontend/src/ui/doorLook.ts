import doorSheet from '../../public/art/outside/door-open.json';
import rainSheet from '../../public/art/outside/rain.json';
import gardenSceneUrl from '../art/garden-scene.webp';
import { hudButton, touchTarget } from './tokens';

// LOOK OUTSIDE on the home garden: a layer C overlay over the room. The door opens (its sheet plays once, then the
// last frame holds), then the view for the look's weather shows: a rainy view with animated rain and the boy's
// lines, or a sunny view. BACK removes the look and returns to the room. Reduced motion shows the view at once
// with still rain. Every timer and animation belongs to the look and is cleared by BACK or destroy().
// The art is sprite frames from the sheets' JSON frame data; nothing is drawn in code.

const ART = `${import.meta.env.BASE_URL}art/outside/`;
const DOOR_URL = `${ART}door-open.png`;
const RAIN_URL = `${ART}rain.png`;
const RAINY_BACKGROUND_URL = `${ART}garden-rain.webp`;
const DOOR_FRAMES = doorSheet.frameCount;
const DOOR_FPS = doorSheet.fps;
const DOOR_FRAME_W = doorSheet.frameWidth;
const DOOR_FRAME_H = doorSheet.frameHeight;
const RAIN_FRAMES = rainSheet.frameCount;
const RAIN_FPS = rainSheet.fps;
/** The door sheet is drawn at 2x: each art pixel is two CSS pixels, so it stays crisp. */
const DOOR_SCALE = 2;
/** The door sheet plays once in this long; the open door then holds until the view appears. */
const DOOR_SHEET_MS = (DOOR_FRAMES / DOOR_FPS) * 1000;
/** The view appears no later than this: the door is open at most 2 seconds. */
export const DOOR_OPEN_MAX_MS = 1500;
/** The top-right HUD button row (inventory, START OVER, WHAT NEXT?) sits in this band; the look keeps clear of it. */
const HUD_ROW_RESERVE = hudButton.inset + hudButton.size + hudButton.inset;
const BACK_LABEL = 'BACK';
const BACK_ARIA = 'Back to the room';
const INPUT_EVENTS = ['pointerdown', 'pointerup', 'mousedown', 'mouseup', 'touchstart', 'touchend', 'click'] as const;

/** The look for a home garden visit, as lookOutside returns it. */
export interface GardenLook {
  weather: 'rain' | 'sun';
  /** The boy's lines for the look. */
  lines: string[];
  /** The seed planting hint, or null. */
  hint: string | null;
}

export interface DoorLookOptions {
  host: HTMLElement;
  look: GardenLook;
  /** Called once, when BACK is pressed. */
  onBack: () => void;
  /** Called once, when the view appears. */
  onView?: () => void;
  /** Defaults to the player's reduced-motion preference. */
  reducedMotion?: boolean;
}

export interface DoorLook {
  root: HTMLElement;
  /** Removes the look and clears its timers and animations. Does not call onBack. Safe to call twice. */
  destroy(): void;
}

function style(el: HTMLElement, css: Partial<CSSStyleDeclaration>): void {
  Object.assign(el.style, css);
}

function prefersReducedMotion(): boolean {
  return typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

/**
 * The door: one frame at a time from the sheet, played once over DOOR_SHEET_MS, then left on its last frame.
 * The frame is set by background position; the animation is a Web Animation, so it needs no timer.
 */
function buildDoor(): HTMLElement {
  const door = document.createElement('div');
  door.setAttribute('data-door-look-door', '');
  door.setAttribute('aria-hidden', 'true');
  door.dataset.frames = String(DOOR_FRAMES);
  door.dataset.fps = String(DOOR_FPS);
  const width = DOOR_FRAME_W * DOOR_SCALE;
  const height = DOOR_FRAME_H * DOOR_SCALE;
  style(door, {
    position: 'absolute',
    left: '50%',
    top: '50%',
    transform: 'translate(-50%, -50%)',
    width: `${width}px`,
    height: `${height}px`,
    backgroundImage: `url("${DOOR_URL}")`,
    backgroundRepeat: 'no-repeat',
    backgroundSize: `${DOOR_FRAMES * width}px ${height}px`,
    backgroundPosition: `${-(DOOR_FRAMES - 1) * width}px 0px`,
    imageRendering: 'pixelated',
  });
  // jsdom has no Web Animations: the door then shows its last frame at once.
  if (typeof door.animate === 'function') {
    door.animate(
      [{ backgroundPositionX: '0px' }, { backgroundPositionX: `${-DOOR_FRAMES * width}px` }],
      { duration: DOOR_SHEET_MS, easing: `steps(${DOOR_FRAMES})`, iterations: 1 },
    );
  }
  return door;
}

/**
 * The rain: the rain sheet laid across the whole view, one frame at a time. With the sheet at N times the view
 * width, frame i sits at i/(N-1) of the position range; the steps easing lands exactly on each frame.
 * Still rain (reduced motion) holds the first frame and runs no animation.
 */
function buildRain(animated: boolean): HTMLElement {
  const rain = document.createElement('div');
  rain.setAttribute('data-rain', '');
  rain.setAttribute('aria-hidden', 'true');
  rain.dataset.motion = animated ? 'animated' : 'still';
  rain.dataset.frames = String(RAIN_FRAMES);
  rain.dataset.fps = String(RAIN_FPS);
  style(rain, {
    position: 'absolute',
    inset: '0',
    pointerEvents: 'none',
    backgroundImage: `url("${RAIN_URL}")`,
    backgroundRepeat: 'no-repeat',
    backgroundSize: `${RAIN_FRAMES * 100}% 100%`,
    backgroundPosition: '0% 0%',
    imageRendering: 'pixelated',
  });
  if (animated && typeof rain.animate === 'function') {
    const end = `${(RAIN_FRAMES / (RAIN_FRAMES - 1)) * 100}%`;
    rain.animate([{ backgroundPositionX: '0%' }, { backgroundPositionX: end }], {
      duration: (RAIN_FRAMES / RAIN_FPS) * 1000,
      easing: `steps(${RAIN_FRAMES})`,
      iterations: Infinity,
    });
  }
  return rain;
}

/** The view for the look: the weather's scene, the rain (rainy only), the boy's lines and BACK. */
function buildView(look: GardenLook, reducedMotion: boolean, onBack: () => void): HTMLElement {
  const rainy = look.weather === 'rain';
  const view = document.createElement('div');
  view.setAttribute('data-door-look-view', '');
  view.dataset.weather = look.weather;
  const background = rainy ? RAINY_BACKGROUND_URL : gardenSceneUrl;
  style(view, {
    position: 'absolute',
    inset: '0',
    display: 'flex',
    flexDirection: 'column',
    boxSizing: 'border-box',
    minHeight: '0',
    paddingTop: `${HUD_ROW_RESERVE}px`,
    paddingBottom: 'max(var(--space-sm), env(safe-area-inset-bottom))',
    paddingLeft: 'max(var(--space-sm), env(safe-area-inset-left))',
    paddingRight: 'max(var(--space-sm), env(safe-area-inset-right))',
    backgroundColor: 'var(--color-navy)',
    backgroundImage: `url("${background}")`,
    backgroundSize: 'cover',
    backgroundPosition: 'center',
  });
  if (rainy) view.appendChild(buildRain(!reducedMotion));

  // Positioned so the content paints over the rain, which is first in the view.
  const text = document.createElement('div');
  text.setAttribute('data-region', 'dialogue');
  style(text, {
    position: 'relative',
    marginTop: 'auto',
    boxSizing: 'border-box',
    minHeight: '0',
    maxHeight: '100%',
    overflow: 'auto',
    overflowWrap: 'anywhere',
    padding: 'var(--space-sm) var(--space-md)',
    background: 'var(--color-navy-veil)',
    color: 'var(--color-text)',
    fontFamily: 'var(--font-pixel)',
    fontSize: 'var(--font-body)',
    lineHeight: '1.4',
    textAlign: 'left',
  });
  const lines = look.hint ? [...look.lines, look.hint] : look.lines;
  for (const line of lines) {
    const p = document.createElement('p');
    p.style.margin = '0';
    p.style.overflowWrap = 'anywhere';
    p.textContent = line;
    text.appendChild(p);
  }

  const back = document.createElement('button');
  back.type = 'button';
  back.className = 'action-bar__button';
  back.setAttribute('data-action', 'back');
  back.setAttribute('aria-label', BACK_ARIA);
  back.dataset.touchTarget = String(touchTarget);
  back.textContent = BACK_LABEL;
  style(back, { minWidth: `${touchTarget}px`, minHeight: `${touchTarget}px`, flex: 'none' });
  back.addEventListener('click', onBack);

  const footer = document.createElement('div');
  style(footer, {
    position: 'relative',
    display: 'flex',
    justifyContent: 'flex-end',
    marginTop: 'var(--space-sm)',
    flex: 'none',
  });
  footer.appendChild(back);

  view.append(text, footer);
  return view;
}

/**
 * Starts the look over the host. Returns null when a look already runs in the host (a double tap starts one look).
 * With the door, the view shows after the door has opened (at most DOOR_OPEN_MAX_MS); without it, at once.
 */
export function startDoorLook(options: DoorLookOptions): DoorLook | null {
  const { host, look, onBack, onView } = options;
  if (host.querySelector('[data-door-look]')) return null;
  const reducedMotion = options.reducedMotion ?? prefersReducedMotion();

  const root = document.createElement('div');
  root.setAttribute('data-door-look', '');
  root.setAttribute('role', 'dialog');
  root.setAttribute('aria-modal', 'true');
  root.setAttribute('aria-label', 'Looking outside');
  style(root, {
    position: 'absolute',
    inset: '0',
    boxSizing: 'border-box',
    zIndex: 'var(--z-L40)',
    background: 'var(--color-navy)',
    overflow: 'hidden',
  });
  // The look owns every input: nothing reaches the room beneath it.
  for (const type of INPUT_EVENTS) {
    root.addEventListener(type, (event) => event.stopPropagation());
  }

  let closed = false;
  let doorTimer: ReturnType<typeof setTimeout> | undefined;
  let door: HTMLElement | null = null;

  const destroy = () => {
    if (closed) return;
    closed = true;
    clearTimeout(doorTimer);
    doorTimer = undefined;
    root.remove();
  };

  const showView = () => {
    if (closed) return;
    clearTimeout(doorTimer);
    doorTimer = undefined;
    door?.remove();
    door = null;
    root.appendChild(buildView(look, reducedMotion, () => {
      if (closed) return;
      destroy();
      onBack();
    }));
    onView?.();
  };

  host.appendChild(root);
  if (reducedMotion) {
    showView();
  } else {
    door = buildDoor();
    root.appendChild(door);
    doorTimer = setTimeout(showView, DOOR_OPEN_MAX_MS);
  }
  return { root, destroy };
}
