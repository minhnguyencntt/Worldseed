import './suggestionDialog.css';
import { touchTarget } from './tokens';
import {
  buildSuggestionTarget,
  SUGGESTION_ACTION_CHOICES,
  type SuggestionScreen,
  type SuggestionTargetAction,
} from './suggestionTarget';

export type SuggestionAction = SuggestionTargetAction;
export const SUGGESTION_MAX_LENGTH = 500;

/** What the dialog hands to onSend when the player sends an idea. */
export interface SuggestionSubmission {
  screen: SuggestionScreen;
  /** The chosen object or door id; empty when the idea is about anything here. */
  objectId: string;
  action: SuggestionAction;
  prompt: string;
}

export interface SuggestionDialogOptions {
  /** The screen the idea is about. */
  screen: SuggestionScreen;
  /** The object or door the dialog opens for. Omit it for anything here. */
  objectId?: string;
  /** Ideas already given for this screen and object, newest first. */
  recent?: string[];
  /**
   * Called with the chosen object, action and the trimmed idea. Resolve when the idea is saved;
   * reject to keep the dialog open with an error so the player can retry.
   */
  onSend: (submission: SuggestionSubmission) => void | Promise<void>;
  /** Called once when the dialog closes, however it closes (CANCEL, Escape, tap outside, or after SEND). */
  onClose?: () => void;
}

export interface SuggestionDialog {
  /** Full-screen backdrop; the panel is its only child. */
  root: HTMLElement;
  /** Idempotent: removes the DOM and all listeners. */
  close(): void;
}

const SEND_ERROR = 'COULD NOT SEND. CHECK THE CONNECTION AND TRY AGAIN.';
const KEY_EVENTS = ['keydown', 'keyup', 'keypress'] as const;

/**
 * Layer C interaction overlay: a game-styled dialog where the player picks INSPECT, SEARCH, LOOT
 * or ANYTHING, optionally changes the object, and types an idea. While open it owns all keys and
 * pointer input, so arrows and WASD typed in the prompt never reach the game. CANCEL, Escape and a
 * tap on the backdrop close it without calling onSend; SEND closes it only after onSend resolves.
 */
export function openSuggestionDialog(options: SuggestionDialogOptions): SuggestionDialog {
  const previousFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
  const target = buildSuggestionTarget(options.screen, options.objectId);
  const recent = options.recent ?? [];
  let closed = false;
  let sending = false;
  let selected: SuggestionAction = 'INSPECT';
  let chosenId = target.object?.id ?? '';

  const chosenName = () => target.choices.find((c) => c.id === chosenId)?.name ?? 'Anything here';
  const titleText = () =>
    chosenId === '' ? 'What do you try here?' : `What do you try with the ${chosenName()}?`;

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
  title.textContent = titleText();

  // Target: the screen name, the chosen object and a way to change it
  const targetRow = document.createElement('div');
  targetRow.className = 'suggestion-dialog__target';
  targetRow.setAttribute('data-suggestion-target', '');
  const place = document.createElement('p');
  place.className = 'suggestion-dialog__place';
  place.textContent = target.screenName;
  const chosen = document.createElement('p');
  chosen.className = 'suggestion-dialog__chosen';
  chosen.setAttribute('data-suggestion-chosen', '');
  chosen.textContent = chosenName();
  const change = makeButton('CHANGE', 'suggestion-dialog__button suggestion-dialog__button--secondary');
  change.setAttribute('aria-expanded', 'false');
  change.setAttribute('aria-controls', 'suggestion-dialog-objects');
  const objects = document.createElement('div');
  objects.id = 'suggestion-dialog-objects';
  objects.className = 'suggestion-dialog__objects';
  objects.setAttribute('role', 'group');
  objects.setAttribute('aria-label', 'Object');
  objects.hidden = true;
  const objectButtons = new Map<string, HTMLButtonElement>();
  for (const choice of target.choices) {
    const b = makeButton(choice.name, 'suggestion-dialog__button suggestion-dialog__choice');
    b.setAttribute('data-object', choice.id);
    b.addEventListener('click', (e) => {
      e.stopPropagation();
      pickObject(choice.id);
    });
    objectButtons.set(choice.id, b);
    objects.appendChild(b);
  }
  change.addEventListener('click', (e) => {
    e.stopPropagation();
    setObjectsOpen(objects.hidden);
  });
  targetRow.append(place, chosen, change, objects);

  // Action choice
  const actionGroup = document.createElement('div');
  actionGroup.className = 'suggestion-dialog__actions';
  actionGroup.setAttribute('role', 'group');
  actionGroup.setAttribute('aria-label', 'Action');
  const actionButtons = new Map<SuggestionAction, HTMLButtonElement>();
  for (const action of SUGGESTION_ACTION_CHOICES) {
    const b = makeButton(action, 'suggestion-dialog__button suggestion-dialog__choice');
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

  panel.append(title, targetRow, actionGroup, promptLabel, prompt, count, recentSection, error, footer);
  backdrop.appendChild(panel);

  function select(action: SuggestionAction) {
    selected = action;
    for (const [a, b] of actionButtons) b.setAttribute('aria-pressed', String(a === action));
  }

  function pickObject(id: string) {
    chosenId = id;
    chosen.textContent = chosenName();
    title.textContent = titleText();
    for (const [oid, b] of objectButtons) b.setAttribute('aria-pressed', String(oid === id));
    setObjectsOpen(false);
  }

  function setObjectsOpen(open: boolean) {
    objects.hidden = !open;
    change.setAttribute('aria-expanded', String(open));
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
    options.onClose?.();
  }

  async function submit() {
    if (closed || sending) return;
    const text = prompt.value.trim();
    if (!text) return;
    sending = true;
    error.textContent = '';
    refresh();
    try {
      await options.onSend({ screen: options.screen, objectId: chosenId, action: selected, prompt: text });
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
  pickObject(chosenId);
  refresh();
  for (const t of KEY_EVENTS) window.addEventListener(t, onKey, true);
  // Last in the body: the door choice and other L40 modals are earlier in the DOM, so at the same
  // z-index the dialog opened over them paints on top of them.
  document.body.appendChild(backdrop);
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
