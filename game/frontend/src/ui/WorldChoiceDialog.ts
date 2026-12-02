import './worldChoiceDialog.css';
import gardenPictureUrl from '../art/world-choice-garden.webp';
import winterPictureUrl from '../art/world-choice-winter.webp';
import { touchTarget } from './tokens';

/** The worlds LOOK OUTSIDE and GO OUTSIDE can open. */
export type WorldChoice = 'garden' | 'winter';

export interface WorldChoiceDialogOptions {
  onPick: (world: WorldChoice) => void;
  onCancel: () => void;
}

export interface WorldChoiceDialog {
  root: HTMLElement;
  open(): void;
  close(): void;
  isOpen(): boolean;
  /** Idempotent: removes the DOM; a later open does nothing. */
  destroy(): void;
}

/**
 * Layer C modal: a game-styled choice between THE HOME GARDEN and THE WINTER FESTIVAL, with CANCEL.
 * One tap on a world closes the dialog and reports it; CANCEL and Escape close it without a pick.
 * The panel owns every pointer and touch event while open, so the room beneath never sees them.
 */
export function createWorldChoiceDialog(options: WorldChoiceDialogOptions): WorldChoiceDialog {
  const root = document.createElement('div');
  root.className = 'world-choice';
  root.setAttribute('data-world-choice', '');
  root.setAttribute('role', 'dialog');
  root.setAttribute('aria-modal', 'true');
  root.setAttribute('aria-label', 'Choose a world');
  // Inline so the layering holds even before the stylesheet loads.
  root.style.zIndex = 'var(--z-L40)';
  root.hidden = true;

  const panel = document.createElement('div');
  panel.className = 'world-choice__panel';

  const question = document.createElement('p');
  question.className = 'world-choice__question';
  question.textContent = 'WHERE TO?';

  const garden = makeWorldButton('garden', 'THE HOME GARDEN', gardenPictureUrl);
  const winter = makeWorldButton('winter', 'THE WINTER FESTIVAL', winterPictureUrl);
  const cancel = document.createElement('button');
  cancel.type = 'button';
  cancel.className = 'world-choice__button world-choice__button--cancel';
  cancel.dataset.action = 'cancel';
  cancel.dataset.touchTarget = String(touchTarget);
  cancel.textContent = 'CANCEL';

  const worlds = document.createElement('div');
  worlds.className = 'world-choice__worlds';
  worlds.append(garden, winter);
  panel.append(question, worlds, cancel);
  root.appendChild(panel);

  let open = false;
  let alive = true;

  const close = () => {
    if (!open) return;
    open = false;
    root.hidden = true;
  };

  const pick = (world: WorldChoice) => {
    if (!alive || !open) return;
    close();
    options.onPick(world);
  };

  const cancelChoice = () => {
    if (!alive || !open) return;
    close();
    options.onCancel();
  };

  for (const type of ['pointerdown', 'pointerup', 'mousedown', 'mouseup', 'touchstart', 'touchend', 'click']) {
    root.addEventListener(type, (e) => e.stopPropagation());
  }
  garden.addEventListener('click', () => pick('garden'));
  winter.addEventListener('click', () => pick('winter'));
  cancel.addEventListener('click', cancelChoice);
  root.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') cancelChoice();
  });

  return {
    root,
    open() {
      if (!alive) return;
      open = true;
      root.hidden = false;
      garden.focus({ preventScroll: true });
    },
    close,
    isOpen: () => open,
    destroy() {
      alive = false;
      open = false;
      root.remove();
    },
  };
}

function makeWorldButton(world: WorldChoice, label: string, pictureUrl: string): HTMLButtonElement {
  const b = document.createElement('button');
  b.type = 'button';
  b.className = `world-choice__button world-choice__button--${world}`;
  b.dataset.action = world;
  b.dataset.touchTarget = String(touchTarget);

  const picture = document.createElement('img');
  picture.src = pictureUrl;
  picture.alt = '';
  picture.draggable = false;
  picture.className = 'world-choice__picture';
  picture.setAttribute('data-world-picture', '');

  const text = document.createElement('span');
  text.className = 'world-choice__label';
  text.textContent = label;

  b.append(picture, text);
  return b;
}
