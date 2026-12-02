import './suggestionDialog.css';
import { touchTarget } from './tokens';

export const SUGGESTION_ACTIONS = ['inspect', 'search', 'loot'] as const;
export type SuggestionAction = (typeof SUGGESTION_ACTIONS)[number];
export const SUGGESTION_MAX_LENGTH = 500;

export interface SuggestionDialogOptions {
  /** Name of the object the player is suggesting something for. Shown as typed. */
  objectName: string;
  /** Ideas already given for this object, newest first. */
  recent?: string[];
  /**
   * Called with the chosen action and the trimmed idea. Resolve when the idea is saved; reject to
   * keep the dialog open with an error so the player can retry.
   */
  onSend: (action: SuggestionAction, prompt: string) => void | Promise<void>;
}

export interface SuggestionDialog {
  /** Full-screen backdrop; the panel is its only child. */
  root: HTMLElement;
  /** Idempotent: removes the DOM and all listeners. */
  close(): void;
}

const ACTION_LABELS: Record<SuggestionAction, string> = {
  inspect: 'INSPECT',
  search: 'SEARCH',
  loot: 'LOOT',
};
const SEND_ERROR = 'COULD NOT SEND. CHECK THE CONNECTION AND TRY AGAIN.';
const KEY_EVENTS = ['keydown', 'keyup', 'keypress'] as const;

/**
 * Layer C interaction overlay: a game-styled dialog where the player picks INSPECT, SEARCH or LOOT
 * and types an idea for one object. While open it owns all keys and pointer input, so arrows and
 * WASD typed in the prompt never reach the game. CANCEL, Escape and a tap on the backdrop close it
 * without calling onSend; SEND closes it only after onSend resolves.
 */
