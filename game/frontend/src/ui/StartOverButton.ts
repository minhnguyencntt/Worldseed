import './hudButton.css';
export interface StartOverButtonOptions {
  onStartOver: () => void;
}

export interface StartOverButton {
  root: HTMLButtonElement;
  destroy(): void;
}

const iconUrl = `${import.meta.env.BASE_URL}art/start-over-icon.png`;

/**
 * Layer B HUD control: one touch-sized START OVER icon button, placed beside the inventory bag
 * on the room, outside view and garden screens. The label is the aria-label; the icon has no text.
 */
export function createStartOverButton(options: StartOverButtonOptions): StartOverButton {
  const root = document.createElement('button');
  root.type = 'button';
  root.className = 'start-over-button';
  root.setAttribute('data-start-over-button', '');
  root.setAttribute('aria-label', 'START OVER');
  root.dataset.touchTarget = '44';
  root.classList.add('hud-button');
  const img = document.createElement('img');
  img.src = iconUrl;
  img.alt = '';
  img.draggable = false;
  img.classList.add('hud-button__icon');
  img.classList.add('start-over-button__icon');
  root.appendChild(img);

  // The button owns its pointer events: the room behind never sees them, and only click acts.
  for (const type of ['pointerdown', 'pointerup', 'mousedown', 'touchstart']) {
    root.addEventListener(type, (e) => e.stopPropagation());
  }
  root.addEventListener('click', (e) => {
    e.stopPropagation();
    options.onStartOver();
  });

  return {
    root,
    destroy: () => root.remove(),
  };
}

let mounted: StartOverButton | undefined;

/** Mount the single button into `host`; mounting again returns the existing instance. */
export function mountStartOverButton(host: HTMLElement, options: StartOverButtonOptions): StartOverButton {
  if (mounted && host.contains(mounted.root)) return mounted;
  mounted = createStartOverButton(options);
  host.appendChild(mounted.root);
  return mounted;
}
