import './shellScreen.css';
import sproutsSheet from '../../public/art/shell-sprouts.json';
import { typeSizes } from './tokens';

/** The boy's line in the Game Shell close-up. */
export const SHELL_SCREEN_LINE = 'LOOK! THE LITTLE SPROUTS ARE GROWING!';

export interface ShellScreenOptions {
  /** Called once when BACK is tapped, after the view has been removed. */
  onBack: () => void;
}

export interface ShellScreen {
  /** The full-screen view; the panel is its content. */
  root: HTMLElement;
  /** Idempotent: removes the view, its timers and its listeners. Does not call onBack. */
  close(): void;
}

const SPROUTS_URL = `${import.meta.env.BASE_URL}art/shell-sprouts.png`;
const FRAME_COUNT = sproutsSheet.frameCount;
const LAST_FRAME = FRAME_COUNT - 1;
const FRAME_MS = 1000 / sproutsSheet.fps;
/** The grown frame is held this long before the growth starts again. */
const HOLD_MS = 1200;
const REDUCE_QUERY = '(prefers-reduced-motion: reduce)';

/** Every input type that the game world listens to; the view stops all of them. */
const BLOCKED_INPUT = [
  'pointerdown',
  'pointerup',
  'mousedown',
  'mouseup',
  'touchstart',
  'touchend',
  'click',
] as const;

/**
 * Layer C interaction overlay: the Game Shell close-up. It covers the room with the sprouts
 * growing on the shell's screen and the boy's line; BACK returns to the room. The view owns all
 * pointer and touch input while it is open, so nothing reaches the game behind it.
 * The sprouts loop from the smallest frame to the grown frame and hold it; under reduced motion
 * they show only the grown frame, still. Nothing here reads or writes saved state.
 */
export function openShellScreen(options: ShellScreenOptions): ShellScreen {
  let closed = false;
  let frame = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const motion = window.matchMedia(REDUCE_QUERY);

  const root = document.createElement('div');
  root.className = 'shell-screen';
  root.setAttribute('data-shell-screen', '');
  root.setAttribute('role', 'dialog');
  root.setAttribute('aria-modal', 'true');
  root.setAttribute('aria-label', 'Game Shell');
  // Inline so the overlay layering holds even if the stylesheet has not loaded yet.
  root.style.position = 'fixed';
  root.style.inset = '0';
  root.style.zIndex = 'var(--z-L40)';

  const panel = document.createElement('div');
  panel.className = 'shell-screen__panel';

  const scene = document.createElement('div');
  scene.className = 'shell-screen__scene';

  const sprouts = document.createElement('div');
  sprouts.className = 'shell-screen__sprouts';
  sprouts.setAttribute('data-shell-sprouts', '');
  sprouts.setAttribute('role', 'img');
  sprouts.setAttribute('aria-label', 'Game Shell with sprouts growing from its screen');
  sprouts.style.backgroundImage = `url("${SPROUTS_URL}")`;
  sprouts.dataset.frame = '0';
  scene.appendChild(sprouts);

  const line = document.createElement('p');
  line.className = 'shell-screen__line';
  line.setAttribute('data-shell-screen-line', '');
  line.style.fontSize = `${typeSizes.body}px`;
  line.textContent = SHELL_SCREEN_LINE;

  const back = document.createElement('button');
  back.type = 'button';
  back.className = 'shell-screen__back';
  back.setAttribute('data-shell-screen-back', '');
  back.textContent = 'BACK';

  panel.append(scene, line, back);
  root.appendChild(panel);

  const showFrame = (n: number) => {
    frame = n;
    sprouts.dataset.frame = String(n);
    sprouts.style.backgroundPosition = `${(n * 100) / (FRAME_COUNT - 1)}% 0`;
  };

  const stopGrowth = () => {
    if (timer === undefined) return;
    clearTimeout(timer);
    timer = undefined;
  };

  // Each step shows the next frame after one frame time; the grown frame is held, then growth restarts.
  const scheduleStep = () => {
    timer = setTimeout(() => {
      timer = undefined;
      showFrame(frame === LAST_FRAME ? 0 : frame + 1);
      scheduleStep();
    }, frame === LAST_FRAME ? HOLD_MS : FRAME_MS);
  };

  const startGrowth = () => {
    stopGrowth();
    if (motion.matches) {
      showFrame(LAST_FRAME);
      return;
    }
    showFrame(0);
    scheduleStep();
  };

  const onMotionChange = (event: { matches: boolean }) => {
    if (closed) return;
    if (event.matches) {
      stopGrowth();
      showFrame(LAST_FRAME);
    } else {
      startGrowth();
    }
  };

  function close() {
    if (closed) return;
    closed = true;
    stopGrowth();
    motion.removeEventListener('change', onMotionChange);
    root.remove();
  }

  back.addEventListener('click', (e) => {
    e.stopPropagation();
    if (closed) return;
    close();
    options.onBack();
  });

  // The view owns all pointer and touch input while it is open: nothing reaches the game behind.
  for (const type of BLOCKED_INPUT) {
    root.addEventListener(type, (e) => e.stopPropagation());
  }

  document.body.appendChild(root);
  motion.addEventListener('change', onMotionChange);
  startGrowth();

  return { root, close };
}
