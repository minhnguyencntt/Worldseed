export interface DoorChoiceOptions {
  onLook: () => void;
  onGo: () => void;
  onClose?: () => void;
  /** A try at the locked door (no key): the journal hook. Called once per opening while locked. */
  onLocked?: () => void;
  /** Whether the door is unlocked for the boy. Defaults to unlocked. */
  isUnlocked?: () => boolean;
}

/** Shown in place of LOOK OUTSIDE and GO OUTSIDE while the door is locked. */
export const LOCKED_LINE = 'The door is locked. Look for a key on the table.';

export interface DoorChoice {
  root: HTMLElement;
  open(): void;
  close(): void;
  isOpen(): boolean;
  destroy(): void;
}

/** Interaction layer (L40) modal: LOOK OUTSIDE / GO OUTSIDE after the boy reaches the door. */
export function createDoorChoice(options: DoorChoiceOptions): DoorChoice {
  const root = document.createElement('div');
  root.className = 'door-choice';
  root.setAttribute('data-door-choice', '');
  root.setAttribute('role', 'dialog');
  root.setAttribute('aria-modal', 'true');
  root.setAttribute('aria-label', 'Door');
  root.style.zIndex = 'var(--z-L40)';
  root.hidden = true;

  const panel = document.createElement('div');
  panel.className = 'door-choice__panel';

  const make = (action: string, cls: string, text: string, label?: string) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = `door-choice__button ${cls}`;
    b.dataset.action = action;
    b.dataset.touchTarget = '44';
    b.textContent = text;
    if (label) b.setAttribute('aria-label', label);
    return b;
  };
  const look = make('look', 'door-choice__button--secondary', 'LOOK OUTSIDE');
  const go = make('go', 'door-choice__button--primary', 'GO OUTSIDE');
  const closeBtn = make('close', 'door-choice__close', '×', 'Close');
  const locked = document.createElement('p');
  locked.className = 'door-choice__locked';
  locked.setAttribute('data-locked-line', '');
  locked.textContent = LOCKED_LINE;
  root.appendChild(panel);

  // Locked: only the locked line and close are in the panel, so no LOOK OUTSIDE or GO OUTSIDE.
  const showChoices = () => {
    const unlocked = options.isUnlocked?.() ?? true;
    locked.hidden = false;
    panel.replaceChildren(...(unlocked ? [look, go] : [locked]), closeBtn);
    return unlocked;
  };

  let open = false;
  let alive = true;
  const close = () => {
    if (!open) return;
    open = false;
    root.hidden = true;
    options.onClose?.();
  };

  // The panel owns every pointer event: the room beneath never sees them.
  for (const type of ['pointerdown', 'pointerup', 'mousedown', 'mouseup', 'touchstart', 'click']) {
    root.addEventListener(type, (e) => e.stopPropagation());
  }
  look.addEventListener('click', () => alive && open && options.onLook());
  go.addEventListener('click', () => alive && open && options.onGo());
  closeBtn.addEventListener('click', close);
  root.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') close();
  });

  showChoices();
  return {
    root,
    open() {
      if (!alive) return;
      const unlocked = showChoices();
      open = true;
      root.hidden = false;
      if (!unlocked) options.onLocked?.();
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