export function openSuggestionDialog(options: SuggestionDialogOptions): SuggestionDialog {
  const previousFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
  const recent = options.recent ?? [];
  let closed = false;
  let sending = false;
  let selected: SuggestionAction = 'inspect';

  const backdrop = document.createElement('div');
  backdrop.className = 'suggestion-dialog';
  backdrop.setAttribute('data-suggestion-dialog', '');
  // Inline so the overlay layering holds even if the stylesheet has not loaded yet.
  backdrop.style.position = 'fixed';
  backdrop.style.inset = '0';
  backdrop.style.zIndex = 'var(--z-L40)';

  const panel = document.createElement('div');
  panel.className = 'suggestion-dialog__panel';
  panel.setAttribute('data-suggestion-panel', '');
  panel.setAttribute('role', 'dialog');
  panel.setAttribute('aria-modal', 'true');
  panel.setAttribute('aria-labelledby', 'suggestion-dialog-title');

  const title = document.createElement('h2');
  title.id = 'suggestion-dialog-title';
  title.className = 'suggestion-dialog__title';
  title.textContent = `What do you try with the ${options.objectName}?`;

  // Action choice
  const actionGroup = document.createElement('div');
  actionGroup.className = 'suggestion-dialog__actions';
  actionGroup.setAttribute('role', 'group');
  actionGroup.setAttribute('aria-label', 'Action');
  const actionButtons = new Map<SuggestionAction, HTMLButtonElement>();
  for (const action of SUGGESTION_ACTIONS) {
    const b = makeButton(ACTION_LABELS[action], 'suggestion-dialog__button suggestion-dialog__choice');
    b.setAttribute('data-action', action);
    b.addEventListener('click', (e) => {
      e.stopPropagation();
      select(action);
    });
    actionButtons.set(action, b);
    actionGroup.appendChild(b);
  }

  // Prompt
  const promptLabel = document.createElement('label');
  promptLabel.className = 'suggestion-dialog__label';
  promptLabel.htmlFor = 'suggestion-dialog-prompt';
  promptLabel.textContent = 'YOUR IDEA';

  const prompt = document.createElement('textarea');
  prompt.id = 'suggestion-dialog-prompt';
  prompt.className = 'suggestion-dialog__prompt';
  prompt.maxLength = SUGGESTION_MAX_LENGTH;
  prompt.rows = 4;
  prompt.placeholder = 'Type an idea...';
  prompt.setAttribute('autocomplete', 'off');
  prompt.setAttribute('autocapitalize', 'sentences');
  prompt.setAttribute('aria-describedby', 'suggestion-dialog-count');

  const count = document.createElement('p');
  count.id = 'suggestion-dialog-count';
  count.className = 'suggestion-dialog__count';

  // Recent ideas
  const recentSection = document.createElement('section');
  recentSection.className = 'suggestion-dialog__recent';
  const recentTitle = document.createElement('h3');
  recentTitle.className = 'suggestion-dialog__section-title';
  recentTitle.textContent = 'RECENT IDEAS';
  recentSection.appendChild(recentTitle);
  if (recent.length === 0) {
    const none = document.createElement('p');
    none.className = 'suggestion-dialog__text';
    none.textContent = 'No ideas yet.';
    recentSection.appendChild(none);
  } else {
    const list = document.createElement('ul');
    list.className = 'suggestion-dialog__list';
    for (const idea of recent) {
      const li = document.createElement('li');
      li.textContent = idea;
      list.appendChild(li);
    }
    recentSection.appendChild(list);
  }

  const error = document.createElement('p');
  error.className = 'suggestion-dialog__error';
  error.setAttribute('role', 'alert');

  // Footer buttons
  const footer = document.createElement('div');
  footer.className = 'suggestion-dialog__footer';
  const cancel = makeButton('CANCEL', 'suggestion-dialog__button suggestion-dialog__button--secondary');
  const send = makeButton('SEND', 'suggestion-dialog__button suggestion-dialog__button--primary');
  footer.append(cancel, send);

  panel.append(title, actionGroup, promptLabel, prompt, count, recentSection, error, footer);
  backdrop.appendChild(panel);

  function select(action: SuggestionAction) {
    selected = action;
    for (const [a, b] of actionButtons) b.setAttribute('aria-pressed', String(a === action));
  }

  function refresh() {
    const length = prompt.value.length;
    count.textContent = `${SUGGESTION_MAX_LENGTH - length} LEFT`;
    send.disabled = sending || prompt.value.trim() === '';
  }

  function close() {
    if (closed) return;
    closed = true;
    for (const t of KEY_EVENTS) window.removeEventListener(t, onKey, true);
    backdrop.remove();
    if (previousFocus && previousFocus.isConnected) previousFocus.focus();
  }

  async function submit() {
    if (closed || sending) return;
    const text = prompt.value.trim();
    if (!text) return;
    sending = true;
    error.textContent = '';
    refresh();
    try {
      await options.onSend(selected, text);
      sending = false;
      close();
    } catch {
      if (closed) return;
      sending = false;
      error.textContent = SEND_ERROR;
      refresh();
    }
  }

  // Capture phase on window runs before any game key listener, so nothing reaches the game
  // while the dialog is open. Escape closes the dialog from anywhere.
  function onKey(e: KeyboardEvent) {
    if (!backdrop.isConnected) {
      close();
      return;
    }
    e.stopPropagation();
    if (e.key === 'Escape' && e.type === 'keydown') {
      e.preventDefault();
      close();
    }
  }

  prompt.addEventListener('input', refresh);
  cancel.addEventListener('click', (e) => {
    e.stopPropagation();
    close();
  });
  send.addEventListener('click', (e) => {
    e.stopPropagation();
    void submit();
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

  select(selected);
  refresh();
  for (const t of KEY_EVENTS) window.addEventListener(t, onKey, true);
  // First in the body so the open dialog's controls come before the game's controls in document
  // order; stacking is still set by the inline z-index.
  document.body.insertBefore(backdrop, document.body.firstChild);
  prompt.focus();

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
