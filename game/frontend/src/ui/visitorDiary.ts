import type { DiaryEntry, VisitorAction } from '../room/visitor';
import './visitorDiary.css';

/** How each visitor action reads at the start of a diary line. */
const ACTION_WORDS: Record<VisitorAction, string> = {
  inspect: 'Looked at',
  search: 'Searched',
  loot: 'Took from',
  lookUnder: 'Looked under',
  open: 'Opened',
};

export interface VisitorDiaryOptions {
  /** Called once for each press of STOP. */
  onStop: () => void;
  /** Called once for each press of the close control, shown once the visit has ended. */
  onClose?: () => void;
}

export interface VisitorDiary {
  root: HTMLElement;
  /** Shows the panel. Entries appended before this are kept and listed when it is shown. */
  show(): void;
  /** The visit has reached its end: STOP gives way to the close control. */
  finish(): void;
  /** Adds one attempt at the end of the list. The reader's scroll position is left alone. */
  append(entry: DiaryEntry): void;
}

/**
 * Visitor diary panel: the attempts, results and remarks of a visit, in their own scroll area,
 * with a STOP button in the header that stays in view while the list scrolls.
 */
export function createVisitorDiary(options: VisitorDiaryOptions): VisitorDiary {
  const root = document.createElement('div');
  root.className = 'visitor-diary';
  root.setAttribute('data-visitor-diary', '');
  root.setAttribute('role', 'region');
  root.setAttribute('aria-label', 'Visitor diary');
  root.style.zIndex = 'var(--z-L30)';
  root.hidden = true;

  const panel = document.createElement('div');
  panel.className = 'visitor-diary__panel';

  const head = document.createElement('div');
  head.className = 'visitor-diary__head';
  const title = document.createElement('h2');
  title.className = 'visitor-diary__title';
  title.textContent = 'Visitor diary';
  const stop = document.createElement('button');
  stop.type = 'button';
  stop.className = 'visitor-diary__stop';
  stop.setAttribute('data-action', 'stop');
  stop.textContent = 'STOP';
  // Shown only once the visit has ended; it takes STOP's place in the header.
  const close = document.createElement('button');
  close.type = 'button';
  close.className = 'visitor-diary__close';
  close.setAttribute('data-action', 'close');
  close.setAttribute('aria-label', 'Close visitor diary');
  close.textContent = 'CLOSE';
  close.hidden = true;
  head.append(title, stop, close);

  const scroll = document.createElement('ol');
  scroll.className = 'visitor-diary__scroll';
  scroll.setAttribute('data-scroll', '');

  panel.append(head, scroll);
  root.appendChild(panel);

  // Presses belong to the panel, not the room behind it.
  for (const type of ['pointerdown', 'pointerup', 'click', 'touchstart', 'mousedown']) {
    root.addEventListener(type, (e) => e.stopPropagation());
  }

  stop.addEventListener('click', () => options.onStop());
  close.addEventListener('click', () => options.onClose?.());

  return {
    root,
    show() {
      root.hidden = false;
    },
    finish() {
      stop.hidden = true;
      close.hidden = false;
    },
    append(entry: DiaryEntry) {
      const li = document.createElement('li');
      li.className = 'visitor-diary__entry';
      li.setAttribute('data-entry', '');

      const attempt = document.createElement('span');
      attempt.className = 'visitor-diary__attempt';
      attempt.textContent = `${ACTION_WORDS[entry.action]} the ${entry.objectId.replace(/-/g, ' ')}`;

      const result = document.createElement('span');
      result.className = 'visitor-diary__result';
      result.textContent = entry.result;

      li.append(attempt, result);
      if (entry.remark) {
        const remark = document.createElement('span');
        remark.className = 'visitor-diary__remark';
        remark.textContent = entry.remark;
        li.appendChild(remark);
      }
      scroll.appendChild(li);
    },
  };
}

export interface WatchVisitorButton {
  root: HTMLButtonElement;
  destroy(): void;
}

/**
 * The WATCH A VISITOR button in the boy's room: one primary gold button on the top-left of the HUD row,
 * clear of the signboard and the top-right HUD row. Its press starts a visit.
 */
export function createWatchVisitorButton(options: { onWatch: () => void }): WatchVisitorButton {
  const root = document.createElement('button');
  root.type = 'button';
  root.className = 'watch-visitor-button';
  root.setAttribute('data-watch-visitor-button', '');
  root.textContent = 'WATCH A VISITOR';
  // The button owns its pointer events: the room behind never sees them, and only click acts.
  for (const type of ['pointerdown', 'pointerup', 'mousedown', 'touchstart']) {
    root.addEventListener(type, (e) => e.stopPropagation());
  }
  root.addEventListener('click', (e) => {
    e.stopPropagation();
    options.onWatch();
  });
  return { root, destroy: () => root.remove() };
}
