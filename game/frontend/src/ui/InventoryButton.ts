import './hudButton.css';
import './backpack.css';
import bagUrl from '../art/inventory-bag.png';

export interface InventoryButtonOptions {
  onOpen: () => void;
}

export interface InventoryButton {
  root: HTMLButtonElement;
  setDisabled(disabled: boolean): void;
  setPressed(pressed: boolean): void;
  /** Shows or hides the pulsing dot that leads the boy to the seed in the Backpack. */
  setMarker(shown: boolean): void;
  destroy(): void;
}

/** Layer B HUD control: one touch-sized bag button, fixed in the same corner on every screen. */
export function createInventoryButton(options: InventoryButtonOptions): InventoryButton {
  const root = document.createElement('button');
  root.type = 'button';
  root.className = 'inventory-button';
  root.setAttribute('data-inventory-button', '');
  root.setAttribute('aria-label', 'Open inventory');
  root.setAttribute('aria-pressed', 'false');
  root.dataset.touchTarget = '44';
  root.classList.add('hud-button');
  const img = document.createElement('img');
  img.src = bagUrl;
  img.alt = '';
  img.draggable = false;
  img.classList.add('hud-button__icon');
  img.classList.add('inventory-button__icon');
  root.appendChild(img);
  // A decoration only: no text, hidden from assistive tech; a tap on it is a tap on the button.
  const marker = document.createElement('span');
  marker.className = 'inventory-button__marker';
  marker.setAttribute('data-backpack-marker', '');
  marker.setAttribute('aria-hidden', 'true');
  marker.hidden = true;
  root.appendChild(marker);

  // The button owns its pointer events: the room behind never sees them, and only click opens.
  for (const type of ['pointerdown', 'pointerup', 'mousedown', 'touchstart']) {
    root.addEventListener(type, (e) => e.stopPropagation());
  }
  root.addEventListener('click', (e) => {
    e.stopPropagation();
    if (root.disabled) return;
    options.onOpen();
  });

  return {
    root,
    setDisabled: (d) => {
      root.disabled = d;
    },
    setPressed: (p) => root.setAttribute('aria-pressed', String(p)),
    setMarker: (shown) => {
      marker.hidden = !shown;
    },
    destroy: () => root.remove(),
  };
}

let mounted: InventoryButton | undefined;

/** Mount the single button into `host`; mounting again returns the existing instance. */
export function mountInventoryButton(host: HTMLElement, options: InventoryButtonOptions): InventoryButton {
  if (mounted && host.contains(mounted.root)) return mounted;
  mounted = createInventoryButton(options);
  host.appendChild(mounted.root);
  return mounted;
}
