import './confirmDialog.css';
import { touchTarget } from './tokens';

export interface ConfirmDialogOptions {
  onConfirm: () => void;
}

export interface ConfirmDialog {
  /** Full-screen backdrop; the panel is its only child. */
  root: HTMLElement;
  /** Idempotent: removes the DOM and all listeners. */
  close(): void;
}

export const CONFIRM_QUESTION = 'START OVER? YOUR JOURNEY SO FAR WILL BE LOST.';

/**
 * Layer C interaction overlay: a game-styled confirm dialog for START OVER.
 * The backdrop covers the whole screen and swallows pointer and touch input so the game behind
 * it never receives them. CANCEL, Escape and a tap on the backdrop close it without confirming;
 * START OVER confirms exactly once, whatever the number of taps.
 */
export function openConfirmDialog(options: ConfirmDialogOptions): ConfirmDialog {
  const previousFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
  let closed = false;

  const backdrop = document.createElement('div');
  backdrop.className = 'confirm-dialog';
  backdrop.setAttribute('data-confirm-dialog', '');
  // Inline so the overlay layering holds even if the stylesheet has not loaded yet.
  backdrop.style.position = 'fixed';
  backdrop.style.inset = '0';
  backdrop.style.zIndex = 'var(--z-L40)';

  const panel = document.createElement('div');
  panel.className = 'confirm-dialog__panel';
  panel.setAttribute('data-confirm-panel', '');
  panel.setAttribute('role', 'alertdialog');
  panel.setAttribute('aria-modal', 'true');
  panel.setAttribute('aria-labelledby', 'confirm-dialog-question');

  const question = document.createElement('p');
  question.id = 'confirm-dialog-question';
  question.className = 'confirm-dialog__question';
  question.textContent = CONFIRM_QUESTION;

  const actions = document.createElement('div');
  actions.className = 'confirm-dialog__actions';

  const cancel = makeButton('CANCEL', 'confirm-dialog__button confirm-dialog__button--secondary');
  const start = makeButton('START OVER', 'confirm-dialog__button confirm-dialog__button--primary');

  actions.append(cancel, start);
  panel.append(question, actions);
  backdrop.appendChild(panel);

  function onKeydown(e: KeyboardEvent) {
    if (e.key === 'Escape') {
      e.preventDefault();
      close();
    }
  }

  function close() {
    if (closed) return;
    closed = true;
    document.removeEventListener('keydown', onKeydown);
    backdrop.remove();
    if (previousFocus && previousFocus.isConnected) previousFocus.focus();
  }

  cancel.addEventListener('click', (e) => {
    e.stopPropagation();
    close();
  });

  start.addEventListener('click', (e) => {
    e.stopPropagation();
    if (closed) return;
    close();
    options.onConfirm();
  });

  // A tap on the backdrop (outside the panel) dismisses; taps inside the panel do nothing here.
  backdrop.addEventListener('click', (e) => {
    e.stopPropagation();
    if (e.target === backdrop) close();
  });

  // The dialog owns pointer and touch input while open: nothing reaches the game behind.
  for (const type of ['pointerdown', 'pointerup', 'mousedown', 'mouseup', 'touchstart', 'touchend']) {
    backdrop.addEventListener(type, (e) => e.stopPropagation());
  }

  document.addEventListener('keydown', onKeydown);
  document.body.appendChild(backdrop);
  cancel.focus();

  return { root: backdrop, close };
}

function makeButton(label: string, className: string): HTMLButtonElement {
  const b = document.createElement('button');
  b.type = 'button';
  b.className = className;
  b.textContent = label;
  b.dataset.touchTarget = String(touchTarget);
  return b;
}
