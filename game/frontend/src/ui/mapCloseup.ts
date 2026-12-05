export interface MapCloseupOptions {
  /** Called when BACK is tapped. The caller shows the map again. */
  onBack?: () => void;
}

export interface MapCloseup {
  root: HTMLElement;
  show(): void;
  hide(): void;
}

/** Close-up of the green mark, shown inside the map: the destination picture, the boy's line and BACK. */
export function createMapCloseup(options: MapCloseupOptions = {}): MapCloseup {
  const root = document.createElement('section');
  root.className = 'map__closeup';
  root.setAttribute('data-map-closeup', '');
  root.setAttribute('aria-label', 'Where the green mark leads');
  root.hidden = true;

  const panel = document.createElement('div');
  panel.className = 'map__closeup-panel';
  const picture = document.createElement('img');
  picture.className = 'map__destination';
  picture.src = `${import.meta.env.BASE_URL}art/map-destination.webp`;
  picture.alt = 'The Old Seed Tree at the end of a long dirt road, its doorway glowing green.';
  const line = document.createElement('p');
  line.className = 'map__closeup-line';
  line.textContent = 'THE GREEN MARK IS THE OLD SEED TREE, WAY AT THE END OF THE LONG ROAD.';
  const back = document.createElement('button');
  back.type = 'button';
  back.className = 'map__back';
  back.setAttribute('data-action', 'back');
  back.textContent = 'BACK';
  back.addEventListener('click', () => options.onBack?.());
  panel.append(picture, line, back);
  root.appendChild(panel);

  return {
    root,
    show() {
      root.hidden = false;
      back.focus?.();
    },
    hide() {
      root.hidden = true;
    },
  };
}
