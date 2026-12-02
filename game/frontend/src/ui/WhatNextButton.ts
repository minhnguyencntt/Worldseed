import './hudButton.css';

export interface WhatNextButtonOptions {
  onOpen: () => void;
}

export interface WhatNextButton {
  root: HTMLButtonElement;
  destroy(): void;
}

const iconUrl = `${import.meta.env.BASE_URL}art/what-next-icon.png`;

/**
 * Layer B HUD control: one touch-sized WHAT NEXT? icon button in the shell row, beside START OVER
 * and the bag, on the room, outside view and garden screens. The label is the aria-label; the icon has no text.
 */
export function createWhatNextButton(options: WhatNextButtonOptions): WhatNextButton {
  const root = document.createElement('button');
  root.type = 'button';
  root.className = 'what-next-button';
  root.setAttribute('data-what-next-button', '');
  root.setAttribute('aria-label', 'WHAT NEXT?');
  root.dataset.touchTarget = '44';
  root.classList.add('hud-button');
  const img = document.createElement('img');
  img.src = iconUrl;
  img.alt = '';
  img.draggable = false;
  img.classList.add('hud-button__icon');
  img.classList.add('what-next-button__icon');
  root.appendChild(img);

  // The button owns its pointer events: the screen behind never sees them, and only click acts.
  for (const type of ['pointerdown', 'pointerup', 'mousedown', 'touchstart']) {
    root.addEventListener(type, (e) => e.stopPropagation());
  }
  root.addEventListener('click', (e) => {
    e.stopPropagation();
    options.onOpen();
  });

  return {
    root,
    destroy: () => root.remove(),
  };
}

let mounted: WhatNextButton | undefined;

/** Mount the single button into `host`; mounting again returns the existing instance. */
export function mountWhatNextButton(host: HTMLElement, options: WhatNextButtonOptions): WhatNextButton {
  if (mounted && host.contains(mounted.root)) return mounted;
  mounted = createWhatNextButton(options);
  host.appendChild(mounted.root);
  return mounted;
}
