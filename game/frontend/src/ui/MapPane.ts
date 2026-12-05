/** The four places on the map picture, in the order they are named on screen. */
const PLACES = ['Room', 'Garden', 'Winter garden', 'Village'];

export interface MapPaneOptions {
  onClose?: () => void;
}

export interface MapPane {
  root: HTMLElement;
  open(): void;
  close(): void;
  isOpen(): boolean;
  destroy(): void;
}

/** Modal map view: the places picture with its four place names as live text, and a CLOSE button. */
export function createMapPane(options: MapPaneOptions = {}): MapPane {
  const root = document.createElement('div');
  root.className = 'map';
  root.setAttribute('data-map', '');
  root.setAttribute('role', 'dialog');
  root.setAttribute('aria-modal', 'true');
  root.setAttribute('aria-label', 'Map');
  root.style.zIndex = 'var(--z-L40)';
  root.hidden = true;

  const panel = document.createElement('div');
  panel.className = 'map__panel';
  const head = document.createElement('div');
  head.className = 'map__head';
  const title = document.createElement('h2');
  title.className = 'map__title';
  title.textContent = 'Map';
  const closeBtn = document.createElement('button');
  closeBtn.type = 'button';
  closeBtn.className = 'map__close';
  closeBtn.setAttribute('data-action', 'close');
  closeBtn.setAttribute('aria-label', 'Close map');
  closeBtn.textContent = 'CLOSE';
  head.append(title, closeBtn);

  const body = document.createElement('div');
  body.className = 'map__body';
  const picture = document.createElement('img');
  picture.className = 'map__picture';
  picture.src = `${import.meta.env.BASE_URL}art/map/places-map.png`;
  picture.alt = 'Picture of the places of Worldseed: the room, the garden, the winter garden and the village.';
  const names = document.createElement('ul');
  names.className = 'map__places';
  names.append(
    ...PLACES.map((place) => {
      const li = document.createElement('li');
      li.className = 'map__place';
      li.setAttribute('data-place', '');
      li.textContent = place;
      return li;
    }),
  );
  body.append(picture, names);
  panel.append(head, body);
  root.appendChild(panel);

  let opened = false;
  let alive = true;

  // The map owns every pointer event while it is open; the room behind never sees them.
  for (const type of ['pointerdown', 'pointerup', 'click', 'touchstart', 'mousedown']) {
    root.addEventListener(type, (e) => e.stopPropagation());
  }

  const close = () => {
    if (!opened) return;
    opened = false;
    root.hidden = true;
    options.onClose?.();
  };
  const onKey = (e: KeyboardEvent) => {
    if (e.key === 'Escape' && opened) close();
  };
  document.addEventListener('keydown', onKey);
  closeBtn.addEventListener('click', close);

  return {
    root,
    open() {
      if (!alive || opened) return;
      opened = true;
      root.hidden = false;
      closeBtn.focus?.();
    },
    close,
    isOpen: () => opened,
    destroy() {
      alive = false;
      opened = false;
      document.removeEventListener('keydown', onKey);
      root.remove();
    },
  };
}
