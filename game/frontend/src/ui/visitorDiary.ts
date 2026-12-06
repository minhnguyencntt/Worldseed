import type { DiaryEntry, VisitorAction } from '../room/visitor';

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
}

export interface VisitorDiary {
  root: HTMLElement;
  /** Shows the panel. Entries appended before this are kept and listed when it is shown. */
  show(): void;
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
  head.append(title, stop);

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

  return {
    root,
    show() {
      root.hidden = false;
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
