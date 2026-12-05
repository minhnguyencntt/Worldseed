import './windowView.css';
import birdsSheet from '../../public/art/window-birds.json';
import { touchTarget, typeSizes } from './tokens';

export interface WindowViewOptions {
  /** The boy's line, shown as live text. */
  line: string;
  /** Called once when BACK is tapped, after the view has been removed. */
  onBack: () => void;
}

export interface WindowView {
  /** The full-screen view; the panel is its content. */
  root: HTMLElement;
  /** Idempotent: removes the view, its timers and its listeners. Does not call onBack. */
  close(): void;
}

const VIEW_URL = `${import.meta.env.BASE_URL}art/window-view.png`;
const BIRDS_URL = `${import.meta.env.BASE_URL}art/window-birds.png`;
const FRAME_COUNT = birdsSheet.frameCount;
const FRAME_MS = 1000 / birdsSheet.fps;
const REDUCE_QUERY = '(prefers-reduced-motion: reduce)';

/** Birds in the sky of the window opening, as left/top percentages of the picture. */
const BIRD_SPOTS: { left: number; top: number }[] = [
  { left: 36, top: 20 },
  { left: 52, top: 13 },
  { left: 61, top: 27 },
];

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
 * Layer C interaction overlay: the open-window view. It covers the room with the window art,
 * animated birds and the boy's line, and BACK returns to the room. The backdrop owns all pointer
 * and touch input while it is open, so nothing reaches the game behind it.
 * Birds loop their sheet frames at its fps; under reduced motion they show frame 0 and nothing runs.
 */
export function openWindowView(options: WindowViewOptions): WindowView {
  let closed = false;
  let frame = 0;
  let timer: ReturnType<typeof setInterval> | undefined;
  const motion = window.matchMedia(REDUCE_QUERY);

  const root = document.createElement('div');
  root.className = 'window-view';
  root.setAttribute('data-window-view', '');
  root.setAttribute('role', 'dialog');
  root.setAttribute('aria-modal', 'true');
  root.setAttribute('aria-label', 'Window');
  // Inline so the overlay layering holds even if the stylesheet has not loaded yet.
  root.style.position = 'fixed';
  root.style.inset = '0';
  root.style.zIndex = 'var(--z-L40)';

  const panel = document.createElement('div');
  panel.className = 'window-view__panel';

  const scene = document.createElement('div');
  scene.className = 'window-view__scene';
  const picture = document.createElement('div');
  picture.className = 'window-view__picture';
  const art = document.createElement('img');
  art.className = 'window-view__art';
  art.src = VIEW_URL;
  art.alt = 'An open window onto a green valley';
  art.draggable = false;

  const birds = document.createElement('div');
  birds.className = 'window-view__birds';
  birds.setAttribute('data-window-birds', '');
  birds.setAttribute('aria-hidden', 'true');
  birds.dataset.frame = '0';
  const birdEls = BIRD_SPOTS.map((spot) => {
    const bird = document.createElement('span');
    bird.className = 'window-view__bird';
    bird.style.left = `${spot.left}%`;
    bird.style.top = `${spot.top}%`;
    bird.style.backgroundImage = `url("${BIRDS_URL}")`;
    bird.style.backgroundSize = `${FRAME_COUNT * 100}% 100%`;
    return bird;
  });
  birds.append(...birdEls);
  picture.append(art, birds);
  scene.appendChild(picture);

  const line = document.createElement('p');
  line.className = 'window-view__line';
  line.setAttribute('data-window-line', '');
  line.style.fontSize = `${typeSizes.body}px`;
  line.textContent = options.line;

  const back = document.createElement('button');
  back.type = 'button';
  back.className = 'window-view__back';
  back.setAttribute('data-window-back', '');
  back.dataset.touchTarget = String(touchTarget);
  back.textContent = 'BACK';

  panel.append(scene, line, back);
  root.appendChild(panel);

  // Frame n of the sheet: bird i shows frame n + i, so the flock does not beat in step.
  const showFrame = (n: number) => {
    frame = n;
    birds.dataset.frame = String(n);
    birdEls.forEach((bird, i) => {
      const shown = (n + i) % FRAME_COUNT;
      bird.style.backgroundPosition = `${(shown * 100) / (FRAME_COUNT - 1)}% 0`;
    });
  };

  const stopBirds = () => {
    if (timer === undefined) return;
    clearInterval(timer);
    timer = undefined;
  };

  const startBirds = () => {
    stopBirds();
    if (motion.matches) {
      showFrame(0);
      return;
    }
    timer = setInterval(() => showFrame((frame + 1) % FRAME_COUNT), FRAME_MS);
  };

  const onMotionChange = (event: { matches: boolean }) => {
    if (closed) return;
    if (event.matches) {
      stopBirds();
      showFrame(0);
    } else {
      startBirds();
    }
  };

  function close() {
    if (closed) return;
    closed = true;
    stopBirds();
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
  startBirds();

  return { root, close };
}
