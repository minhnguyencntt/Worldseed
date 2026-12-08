import type { GameState } from '../room/gameState';
import { GREEN_MARK_STEP, QUESTS, SNOWMAN_STEP, type Step } from '../room/quests';

/** What each quest asks the boy to do, shown in the log. Keyed by quest id. */
const QUEST_INSTRUCTION: Record<string, string> = {
  'water-seed': 'Water the planted seed in the garden.',
  'map-from-bed': 'Take the map from under the bed.',
  'ask-road': 'Ask the neighbour about the long road.',
  'build-snowman': 'Build a snowman at the snowman spot in the winter garden.',
  'find-green-mark': 'Find the green mark',
};

const STATUS_LABEL = { done: 'Done', current: 'Current', upcoming: 'Upcoming' } as const;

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
    const rows: HTMLElement[] = [];
    // The first unfinished quest is current; the ones after it are upcoming.
    let currentTaken = false;
    // The coin quests come first, then the build-a-snowman step (which pays no coins).
    const steps: Array<Step & { reward?: number }> = [...QUESTS, SNOWMAN_STEP];
    // After the ranger handover, 'Find the green mark' is listed last and is the one current step.
    if (state.rangerHandedOver) steps.push(GREEN_MARK_STEP);
    for (const quest of steps) {
      let status: keyof typeof STATUS_LABEL;
      if (quest.isDone(state)) {
        status = 'done';
      } else if (state.rangerHandedOver) {
        status = quest.id === GREEN_MARK_STEP.id ? 'current' : 'upcoming';
      } else if (!currentTaken) {
        status = 'current';
        currentTaken = true;
      } else {
        status = 'upcoming';
      }
      const li = document.createElement('li');
      li.className = 'journey__quest';
      li.setAttribute('data-quest', quest.id);
      li.setAttribute('data-status', status);
      const label = document.createElement('span');
      label.className = 'journey__quest-status';
      label.textContent = STATUS_LABEL[status];
      const text = document.createElement('span');
      text.className = 'journey__quest-text';
      text.textContent = QUEST_INSTRUCTION[quest.id] ?? '';
      li.append(label, text);
      if (quest.reward !== undefined) {
        const reward = document.createElement('span');
        reward.className = 'journey__quest-reward';
        reward.textContent = `${quest.reward} coins`;
        li.append(reward);
      }
      rows.push(li);
    }
    if (state.journal.length === 0) {
      const empty = document.createElement('li');
      empty.className = 'journey__empty';
      empty.textContent = 'Nothing is written in your journey log yet.';
      rows.push(empty);
    } else {
      for (const text of state.journal) {
        const li = document.createElement('li');
        li.className = 'journey__entry';
        li.setAttribute('data-entry', '');
        li.textContent = text;
        rows.push(li);
      }
    }
    scroll.replaceChildren(...rows);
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
