import type { GameState } from '../room/gameState';

export interface JourneyPaneOptions {
  state: GameState;
  onClose?: () => void;
}

export interface JourneyPane {
  root: HTMLElement;
  open(): void;
  close(): void;
  isOpen(): boolean;
  destroy(): void;
}

/** Modal journey log: every journal entry in order, scrolling inside itself. */
export function createJourneyPane(options: JourneyPaneOptions): JourneyPane {
  const { state } = options;
  const root = document.createElement('div');
  root.className = 'journey';
  root.setAttribute('data-journey', '');
  root.setAttribute('role', 'dialog');
  root.setAttribute('aria-modal', 'true');
  root.setAttribute('aria-label', 'Journey log');
  root.style.zIndex = 'var(--z-L40)';
  root.hidden = true;

  const panel = document.createElement('div');
  panel.className = 'journey__panel';
  const head = document.createElement('div');
  head.className = 'journey__head';
  const title = document.createElement('h2');
  title.className = 'journey__title';
  title.textContent = 'Journey log';
  const closeBtn = document.createElement('button');
  closeBtn.type = 'button';
  closeBtn.className = 'journey__close';
  closeBtn.setAttribute('data-action', 'close');
  closeBtn.setAttribute('aria-label', 'Close journey log');
  closeBtn.textContent = 'CLOSE';
  head.append(title, closeBtn);
  const scroll = document.createElement('ol');
  scroll.className = 'journey__scroll';
  scroll.setAttribute('data-scroll', '');
  scroll.tabIndex = 0;
  panel.append(head, scroll);
  root.appendChild(panel);

  let opened = false;
  let alive = true;

  for (const type of ['pointerdown', 'pointerup', 'click', 'touchstart', 'mousedown']) {
    root.addEventListener(type, (e) => e.stopPropagation());
  }

  const render = () => {
    if (state.journal.length === 0) {
      const empty = document.createElement('li');
      empty.className = 'journey__empty';
      empty.textContent = 'Nothing is written in your journey log yet.';
      scroll.replaceChildren(empty);
      return;
    }
    scroll.replaceChildren(
      ...state.journal.map((text) => {
        const li = document.createElement('li');
        li.className = 'journey__entry';
        li.setAttribute('data-entry', '');
        li.textContent = text;
        return li;
      }),
    );
  };

  const close = () => {
    if (!opened) return;
    opened = false;
    root.hidden = true;
    scroll.replaceChildren();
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
      render();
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
